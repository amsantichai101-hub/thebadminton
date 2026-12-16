import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const PLACEHOLDER_PATTERNS = [
  'your-project',
  'your_supabase',
  'placeholder',
  'example.com',
  'changeme',
  'xxx',
];

function cleanEnvValue(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isNonPlaceholderValue(value: string): boolean {
  const trimmed = cleanEnvValue(value);
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  return !PLACEHOLDER_PATTERNS.some((pattern) => lower.includes(pattern));
}

function isValidSupabaseUrl(value: string): boolean {
  const trimmed = cleanEnvValue(value);
  if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) return false;
  return isNonPlaceholderValue(trimmed);
}

function pickFirstValidKey(...candidates: Array<string | undefined>): string {
  for (const candidate of candidates) {
    const cleaned = cleanEnvValue(candidate);
    if (isNonPlaceholderValue(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

const supabaseUrl = cleanEnvValue(process.env.NEXT_PUBLIC_SUPABASE_URL);
const supabaseAnonKey = pickFirstValidKey(
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);
const serviceRoleKey = pickFirstValidKey(
  process.env.SUPABASE_SECRET_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const hasValidUrl = isValidSupabaseUrl(supabaseUrl);
const hasValidAnonKey = isNonPlaceholderValue(supabaseAnonKey);
const hasValidServiceRoleKey = isNonPlaceholderValue(serviceRoleKey);

export const supabaseAnon: SupabaseClient | null =
  hasValidUrl && hasValidAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false },
      })
    : null;

export const supabase: SupabaseClient | null = supabaseAnon;

export const supabaseAdmin: SupabaseClient | null =
  hasValidUrl && hasValidServiceRoleKey
    ? createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false },
      })
    : null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseAdmin || supabaseAnon);
}

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(supabaseAdmin);
}

export function requireSupabaseAdmin(): SupabaseClient {
  if (!supabaseAdmin) {
    throw new Error(
      'Supabase admin client is not configured. Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY).'
    );
  }
  return supabaseAdmin;
}
