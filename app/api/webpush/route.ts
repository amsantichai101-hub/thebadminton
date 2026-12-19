export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { broadcastPush, makeDeviceKey, sendPushToUsers } from '@/lib/webpush';

export async function GET(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const s = requireSupabaseAdmin();
    const [subsRes, regRes] = await Promise.all([
      s.from('push_subscriptions').select('user_id, player_id'),
      s.from('player_registry').select('id, name, latest_skill').limit(1000),
    ]);

    if (subsRes.error) {
      return NextResponse.json({ ok: false, error: subsRes.error.message }, { status: 500 });
    }

    const subscribedCounts: Record<string, number> = {};
    for (const row of subsRes.data || []) {
      const rawPid = typeof row.player_id === 'string' && row.player_id.trim()
        ? row.player_id.trim()
        : String(row.user_id || '').split('::')[0].trim();
      if (!rawPid) continue;
      subscribedCounts[rawPid] = (subscribedCounts[rawPid] ?? 0) + 1;
    }

    const regMap = new Map<string, { name: string; skill: number }>();
    for (const r of regRes.data || []) {
      const id = String(r.id ?? '').trim();
      if (!id) continue;
      regMap.set(id, {
        name: String(r.name || id).trim(),
        skill: Number(r.latest_skill ?? 2),
      });
    }

    const subscribers = Object.entries(subscribedCounts).map(([id, devices]) => {
      const reg = regMap.get(id);
      return {
        id,
        name: reg?.name || id,
        skill: reg?.skill ?? 2,
        devices,
      };
    });

    return NextResponse.json({
      ok: true,
      subscribedCounts,
      subscribers,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load push subscribers';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    // 1) Subscribe (public: players register their own browser push subscription)
    if (action === 'subscribe') {
      const userId = String(body?.userId || '').trim();
      const subscription = body?.subscription;

      if (!userId || !subscription?.endpoint || typeof subscription.endpoint !== 'string') {
        return NextResponse.json(
          { error: 'Missing userId or subscription.endpoint' },
          { status: 400 }
        );
      }

      const deviceKey = makeDeviceKey(subscription.endpoint);
      const userIdDevice = `${userId}::${deviceKey}`;
      const s = requireSupabaseAdmin();

      const { error } = await s
        .from('push_subscriptions')
        .upsert(
          {
            user_id: userIdDevice,
            player_id: userId,
            subscription,
          },
          { onConflict: 'user_id' }
        );

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      return NextResponse.json({ success: true, ok: true, user_id: userIdDevice });
    }

    // 2) Send to individual user(s) (Admin only)
    if (action === 'send') {
      const unauthorized = await requireAdmin(req);
      if (unauthorized) return unauthorized;

      const userIds: string[] = Array.from(
        new Set(
          Array.isArray(body?.userIds)
            ? body.userIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
            : body?.userId
              ? [String(body.userId).trim()]
              : []
        )
      );

      if (userIds.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'กรุณาเลือกผู้รับแจ้งเตือนอย่างน้อย 1 คน' },
          { status: 400 }
        );
      }

      const title = String(body?.title || 'ประกาศจากแอดมินก๊วนแบด').trim();
      const message = String(body?.message || '').trim();
      if (!message) {
        return NextResponse.json(
          { ok: false, error: 'กรุณาระบุข้อความที่ต้องการส่ง' },
          { status: 400 }
        );
      }
      const url = typeof body?.url === 'string' && body.url.trim() ? body.url.trim() : '/?tab=home';
      const vibrate = Array.isArray(body?.vibrate) ? body.vibrate : [300, 120, 300];
      const tag = `admin-direct-${Date.now()}`;

      // Check which selected userIds actually have push subscriptions so Admin gets accurate feedback
      const s = requireSupabaseAdmin();
      const [subByPlayerRes, subByLegacyRes] = await Promise.all([
        s.from('push_subscriptions').select('player_id, user_id').in('player_id', userIds),
        s.from('push_subscriptions').select('user_id').in('user_id', userIds),
      ]);
      const subscribedSet = new Set<string>();
      for (const r of subByPlayerRes.data || []) {
        const pid = String(r.player_id || '').trim() || String(r.user_id || '').split('::')[0].trim();
        if (pid) subscribedSet.add(pid);
      }
      for (const r of subByLegacyRes.data || []) {
        const pid = String(r.user_id || '').split('::')[0].trim();
        if (pid) subscribedSet.add(pid);
      }
      const unsubscribedIds = userIds.filter((id) => !subscribedSet.has(id));

      const summary = await sendPushToUsers(userIds, () => ({
        title,
        body: message,
        url,
        vibrate,
        tag,
      }));

      if (summary.skippedReason === 'disabled') {
        return NextResponse.json({
          success: true,
          ok: true,
          message: 'ระบบแจ้งเตือนกลาง (EnableNotify) ถูกปิดอยู่ กรุณาเปิดก่อนส่ง',
          targetedPlayers: userIds.length,
          subscribedPlayers: subscribedSet.size,
          unsubscribedIds,
          ...summary,
        });
      }

      if (summary.skippedReason === 'vapid_not_configured') {
        return NextResponse.json(
          { ok: false, error: 'ยังไม่ได้ตั้งค่า VAPID keys สำหรับ Web Push บนเซิร์ฟเวอร์' },
          { status: 503 }
        );
      }

      if (summary.total === 0) {
        return NextResponse.json(
          {
            ok: false,
            error: 'ผู้เล่นที่เลือกยังไม่ได้เปิดรับการแจ้งเตือน (Push) บนอุปกรณ์',
            targetedPlayers: userIds.length,
            subscribedPlayers: 0,
            unsubscribedIds,
            ...summary,
          },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        ok: true,
        targetedPlayers: userIds.length,
        subscribedPlayers: subscribedSet.size,
        unsubscribedIds,
        total: summary.total,
        successCount: summary.sent,
        failCount: summary.failed,
        deletedCount: summary.deleted,
        timedOut: summary.timedOut,
      });
    }

    // 3) Broadcast to active subscribers (Admin only)
    if (action === 'broadcast') {
      const unauthorized = await requireAdmin(req);
      if (unauthorized) return unauthorized;

      const title = String(body?.title || '').trim();
      const message = String(body?.message || '').trim();
      const date = typeof body?.date === 'string' ? body.date.trim() : '';
      const url = typeof body?.url === 'string' && body.url.trim() ? body.url.trim() : '/?tab=home';

      if (!title || !message) {
        return NextResponse.json(
          { error: 'กรุณาระบุหัวข้อ (title) และข้อความ (message)' },
          { status: 400 }
        );
      }

      const summary = await broadcastPush({
        title,
        message,
        date: date || undefined,
        url,
      });

      if (summary.skippedReason === 'disabled') {
        return NextResponse.json({
          success: true,
          ok: true,
          count: 0,
          total: 0,
          message: 'Notifications are globally disabled.',
        });
      }

      if (summary.skippedReason === 'vapid_not_configured') {
        return NextResponse.json(
          { error: 'ยังไม่ได้ตั้งค่า VAPID keys สำหรับ Web Push บนเซิร์ฟเวอร์' },
          { status: 503 }
        );
      }

      if (summary.total === 0) {
        return NextResponse.json(
          {
            error: 'ไม่พบผู้ใช้งานที่ลงทะเบียนรับแจ้งเตือนในช่วงเวลานี้',
            total: 0,
            count: 0,
          },
          { status: 404 }
        );
      }

      return NextResponse.json({
        success: true,
        ok: true,
        total: summary.total,
        count: summary.sent,
        successCount: summary.sent,
        failCount: summary.failed,
        deletedCount: summary.deleted,
        timedOut: summary.timedOut,
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'WebPush request failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
