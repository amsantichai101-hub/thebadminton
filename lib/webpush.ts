import crypto from 'crypto';
import webpush from 'web-push';
import { supabaseAdmin } from '@/lib/supabaseClient';
import { getBangkokDayRange } from '@/lib/time';

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  vibrate?: number[];
  tag?: string;
};

export type PushSendSummary = {
  total: number;
  sent: number;
  failed: number;
  deleted: number;
  skippedReason?: string;
  timedOut?: boolean;
};

let vapidInitialized = false;

function ensureVapidConfigured(): boolean {
  if (vapidInitialized) return true;
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:admin@badminton.com').trim();

  if (!publicKey || !privateKey) {
    return false;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    vapidInitialized = true;
    return true;
  } catch (err) {
    console.error('[webpush] Failed to initialize VAPID details:', err);
    return false;
  }
}

export function makeDeviceKey(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 16);
}

export function isExpiredSubscriptionError(err: unknown): boolean {
  const e = err as { statusCode?: number; status?: number; code?: number } | null;
  const statusCode = e?.statusCode ?? e?.status ?? e?.code;
  return statusCode === 410 || statusCode === 404;
}

async function isNotifyEnabled(): Promise<boolean> {
  if (!supabaseAdmin) return false;
  const { data } = await supabaseAdmin
    .from('system_config')
    .select('value')
    .eq('key', 'EnableNotify')
    .maybeSingle();
  return data?.value !== 'false';
}

type SubscriptionRow = {
  user_id: string;
  player_id?: string | null;
  subscription: webpush.PushSubscription;
};

function resolvePlayerId(row: SubscriptionRow): string {
  if (row.player_id && row.player_id.trim()) return row.player_id.trim();
  const idx = row.user_id.indexOf('::');
  return idx >= 0 ? row.user_id.slice(0, idx) : row.user_id;
}

async function deleteExpiredSubscriptions(expiredUserIds: string[]): Promise<number> {
  if (!supabaseAdmin || expiredUserIds.length === 0) return 0;
  const unique = Array.from(new Set(expiredUserIds));
  const { error } = await supabaseAdmin
    .from('push_subscriptions')
    .delete()
    .in('user_id', unique);
  if (error) {
    console.error('[webpush] Batch delete expired subscriptions failed:', error.message);
    return 0;
  }
  return unique.length;
}

async function sendInChunks(
  tasks: Array<{ userIdKey: string; subscription: webpush.PushSubscription; payloadStr: string }>,
  concurrency: number,
  ttl: number,
  timeoutMs: number
): Promise<PushSendSummary> {
  if (tasks.length === 0) {
    return { total: 0, sent: 0, failed: 0, deleted: 0 };
  }

  let sent = 0;
  let failed = 0;
  let timedOut = false;
  const expiredIds: string[] = [];
  const deadline = Date.now() + Math.max(1000, timeoutMs);

  for (let i = 0; i < tasks.length; i += concurrency) {
    const remaining = deadline - Date.now();
    if (remaining <= 150) {
      timedOut = true;
      break;
    }

    const chunk = tasks.slice(i, i + concurrency);
    const chunkPromise = Promise.allSettled(
      chunk.map((item) =>
        webpush
          .sendNotification(item.subscription, item.payloadStr, {
            urgency: 'high',
            TTL: ttl,
          })
          .then(() => ({ ok: true as const, userIdKey: item.userIdKey }))
          .catch((err) => ({ ok: false as const, userIdKey: item.userIdKey, err }))
      )
    );

    const raceResult = await Promise.race([
      chunkPromise.then((results) => ({ timedOut: false as const, results })),
      new Promise<{ timedOut: true }>((resolve) =>
        setTimeout(() => resolve({ timedOut: true }), remaining)
      ),
    ]);

    if (raceResult.timedOut) {
      timedOut = true;
      break;
    }

    for (const settled of raceResult.results) {
      if (settled.status === 'fulfilled') {
        const val = settled.value;
        if (val.ok) {
          sent++;
        } else {
          failed++;
          if (isExpiredSubscriptionError(val.err)) {
            expiredIds.push(val.userIdKey);
          }
        }
      } else {
        failed++;
      }
    }
  }

  const deleted = await deleteExpiredSubscriptions(expiredIds);
  return {
    total: tasks.length,
    sent,
    failed,
    deleted,
    timedOut: timedOut || undefined,
  };
}

