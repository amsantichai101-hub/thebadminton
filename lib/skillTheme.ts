export type SkillTheme = {
  /** Luminous gradient badge for circular/squircle avatars */
  avatar: string;
  /** Apple Blue-White clean glass tinted pill with soft glow for match/preview cards */
  pill: string;
  /** Glowing orb indicator dot */
  dot: string;
  /** Compact Lv pill text/surface */
  lvBadge: string;
  /** Soft halo glow for hero / profile surfaces */
  aura: string;
};

export type MoodPreset = {
  emoji: string;
  label: string;
  tone: string;
};

export const MOOD_PRESETS: readonly MoodPreset[] = [
  { emoji: '🔥', label: 'วันนี้ฟิต', tone: 'bg-orange-50 text-orange-700 border-orange-200/80 dark:bg-orange-500/15 dark:text-orange-200 dark:border-orange-400/35' },
  { emoji: '😮‍💨', label: 'วันนี้เหนื่อย', tone: 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-500/20 dark:text-slate-200 dark:border-slate-400/30' },
  { emoji: '🙏', label: 'ขอร้องเบาๆ', tone: 'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-500/15 dark:text-sky-200 dark:border-sky-400/35' },
  { emoji: '😎', label: 'ชิลๆ สนุกๆ', tone: 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-400/35' },
  { emoji: '⚡', label: 'พร้อมบวก', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-200 dark:border-indigo-400/35' },
  { emoji: '🤕', label: 'เจ็บนิดหน่อย', tone: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-200 dark:border-rose-400/35' },
  { emoji: '🎯', label: 'ซ้อมจริงจัง', tone: 'bg-cyan-50 text-cyan-800 border-cyan-200/80 dark:bg-cyan-500/15 dark:text-cyan-200 dark:border-cyan-400/35' },
  { emoji: '🧋', label: 'แวะมาจอย', tone: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400/35' },
] as const;

export const CUSTOM_MOOD_EMOJIS: readonly string[] = [
  '🔥', '⚡', '💪', '😎', '🙏', '😮‍💨', '🤕', '🎯', '🧋', '🏸', '👑', '😂', '🧊', '💤', '🥳', '❤️',
] as const;

const SKILL_THEMES: Record<number, SkillTheme> = {
  // Lv 1: Apple Frost Silver (Crisp White & Cool Slate)
  1: {
    avatar:
      'bg-gradient-to-br from-slate-400 via-slate-500 to-slate-600 text-white border border-white/40 shadow-[0_4px_12px_-3px_rgba(100,116,139,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]',
    pill:
      'bg-gradient-to-b from-white to-slate-100/90 dark:from-slate-700/70 dark:to-slate-800/85 text-slate-800 dark:text-slate-100 border border-slate-200/95 dark:border-slate-500/45 shadow-[0_3px_10px_-3px_rgba(15,23,42,0.1),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_4px_14px_-4px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.14)]',
    dot: 'bg-gradient-to-br from-slate-300 to-slate-500 shadow-[0_0_8px_rgba(148,163,184,0.85)]',
    lvBadge:
      'bg-slate-100 dark:bg-slate-600/50 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-500/40',
    aura: 'from-slate-300/25 via-blue-200/10 to-transparent',
  },
  // Lv 2: Apple Ice Sky (Clean Cyan-Blue)
  2: {
    avatar:
      'bg-gradient-to-br from-sky-400 via-sky-500 to-cyan-600 text-white border border-white/40 shadow-[0_4px_14px_-3px_rgba(14,165,233,0.5),inset_0_1px_0_rgba(255,255,255,0.45)]',
    pill:
      'bg-gradient-to-b from-sky-50/95 to-cyan-100/70 dark:from-sky-900/65 dark:to-slate-900/90 text-sky-950 dark:text-sky-50 border border-sky-200/95 dark:border-sky-400/40 shadow-[0_3px_12px_-3px_rgba(14,165,233,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_5px_16px_-4px_rgba(14,165,233,0.35),inset_0_1px_0_rgba(125,211,252,0.18)]',
    dot: 'bg-gradient-to-br from-sky-300 to-cyan-500 shadow-[0_0_9px_rgba(56,189,248,0.95)]',
    lvBadge:
      'bg-sky-500/15 dark:bg-sky-400/20 text-sky-800 dark:text-sky-200 border border-sky-300/60 dark:border-sky-400/40',
    aura: 'from-sky-400/25 via-cyan-300/10 to-transparent',
  },
  // Lv 3: Apple Royal Blue (Core Club Sapphire)
  3: {
    avatar:
      'bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-600 text-white border border-white/40 shadow-[0_4px_14px_-3px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.45)]',
    pill:
      'bg-gradient-to-b from-blue-50/95 to-blue-100/80 dark:from-blue-900/70 dark:to-slate-900/90 text-blue-950 dark:text-blue-50 border border-blue-300/90 dark:border-blue-400/45 shadow-[0_3px_12px_-3px_rgba(37,99,235,0.25),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_5px_18px_-4px_rgba(59,130,246,0.38),inset_0_1px_0_rgba(147,197,253,0.18)]',
    dot: 'bg-gradient-to-br from-blue-400 to-blue-600 shadow-[0_0_9px_rgba(59,130,246,0.95)]',
    lvBadge:
      'bg-blue-500/15 dark:bg-blue-400/20 text-blue-800 dark:text-blue-200 border border-blue-300/60 dark:border-blue-400/40',
    aura: 'from-blue-500/20 via-sky-400/10 to-transparent',
  },
  // Lv 4: Apple Deep Iris / Indigo
  4: {
    avatar:
      'bg-gradient-to-br from-indigo-500 via-violet-600 to-purple-600 text-white border border-white/40 shadow-[0_4px_14px_-3px_rgba(99,102,241,0.55),inset_0_1px_0_rgba(255,255,255,0.45)]',
    pill:
      'bg-gradient-to-b from-indigo-50/95 to-violet-100/75 dark:from-indigo-900/70 dark:to-slate-900/90 text-indigo-950 dark:text-indigo-50 border border-indigo-300/90 dark:border-indigo-400/45 shadow-[0_3px_12px_-3px_rgba(99,102,241,0.24),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_5px_18px_-4px_rgba(129,140,248,0.38),inset_0_1px_0_rgba(165,180,252,0.18)]',
    dot: 'bg-gradient-to-br from-indigo-400 to-violet-600 shadow-[0_0_9px_rgba(129,140,248,0.95)]',
    lvBadge:
      'bg-indigo-500/15 dark:bg-indigo-400/20 text-indigo-800 dark:text-indigo-200 border border-indigo-300/60 dark:border-indigo-400/40',
    aura: 'from-indigo-400/20 via-violet-400/10 to-transparent',
  },
  // Lv 5: Shuttlecock Ribbon Crimson (Pro / Boss tier accent matching app icon)
  5: {
    avatar:
      'bg-gradient-to-br from-rose-500 via-red-500 to-rose-600 text-white border border-white/40 shadow-[0_4px_16px_-3px_rgba(225,29,72,0.55),inset_0_1px_0_rgba(255,255,255,0.45)]',
    pill:
      'bg-gradient-to-b from-rose-50/95 to-orange-100/70 dark:from-rose-900/65 dark:to-slate-900/90 text-rose-950 dark:text-rose-50 border border-rose-300/90 dark:border-rose-400/45 shadow-[0_3px_14px_-3px_rgba(225,29,72,0.24),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_5px_18px_-4px_rgba(244,63,94,0.38),inset_0_1px_0_rgba(253,164,175,0.18)]',
    dot: 'bg-gradient-to-br from-rose-400 to-red-600 shadow-[0_0_10px_rgba(244,63,94,0.95)]',
    lvBadge:
      'bg-rose-500/15 dark:bg-rose-400/20 text-rose-800 dark:text-rose-200 border border-rose-300/60 dark:border-rose-400/40',
    aura: 'from-rose-400/20 via-blue-400/10 to-transparent',
  },
};

/**
 * Returns the public mapped integer skill level (1..5) using Math.ceil,
 * hiding internal decimal sub-levels (e.g. 1.5 -> 2, 2.5 -> 3, 3.5 -> 4).
 */
export function getDisplaySkillNumber(skill: number | undefined | null): number {
  const num = Number(skill ?? 0);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.max(1, Math.min(5, Math.ceil(num)));
}

export function getSkillTheme(skill: number | undefined | null): SkillTheme {
  const tier = getDisplaySkillNumber(skill);
  if (tier <= 0) return SKILL_THEMES[1];
  return SKILL_THEMES[tier] || SKILL_THEMES[1];
}

export function formatSkillValue(skill: number | undefined | null): string {
  const tier = getDisplaySkillNumber(skill);
  return tier > 0 ? String(tier) : '-';
}
