import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { computeNameSimilarity, normalizePlayerName } from '@/lib/nameMatch';
import { invalidateStateCache, parsePlayerMoods } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import type { DuplicateGroup, ManagedMember, PlayerMood } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s*\(พัก\)\s*/g, '')
    .trim()
    .slice(0, maxLen);
}

function sanitizeEmoji(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim();
  return Array.from(cleaned).slice(0, 8).join('').trim();
}

function resolveType(id: string, regType?: string | null): 'Emp' | 'Guest' {
  if (regType === 'Guest') return 'Guest';
  if (regType === 'Emp') return 'Emp';
  return id.startsWith('9') && id.length >= 8 ? 'Guest' : 'Emp';
}

function buildDuplicateGroups(members: ManagedMember[]): DuplicateGroup[] {
  const n = members.length;
  if (n < 2) return [];

  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const normNames = members.map((m) => normalizePlayerName(m.name));
  const exactMatchRoots = new Set<number>();

  // 1) Fast exact normalized-name grouping O(n)
  const byExact = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const nn = normNames[i];
    if (!nn || nn === '-') continue;
    const arr = byExact.get(nn) ?? [];
    arr.push(i);
    byExact.set(nn, arr);
  }
  for (const idxs of byExact.values()) {
    if (idxs.length >= 2) {
      for (let k = 1; k < idxs.length; k++) {
        union(idxs[0], idxs[k]);
      }
      exactMatchRoots.add(find(idxs[0]));
    }
  }

  // 2) High-similarity typo/duplicate check (bounded to <= 400 unique names for speed)
  const uniqueEntries = Array.from(byExact.entries()).slice(0, 400);
  for (let i = 0; i < uniqueEntries.length; i++) {
    const [nameA, idxsA] = uniqueEntries[i];
    if (nameA.length < 2) continue;
    for (let j = i + 1; j < uniqueEntries.length; j++) {
      const [nameB, idxsB] = uniqueEntries[j];
      if (nameB.length < 2) continue;
      if (Math.abs(nameA.length - nameB.length) > 3) continue;
      const sim = computeNameSimilarity(nameA, nameB);
      if (sim >= 0.86) {
        union(idxsA[0], idxsB[0]);
      }
    }
  }

  const clusters = new Map<number, ManagedMember[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const list = clusters.get(r) ?? [];
    list.push(members[i]);
    clusters.set(r, list);
  }

  const groups: DuplicateGroup[] = [];
  for (const [root, list] of clusters.entries()) {
    if (list.length < 2) continue;
    // Recommend keeping active player or the one with highest visits / latest activity first
    const sorted = [...list].sort((a, b) => {
      const actA = a.activeStatus ? 1 : 0;
      const actB = b.activeStatus ? 1 : 0;
      if (actB !== actA) return actB - actA;
      if (b.totalVisits !== a.totalVisits) return b.totalVisits - a.totalVisits;
      return String(b.lastSeen || '').localeCompare(String(a.lastSeen || ''));
    });

    const firstNorm = normalizePlayerName(sorted[0].name);
    const allSameExact = sorted.every((m) => normalizePlayerName(m.name) === firstNorm);

    groups.push({
      key: `${firstNorm || sorted[0].id}-${root}`,
      reason: allSameExact || exactMatchRoots.has(root) ? 'exact_name' : 'similar_name',
      members: sorted,
    });
  }

  groups.sort((a, b) => {
    if (a.reason !== b.reason) return a.reason === 'exact_name' ? -1 : 1;
    return b.members.length - a.members.length;
  });

  return groups;
}

