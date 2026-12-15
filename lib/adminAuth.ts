import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const ADMIN_COOKIE_NAME = 'badminton_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function getConfiguredPin(): string | null {
  const pin = (process.env.ADMIN_PIN || '').trim();
  return pin.length > 0 ? pin : null;
}

function getSessionSecret(): Buffer | null {
  const explicit = (process.env.ADMIN_SESSION_SECRET || '').trim();
  if (explicit) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  const pin = getConfiguredPin();
  const serviceKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  if (!pin && !serviceKey) return null;
  return crypto
    .createHash('sha256')
    .update(`${pin || ''}:${serviceKey}`)
    .digest();
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = sha256Buffer(a);
  const bufB = sha256Buffer(b);
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload(payloadB64: string, secret: Buffer): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

function createSessionToken(): string {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error('ADMIN_SESSION_SECRET or ADMIN_PIN must be configured.');
  }
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    v: 1,
    role: 'admin',
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
    nonce: crypto.randomBytes(12).toString('base64url'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

function verifySessionToken(token: string | undefined | null): boolean {
  if (!token || typeof token !== 'string') return false;
  const secret = getSessionSecret();
  if (!secret) return false;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return false;

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = signPayload(payloadB64, secret);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (decoded?.v !== 1 || decoded?.role !== 'admin') return false;
    const now = Math.floor(Date.now() / 1000);
    if (typeof decoded.exp !== 'number' || decoded.exp <= now) return false;
    return true;
  } catch {
    return false;
  }
}

export function verifyAdminPin(pin: unknown): {
  ok: boolean;
  configured: boolean;
  error?: string;
} {
  const configuredPin = getConfiguredPin();
  if (!configuredPin) {
    return {
      ok: false,
      configured: false,
      error: 'ยังไม่ได้ตั้งค่า ADMIN_PIN บนเซิร์ฟเวอร์ (ไม่สามารถเข้าสู่ระบบแอดมินได้)',
    };
  }
  if (typeof pin !== 'string' || !pin.trim()) {
    return {
      ok: false,
      configured: true,
      error: 'กรุณากรอกรหัสผ่านแอดมิน',
    };
  }
  const ok = safeEqualStrings(pin.trim(), configuredPin);
  return ok
    ? { ok: true, configured: true }
    : { ok: false, configured: true, error: 'รหัสผ่านแอดมินไม่ถูกต้อง' };
}

export function setAdminCookie(res: NextResponse): NextResponse {
  const token = createSessionToken();
  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}

export function clearAdminCookie(res: NextResponse): NextResponse {
  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}

function extractCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function isAdminRequest(req?: Request): Promise<boolean> {
  try {
    if (req) {
      const headerToken = extractCookieFromHeader(req.headers.get('cookie'), ADMIN_COOKIE_NAME);
      if (headerToken !== null) {
        return verifySessionToken(headerToken);
      }
    }
    const store = await cookies();
    const token = store.get(ADMIN_COOKIE_NAME)?.value;
    return verifySessionToken(token);
  } catch {
    return false;
  }
}

export async function requireAdmin(req?: Request): Promise<NextResponse | null> {
  const ok = await isAdminRequest(req);
  if (!ok) {
    return NextResponse.json(
      {
        ok: false,
        status: 'error',
        error: 'UNAUTHORIZED',
        message: 'ต้องเข้าสู่ระบบแอดมินก่อนดำเนินการนี้',
      },
      { status: 401 }
    );
  }
  return null;
}
