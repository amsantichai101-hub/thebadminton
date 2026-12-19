import crypto from 'crypto';
import { clearCourtManualStarted } from '@/lib/sessionScheduler';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { getSessionWindowBounds } from '@/lib/time';
import { parseAutoSlotOverrides, type AutoSlotOverridesMap } from '@/lib/types';

async function pruneAutoSlotOverridesOnStart(
  s: ReturnType<typeof requireSupabaseAdmin>,
  startedIds: string[]
): Promise<void> {
  try {
    const { data: row } = await s
      .from('system_config')
      .select('value')
      .eq('key', 'AutoSlotOverrides')
      .maybeSingle();
    const current = parseAutoSlotOverrides(row?.value);
    const keys = Object.keys(current);
    if (keys.length === 0) return;

    const startedSet = new Set(startedIds.map(String));
    const slot0Consumed = Boolean(
      current['0'] && current['0'].ids.some((id) => startedSet.has(String(id)))
    );

    const next: AutoSlotOverridesMap = {};
    for (const k of keys) {
      const slotNum = Number(k);
      const ov = current[k];
      if (!Number.isInteger(slotNum) || slotNum < 0) continue;
      if (ov.ids.some((id) => startedSet.has(String(id)))) continue;
      const newSlot = slot0Consumed && slotNum > 0 ? slotNum - 1 : slotNum;
      next[String(newSlot)] = ov;
    }

    await s
      .from('system_config')
      .upsert(
        { key: 'AutoSlotOverrides', value: JSON.stringify(next) },
        { onConflict: 'key' }
      );
  } catch (err) {
    console.error('[startMatchSafely] pruneAutoSlotOverrides warning:', err);
  }
}

export type StartMatchPlayer = {
  id: string;
  name: string;
  skill: number;
  type: string;
};

export type StartMatchOutcome = {
  ok: boolean;
  error?: string;
  message?: string;
  court?: string;
  matchGroup?: string;
  players?: StartMatchPlayer[];
  nextWaiting?: Array<{ id: string; name: string }>;
};

type RpcStartMatchResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  court?: string;
  match_group?: string;
  players?: Array<{ id: string; name: string; skill?: number; type?: string }>;
  next_waiting?: Array<{ id: string; name: string }>;
};

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function isRpcSchemaMismatchError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === '22P02' ||
    code === 'PGRST202' ||
    msg.includes('uuid = bigint') ||
    msg.includes('invalid input syntax for type bigint') ||
    msg.includes('could not find the function')
  );
}

