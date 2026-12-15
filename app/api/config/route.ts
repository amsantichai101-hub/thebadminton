import { NextResponse } from 'next/server';
import {
  clearAdminCookie,
  requireAdmin,
  setAdminCookie,
  verifyAdminPin,
} from '@/lib/adminAuth';
import { runServerAutoMatch } from '@/lib/autoMatch';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import { isValidHHMM } from '@/lib/time';
import { VALID_MATCH_MODES } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ALLOWED_CONFIG_KEYS = new Set<string>([
  'Courts',
  'Announcement',
  'AutoMatch',
  'GlobalShowPreview',
  'EnableNotify',
  'PlayStartTime',
  'PlayEndTime',
  'MatchMode',
  'AutoApprove',
  'EnforcePlayTime',
]);

const BOOLEAN_KEYS = new Set<string>([
  'AutoMatch',
  'GlobalShowPreview',
  'EnableNotify',
  'AutoApprove',
  'EnforcePlayTime',
]);

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    if (action === 'auth') {
      const check = verifyAdminPin(body?.pin);
      if (!check.configured) {
        return NextResponse.json(
          { ok: false, error: 'ADMIN_PIN_NOT_CONFIGURED', message: check.error },
          { status: 503 }
        );
      }
      if (!check.ok) {
        return NextResponse.json(
          { ok: false, error: 'INVALID_PIN', message: check.error },
          { status: 401 }
        );
      }
      const res = NextResponse.json({ ok: true });
      return setAdminCookie(res);
    }

    if (action === 'logout') {
      const res = NextResponse.json({ ok: true });
      return clearAdminCookie(res);
    }

    if (action === 'set') {
      const unauthorized = await requireAdmin(req);
      if (unauthorized) return unauthorized;

      const key = String(body?.key || '').trim();
      if (!ALLOWED_CONFIG_KEYS.has(key)) {
        return NextResponse.json(
          { ok: false, error: 'INVALID_CONFIG_KEY', message: `ไม่อนุญาตให้แก้ไขค่า ${key}` },
          { status: 400 }
        );
      }

      let normalizedValue = String(body?.value ?? '').trim();

      if (BOOLEAN_KEYS.has(key)) {
        if (normalizedValue !== 'true' && normalizedValue !== 'false') {
          return NextResponse.json(
            { ok: false, error: 'INVALID_BOOLEAN', message: `${key} ต้องเป็น true หรือ false` },
            { status: 400 }
          );
        }
      } else if (key === 'MatchMode') {
        normalizedValue = normalizedValue.toLowerCase();
        if (!(VALID_MATCH_MODES as readonly string[]).includes(normalizedValue)) {
          return NextResponse.json(
            { ok: false, error: 'INVALID_MATCH_MODE', message: `โหมดจัดคิวไม่ถูกต้อง: ${normalizedValue}` },
            { status: 400 }
          );
        }
      } else if (key === 'PlayStartTime' || key === 'PlayEndTime') {
        if (!isValidHHMM(normalizedValue)) {
          return NextResponse.json(
            { ok: false, error: 'INVALID_TIME', message: `${key} ต้องอยู่ในรูปแบบ HH:MM` },
            { status: 400 }
          );
        }
      } else if (key === 'Courts') {
        const cleanedCourts = normalizedValue
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
        if (cleanedCourts.length === 0) {
          return NextResponse.json(
            { ok: false, error: 'INVALID_COURTS', message: 'กรุณาระบุชื่อคอร์ทอย่างน้อย 1 คอร์ท' },
            { status: 400 }
          );
        }
        normalizedValue = Array.from(new Set(cleanedCourts)).join(', ');
      }

      const s = requireSupabaseAdmin();
      const { error } = await s
        .from('system_config')
        .upsert({ key, value: normalizedValue }, { onConflict: 'key' });

      if (error) {
        return NextResponse.json(
          { ok: false, error: error.message, message: 'บันทึกการตั้งค่าไม่สำเร็จ' },
          { status: 500 }
        );
      }

      invalidateStateCache();

      let autoMatched = 0;
      if (key === 'AutoMatch' && normalizedValue === 'true') {
        try {
          const result = await runServerAutoMatch();
          autoMatched = result.matchesStarted;
        } catch (err) {
          console.error('[/api/config] runServerAutoMatch error:', err);
        }
      }

      return NextResponse.json({
        ok: true,
        key,
        value: normalizedValue,
        autoMatched,
      });
    }

    return NextResponse.json(
      { ok: false, error: 'INVALID_ACTION', message: 'Invalid action' },
      { status: 400 }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    return NextResponse.json({ ok: false, error: message, message }, { status: 500 });
  }
}
