export type MatchMode =
  | 'balanced'
  | 'similar-skill'
  | 'skill-gap'
  | 'random'
  | 'manual';

export const VALID_MATCH_MODES: readonly MatchMode[] = [
  'balanced',
  'similar-skill',
  'skill-gap',
  'random',
  'manual',
] as const;

export type MatchRules = {
  /** มาก่อนได้เล่นก่อน (นับเวลาหลังอนุมัติเข้าคิว) */
  fifoFirst: boolean;
  /** เกลี่ยจำนวนเกมวันนี้ให้เท่ากัน (ดันคนเล่นน้อยกว่าลงก่อน) */
  equalGames: boolean;
  /** กันคู่หูซ้ำและกลุ่ม 4 คนซ้ำภายในวันนี้ */
  noRepeatToday: boolean;
  /** คุมระดับฝีมือในแมตช์ห่างกันไม่เกิน 1 เลเวล */
  strictSkillDiff1: boolean;
  /** แยกโซนฝีมือ (มือใหม่ Lv1-2.5 / มือกลาง-ตึง Lv3-5) */
  splitSkillZones: boolean;
  /** เน้นสลับหน้าใหม่ทั้งวัน (เลี่ยงคู่หูและคู่แข่งซ้ำเข้มข้น 3 เท่า) */
  freshPeers: boolean;
};

export const DEFAULT_MATCH_RULES: MatchRules = {
  fifoFirst: true,
  equalGames: true,
  noRepeatToday: true,
  strictSkillDiff1: false,
  splitSkillZones: false,
  freshPeers: false,
};

export function parseMatchRules(
  raw?: string | Partial<MatchRules> | null,
  legacyModeHint?: string | null
): MatchRules {
  const base: MatchRules = { ...DEFAULT_MATCH_RULES };
  const legacy = String(legacyModeHint || '').trim().toLowerCase();
  if (!raw) {
    if (legacy === 'skill-zones') base.splitSkillZones = true;
    if (legacy === 'remix') base.freshPeers = true;
    return base;
  }
  try {
    const obj =
      typeof raw === 'string'
        ? (JSON.parse(raw) as Record<string, unknown>)
        : (raw as Record<string, unknown>);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return base;
    return {
      fifoFirst: typeof obj.fifoFirst === 'boolean' ? obj.fifoFirst : base.fifoFirst,
      equalGames: typeof obj.equalGames === 'boolean' ? obj.equalGames : base.equalGames,
      noRepeatToday:
        typeof obj.noRepeatToday === 'boolean' ? obj.noRepeatToday : base.noRepeatToday,
      strictSkillDiff1:
        typeof obj.strictSkillDiff1 === 'boolean' ? obj.strictSkillDiff1 : base.strictSkillDiff1,
      splitSkillZones:
        typeof obj.splitSkillZones === 'boolean' ? obj.splitSkillZones : base.splitSkillZones,
      freshPeers: typeof obj.freshPeers === 'boolean' ? obj.freshPeers : base.freshPeers,
    };
  } catch {
    return base;
  }
}

export function normalizeMatchMode(raw?: string | null): MatchMode {
  const val = String(raw || '').trim().toLowerCase();
  if ((VALID_MATCH_MODES as readonly string[]).includes(val)) {
    return val as MatchMode;
  }
  // Backward-compatible mapping for legacy modes merged into Core Modes + MatchRules
  if (val === 'smart' || val === 'fair-play' || val === 'skill-zones' || val === 'remix') {
    return 'balanced';
  }
  return 'balanced';
}

export type WaitingPlayer = {
  id: string;
  name: string;
  skill: number;
  timestamp: string;
  ts?: string;
  type: 'Emp' | 'Guest';
  /** Strictly today's completed game count (Bangkok day) */
  playCount: number;
  play_count?: number;
  isPaused: boolean;
  is_paused?: boolean;
};

export type PlayingMatch = {
  court: string;
  p1Id: string;
  p1Name: string;
  p1Skill: number;
  p2Id: string;
  p2Name: string;
  p2Skill: number;
  p3Id: string;
  p3Name: string;
  p3Skill: number;
  p4Id: string;
  p4Name: string;
  p4Skill: number;
  startTime: string;
  /** True when placed on court before PlayStartTime and waiting for real start */
  isWaitingForStart?: boolean;
};

