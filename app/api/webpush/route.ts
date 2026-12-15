export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { broadcastPush, makeDeviceKey, sendPushToUsers } from '@/lib/webpush';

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

      const userIds: string[] = Array.isArray(body?.userIds)
        ? body.userIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
        : body?.userId
          ? [String(body.userId).trim()]
          : [];

      if (userIds.length === 0) {
        return NextResponse.json({ error: 'Missing userId' }, { status: 400 });
      }

      const title = String(body?.title || 'Badminton Queue').trim();
      const message = String(body?.message || '').trim();
      const url = typeof body?.url === 'string' && body.url.trim() ? body.url.trim() : '/?tab=home';
      const vibrate = Array.isArray(body?.vibrate) ? body.vibrate : undefined;

      const summary = await sendPushToUsers(userIds, () => ({
        title,
        body: message,
        url,
        vibrate,
      }));

      if (summary.skippedReason === 'disabled') {
        return NextResponse.json({
          success: true,
          ok: true,
          message: 'Notifications are globally disabled.',
          ...summary,
        });
      }

      if (summary.skippedReason === 'vapid_not_configured') {
        return NextResponse.json(
          { error: 'ยังไม่ได้ตั้งค่า VAPID keys สำหรับ Web Push บนเซิร์ฟเวอร์' },
          { status: 503 }
        );
      }

      if (summary.total === 0) {
        return NextResponse.json({ error: 'User not subscribed', ...summary }, { status: 404 });
      }

      return NextResponse.json({
        success: true,
        ok: true,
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
