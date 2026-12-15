import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

    const body = await req.json().catch(() => ({}));
    const courtName = String(body?.court_name || '').trim();
    const p1Id = String(body?.p1_id || '').trim();
    const p2Id = String(body?.p2_id || '').trim();
    const p3Id = String(body?.p3_id || '').trim();
    const p4Id = String(body?.p4_id || '').trim();

    if (!courtName) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาระบุชื่อคิว (court_name)' },
        { status: 400 }
      );
    }

    const playerIds = [p1Id, p2Id, p3Id, p4Id];
    if (playerIds.some((id) => !id) || new Set(playerIds).size !== 4) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาเลือกผู้เล่น 4 คนที่ไม่ซ้ำกัน' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    const { data, error } = await s
      .from('manual_previews')
      .upsert(
        {
          court_name: courtName,
          p1_id: p1Id,
          p2_id: p2Id,
          p3_id: p3Id,
          p4_id: p4Id,
          is_manual: true,
        },
        { onConflict: 'court_name' }
      )
      .select('id, court_name, p1_id, p2_id, p3_id, p4_id, is_manual, created_at')
      .single();

    if (error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: error.message, message: error.message },
        { status: 500 }
      );
    }

    invalidateStateCache();
    return NextResponse.json({ status: 'success', ok: true, data });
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
    const id = body?.id != null && body.id !== '' ? Number(body.id) : null;
    const courtName = body?.court_name != null ? String(body.court_name).trim() : '';

    if ((id === null || !Number.isFinite(id)) && !courtName) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'Missing deletion criteria (id or court_name)' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    let query = s.from('manual_previews').delete();

    if (id !== null && Number.isFinite(id)) {
      query = query.eq('id', id);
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

    invalidateStateCache();
    return NextResponse.json({ status: 'success', ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete manual queue';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