export type PreviewMatch = {
  dbId?: string | number | null;
  matchId: string;
  isManual: boolean;
  matchNumber: number;
  teams: [[WaitingPlayer, WaitingPlayer], [WaitingPlayer, WaitingPlayer]];
  diff: number;
  isDuplicate?: boolean;
  reasons?: string[];
  qualityTag?: string;
};

export type PlayerMood = {
  emoji: string;
  label?: string;
  updatedAt?: string;
};

export type PlayerLifetimeStats = {
  totalMatches: number;
  totalMinutes: number;
  totalDays: number;
  totalVisits: number;
  avgMinutesPerMatch: number;
};

export type PlayerTodayStats = {
  matchesPlayed: number;
  totalMinutes: number;
};

export type ScheduledCourt = {
  id: string;
  courtName: string;
  /** HH:MM in Asia/Bangkok timezone */
  activateAt: string;
  /** Exact UTC ISO timestamp when this court activates automatically */
  activateIso: string;
  createdAt: string;
};

export type AppState = {
  courtNames: string[];
  scheduledCourts?: ScheduledCourt[];
  announcement: string;
  showAnnouncement: boolean;
  autoMatch: boolean;
  globalShowPreview: boolean;
  enableNotify: boolean;
  autoApprove: boolean;
  enforcePlayTime: boolean;
  autoSessionSchedule: boolean;
  allowPlayerFinish: boolean;
  requirePwaInstall: boolean;
  checkoutReminderEnabled: boolean;
  checkoutReminderLastSentAt?: string | null;
  lastAutoEndAt?: string | null;
  isWithinPlayTime: boolean;
  isBeforePlayStart: boolean;
  isAfterPlayEnd: boolean;
  playStartTime: string;
  playEndTime: string;
  sessionStartIso?: string | null;
  sessionEndIso?: string | null;
  matchMode: MatchMode;
  matchRules: MatchRules;
  courtCount: number;
  avgMatchDuration: number;
  isAdmin: boolean;
  waiting: WaitingPlayer[];
  pending: WaitingPlayer[];
  playing: PlayingMatch[];
  previewQueue: PreviewMatch[];
  manualPreviews: PreviewMatch[];
  playerMoods?: Record<string, PlayerMood>;
  serverTime: string;
};

export type Player = WaitingPlayer;

export type ManualPreviewRow = {
  id: string | number;
  court_name: string;
  p1_id: string;
  p2_id: string;
  p3_id: string;
  p4_id: string;
  is_manual?: boolean;
  created_at?: string;
};

export type ManagedMember = {
  id: string;
  name: string;
  skill: number;
  type: 'Emp' | 'Guest';
  lastSeen: string | null;
  totalVisits: number;
  activeStatus: 'playing' | 'waiting' | 'pending' | null;
  activeCourt?: string;
  mood: PlayerMood | null;
};

export type DuplicateGroup = {
  key: string;
  reason: 'exact_name' | 'similar_name';
  members: ManagedMember[];
};

export type AutoSlotOverride = {
  ids: [string, string, string, string];
  excludeKeys?: string[];
  updatedAt?: string;
};

export type AutoSlotOverridesMap = Record<string, AutoSlotOverride>;

export function parseAutoSlotOverrides(raw?: string | null): AutoSlotOverridesMap {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: AutoSlotOverridesMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^\d+$/.test(k) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const rec = v as Record<string, unknown>;
      if (!Array.isArray(rec.ids) || rec.ids.length !== 4) continue;
      const ids = rec.ids.map((x) => String(x || '').trim());
      if (ids.some((id) => !id) || new Set(ids).size !== 4) continue;
      const excludeKeys = Array.isArray(rec.excludeKeys)
        ? rec.excludeKeys.map((x) => String(x || '').trim()).filter(Boolean).slice(-10)
        : undefined;
      out[k] = {
        ids: [ids[0], ids[1], ids[2], ids[3]],
        ...(excludeKeys && excludeKeys.length > 0 ? { excludeKeys } : {}),
        ...(typeof rec.updatedAt === 'string' ? { updatedAt: rec.updatedAt } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}
