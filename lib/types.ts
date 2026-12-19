export type MatchMode =
  | 'smart'
  | 'balanced'
  | 'fair-play'
  | 'similar-skill'
  | 'skill-zones'
  | 'skill-gap'
  | 'remix'
  | 'random'
  | 'manual';

export const VALID_MATCH_MODES: readonly MatchMode[] = [
  'smart',
  'balanced',
  'fair-play',
  'similar-skill',
  'skill-zones',
  'skill-gap',
  'remix',
  'random',
  'manual',
] as const;

export function normalizeMatchMode(raw?: string | null): MatchMode {
  const val = String(raw || '').trim().toLowerCase() as MatchMode;
  return (VALID_MATCH_MODES as readonly string[]).includes(val) ? val : 'smart';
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