export async function GET(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const s = requireSupabaseAdmin();
    const [regRes, courtsRes, waitingRes, pendingRes, moodRes] = await Promise.all([
      s
        .from('player_registry')
        .select('id, name, latest_skill, last_seen, total_visits, type')
        .order('last_seen', { ascending: false })
        .limit(1000),
      s.from('active_courts').select('court, p1_id, p1_name, p1_skill, p2_id, p2_name, p2_skill, p3_id, p3_name, p3_skill, p4_id, p4_name, p4_skill'),
      s.from('player_queue').select('id, name, skill, type, ts'),
      s.from('pending_queue').select('id, name, skill, type, ts'),
      s.from('system_config').select('value').eq('key', 'PlayerMoods').maybeSingle(),
    ]);

    if (regRes.error) throw regRes.error;
    if (courtsRes.error) throw courtsRes.error;
    if (waitingRes.error) throw waitingRes.error;
    if (pendingRes.error) throw pendingRes.error;
    if (moodRes.error) throw moodRes.error;

    const allMoods = parsePlayerMoods(moodRes.data?.value);

    const activeStatusMap = new Map<
      string,
      { status: 'playing' | 'waiting' | 'pending'; court?: string; name?: string; skill?: number; type?: string }
    >();

    for (const c of courtsRes.data || []) {
      const slots = [
        { id: c.p1_id, name: c.p1_name, skill: c.p1_skill },
        { id: c.p2_id, name: c.p2_name, skill: c.p2_skill },
        { id: c.p3_id, name: c.p3_name, skill: c.p3_skill },
        { id: c.p4_id, name: c.p4_name, skill: c.p4_skill },
      ];
      for (const sl of slots) {
        const pid = String(sl.id ?? '').trim();
        if (pid) {
          activeStatusMap.set(pid, {
            status: 'playing',
            court: String(c.court ?? ''),
            name: String(sl.name ?? ''),
            skill: Number(sl.skill ?? 2),
          });
        }
      }
    }

    for (const w of waitingRes.data || []) {
      const pid = String(w.id ?? '').trim();
      if (pid && !activeStatusMap.has(pid)) {
        activeStatusMap.set(pid, {
          status: 'waiting',
          name: String(w.name ?? ''),
          skill: Number(w.skill ?? 2),
          type: String(w.type ?? ''),
        });
      }
    }

    for (const p of pendingRes.data || []) {
      const pid = String(p.id ?? '').trim();
      if (pid && !activeStatusMap.has(pid)) {
        activeStatusMap.set(pid, {
          status: 'pending',
          name: String(p.name ?? ''),
          skill: Number(p.skill ?? 2),
          type: String(p.type ?? ''),
        });
      }
    }

    const memberById = new Map<string, ManagedMember>();
    for (const r of regRes.data || []) {
      const id = String(r.id ?? '').trim();
      if (!id) continue;
      const live = activeStatusMap.get(id);
      const rawName = String(r.name || live?.name || id)
        .replace(/\s*\(พัก\)\s*/g, '')
        .trim();
      memberById.set(id, {
        id,
        name: rawName || id,
        skill: Number(r.latest_skill ?? live?.skill ?? 2),
        type: resolveType(id, r.type ?? live?.type),
        lastSeen: r.last_seen ? String(r.last_seen) : null,
        totalVisits: Math.max(0, Number(r.total_visits ?? 0) || 0),
        activeStatus: live?.status ?? null,
        activeCourt: live?.court,
        mood: allMoods[id] ?? null,
      });
    }

    // Include any active player missing from player_registry
    for (const [id, live] of activeStatusMap.entries()) {
      if (memberById.has(id)) continue;
      memberById.set(id, {
        id,
        name: String(live.name || id).replace(/\s*\(พัก\)\s*/g, '').trim() || id,
        skill: Number(live.skill ?? 2),
        type: resolveType(id, live.type),
        lastSeen: new Date().toISOString(),
        totalVisits: 1,
        activeStatus: live.status,
        activeCourt: live.court,
        mood: allMoods[id] ?? null,
      });
    }

    const members = Array.from(memberById.values()).sort((a, b) => {
      const actA = a.activeStatus ? 1 : 0;
      const actB = b.activeStatus ? 1 : 0;
      if (actB !== actA) return actB - actA;
      return String(b.lastSeen || '').localeCompare(String(a.lastSeen || ''));
    });

    const duplicateGroups = buildDuplicateGroups(members);

    return NextResponse.json({
      ok: true,
      total: members.length,
      members,
      duplicateGroups,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load members';
    return NextResponse.json({ ok: false, error: message, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body?.action || '').trim();
    const s = requireSupabaseAdmin();

    if (action === 'update') {
      const id = String(body?.id || '').trim();
      if (!id) {
        return NextResponse.json(
          { ok: false, message: 'กรุณาระบุรหัสสมาชิก' },
          { status: 400 }
        );
      }

      const nextName =
        typeof body?.name === 'string' ? sanitizeText(body.name, 60) : undefined;
      if (nextName !== undefined && !nextName) {
        return NextResponse.json(
          { ok: false, message: 'ชื่อสมาชิกห้ามว่าง' },
          { status: 400 }
        );
      }

      let nextSkill: number | undefined;
      if (body?.skill !== undefined && body?.skill !== null && body?.skill !== '') {
        const parsed = Number(body.skill);
        if (!Number.isFinite(parsed) || parsed < 1 || parsed > 5) {
          return NextResponse.json(
            { ok: false, message: 'ระดับฝีมือต้องอยู่ระหว่าง 1.0 ถึง 5.0' },
            { status: 400 }
          );
        }
        nextSkill = Math.round(parsed * 10) / 10;
      }

      const nextType: 'Emp' | 'Guest' | undefined =
        body?.type === 'Guest' ? 'Guest' : body?.type === 'Emp' ? 'Emp' : undefined;

      // Update player_registry (upsert if missing)
      const { data: existingReg } = await s
        .from('player_registry')
        .select('id, name, latest_skill, type, total_visits, last_seen')
        .eq('id', id)
        .maybeSingle();

      const regPayload = {
        id,
        name: nextName ?? existingReg?.name ?? id,
        latest_skill: nextSkill ?? existingReg?.latest_skill ?? 2,
        type: nextType ?? existingReg?.type ?? resolveType(id),
        total_visits: existingReg?.total_visits ?? 1,
        last_seen: existingReg?.last_seen ?? new Date().toISOString(),
      };

      const ops: Array<PromiseLike<{ error: { message: string } | null }>> = [
        s.from('player_registry').upsert(regPayload, { onConflict: 'id' }),
      ];

      const queuePatch: Record<string, unknown> = {};
      if (nextName !== undefined) queuePatch.name = nextName;
      if (nextSkill !== undefined) queuePatch.skill = nextSkill;
      if (nextType !== undefined) queuePatch.type = nextType;

      if (Object.keys(queuePatch).length > 0) {
        ops.push(s.from('player_queue').update(queuePatch).eq('id', id));
        ops.push(s.from('pending_queue').update(queuePatch).eq('id', id));
      }

      // Sync active_courts slots if player is currently on court
      if (nextName !== undefined || nextSkill !== undefined) {
        const { data: activeCourts } = await s
          .from('active_courts')
          .select('court, p1_id, p2_id, p3_id, p4_id');
        for (const c of activeCourts || []) {
          const patch: Record<string, unknown> = {};
          if (String(c.p1_id) === id) {
            if (nextName !== undefined) patch.p1_name = nextName;
            if (nextSkill !== undefined) patch.p1_skill = nextSkill;
          }
          if (String(c.p2_id) === id) {
            if (nextName !== undefined) patch.p2_name = nextName;
            if (nextSkill !== undefined) patch.p2_skill = nextSkill;
          }
          if (String(c.p3_id) === id) {
            if (nextName !== undefined) patch.p3_name = nextName;
            if (nextSkill !== undefined) patch.p3_skill = nextSkill;
          }
          if (String(c.p4_id) === id) {
            if (nextName !== undefined) patch.p4_name = nextName;
            if (nextSkill !== undefined) patch.p4_skill = nextSkill;
          }
          if (Object.keys(patch).length > 0) {
            ops.push(s.from('active_courts').update(patch).eq('court', c.court));
          }
        }
      }

      // Optional mood update or clear
      if (body?.mood !== undefined) {
        const { data: moodRow } = await s
          .from('system_config')
          .select('value')
          .eq('key', 'PlayerMoods')
          .maybeSingle();
        const moods = parsePlayerMoods(moodRow?.value);
        const moodObj = body.mood as Record<string, unknown> | null;
        const shouldClear = moodObj === null || moodObj?.clear === true;
        if (shouldClear) {
          delete moods[id];
        } else {
          const emoji = sanitizeEmoji(moodObj?.emoji);
          if (emoji) {
            const label = sanitizeText(moodObj?.label, 16);
            moods[id] = {
              emoji,
              ...(label ? { label } : {}),
              updatedAt: new Date().toISOString(),
            };
          } else {
            delete moods[id];
          }
        }
        ops.push(
          s
            .from('system_config')
            .upsert({ key: 'PlayerMoods', value: JSON.stringify(moods) }, { onConflict: 'key' })
        );
      }

      const results = await Promise.all(ops);
      const failed = results.find((r) => r.error);
      if (failed?.error) {
        return NextResponse.json(
          { ok: false, message: failed.error.message },
          { status: 500 }
        );
      }

      invalidateStateCache();
      return NextResponse.json({
        ok: true,
        message: `บันทึกข้อมูล ${regPayload.name} เรียบร้อยแล้ว`,
      });
    }

    if (action === 'delete') {
      const id = String(body?.id || '').trim();
      if (!id) {
        return NextResponse.json(
          { ok: false, message: 'กรุณาระบุรหัสสมาชิกที่ต้องการลบ' },
          { status: 400 }
        );
      }

      const { data: activeCourts, error: courtErr } = await s
        .from('active_courts')
        .select('court, p1_id, p2_id, p3_id, p4_id');
      if (courtErr) throw courtErr;

      const playingCourt = (activeCourts || []).find((c) =>
        [c.p1_id, c.p2_id, c.p3_id, c.p4_id].some((pid) => String(pid ?? '').trim() === id)
      );
      if (playingCourt) {
        return NextResponse.json(
          {
            ok: false,
            message: `สมาชิกนี้กำลังลงสนามอยู่ที่ ${playingCourt.court} กรุณาจบแมตช์ก่อนลบ`,
          },
          { status: 409 }
        );
      }

      const { data: moodRow } = await s
        .from('system_config')
        .select('value')
        .eq('key', 'PlayerMoods')
        .maybeSingle();
      const moods = parsePlayerMoods(moodRow?.value);
      const hadMood = Boolean(moods[id]);
      if (hadMood) delete moods[id];

      const ops: Array<PromiseLike<{ error: { message: string } | null }>> = [
        s.from('player_queue').delete().eq('id', id),
        s.from('pending_queue').delete().eq('id', id),
        s.from('manual_previews').delete().or(`p1_id.eq.${id},p2_id.eq.${id},p3_id.eq.${id},p4_id.eq.${id}`),
        s.from('player_registry').delete().eq('id', id),
      ];
      if (hadMood) {
        ops.push(
          s
            .from('system_config')
            .upsert({ key: 'PlayerMoods', value: JSON.stringify(moods) }, { onConflict: 'key' })
        );
      }

      const results = await Promise.all(ops);
      const failed = results.find((r) => r.error);
      if (failed?.error) {
        return NextResponse.json({ ok: false, message: failed.error.message }, { status: 500 });
      }

      invalidateStateCache();
      return NextResponse.json({ ok: true, message: 'ลบรายชื่อสมาชิกเรียบร้อยแล้ว' });
    }

    if (action === 'merge_duplicate') {
      const keepId = String(body?.keepId || '').trim();
      const removeId = String(body?.removeId || '').trim();
      if (!keepId || !removeId || keepId === removeId) {
        return NextResponse.json(
          { ok: false, message: 'กรุณาระบุรหัสสมาชิกหลักและรายการซ้ำให้ถูกต้อง' },
          { status: 400 }
        );
      }

      const [courtsRes, regRes, moodRes] = await Promise.all([
        s.from('active_courts').select('court, p1_id, p2_id, p3_id, p4_id'),
        s
          .from('player_registry')
          .select('id, name, latest_skill, type, total_visits, last_seen')
          .in('id', [keepId, removeId]),
        s.from('system_config').select('value').eq('key', 'PlayerMoods').maybeSingle(),
      ]);

      if (courtsRes.error) throw courtsRes.error;
      if (regRes.error) throw regRes.error;
      if (moodRes.error) throw moodRes.error;

      const removePlaying = (courtsRes.data || []).find((c) =>
        [c.p1_id, c.p2_id, c.p3_id, c.p4_id].some((pid) => String(pid ?? '').trim() === removeId)
      );
      if (removePlaying) {
        return NextResponse.json(
          {
            ok: false,
            message: `รายการซ้ำกำลังเล่นอยู่ใน ${removePlaying.court} กรุณาจบแมตช์ก่อนรวมรายการ`,
          },
          { status: 409 }
        );
      }

      const keepRow = (regRes.data || []).find((r) => String(r.id) === keepId);
      const removeRow = (regRes.data || []).find((r) => String(r.id) === removeId);

      const mergedVisits =
        Math.max(0, Number(keepRow?.total_visits ?? 0)) +
        Math.max(0, Number(removeRow?.total_visits ?? 0));
      const keepSeen = keepRow?.last_seen ? String(keepRow.last_seen) : '';
      const removeSeen = removeRow?.last_seen ? String(removeRow.last_seen) : '';
      const latestSeen =
        keepSeen >= removeSeen ? keepSeen || new Date().toISOString() : removeSeen;

      const keepName = String(keepRow?.name || removeRow?.name || keepId).trim();

      // Migrate match logs & mood, then clean removeId
      const moods = parsePlayerMoods(moodRes.data?.value);
      let moodChanged = false;
      if (!moods[keepId] && moods[removeId]) {
        moods[keepId] = moods[removeId];
        moodChanged = true;
      }
      if (moods[removeId]) {
        delete moods[removeId];
        moodChanged = true;
      }

      const ops: Array<PromiseLike<{ error: { message: string } | null }>> = [
        s.from('match_logs').update({ player_id: keepId, player_name: keepName }).eq('player_id', removeId),
        s.from('player_registry').upsert(
          {
            id: keepId,
            name: keepName,
            latest_skill: Number(keepRow?.latest_skill ?? removeRow?.latest_skill ?? 2),
            type: keepRow?.type ?? resolveType(keepId),
            total_visits: Math.max(1, mergedVisits),
            last_seen: latestSeen,
          },
          { onConflict: 'id' }
        ),
        s.from('player_queue').delete().eq('id', removeId),
        s.from('pending_queue').delete().eq('id', removeId),
        s
          .from('manual_previews')
          .delete()
          .or(`p1_id.eq.${removeId},p2_id.eq.${removeId},p3_id.eq.${removeId},p4_id.eq.${removeId}`),
        s.from('player_registry').delete().eq('id', removeId),
      ];

      if (moodChanged) {
        ops.push(
          s
            .from('system_config')
            .upsert({ key: 'PlayerMoods', value: JSON.stringify(moods) }, { onConflict: 'key' })
        );
      }

      const results = await Promise.all(ops);
      const failed = results.find((r) => r.error);
      if (failed?.error) {
        return NextResponse.json({ ok: false, message: failed.error.message }, { status: 500 });
      }

      invalidateStateCache();
      return NextResponse.json({
        ok: true,
        message: `รวมประวัติไปยัง ${keepName} (${keepId}) และลบรายการซ้ำแล้ว`,
      });
    }

    return NextResponse.json({ ok: false, message: 'Invalid action' }, { status: 400 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Member operation failed';
    return NextResponse.json({ ok: false, error: message, message }, { status: 500 });
  }
}
