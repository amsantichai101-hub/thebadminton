import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { runServerAutoMatch } from '@/lib/autoMatch';
import { computeNameSimilarity, normalizePlayerName } from '@/lib/nameMatch';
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

type RegistryCandidate = {
  id: string;
  name: string;
  skill: number;
  type: 'Emp' | 'Guest';
  lastSeen?: string | null;
  similarity?: number;
};

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    let id = body?.id != null ? String(body.id).trim().replace(/^0+/, '') : '';
    const name = body?.name != null ? String(body.name).trim() : '';
    const skillNum = Number(body?.skill ?? 2);
    let isGuest = Boolean(body?.isGuest);
    const confirmNew = Boolean(body?.confirmNew || body?.confirmDuplicate);
    const forceNew = Boolean(body?.forceNew);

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

    const normalizedName = normalizePlayerName(name);

    // Smart resolution: check active presence & registry by name/ID before calling rpc_checkin
    const [activeCourtsRes, waitingRes, pendingRes, regRes] = await Promise.all([
      s.from('active_courts').select('court, p1_id, p1_name, p1_skill, p2_id, p2_name, p2_skill, p3_id, p3_name, p3_skill, p4_id, p4_name, p4_skill'),
      s.from('player_queue').select('id, name, skill, type'),
      s.from('pending_queue').select('id, name, skill, type'),
      s
        .from('player_registry')
        .select('id, name, latest_skill, last_seen, type')
        .order('last_seen', { ascending: false })
        .limit(500),
    ]);

    if (activeCourtsRes.error) throw activeCourtsRes.error;
    if (waitingRes.error) throw waitingRes.error;
    if (pendingRes.error) throw pendingRes.error;
    if (regRes.error) throw regRes.error;

    type ActivePresence = {
      id: string;
      name: string;
      skill: number;
      status: 'playing' | 'waiting' | 'pending';
      court?: string;
    };

    const activePlayers: ActivePresence[] = [];
    for (const c of activeCourtsRes.data || []) {
      const slots = [
        { id: c.p1_id, name: c.p1_name, skill: c.p1_skill },
        { id: c.p2_id, name: c.p2_name, skill: c.p2_skill },
        { id: c.p3_id, name: c.p3_name, skill: c.p3_skill },
        { id: c.p4_id, name: c.p4_name, skill: c.p4_skill },
      ];
      for (const sl of slots) {
        if (sl.id) {
          activePlayers.push({
            id: String(sl.id).trim(),
            name: String(sl.name || sl.id),
            skill: Number(sl.skill ?? 2),
            status: 'playing',
            court: String(c.court || ''),
          });
        }
      }
    }
    for (const w of waitingRes.data || []) {
      if (w.id) {
        activePlayers.push({
          id: String(w.id).trim(),
          name: String(w.name || w.id).replace(/\s*\(พัก\)\s*/g, '').trim(),
          skill: Number(w.skill ?? 2),
          status: 'waiting',
        });
      }
    }
    for (const pd of pendingRes.data || []) {
      if (pd.id) {
        activePlayers.push({
          id: String(pd.id).trim(),
          name: String(pd.name || pd.id),
          skill: Number(pd.skill ?? 2),
          status: 'pending',
        });
      }
    }

    // 1) If already active by exact ID -> return structured sync payload
    if (id) {
      const activeById = activePlayers.find((p) => p.id === id);
      if (activeById) {
        const errCode =
          activeById.status === 'playing'
            ? 'ALREADY_PLAYING'
            : activeById.status === 'waiting'
              ? 'ALREADY_WAITING'
              : 'ALREADY_PENDING';
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            alreadyActive: true,
            id: activeById.id,
            name: activeById.name,
            skill: activeById.skill,
            activeStatus: activeById.status,
            court: activeById.court,
            error: errCode,
            message:
              activeById.status === 'playing'
                ? `${activeById.name} กำลังลงสนามอยู่ที่คอร์ท ${activeById.court}`
                : activeById.status === 'waiting'
                  ? `${activeById.name} อยู่ในคิวรอวันนี้แล้ว`
                  : `${activeById.name} รอแอดมินอนุมัติอยู่แล้ว`,
          },
          { status: 409 }
        );
      }
    }

    // 2) If checking in by name (no ID selected yet and not forceNew), resolve against active queue & registry
    const registryRows = regRes.data || [];
    if (!id && normalizedName && !forceNew) {
      const activeByName = activePlayers.find(
        (p) => normalizePlayerName(p.name) === normalizedName
      );
      if (activeByName && !confirmNew) {
        const errCode =
          activeByName.status === 'playing'
            ? 'ALREADY_PLAYING'
            : activeByName.status === 'waiting'
              ? 'ALREADY_WAITING'
              : 'ALREADY_PENDING';
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            alreadyActive: true,
            id: activeByName.id,
            name: activeByName.name,
            skill: activeByName.skill,
            activeStatus: activeByName.status,
            court: activeByName.court,
            error: errCode,
            message:
              activeByName.status === 'playing'
                ? `ชื่อ "${activeByName.name}" กำลังลงสนามอยู่ที่คอร์ท ${activeByName.court} แล้ว`
                : activeByName.status === 'waiting'
                  ? `ชื่อ "${activeByName.name}" อยู่ในคิวรอวันนี้แล้ว`
                  : `ชื่อ "${activeByName.name}" รอแอดมินอนุมัติอยู่แล้ว`,
          },
          { status: 409 }
        );
      }

      const exactRegMatches: RegistryCandidate[] = registryRows
        .filter((r) => normalizePlayerName(r.name) === normalizedName)
        .map((r) => ({
          id: String(r.id).trim(),
          name: String(r.name || r.id),
          skill: Number(r.latest_skill ?? 2),
          type: r.type === 'Guest' ? 'Guest' : 'Emp',
          lastSeen: r.last_seen,
          similarity: 1,
        }));

      if (exactRegMatches.length === 1 && !confirmNew) {
        // Auto-check-in using the single exact existing profile!
        id = exactRegMatches[0].id;
        isGuest = false;
      } else if (exactRegMatches.length > 1 && !confirmNew) {
        return NextResponse.json(
          {
            status: 'error',
            ok: false,
            error: 'DUPLICATE_NAME_CHOICE',
            message: `พบชื่อ "${name}" มากกว่า 1 คนในระบบ กรุณาเลือกโปรไฟล์ของคุณ หรือยืนยันลงทะเบียนเป็นคนใหม่`,
            candidates: exactRegMatches.slice(0, 6),
          },
          { status: 409 }
        );
      } else if (exactRegMatches.length === 0 && !confirmNew && !isAdmin) {
        // Check for similar names so typos don't silently create duplicate players
        const similarMatches: RegistryCandidate[] = registryRows
          .map((r) => ({
            id: String(r.id).trim(),
            name: String(r.name || r.id),
            skill: Number(r.latest_skill ?? 2),
            type: (r.type === 'Guest' ? 'Guest' : 'Emp') as 'Emp' | 'Guest',
            lastSeen: r.last_seen,
            similarity: computeNameSimilarity(name, String(r.name || '')),
          }))
          .filter((c) => (c.similarity ?? 0) >= 0.68)
          .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
          .slice(0, 5);

        if (similarMatches.length > 0) {
          return NextResponse.json(
            {
              status: 'error',
              ok: false,
              error: 'SIMILAR_NAME_WARNING',
              message: `พบชื่อใกล้เคียงในระบบ (${similarMatches.map((c) => c.name).slice(0, 3).join(', ')}) กรุณาเลือกชื่อเดิมหรือยืนยันว่าเป็นชื่อใหม่`,
              candidates: similarMatches,
            },
            { status: 409 }
          );
        }
      }
    }

    // 3) If creating a brand-new player with an Employee ID whose display name duplicates another person
    if (!confirmNew && !isAdmin && normalizedName) {
      const hasExistingId = Boolean(id && registryRows.some((r) => String(r.id).trim() === id));
      if (!hasExistingId) {
        const dupNameRows: RegistryCandidate[] = registryRows
          .filter((r) => normalizePlayerName(r.name) === normalizedName && String(r.id).trim() !== id)
          .map((r) => ({
            id: String(r.id).trim(),
            name: String(r.name || r.id),
            skill: Number(r.latest_skill ?? 2),
            type: r.type === 'Guest' ? 'Guest' : 'Emp',
            lastSeen: r.last_seen,
            similarity: 1,
          }));
        if (dupNameRows.length > 0) {
          return NextResponse.json(
            {
              status: 'error',
              ok: false,
              error: 'DUPLICATE_NAME_WARNING',
              message: `ชื่อ "${name}" ซ้ำกับผู้เล่นที่มีอยู่ในระบบ กรุณาเลือกโปรไฟล์เดิมหรือยืนยันลงทะเบียนเป็นคนใหม่`,
              candidates: dupNameRows.slice(0, 5),
            },
            { status: 409 }
          );
        }
      }
    }

    // If still no ID -> treat as new Guest seamlessly (auto-generates Guest ID)
    if (!id) {
      isGuest = true;
    }

    const sanitizedSkill = Number.isFinite(skillNum)
      ? Math.round(Math.max(1, Math.min(5, skillNum)) * 10) / 10
      : 2.0;

    const isAdminDirectAdd = isAdmin && Boolean(body?.adminDirectAdd);

    const { data: rpcRaw, error: rpcErr } = await s.rpc('rpc_checkin', {
      p_id: isGuest ? '' : id,
      p_name: name,
      p_skill: sanitizedSkill,
      p_is_guest: isGuest,
      // AutoApprove only activates when Admin explicitly enables system_config.AutoApprove
      // (or when Admin directly adds a phone-less member via AdminAddMemberModal)
      p_auto_approve: isAdminDirectAdd,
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
          alreadyActive: Boolean(rpcRes.error && conflictErrors.has(rpcRes.error)),
          id: rpcRes.id,
          name: rpcRes.name || name,
          error: rpcRes.error || 'CHECKIN_FAILED',
          message: rpcRes.message || 'ไม่สามารถลงทะเบียนเข้าคิวได้',
        },
        { status: statusCode }
      );
    }

    let effectiveQueueStatus: string | undefined = rpcRes.status;

    // When an Admin explicitly adds a member via AdminAddMemberModal,
    // promote directly from pending_queue -> player_queue even for first-time players/guests.
    if (
      isAdminDirectAdd &&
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

    // If Admin explicitly overrode a returning player's skill while adding them manually, persist it
    let finalSkill = Number(rpcRes.skill ?? sanitizedSkill);
    if (isAdmin && body?.overrideSkill === true && rpcRes.id) {
      finalSkill = sanitizedSkill;
      await Promise.all([
        s.from('player_queue').update({ skill: sanitizedSkill }).eq('id', String(rpcRes.id)),
        s.from('player_registry').update({ latest_skill: sanitizedSkill }).eq('id', String(rpcRes.id)),
      ]);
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
      skill: finalSkill,
      type: rpcRes.type ?? (isGuest ? 'Guest' : 'Emp'),
      queueStatus: effectiveQueueStatus,
      isReturning: Boolean(rpcRes.is_returning),
      message:
        effectiveQueueStatus === 'waiting'
          ? `เข้าคิวรอเรียบร้อย (${rpcRes.name || rpcRes.id})`
          : rpcRes.message || `ลงชื่อเรียบร้อย (${rpcRes.name || rpcRes.id})`,
      generatedId: isGuest ? rpcRes.id : undefined,
      autoMatched,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Check-in failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
