import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { runServerAutoMatch } from '@/lib/autoMatch';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { isWithinPlayWindow } from '@/lib/time';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type RpcCheckinResult = {
  ok?: boolean;
  id?: string;
  name?: string;
  skill?: number;
  type?: 'Emp' | 'Guest';
  status?: 'waiting' | 'pending' | 'already_active';
  is_returning?: boolean;
  error?: string;
  message?: string;
};

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const id = body?.id != null ? String(body.id).trim() : '';
    const name = body?.name != null ? String(body.name).trim() : '';
    const skillNum = Number(body?.skill ?? 2);
    const isGuest = Boolean(body?.isGuest);

    const s = requireSupabaseAdmin();
    const [isAdmin, configRes] = await Promise.all([
      isAdminRequest(req),
      s
        .from('system_config')
        .select('key, value')
        .in('key', ['EnforcePlayTime', 'PlayStartTime', 'PlayEndTime', 'AutoMatch']),
    ]);

    if (configRes.error) {
      return NextResponse.json(
        { status: 'error', ok: false, message: configRes.error.message },
        { status: 500 }
      );
    }

    const configMap = new Map<string, string>();
    for (const row of configRes.data || []) {
      configMap.set(String(row.key), String(row.value ?? ''));
    }

    const enforcePlayTime = configMap.get('EnforcePlayTime') === 'true';
    const playStartTime = configMap.get('PlayStartTime') || '20:00';
    const playEndTime = configMap.get('PlayEndTime') || '22:30';
    const autoMatchEnabled = configMap.get('AutoMatch') === 'true';

    if (!isAdmin && enforcePlayTime && !isWithinPlayWindow(playStartTime, playEndTime)) {
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          error: 'OUTSIDE_PLAY_TIME',
          message: `ระบบเปิดให้ลงชื่อเข้าคิวเฉพาะช่วงเวลา ${playStartTime} - ${playEndTime} น. เท่านั้น`,
        },
        { status: 403 }
      );
    }

    const sanitizedSkill = Number.isFinite(skillNum)
      ? Math.round(Math.max(1, Math.min(5, skillNum)) * 10) / 10
      : 2.0;

    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_checkin', {
      p_id: isGuest ? '' : id,
      p_name: name,
      p_skill: sanitizedSkill,
      p_is_guest: isGuest,
      p_auto_approve: isAdmin ? Boolean(body?.autoApprove ?? true) : false,
    });

    if (rpcErr) {
      return NextResponse.json(
        { status: 'error', ok: false, error: rpcErr.message, message: rpcErr.message },
        { status: 500 }
      );
    }

    const rpcRes = (rpcRaw || {}) as RpcCheckinResult;

    if (!rpcRes.ok) {
      const conflictErrors = new Set([
        'ALREADY_PLAYING',
        'ALREADY_WAITING',
        'ALREADY_PENDING',
        'CONFLICT',
      ]);
      const statusCode = rpcRes.error && conflictErrors.has(rpcRes.error) ? 409 : 400;
      return NextResponse.json(
        {
          status: 'error',
          ok: false,
          id: rpcRes.id,
          error: rpcRes.error || 'CHECKIN_FAILED',
          message: rpcRes.message || 'ไม่สามารถลงทะเบียนเข้าคิวได้',
        },
        { status: statusCode }
      );
    }

    let effectiveQueueStatus: string | undefined = rpcRes.status;

    // When an Admin explicitly checks in a player with autoApprove (e.g. Add Member / Guest),
    // promote directly from pending_queue -> player_queue even for first-time players/guests.
    if (
      isAdmin &&
      body?.autoApprove !== false &&
      effectiveQueueStatus === 'pending' &&
      rpcRes.id
    ) {
      const { data: apRaw, error: apErr } = await s.rpc('rpc_approve_players', {
        p_ids: [String(rpcRes.id)],
      });
      if (!apErr && (apRaw as { ok?: boolean } | null)?.ok) {
        effectiveQueueStatus = 'waiting';
      } else if (apErr) {
        console.error('[/api/checkin] Admin auto-approve fallback error:', apErr.message);
      }
    }

    invalidateStateCache();

    let autoMatched = 0;
    if (effectiveQueueStatus === 'waiting' && autoMatchEnabled) {
      try {
        const autoRes = await runServerAutoMatch();
        autoMatched = autoRes.matchesStarted;
      } catch (err) {
        console.error('[/api/checkin] runServerAutoMatch error:', err);
      }
    }

    return NextResponse.json({
      status: 'success',
      ok: true,
      id: rpcRes.id,
      name: rpcRes.name,
      skill: Number(rpcRes.skill ?? sanitizedSkill),
      type: rpcRes.type ?? (isGuest ? 'Guest' : 'Emp'),
      queueStatus: effectiveQueueStatus,
      isReturning: Boolean(rpcRes.is_returning),
      message:
        effectiveQueueStatus === 'waiting'
          ? `เข้าคิวรอเรียบร้อย (${rpcRes.id})`
          : rpcRes.message || `ลงชื่อเรียบร้อย (${rpcRes.id})`,
      generatedId: isGuest ? rpcRes.id : undefined,
      autoMatched,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Check-in failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