export async function sendPushToUsers(
  userIds: string[],
  payloadForUser: (userId: string) => PushPayload | null,
  options?: { ttl?: number; timeoutMs?: number; skipConfigCheck?: boolean }
): Promise<PushSendSummary> {
  if (!supabaseAdmin) {
    return { total: 0, sent: 0, failed: 0, deleted: 0, skippedReason: 'supabase_not_configured' };
  }
  if (!ensureVapidConfigured()) {
    return { total: 0, sent: 0, failed: 0, deleted: 0, skippedReason: 'vapid_not_configured' };
  }

  const uniqueUserIds = Array.from(
    new Set(userIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (uniqueUserIds.length === 0) {
    return { total: 0, sent: 0, failed: 0, deleted: 0 };
  }

  if (!options?.skipConfigCheck) {
    const enabled = await isNotifyEnabled();
    if (!enabled) {
      return { total: 0, sent: 0, failed: 0, deleted: 0, skippedReason: 'disabled' };
    }
  }

  // Primary lookup via indexed player_id column
  const rowMap = new Map<string, SubscriptionRow>();
  const primary = await supabaseAdmin
    .from('push_subscriptions')
    .select('user_id, player_id, subscription')
    .in('player_id', uniqueUserIds);

  if (!primary.error && primary.data) {
    for (const row of primary.data as SubscriptionRow[]) {
      rowMap.set(row.user_id, row);
    }
  }

  // Fallback for legacy rows where player_id is null or column not yet migrated
  const missingIds = uniqueUserIds.filter((uid) => {
    for (const row of rowMap.values()) {
      if (resolvePlayerId(row) === uid) return false;
    }
    return true;
  });

  if (missingIds.length > 0) {
    const legacy = await supabaseAdmin
      .from('push_subscriptions')
      .select('user_id, subscription')
      .in('user_id', missingIds);

    if (!legacy.error && legacy.data) {
      for (const row of legacy.data as SubscriptionRow[]) {
        if (!rowMap.has(row.user_id)) {
          rowMap.set(row.user_id, row);
        }
      }
    }
  }

  const tasks: Array<{
    userIdKey: string;
    subscription: webpush.PushSubscription;
    payloadStr: string;
  }> = [];

  for (const row of rowMap.values()) {
    const pid = resolvePlayerId(row);
    const payload = payloadForUser(pid);
    if (!payload || !row.subscription?.endpoint) continue;
    tasks.push({
      userIdKey: row.user_id,
      subscription: row.subscription,
      payloadStr: JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url || '/?tab=home',
        ...(payload.vibrate ? { vibrate: payload.vibrate } : {}),
        ...(payload.tag ? { tag: payload.tag } : {}),
      }),
    });
  }

  return sendInChunks(
    tasks,
    15,
    options?.ttl ?? 60 * 60,
    options?.timeoutMs ?? 4500
  );
}

export async function broadcastPush(params: {
  title: string;
  message: string;
  date?: string | null;
  url?: string;
  timeoutMs?: number;
}): Promise<PushSendSummary> {
  if (!supabaseAdmin) {
    return { total: 0, sent: 0, failed: 0, deleted: 0, skippedReason: 'supabase_not_configured' };
  }
  if (!ensureVapidConfigured()) {
    return { total: 0, sent: 0, failed: 0, deleted: 0, skippedReason: 'vapid_not_configured' };
  }

  const enabled = await isNotifyEnabled();
  if (!enabled) {
    return { total: 0, sent: 0, failed: 0, deleted: 0, skippedReason: 'disabled' };
  }

  let query = supabaseAdmin
    .from('push_subscriptions')
    .select('user_id, player_id, subscription, created_at');

  const dateTrimmed = typeof params.date === 'string' ? params.date.trim() : '';
  if (dateTrimmed) {
    const { startIso } = getBangkokDayRange(dateTrimmed);
    query = query.gte('created_at', startIso);
  }

  const { data: subs, error } = await query;
  if (error) throw error;

  const validSubs = ((subs || []) as SubscriptionRow[]).filter(
    (s) => s.subscription && typeof s.subscription.endpoint === 'string'
  );

  if (validSubs.length === 0) {
    return { total: 0, sent: 0, failed: 0, deleted: 0 };
  }

  const payloadStr = JSON.stringify({
    title: params.title,
    body: params.message,
    url: params.url || '/?tab=home',
    vibrate: [500, 200, 500, 200, 1000],
    tag: `broadcast-${Date.now()}`,
  });

  const tasks = validSubs.map((s) => ({
    userIdKey: s.user_id,
    subscription: s.subscription,
    payloadStr,
  }));

  return sendInChunks(tasks, 20, 86400, params.timeoutMs ?? 4800);
}

export type MatchPlayerSummary = {
  id: string;
  name: string;
};

