import crypto from 'crypto';
import { NextResponse } from 'next/server';
import {
  clearAdminCookie,
  requireAdmin,
  setAdminCookie,
  verifyAdminPin,
} from '@/lib/adminAuth';
import { runServerAutoMatch } from '@/lib/autoMatch';
import {
  parseManualStartedCourts,
  parseScheduledCourts,
  runSessionAutomationTick,
} from '@/lib/sessionScheduler';
import { invalidateStateCache } from '@/lib/stateCache';
import { requireSupabaseAdmin } from '@/lib/supabaseClient';
import {
  getSessionWindowBounds,
  isValidHHMM,
  resolveScheduledActivateIso,
} from '@/lib/time';
import {
  normalizeMatchMode,
  parseMatchRules,
  VALID_MATCH_MODES,
  type ScheduledCourt,
} from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ALLOWED_CONFIG_KEYS = new Set<string>([
  'Courts',
  'Announcement',
  'ShowAnnouncement',
  'AutoMatch',
  'GlobalShowPreview',
  'EnableNotify',
  'PlayStartTime',
  'PlayEndTime',
  'MatchMode',
  'MatchRules',
  'AutoApprove',
  'EnforcePlayTime',
  'AutoSessionSchedule',
  'AllowPlayerFinish',
  'RequirePwaInstall',
  'CheckoutReminderEnabled',
]);

