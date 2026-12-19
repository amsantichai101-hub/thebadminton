import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type UpsertInput = {
  court_name: string;
  p1_id: string;
  p2_id: string;
  p3_id: string;
  p4_id: string;
};

type ExistingPreviewRow = {
  id: string | number;
  court_name: string;
  p1_id: string;
  p2_id: string;
  p3_id: string;
  p4_id: string;
};

function parseUpsertItem(raw: Record<string, unknown>): UpsertInput {
  return {
    court_name: String(raw?.court_name ?? '').trim(),
    p1_id: String(raw?.p1_id ?? '').trim(),
    p2_id: String(raw?.p2_id ?? '').trim(),
    p3_id: String(raw?.p3_id ?? '').trim(),
    p4_id: String(raw?.p4_id ?? '').trim(),
  };
}

export async function GET() {
  try {
    const s = requireSupabaseAdmin();
    const { data, error } = await s
      .from('manual_previews')
      .select('id, court_name, p1_id, p2_id, p3_id, p4_id, is_manual, created_at')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true });

    if (error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: error.message, message: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ status: 'success', ok: true, data: data || [] });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch manual queue';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const isBatch = body?.action === 'batch';

    let upserts: UpsertInput[] = [];
    const deleteIdSet = new Set<string>();
    const deleteCourtSet = new Set<string>();

    if (isBatch) {
      const rawUpserts = Array.isArray(body?.upserts) ? body.upserts : [];
      upserts = rawUpserts.map((item) =>
        parseUpsertItem((item && typeof item === 'object' ? item : {}) as Record<string, unknown>)
      );

      if (Array.isArray(body?.deleteIds)) {
        for (const rawId of body.deleteIds) {
          const cleanId = rawId != null ? String(rawId).trim() : '';
          if (cleanId) deleteIdSet.add(cleanId);
        }
      }
      if (Array.isArray(body?.deleteCourtNames)) {
        for (const rawName of body.deleteCourtNames) {
          const name = String(rawName ?? '').trim();
          if (name) deleteCourtSet.add(name);
        }
      }

      if (upserts.length === 0 && deleteIdSet.size === 0 && deleteCourtSet.size === 0) {
        return NextResponse.json(
          { status: 'error', ok: false, message: 'ไม่มีรายการคิวที่ต้องการบันทึกหรือลบ' },
          { status: 400 }
        );
      }
    } else {
      upserts = [parseUpsertItem(body)];
    }

    // (a) Structural validation on every upsert BEFORE reading/mutating DB
    const upsertCourtSet = new Set<string>();
    for (const item of upserts) {
      if (!item.court_name) {
        return NextResponse.json(
          { status: 'error', ok: false, message: 'กรุณาระบุชื่อคิว (court_name)' },
          { status: 400 }
        );
      }
      if (upsertCourtSet.has(item.court_name)) {
        return NextResponse.json(
          { status: 'error', ok: false, message: `ชื่อคิว "${item.court_name}" ซ้ำกันในคำสั่งเดียว` },
          { status: 400 }
        );
      }
      upsertCourtSet.add(item.court_name);

      const playerIds = [item.p1_id, item.p2_id, item.p3_id, item.p4_id];
      if (playerIds.some((id) => !id) || new Set(playerIds).size !== 4) {
        return NextResponse.json(
          { status: 'error', ok: false, message: 'กรุณาเลือกผู้เล่น 4 คนที่ไม่ซ้ำกัน' },
          { status: 400 }
        );
      }
    }

    const s = requireSupabaseAdmin();

    // Load current live state to validate queue integrity before ANY mutation
    const [queueRes, activeRes, existingRes] = await Promise.all([
      s.from('player_queue').select('id, name, is_paused'),
      s.from('active_courts').select('court, p1_id, p2_id, p3_id, p4_id'),
      s.from('manual_previews').select('id, court_name, p1_id, p2_id, p3_id, p4_id'),
    ]);

    if (queueRes.error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: queueRes.error.message, message: queueRes.error.message },
        { status: 500 }
      );
    }
    if (activeRes.error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: activeRes.error.message, message: activeRes.error.message },
        { status: 500 }
      );
    }
    if (existingRes.error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: existingRes.error.message, message: existingRes.error.message },
        { status: 500 }
      );
    }

    const queueMap = new Map<string, { id: string; name: string; isPaused: boolean }>();
    for (const row of queueRes.data || []) {
      const id = String(row.id ?? '').trim();
      if (!id) continue;
      const name = String(row.name ?? '');
      const isPaused = Boolean(row.is_paused) || name.includes('(พัก)');
      queueMap.set(id, { id, name, isPaused });
    }

    const activeCourtByPlayer = new Map<string, string>();
    for (const row of activeRes.data || []) {
      const court = String(row.court ?? '').trim() || 'สนาม';
      for (const pid of [row.p1_id, row.p2_id, row.p3_id, row.p4_id]) {
        const cleanPid = String(pid ?? '').trim();
        if (cleanPid) activeCourtByPlayer.set(cleanPid, court);
      }
    }

    const existingRows = (existingRes.data || []) as ExistingPreviewRow[];
    const existingById = new Map<string, ExistingPreviewRow>();
    const occupiedByOtherPreview = new Map<string, string>();

    for (const row of existingRows) {
      const rowIdKey = String(row.id ?? '').trim();
      if (rowIdKey) existingById.set(rowIdKey, row);
      const isBeingDeleted = deleteIdSet.has(rowIdKey) || deleteCourtSet.has(row.court_name);
      const isBeingReplaced = upsertCourtSet.has(row.court_name);
      if (isBeingDeleted || isBeingReplaced) continue;

      for (const pid of [row.p1_id, row.p2_id, row.p3_id, row.p4_id]) {
        const cleanPid = String(pid ?? '').trim();
        if (cleanPid) occupiedByOtherPreview.set(cleanPid, row.court_name);
      }
    }

    // (b), (c), (d) Validate all players across all upserts
    const seenInBatch = new Map<string, string>();
    for (const item of upserts) {
      const ids = [item.p1_id, item.p2_id, item.p3_id, item.p4_id];
      for (const pid of ids) {
        const qPlayer = queueMap.get(pid);
        const label = qPlayer?.name ? `${qPlayer.name} (${pid})` : pid;

        // (c) Not currently in active_courts
        const activeCourt = activeCourtByPlayer.get(pid);
        if (activeCourt) {
          return NextResponse.json(
            {
              status: 'error',
              ok: false,
              error: 'PLAYER_ALREADY_PLAYING',
              message: `ผู้เล่น ${label} กำลังเล่นอยู่ใน ${activeCourt} ไม่สามารถจัดคิวล็อกได้`,
            },
            { status: 409 }
          );
        }

        // (b) Must be in player_queue and not paused
        if (!qPlayer) {
          return NextResponse.json(
            {
              status: 'error',
              ok: false,
              error: 'PLAYER_NOT_IN_QUEUE',
              message: `ผู้เล่น ${label} ไม่ได้อยู่ในคิวรอแล้ว กรุณารีเฟรชหน้าจอ`,
            },
            { status: 409 }
          );
        }

        if (qPlayer.isPaused) {
          return NextResponse.json(
            {
              status: 'error',
              ok: false,
              error: 'PLAYER_PAUSED',
              message: `ผู้เล่น ${label} กำลังพักคิวอยู่ ไม่สามารถจัดลงคิวล็อกได้`,
            },
            { status: 409 }
          );
        }

        // (d) No duplicate across manual_previews (remaining existing rows or within this batch)
        const otherCourt = occupiedByOtherPreview.get(pid);
        if (otherCourt) {
          return NextResponse.json(
            {
              status: 'error',
              ok: false,
              error: 'DUPLICATE_IN_MANUAL_QUEUE',
              message: `ผู้เล่น ${label} ถูกจัดอยู่ในคิวล็อกอื่นแล้ว (${otherCourt}) ห้ามจัดซ้ำ`,
            },
            { status: 409 }
          );
        }

        const batchCourt = seenInBatch.get(pid);
        if (batchCourt) {
          return NextResponse.json(
            {
              status: 'error',
              ok: false,
              error: 'DUPLICATE_IN_MANUAL_QUEUE',
              message: `ผู้เล่น ${label} ซ้ำกันระหว่างคิวล็อก (${batchCourt} และ ${item.court_name})`,
            },
            { status: 409 }
          );
        }

        seenInBatch.set(pid, item.court_name);
      }
    }

    // All validations passed — perform upserts FIRST so a write failure never deletes existing locked queues
    let upsertedRows: ExistingPreviewRow[] = [];
    if (upserts.length > 0) {
      const payload = upserts.map((u) => ({
        court_name: u.court_name,
        p1_id: u.p1_id,
        p2_id: u.p2_id,
        p3_id: u.p3_id,
        p4_id: u.p4_id,
        is_manual: true,
      }));

      const { data: saved, error: upsertErr } = await s
        .from('manual_previews')
        .upsert(payload, { onConflict: 'court_name' })
        .select('id, court_name, p1_id, p2_id, p3_id, p4_id, is_manual, created_at');

      if (upsertErr) {
        return NextResponse.json(
          { status: 'error', ok: false, error: upsertErr.message, message: upsertErr.message },
          { status: 500 }
        );
      }
      upsertedRows = (saved || []) as ExistingPreviewRow[];
    }

    // Only delete rows whose court_name was NOT just upserted in place
    const effectiveDeleteIds = Array.from(deleteIdSet).filter((id) => {
      const row = existingById.get(id);
      return !row || !upsertCourtSet.has(row.court_name);
    });
    const effectiveDeleteCourts = Array.from(deleteCourtSet).filter(
      (name) => !upsertCourtSet.has(name)
    );

    if (effectiveDeleteIds.length > 0) {
      const { error: delIdErr } = await s
        .from('manual_previews')
        .delete()
        .in('id', effectiveDeleteIds);
      if (delIdErr) {
        return NextResponse.json(
          { status: 'error', ok: false, error: delIdErr.message, message: delIdErr.message },
          { status: 500 }
        );
      }
    }

    if (effectiveDeleteCourts.length > 0) {
      const { error: delCourtErr } = await s
        .from('manual_previews')
        .delete()
        .in('court_name', effectiveDeleteCourts);
      if (delCourtErr) {
        return NextResponse.json(
          { status: 'error', ok: false, error: delCourtErr.message, message: delCourtErr.message },
          { status: 500 }
        );
      }
    }

    // Clear stale unlocked reshuffle slot overrides when Admin modifies locked manual queues
    await s
      .from('system_config')
      .upsert({ key: 'AutoSlotOverrides', value: '{}' }, { onConflict: 'key' });

    invalidateStateCache();

    if (isBatch) {
      return NextResponse.json({
        status: 'success',
        ok: true,
        data: upsertedRows,
        deletedCount: effectiveDeleteIds.length + effectiveDeleteCourts.length,
      });
    }

    return NextResponse.json({ status: 'success', ok: true, data: upsertedRows[0] ?? null });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to save manual queue';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const rawId = body?.id != null ? String(body.id).trim() : '';
    const courtName = body?.court_name != null ? String(body.court_name).trim() : '';

    if (!rawId && !courtName) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'Missing deletion criteria (id or court_name)' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    let query = s.from('manual_previews').delete();

    if (rawId) {
      query = query.eq('id', rawId);
    } else {
      query = query.eq('court_name', courtName);
    }

    const { error } = await query;
    if (error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: error.message, message: error.message },
        { status: 500 }
      );
    }

    await s
      .from('system_config')
      .upsert({ key: 'AutoSlotOverrides', value: '{}' }, { onConflict: 'key' });

    invalidateStateCache();
    return NextResponse.json({ status: 'success', ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete manual queue';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