function parseConfiguredCourts(raw?: string | null): string[] {
  const list = String(raw || '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  return list.length > 0 ? Array.from(new Set(list)) : ['Court 1', 'Court 2'];
}

/**
 * Starts a 4-player match safely on the live Supabase schema (supports both UUID and integer manual_previews.id).
 * Enforces configured court names, double-booking guards (active_courts PK + active_court_players UNIQUE),
 * atomic rollback on conflict, manual_previews cleanup, and Start Match match_logs.
 */
export async function startMatchSafely(params: {
  playerIds: string[];
  requestedCourt?: string | null;
  manualPreviewId?: string | number | null;
  manualCourtName?: string | null;
}): Promise<StartMatchOutcome> {
  const orderedUniqueIds: string[] = [];
  for (const raw of params.playerIds || []) {
    const id = String(raw ?? '').trim();
    if (id && !orderedUniqueIds.includes(id)) {
      orderedUniqueIds.push(id);
    }
  }

  if (orderedUniqueIds.length !== 4) {
    return {
      ok: false,
      error: 'INVALID_PLAYERS',
      message: 'กรุณาเลือกผู้เล่น 4 คนที่ไม่ซ้ำกัน',
    };
  }

  const s = requireSupabaseAdmin();
  const requestedCourtRaw = String(params.requestedCourt ?? '').trim();
  const manualPreviewIdStr =
    params.manualPreviewId != null && String(params.manualPreviewId).trim() !== ''
      ? String(params.manualPreviewId).trim()
      : null;
  const manualCourtNameStr =
    params.manualCourtName != null && String(params.manualCourtName).trim() !== ''
      ? String(params.manualCourtName).trim()
      : null;

  // Read live courts, schedule settings & queue first
  const [configRes, activeCourtsRes, activePlayersRes, queueRowsRes] = await Promise.all([
    s
      .from('system_config')
      .select('key, value')
      .in('key', ['Courts', 'PlayStartTime', 'PlayEndTime', 'AutoSessionSchedule']),
    s.from('active_courts').select('court, p1_id, p2_id, p3_id, p4_id'),
    s.from('active_court_players').select('court, player_id').in('player_id', orderedUniqueIds),
    s
      .from('player_queue')
      .select('id, name, skill, type, is_paused')
      .in('id', orderedUniqueIds),
  ]);

  if (configRes.error) throw configRes.error;
  if (activeCourtsRes.error) throw activeCourtsRes.error;
  if (activePlayersRes.error) throw activePlayersRes.error;
  if (queueRowsRes.error) throw queueRowsRes.error;

  const cfgMap = new Map<string, string>();
  for (const row of configRes.data || []) {
    cfgMap.set(String(row.key), String(row.value ?? ''));
  }

  const courtList = parseConfiguredCourts(cfgMap.get('Courts'));
  const playStartTime = cfgMap.get('PlayStartTime') || '20:00';
  const playEndTime = cfgMap.get('PlayEndTime') || '22:30';
  const autoSessionSchedule = cfgMap.get('AutoSessionSchedule') !== 'false';
  const now = new Date();
  const bounds = getSessionWindowBounds(playStartTime, playEndTime, now);
  // If placed onto court BEFORE scheduled PlayStartTime, hold start_time at PlayStartTime
  // so elapsed play time starts counting only when actual play time arrives!
  const effectiveStartIso =
    autoSessionSchedule && bounds.valid && bounds.isBeforeStart
      ? bounds.sessionStartIso
      : now.toISOString();
  const occupiedCourts = new Set<string>();
  const activePlayerSet = new Set<string>();

  for (const row of activeCourtsRes.data || []) {
    if (row.court) occupiedCourts.add(String(row.court).trim());
    for (const pid of [row.p1_id, row.p2_id, row.p3_id, row.p4_id]) {
      if (pid) activePlayerSet.add(String(pid).trim());
    }
  }
  for (const row of activePlayersRes.data || []) {
    if (row.player_id) activePlayerSet.add(String(row.player_id).trim());
  }

  if (orderedUniqueIds.some((id) => activePlayerSet.has(id))) {
    return {
      ok: false,
      error: 'PLAYER_ALREADY_PLAYING',
      message: 'มีผู้เล่นบางคนกำลังเล่นอยู่บนคอร์ทแล้ว โปรดรีเฟรชหน้าจอ',
    };
  }

  const queueById = new Map<string, { id: string; name: string; skill: number; type: string; isPaused: boolean }>();
  for (const row of queueRowsRes.data || []) {
    const id = String(row.id ?? '').trim();
    const name = String(row.name ?? '');
    queueById.set(id, {
      id,
      name,
      skill: Number(row.skill ?? 2),
      type: row.type === 'Guest' ? 'Guest' : 'Emp',
      isPaused: Boolean(row.is_paused) || name.includes('(พัก)'),
    });
  }

  if (queueById.size !== 4) {
    return {
      ok: false,
      error: 'PLAYERS_NOT_IN_QUEUE',
      message: 'ดึงข้อมูลผู้เล่นไม่ครบ (อาจถูกดึงลงคอร์ทหรือออกจากคิวไปแล้ว)',
    };
  }

  const orderedPlayers: StartMatchPlayer[] = [];
  for (const id of orderedUniqueIds) {
    const p = queueById.get(id)!;
    if (p.isPaused) {
      return {
        ok: false,
        error: 'PLAYER_PAUSED',
        message: 'มีผู้เล่นบางคนกำลังพักคิวอยู่',
      };
    }
    orderedPlayers.push({
      id: p.id,
      name: p.name,
      skill: p.skill,
      type: p.type,
    });
  }

  // Only allow requestedCourt if it is actually a configured court name and currently free
  let targetCourt: string | null = null;
  if (requestedCourtRaw && courtList.includes(requestedCourtRaw) && !occupiedCourts.has(requestedCourtRaw)) {
    targetCourt = requestedCourtRaw;
  } else {
    targetCourt = courtList.find((c) => !occupiedCourts.has(c)) ?? null;
  }

  if (!targetCourt) {
    return {
      ok: false,
      error: 'NO_COURT_AVAILABLE',
      message: 'ไม่มีคอร์ทว่างแล้ว',
    };
  }

  // Try RPC first only if manualPreviewId is not a UUID (if DB schema has already been migrated)
  const canTryRpc = !manualPreviewIdStr || !isUuidLike(manualPreviewIdStr);
  if (canTryRpc) {
    const numericPreviewId =
      manualPreviewIdStr && /^\d+$/.test(manualPreviewIdStr) ? Number(manualPreviewIdStr) : null;

    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_start_match', {
      p_court: targetCourt,
      p_player_ids: orderedUniqueIds,
      p_manual_preview_id: numericPreviewId,
      p_manual_court_name: manualCourtNameStr,
    });

    if (!rpcErr && rpcRaw) {
      const rpcRes = rpcRaw as RpcStartMatchResult;
      if (rpcRes.ok) {
        const assignedCourt = String(rpcRes.court || targetCourt);
        if (effectiveStartIso !== now.toISOString()) {
          await s
            .from('active_courts')
            .update({ start_time: effectiveStartIso })
            .eq('court', assignedCourt);
        }
        await clearCourtManualStarted(assignedCourt).catch(() => null);
        await pruneAutoSlotOverridesOnStart(s, orderedUniqueIds);
        return {
          ok: true,
          court: assignedCourt,
          matchGroup: String(rpcRes.match_group || ''),
          players: (rpcRes.players || orderedPlayers).map((p) => ({
            id: String(p.id),
            name: String(p.name),
            skill: Number(p.skill ?? 2),
            type: p.type === 'Guest' ? 'Guest' : 'Emp',
          })),
          nextWaiting: (rpcRes.next_waiting || []).map((p) => ({
            id: String(p.id),
            name: String(p.name),
          })),
        };
      }
      return {
        ok: false,
        error: rpcRes.error || 'START_MATCH_FAILED',
        message: rpcRes.message || 'ไม่สามารถจัดลงสนามได้',
      };
    }

    if (rpcErr && !isRpcSchemaMismatchError(rpcErr)) {
      throw rpcErr;
    }
  }

  // Direct transactional-guarded fallback (handles UUID manual_previews.id without requiring SQL changes)
  const [p1, p2, p3, p4] = orderedPlayers;
  const nowIso = now.toISOString();
  const matchGroup = crypto.randomUUID();

  // Step 1: Claim the court (PRIMARY KEY on court prevents concurrent double-allocation)
  const { error: courtInsertErr } = await s.from('active_courts').insert({
    court: targetCourt,
    p1_id: p1.id,
    p1_name: p1.name,
    p1_skill: p1.skill,
    p2_id: p2.id,
    p2_name: p2.name,
    p2_skill: p2.skill,
    p3_id: p3.id,
    p3_name: p3.name,
    p3_skill: p3.skill,
    p4_id: p4.id,
    p4_name: p4.name,
    p4_skill: p4.skill,
    start_time: effectiveStartIso,
  });

  if (courtInsertErr) {
    if (courtInsertErr.code === '23505') {
      return {
        ok: false,
        error: 'CONFLICT',
        message: 'คอร์ทนี้ถูกจัดลงสนามไปแล้วโดยคำสั่งอื่น โปรดลองใหม่',
      };
    }
    throw courtInsertErr;
  }

  // Step 2: Claim all 4 player slots (UNIQUE on player_id prevents concurrent double-booking)
  const { error: slotInsertErr } = await s.from('active_court_players').insert([
    { court: targetCourt, slot: 1, player_id: p1.id },
    { court: targetCourt, slot: 2, player_id: p2.id },
    { court: targetCourt, slot: 3, player_id: p3.id },
    { court: targetCourt, slot: 4, player_id: p4.id },
  ]);

  if (slotInsertErr) {
    // Rollback active_courts row cleanly
    await s.from('active_courts').delete().eq('court', targetCourt);
    if (slotInsertErr.code === '23505') {
      return {
        ok: false,
        error: 'PLAYER_ALREADY_PLAYING',
        message: 'ผู้เล่นบางคนถูกจัดลงสนามอื่นไปแล้ว โปรดรีเฟรชหน้าจอ',
      };
    }
    throw slotInsertErr;
  }

  // Step 3: Remove from player_queue + clean matching manual_previews + write Start Match logs
  const cleanupOps: Array<PromiseLike<{ error: { message: string } | null }>> = [
    s.from('player_queue').delete().in('id', orderedUniqueIds),
    s.from('manual_previews').delete().eq('court_name', targetCourt),
    s.from('manual_previews').delete().in('p1_id', orderedUniqueIds),
    s.from('manual_previews').delete().in('p2_id', orderedUniqueIds),
    s.from('manual_previews').delete().in('p3_id', orderedUniqueIds),
    s.from('manual_previews').delete().in('p4_id', orderedUniqueIds),
    s.from('match_logs').insert(
      orderedPlayers.map((p) => ({
        ts: nowIso,
        action: 'Start Match',
        court: targetCourt,
        player_id: p.id,
        player_name: p.name,
        skill: p.skill,
        match_group: matchGroup,
        duration: 0,
      }))
    ),
  ];

  if (manualPreviewIdStr) {
    cleanupOps.push(s.from('manual_previews').delete().eq('id', manualPreviewIdStr));
  }
  if (manualCourtNameStr && manualCourtNameStr !== targetCourt) {
    cleanupOps.push(s.from('manual_previews').delete().eq('court_name', manualCourtNameStr));
  }

  // Persist canonical player types in registry (best effort)
  for (const p of orderedPlayers) {
    cleanupOps.push(
      s.from('player_registry').update({ type: p.type }).eq('id', p.id)
    );
  }

  const cleanupResults = await Promise.all(cleanupOps);
  for (const res of cleanupResults) {
    if (res.error) {
      console.error('[startMatchSafely] Post-start cleanup warning:', res.error.message);
    }
  }

  // Step 4: Read next 4 non-paused waiting players as warm-up fallback
  const { data: nextRows } = await s
    .from('player_queue')
    .select('id, name, is_paused')
    .order('ts', { ascending: true })
    .order('id', { ascending: true })
    .limit(12);

  const nextWaiting = (nextRows || [])
    .filter((r) => !Boolean(r.is_paused) && !String(r.name || '').includes('(พัก)'))
    .slice(0, 4)
    .map((r) => ({ id: String(r.id), name: String(r.name) }));

  await clearCourtManualStarted(targetCourt).catch(() => null);
  await pruneAutoSlotOverridesOnStart(s, orderedUniqueIds);

  return {
    ok: true,
    court: targetCourt,
    matchGroup,
    players: orderedPlayers,
    nextWaiting,
  };
}
