import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request) {
  try {
    const unauthorized = await requireAdmin(req);
    if (unauthorized) return unauthorized;

    const body = await req.json().catch(() => ({}));
    const rawIds: unknown[] = Array.isArray(body?.ids)
      ? body.ids
      : body?.id != null
        ? [body.id]
        : [];
    const ids = Array.from(
      new Set(rawIds.map((x) => String(x || '').trim()).filter(Boolean))
    );

    if (ids.length === 0) {
      return NextResponse.json(
        { status: 'error', ok: false, message: 'กรุณาระบุรหัสผู้เล่นที่ต้องการปฏิเสธ' },
        { status: 400 }
      );
    }

    const s = requireSupabaseAdmin();
    const { error } = await s.from('pending_queue').delete().in('id', ids);
    if (error) {
      return NextResponse.json(
        { status: 'error', ok: false, error: error.message, message: error.message },
        { status: 500 }
      );
    }

    invalidateStateCache();
    return NextResponse.json({ status: 'success', ok: true, message: 'Removed' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Reject failed';
    return NextResponse.json({ status: 'error', ok: false, message }, { status: 500 });
  }
}
