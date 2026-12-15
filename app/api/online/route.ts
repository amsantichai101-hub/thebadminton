import { NextResponse } from 'next/server';
import { isSupabaseAdminConfigured, supabaseAdmin } from '@/lib/supabaseClient';

export const revalidate = 10;

export async function GET() {
  try {
    if (!isSupabaseAdminConfigured() || !supabaseAdmin) {
      return NextResponse.json({ online: 1 });
    }

    const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const { count, error } = await supabaseAdmin
      .from('player_registry')
      .select('*', { count: 'exact', head: true })
      .gte('last_seen', fiveMinsAgo);

    if (error) {
      return NextResponse.json({ online: 1 });
    }

    return NextResponse.json({ online: Math.max(1, count || 1) });
  } catch {
    return NextResponse.json({ online: 1 });
  }
}

export async function POST(req: Request) {
  try {
    if (!isSupabaseAdminConfigured() || !supabaseAdmin) {
      return NextResponse.json({ success: false });
    }

    const body = await req.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from('player_registry')
      .update({ last_seen: new Date().toISOString() })
      .eq('id', id);

    return NextResponse.json({ success: !error });
  } catch {
    return NextResponse.json({ success: false });
  }
}