const BOOLEAN_KEYS = new Set<string>([
  'ShowAnnouncement',
  'AutoMatch',
  'GlobalShowPreview',
  'EnableNotify',
  'AutoApprove',
  'EnforcePlayTime',
  'AutoSessionSchedule',
  'AllowPlayerFinish',
  'RequirePwaInstall',
  'CheckoutReminderEnabled',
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

    if (action === 'send_checkout_reminder') {
      const unauthorized = await requireAdmin(req);
      if (unauthorized) return unauthorized;

      const tick = await runSessionAutomationTick({ bypassThrottle: true, forceReminder: true });
      invalidateStateCache();

      return NextResponse.json({
        ok: true,
        sent: tick.reminderSent,
        summary: tick.reminderSummary ?? { total: 0, sent: 0, failed: 0, deleted: 0 },
        message: tick.reminderSent
          ? `ส่งแจ้งเตือนอย่าลืมออกคิวแล้ว (${tick.reminderSummary?.sent ?? 0} อุปกรณ์)`
          : 'ไม่มีผู้เล่นรอคิว หรือการแจ้งเตือนถูกปิดอยู่',
      });
    }

    if (action === 'schedule_court') {
      const unauthorized = await requireAdmin(req);
      if (unauthorized) return unauthorized;

      const courtName = String(body?.courtName || '').trim();
      const activateAt = String(body?.activateAt || '').trim();
      if (!courtName) {
        return NextResponse.json(
          { ok: false, error: 'INVALID_COURT_NAME', message: 'กรุณาระบุชื่อสนามที่ต้องการตั้งเวลาเพิ่ม' },
          { status: 400 }
        );
      }

      const resolved = resolveScheduledActivateIso(activateAt);
      if (!resolved.valid) {
        return NextResponse.json(
          { ok: false, error: 'INVALID_TIME', message: 'เวลาต้องอยู่ในรูปแบบ HH:MM' },
          { status: 400 }
        );
      }
      if (resolved.isPast) {
        return NextResponse.json(
          {
            ok: false,
            error: 'TIME_IN_PAST',
            message: `เวลา ${activateAt} น. ผ่านไปแล้ว กรุณาเลือกเวลาในอนาคตหรือกดเพิ่มสนามทันที`,
          },
          { status: 400 }
        );
      }

      const s = requireSupabaseAdmin();
      const { data: rows, error: readErr } = await s
        .from('system_config')
        .select('key, value')
        .in('key', ['Courts', 'ScheduledCourts']);
      if (readErr) throw readErr;

      const map = new Map<string, string>();
      for (const r of rows || []) map.set(String(r.key), String(r.value ?? ''));

      const existingCourts = (map.get('Courts') || '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      if (existingCourts.some((c) => c.toLowerCase() === courtName.toLowerCase())) {
        return NextResponse.json(
          { ok: false, error: 'COURT_EXISTS', message: `สนาม "${courtName}" เปิดใช้งานอยู่แล้ว` },
          { status: 409 }
        );
      }

      const scheduled = parseScheduledCourts(map.get('ScheduledCourts'));
      if (scheduled.some((sc) => sc.courtName.toLowerCase() === courtName.toLowerCase())) {
        return NextResponse.json(
          { ok: false, error: 'COURT_ALREADY_SCHEDULED', message: `สนาม "${courtName}" ตั้งเวลาเพิ่มไว้แล้ว` },
          { status: 409 }
        );
      }

      const nextEntry: ScheduledCourt = {
        id: crypto.randomUUID(),
        courtName,
        activateAt: resolved.activateAt,
        activateIso: resolved.activateIso,
        createdAt: new Date().toISOString(),
      };
      const nextList = [...scheduled, nextEntry].sort((a, b) =>
        a.activateIso.localeCompare(b.activateIso)
      );

      const { error: saveErr } = await s
        .from('system_config')
        .upsert({ key: 'ScheduledCourts', value: JSON.stringify(nextList) }, { onConflict: 'key' });
      if (saveErr) throw saveErr;

      invalidateStateCache();
      return NextResponse.json({
        ok: true,
        scheduledCourt: nextEntry,
        scheduledCourts: nextList,
        message: `ตั้งเวลาเพิ่ม ${courtName} เวลา ${resolved.activateAt} น. เรียบร้อย`,
      });
    }

    if (action === 'remove_scheduled_court') {
      const unauthorized = await requireAdmin(req);
      if (unauthorized) return unauthorized;

      const targetId = String(body?.id || '').trim();
      if (!targetId) {
        return NextResponse.json(
          { ok: false, error: 'MISSING_ID', message: 'กรุณาระบุรายการที่ต้องการยกเลิก' },
          { status: 400 }
        );
      }

      const s = requireSupabaseAdmin();
      const { data: row } = await s
        .from('system_config')
        .select('value')
        .eq('key', 'ScheduledCourts')
        .maybeSingle();

      const scheduled = parseScheduledCourts(row?.value);
      const nextList = scheduled.filter((sc) => sc.id !== targetId);

      const { error: saveErr } = await s
        .from('system_config')
        .upsert({ key: 'ScheduledCourts', value: JSON.stringify(nextList) }, { onConflict: 'key' });
      if (saveErr) throw saveErr;

      invalidateStateCache();
      return NextResponse.json({
        ok: true,
        scheduledCourts: nextList,
        message: 'ยกเลิกการตั้งเวลาเพิ่มสนามแล้ว',
      });
    }

    if (action === 'activate_scheduled_court') {
      const unauthorized = await requireAdmin(req);
      if (unauthorized) return unauthorized;

      const targetId = String(body?.id || '').trim();
      if (!targetId) {
        return NextResponse.json(
          { ok: false, error: 'MISSING_ID', message: 'กรุณาระบุรายการสนาม' },
          { status: 400 }
        );
      }

      const s = requireSupabaseAdmin();
      const { data: rows, error: readErr } = await s
        .from('system_config')
        .select('key, value')
        .in('key', ['Courts', 'ScheduledCourts', 'AutoMatch']);
      if (readErr) throw readErr;

      const map = new Map<string, string>();
      for (const r of rows || []) map.set(String(r.key), String(r.value ?? ''));

      const scheduled = parseScheduledCourts(map.get('ScheduledCourts'));
      const target = scheduled.find((sc) => sc.id === targetId);
      if (!target) {
        return NextResponse.json(
          { ok: false, error: 'NOT_FOUND', message: 'ไม่พบรายการตั้งเวลาสนามนี้แล้ว' },
          { status: 404 }
        );
      }

      const existingCourts = (map.get('Courts') || 'Court 1, Court 2')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      if (!existingCourts.some((c) => c.toLowerCase() === target.courtName.toLowerCase())) {
        existingCourts.push(target.courtName);
      }
      const remaining = scheduled.filter((sc) => sc.id !== targetId);

      const { error: saveErr } = await s
        .from('system_config')
        .upsert(
          [
            { key: 'Courts', value: existingCourts.join(', ') },
            { key: 'ScheduledCourts', value: JSON.stringify(remaining) },
          ],
          { onConflict: 'key' }
        );
      if (saveErr) throw saveErr;

      invalidateStateCache();

      let autoMatched = 0;
      if (map.get('AutoMatch') === 'true') {
        try {
          const result = await runServerAutoMatch();
          autoMatched = result.matchesStarted;
        } catch (err) {
          console.error('[/api/config] AutoMatch after activate_scheduled_court failed:', err);
        }
      }

      return NextResponse.json({
        ok: true,
        courtName: target.courtName,
        autoMatched,
        message: `เปิดใช้งาน ${target.courtName} ทันทีเรียบร้อย`,
      });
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
        const lower = normalizedValue.toLowerCase();
        if (!(VALID_MATCH_MODES as readonly string[]).includes(lower)) {
          return NextResponse.json(
            { ok: false, error: 'INVALID_MATCH_MODE', message: `โหมดจัดคิวไม่ถูกต้อง: ${lower}` },
            { status: 400 }
          );
        }
        normalizedValue = normalizeMatchMode(lower);
      } else if (key === 'MatchRules') {
        const rawObj =
          typeof body?.value === 'object' && body.value !== null
            ? body.value
            : normalizedValue;
        const parsedRules = parseMatchRules(rawObj);
        normalizedValue = JSON.stringify(parsedRules);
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

      // If PlayStartTime changed while courts are currently staged in the future, re-align them
      if (key === 'PlayStartTime') {
        try {
          const [cfgRes, courtsRes] = await Promise.all([
            s
              .from('system_config')
              .select('key, value')
              .in('key', ['PlayEndTime', 'AutoSessionSchedule', 'ManualStartedCourts']),
            s.from('active_courts').select('court, start_time'),
          ]);
          const cfgMap = new Map<string, string>();
          for (const row of cfgRes.data || []) {
            cfgMap.set(String(row.key), String(row.value ?? ''));
          }
          if (cfgMap.get('AutoSessionSchedule') !== 'false') {
            const now = new Date();
            const bounds = getSessionWindowBounds(
              normalizedValue,
              cfgMap.get('PlayEndTime') || '22:30',
              now
            );
            const manualStarted = parseManualStartedCourts(cfgMap.get('ManualStartedCourts'));
            if (bounds.valid) {
              for (const c of courtsRes.data || []) {
                const cname = String(c.court || '').trim();
                if (!cname || manualStarted[cname] === bounds.sessionDate) continue;
                const cStartMs = new Date(String(c.start_time || 0)).getTime();
                if (cStartMs > now.getTime()) {
                  await s
                    .from('active_courts')
                    .update({
                      start_time: bounds.isBeforeStart ? bounds.sessionStartIso : now.toISOString(),
                    })
                    .eq('court', cname);
                }
              }
            }
          }
        } catch (syncErr) {
          console.error('[/api/config] Sync staged courts warning:', syncErr);
        }
      }

      invalidateStateCache();

      let autoMatched = 0;
      if (
        (key === 'AutoMatch' && normalizedValue === 'true') ||
        key === 'Courts'
      ) {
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
