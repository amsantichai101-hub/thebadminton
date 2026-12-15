import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';
import { isSupabaseAdminConfigured } from '@/lib/supabaseClient';
import { getCachedPublicState } from '@/lib/stateCache';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  try {
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json(
        {
          error: 'SUPABASE_NOT_CONFIGURED',
          message: 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase (ตรวจสอบ .env)',
        },
        { status: 503 }
      );
    }

    const [publicState, isAdmin] = await Promise.all([
      getCachedPublicState(),
      isAdminRequest(req),
    ]);

    return NextResponse.json({
      ...publicState,
      isAdmin,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch state';
    console.error('[/api/state] Error:', message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