export async function sendMatchStartNotifications(
  matches: Array<{ court: string; players: MatchPlayerSummary[] }>,
  nextWaiting: MatchPlayerSummary[] = []
): Promise<PushSendSummary> {
  const payloadByPlayer = new Map<string, PushPayload>();

  for (const match of matches) {
    const ps = match.players;
    if (ps.length !== 4) continue;
    for (let i = 0; i < 4; i++) {
      const isTeamA = i < 2;
      const mate = isTeamA ? ps[1 - i] : ps[5 - i];
      const opp1 = isTeamA ? ps[2] : ps[0];
      const opp2 = isTeamA ? ps[3] : ps[1];
      payloadByPlayer.set(ps[i].id, {
        title: '🏸 ถึงคิวคุณแล้ว!',
        body: `คุณ ${ps[i].name} & ${mate.name} vs ${opp1.name} & ${opp2.name} ไปลุยกันเลยที่คอร์ท ${match.court}`,
        url: '/?tab=home',
        vibrate: [300, 150, 300],
        tag: `match-${match.court}`,
      });
    }
  }

  nextWaiting.forEach((p, idx) => {
    if (!p?.id || payloadByPlayer.has(p.id)) return;
    payloadByPlayer.set(p.id, {
      title: '🔥 เตรียมตัววอร์ม!',
      body: `คุณ ${p.name} ใกล้ถึงคิวของคุณแล้ว (คิวที่ ${idx + 1})`,
      url: '/?tab=queue',
      vibrate: [200, 100, 200],
      tag: `warmup-${p.id}`,
    });
  });

  const userIds = Array.from(payloadByPlayer.keys());
  if (userIds.length === 0) {
    return { total: 0, sent: 0, failed: 0, deleted: 0 };
  }

  return sendPushToUsers(userIds, (uid) => payloadByPlayer.get(uid) ?? null, {
    timeoutMs: 4500,
  });
}

export async function sendWarmupNotifications(
  nextWaiting: MatchPlayerSummary[]
): Promise<PushSendSummary> {
  const payloadByPlayer = new Map<string, PushPayload>();
  nextWaiting.forEach((p, idx) => {
    if (!p?.id || payloadByPlayer.has(p.id)) return;
    payloadByPlayer.set(p.id, {
      title: '🔥 เตรียมตัววอร์ม!',
      body: `มีคอร์ทเพิ่งจบแมตช์! คุณ ${p.name} ใกล้ถึงคิวแล้ว (คิวที่ ${idx + 1}) กรุณาเตรียมตัวลุกขึ้นยืดเส้นได้เลย`,
      url: '/?tab=queue',
      vibrate: [200, 100, 200],
      tag: `warmup-${p.id}`,
    });
  });

  const userIds = Array.from(payloadByPlayer.keys());
  if (userIds.length === 0) {
    return { total: 0, sent: 0, failed: 0, deleted: 0 };
  }

  return sendPushToUsers(userIds, (uid) => payloadByPlayer.get(uid) ?? null, {
    timeoutMs: 4500,
  });
}

export async function sendCheckoutReminderNotifications(
  players: MatchPlayerSummary[],
  slotKey: string
): Promise<PushSendSummary> {
  const uniqueIds = Array.from(
    new Set(players.map((p) => String(p?.id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    return { total: 0, sent: 0, failed: 0, deleted: 0 };
  }

  const nameById = new Map<string, string>();
  for (const p of players) {
    if (p?.id) nameById.set(String(p.id), String(p.name || ''));
  }

  return sendPushToUsers(
    uniqueIds,
    (uid) => {
      const name = nameById.get(uid);
      return {
        title: '🔔 อย่าลืมออกจากคิวหากไม่เล่นแล้ว',
        body: name
          ? `คุณ ${name} หากเล่นเสร็จหรือกลับบ้านแล้ว กรุณากด "ออกคิว" เพื่อให้ระบบจัดคิวเพื่อนๆ ได้แม่นยำครับ`
          : 'หากเล่นเสร็จหรือกลับบ้านแล้ว กรุณากด "ออกคิว" เพื่อให้ระบบจัดคิวเพื่อนๆ ได้แม่นยำครับ',
        url: '/?tab=home',
        vibrate: [200, 100, 200],
        tag: `checkout-reminder-${slotKey}`,
      };
    },
    { timeoutMs: 4500 }
  );
}

export async function sendSessionEndNotifications(
  players: MatchPlayerSummary[],
  playEndTime: string,
  sessionDate: string
): Promise<PushSendSummary> {
  const uniqueIds = Array.from(
    new Set(players.map((p) => String(p?.id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    return { total: 0, sent: 0, failed: 0, deleted: 0 };
  }

  return sendPushToUsers(
    uniqueIds,
    () => ({
      title: `⏰ หมดเวลาตีแล้ว (${playEndTime} น.)`,
      body: 'ระบบจบแมตช์อัตโนมัติครบทุกสนามแล้ว ขอบคุณที่มาสนุกด้วยกัน อย่าลืมกดออกคิวก่อนกลับนะครับ',
      url: '/?tab=profile',
      vibrate: [300, 150, 300],
      tag: `session-end-${sessionDate}`,
    }),
    { timeoutMs: 4500 }
  );
}
