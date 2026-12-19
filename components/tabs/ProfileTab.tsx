import React, { useState } from 'react';
import {
  User,
  Users,
  CheckCircle2,
  Play,
  Clock,
  LogOut,
  Activity,
  MapPin,
  Settings,
  Megaphone,
  Plus,
  Monitor,
  Download,
  PieChart,
  BarChart2,
  CalendarX,
  Trash2,
  RefreshCw,
  ShieldCheck,
  SmilePlus,
  Trophy,
  BellRing,
  CalendarDays,
  BookOpen,
  Compass,
  QrCode,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  getSkillTheme,
  formatSkillValue,
  getDisplaySkillNumber,
  MOOD_PRESETS,
} from '@/lib/skillTheme';
import { DEFAULT_MATCH_RULES, type MatchRules } from '@/lib/types';

const MATCH_RULE_OPTIONS: Array<{
  key: keyof MatchRules;
  title: string;
  desc: string;
}> = [
  {
    key: 'fifoFirst',
    title: 'มาก่อนได้เล่นก่อน (FIFO)',
    desc: 'ยึดลำดับเวลาหลังอนุมัติเข้าคิว ดันคิวแรกๆ ลงก่อน',
  },
  {
    key: 'equalGames',
    title: 'เกลี่ยจำนวนเกมวันนี้ให้เท่ากัน',
    desc: 'ดันผู้เล่นที่ตีจำนวนเกมน้อยกว่าวันนี้ลงสนามก่อน',
  },
  {
    key: 'noRepeatToday',
    title: 'กันคู่หูซ้ำ / 4 คนเดิมวันนี้',
    desc: 'เลี่ยงจับคู่หูเดิมหรือกลุ่ม 4 คนเดิมที่เพิ่งตีไปแล้วในวันนี้',
  },
  {
    key: 'strictSkillDiff1',
    title: 'คุมระดับฝีมือห่างกันไม่เกิน 1 เลเวล',
    desc: 'บีบฝีมือทั้ง 4 คนให้ห่าง ≤ 1 (หรือแต้มรวมทีมต่าง ≤ 1 ในโหมดพี่เลี้ยง)',
  },
  {
    key: 'splitSkillZones',
    title: 'แยกโซนฝีมือ (Lv1–2.5 / Lv3–5)',
    desc: 'จัดคนในโซนเดียวกันตีกันเอง ไม่ปนกัน (หากโซนใดไม่ครบ 4 จะคละให้ไม่ค้าง)',
  },
  {
    key: 'freshPeers',
    title: 'เน้นสลับหน้าใหม่ทั้งวัน (3x)',
    desc: 'คูณโทษซ้ำคู่หูและคู่แข่ง 3 เท่า เพื่อวนเจอเพื่อนใหม่ตลอดคืน',
  },
];

export default function ProfileTab(props: any) {
  const {
    activeTab,
    myProfile,
    openCheckIn,
    getMySkillLevel,
    getSkillName,
    realPlayCount,
    realPlayTime,
    myLifetimeStats,
    isLoadingProfileStats,
    openSignOut,
    myPlayHistory,
    admin,
    auth,
    logout,
    state,
    globalPreview,
    enableNotify,
    toggleEnableNotify,
    showAnnouncement,
    toggleShowAnnouncement,
    openEditAnnouncement,
    playStartTime,
    setPlayStartTime,
    playEndTime,
    setPlayEndTime,
    savePlayTime,
    matchMode,
    updateMatchMode,
    matchRules,
    updateMatchRules,
    toggleAutoMatch,
    toggleAutoApprove,
    toggleEnforcePlayTime,
    toggleAutoSessionSchedule,
    toggleAllowPlayerFinish,
    toggleRequirePwaInstall,
    toggleCheckoutReminder,
    sendCheckoutReminderNow,
    executeAutoMatch,
    openBroadcastModal,
    openAddMember,
    openMemberManager,
    openCourtManager,
    setFullscreen,
    exportRegisteredToday,
    showAnalyticsMenu,
    showDailyReportMenu,
    resetDay,
    clearBrowserData,
    APP_VERSION,
    toggleGlobalPreviewState,
    openMoodPicker,
    updateMyMood,
    clearMyMood,
    isSavingMood,
    openGuide,
    openShareModal,
    startInteractiveTour,
  } = props;

  const [pendingMoodKey, setPendingMoodKey] = useState<string | null>(null);

  if (activeTab !== 'profile') return null;

  const activeRules: MatchRules = {
    ...DEFAULT_MATCH_RULES,
    ...(state?.matchRules || matchRules || {}),
  };

  const handleQuickMoodSelect = async (emoji: string, label: string, key: string) => {
    if (!updateMyMood || isSavingMood || pendingMoodKey) return;
    setPendingMoodKey(key);
    try {
      await updateMyMood(emoji, label);
    } finally {
      setPendingMoodKey(null);
    }
  };

  const handleQuickMoodClear = async () => {
    if (!clearMyMood || isSavingMood || pendingMoodKey) return;
    setPendingMoodKey('clear');
    try {
      await clearMyMood();
    } finally {
      setPendingMoodKey(null);
    }
  };

  const isMoodBusy = Boolean(isSavingMood || pendingMoodKey);

  const rawSkill = getMySkillLevel ? getMySkillLevel() : 0;
  const displaySkill = getDisplaySkillNumber(rawSkill);
  const playerMoods: Record<string, { emoji: string; label?: string }> = state?.playerMoods || {};
  const myMood = myProfile?.id ? playerMoods[String(myProfile.id)] : undefined;

  const formatMinutesReadable = (totalMins: number) => {
    const mins = Math.max(0, Math.round(totalMins || 0));
    if (mins < 60) return `${mins} นาที`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} ชม. ${rem} น.` : `${hrs} ชม.`;
  };

  const reminderLastLabel = state?.checkoutReminderLastSentAt
    ? new Date(state.checkoutReminderLastSentAt).toLocaleTimeString('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const filteredPlayHistory = (myPlayHistory || [])
    .filter(
      (h: any) =>
        h.action?.toLowerCase().includes('start') ||
        h.action?.toLowerCase().includes('end') ||
        h.action?.toLowerCase().includes('finish')
    )
    .slice()
    .reverse();

  return (
    <div className="animate-in fade-in duration-150 pt-3 pb-8 space-y-5">
      <h2 className="font-extrabold text-base text-slate-900 dark:text-white px-0.5">โปรไฟล์ส่วนตัว</h2>

      {!myProfile ? (
        <div className="apple-glass rounded-[28px] p-6 text-center flex flex-col items-center gap-3">
          <div className="w-16 h-16 bg-blue-50 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 rounded-2xl flex items-center justify-center text-blue-600 dark:text-sky-300">
            <User className="w-8 h-8" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-slate-900 dark:text-white">ยังไม่ได้ Check In เข้าคิว</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ลงชื่อเพื่อดูสถิติการเล่นวันนี้ ตั้งป้ายอารมณ์ และรับการแจ้งเตือนเมื่อถึงคิว
            </p>
          </div>
          <button
            onClick={openCheckIn}
            className="w-full max-w-xs mt-1 bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 text-white font-bold text-sm py-3 rounded-2xl active:scale-95 transition shadow-[0_8px_20px_-6px_rgba(37,99,235,0.55)] flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" /> Check In เข้าคิว
          </button>
          <button
            onClick={openSignOut}
            className="w-full max-w-xs bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-bold text-xs py-2.5 rounded-2xl active:scale-95 transition border border-rose-200/80 dark:border-rose-400/30 flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> ออกคิวด้วยชื่อหรือรหัส
          </button>
        </div>
      ) : (
        <>
          {/* Player Profile Card (Apple Blue & White) */}
          <section className="apple-glass rounded-[28px] p-5 relative overflow-hidden">
            <div className="flex items-center gap-4 mb-5 relative z-10">
              <div
                className={`w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-black shrink-0 ${getSkillTheme(rawSkill).avatar}`}
              >
                {myProfile.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-xl text-slate-900 dark:text-white truncate tracking-tight">
                  {myProfile.name}
                </h3>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  ID: {myProfile.id}
                </div>
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-0.5 rounded-full ${getSkillTheme(rawSkill).lvBadge}`}
                  >
                    <span className={`w-2 h-2 rounded-full ${getSkillTheme(rawSkill).dot}`} />
                    Lv {formatSkillValue(rawSkill)} · {getSkillName(displaySkill)}
                  </span>
                  {myMood?.emoji && (
                    <span className="inline-flex items-center gap-1 text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/20 text-blue-800 dark:text-sky-200 border border-blue-200/80 dark:border-blue-400/35">
                      <span>{myMood.emoji}</span>
                      {myMood.label && <span>{myMood.label}</span>}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Mood Tag Bar */}
            {updateMyMood && (
              <div className="mb-5 p-3.5 rounded-2xl bg-blue-50/65 dark:bg-white/[0.04] border border-blue-100 dark:border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    {isMoodBusy ? (
                      <Loader2 className="w-4 h-4 text-blue-600 dark:text-sky-400 animate-spin" />
                    ) : (
                      <SmilePlus className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                    )}
                    {isMoodBusy
                      ? pendingMoodKey === 'clear'
                        ? 'กำลังเอาป้ายอารมณ์ออก...'
                        : 'กำลังบันทึกป้ายอารมณ์...'
                      : 'ป้ายอารมณ์วันนี้ (เพื่อนในคิวเห็นทันที)'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {myMood && clearMyMood && (
                      <button
                        type="button"
                        disabled={isMoodBusy}
                        onClick={handleQuickMoodClear}
                        className="text-[11px] font-bold text-slate-500 hover:text-rose-600 disabled:opacity-50 px-2 py-0.5 rounded-lg inline-flex items-center gap-1"
                      >
                        {pendingMoodKey === 'clear' && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>เอาออก</span>
                      </button>
                    )}
                    {openMoodPicker && (
                      <button
                        type="button"
                        disabled={isMoodBusy}
                        onClick={openMoodPicker}
                        className="text-[11px] font-bold text-blue-700 dark:text-sky-300 bg-white dark:bg-white/[0.08] px-2.5 py-1 rounded-lg border border-blue-200/80 dark:border-white/[0.1] hover:bg-blue-50 disabled:opacity-50 transition"
                      >
                        ตั้งเอง...
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_PRESETS.slice(0, 6).map((preset) => {
                    const key = `${preset.emoji}-${preset.label}`;
                    const active =
                      myMood?.emoji === preset.emoji && (myMood?.label || '') === preset.label;
                    const isThisBusy = pendingMoodKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={isMoodBusy}
                        onClick={() => handleQuickMoodSelect(preset.emoji, preset.label, key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition active:scale-95 disabled:cursor-wait ${
                          isThisBusy
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-300'
                            : active
                              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                              : `bg-white dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 border-blue-100 dark:border-white/[0.1] hover:border-blue-300 ${isMoodBusy ? 'opacity-50' : ''}`
                        }`}
                      >
                        {isThisBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <span>{preset.emoji}</span>
                        )}
                        <span>{isThisBusy ? 'กำลังบันทึก...' : preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 mb-4 relative z-10">
              <div className="bg-blue-50/50 dark:bg-white/[0.04] border border-blue-100/90 dark:border-white/[0.08] p-4 rounded-2xl text-center">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1 mb-1">
                  <Play className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" /> เล่นไปแล้ววันนี้
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  {realPlayCount} <span className="text-xs font-bold text-slate-500">เกม</span>
                </div>
              </div>

              <div className="bg-blue-50/50 dark:bg-white/[0.04] border border-blue-100/90 dark:border-white/[0.08] p-4 rounded-2xl text-center">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1 mb-1">
                  <Clock className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" /> เวลาเล่นวันนี้
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  {realPlayTime} <span className="text-xs font-bold text-slate-500">นาที</span>
                </div>
              </div>
            </div>

            {/* Personal Lifetime Accumulated Stats (Profile-only) */}
            <div className="mb-5 p-4 rounded-2xl bg-gradient-to-br from-blue-600/[0.08] via-sky-500/[0.05] to-indigo-500/[0.06] dark:from-blue-500/[0.14] dark:via-sky-500/[0.08] dark:to-indigo-500/[0.1] border border-blue-200/80 dark:border-blue-400/25 relative z-10">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-extrabold text-blue-900 dark:text-sky-200 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  สถิติสะสมทั้งหมดของคุณ
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 border border-blue-100 dark:border-white/[0.1]">
                  เฉพาะโปรไฟล์คุณ
                </span>
              </div>

              {isLoadingProfileStats && !myLifetimeStats ? (
                <div className="grid grid-cols-3 gap-2 animate-pulse">
                  <div className="h-14 rounded-xl bg-white/60 dark:bg-white/[0.06]" />
                  <div className="h-14 rounded-xl bg-white/60 dark:bg-white/[0.06]" />
                  <div className="h-14 rounded-xl bg-white/60 dark:bg-white/[0.06]" />
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-white/85 dark:bg-slate-900/70 rounded-xl p-2.5 text-center border border-blue-100/80 dark:border-white/[0.07]">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">เกมสะสม</div>
                    <div className="text-base font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {myLifetimeStats?.totalMatches ?? realPlayCount}
                      <span className="text-[10px] font-bold text-slate-400 ml-0.5">เกม</span>
                    </div>
                  </div>
                  <div className="bg-white/85 dark:bg-slate-900/70 rounded-xl p-2.5 text-center border border-blue-100/80 dark:border-white/[0.07]">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">เวลาสะสม</div>
                    <div className="text-sm font-black text-slate-900 dark:text-white tabular-nums mt-1 leading-tight">
                      {formatMinutesReadable(myLifetimeStats?.totalMinutes ?? realPlayTime)}
                    </div>
                  </div>
                  <div className="bg-white/85 dark:bg-slate-900/70 rounded-xl p-2.5 text-center border border-blue-100/80 dark:border-white/[0.07]">
                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-0.5">
                      <CalendarDays className="w-3 h-3 text-blue-500" /> วันที่มา
                    </div>
                    <div className="text-base font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {myLifetimeStats?.totalDays ?? (realPlayCount > 0 ? 1 : 0)}
                      <span className="text-[10px] font-bold text-slate-400 ml-0.5">วัน</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={openSignOut}
              className="w-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 font-bold text-xs py-3 rounded-2xl transition active:scale-[0.99] border border-rose-200 dark:border-rose-400/35 flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> ออกจากระบบคิว (Sign Out)
            </button>
          </section>

          {/* Today's Match History */}
          <section>
            <h3 className="font-extrabold text-sm text-slate-700 dark:text-slate-300 mb-2.5 flex items-center gap-2 px-0.5">
              <Activity className="w-4 h-4 text-blue-600 dark:text-sky-400" /> ประวัติการลงสนามวันนี้
            </h3>
            <div className="apple-glass rounded-3xl p-4">
              {filteredPlayHistory.length === 0 ? (
                <div className="text-center text-xs text-slate-400 dark:text-slate-500 py-6">
                  ยังไม่มีประวัติการลงสนามในวันนี้
                </div>
              ) : (
                <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {filteredPlayHistory.map((h: any, i: number) => (
                    <div key={i} className="flex gap-3 text-sm items-center">
                      <div className="text-xs font-bold text-slate-400 dark:text-slate-500 w-12 text-right tabular-nums shrink-0">
                        {h.time}
                      </div>
                      <div className="flex-1 bg-blue-50/50 dark:bg-white/[0.04] px-3.5 py-2.5 rounded-2xl border border-blue-100/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
                        <div className="font-bold text-xs text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                          {h.court || 'Court'}
                        </div>
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {h.action}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {/* App Capabilities, Matchmaking Logic & Guide Mode Card */}
      {openGuide && (
        <section className="apple-glass rounded-3xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white leading-tight">
                {admin ? 'คู่มือแอดมิน & Logic 5 โหมด + เงื่อนไขจัดคิว' : 'คู่มือการใช้งานสำหรับผู้เล่น'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {admin
                  ? 'อธิบายทุกฟีเจอร์แอดมิน, ตัวอย่าง 5 โหมดหลัก + 6 เงื่อนไข Checkbox และจัดการสมาชิก'
                  : 'วิธี Check In, ดูคิว, แจ้งเตือน, สถิติส่วนตัว และโหมดไกด์ทีละขั้น'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {openShareModal && (
              <button
                type="button"
                onClick={openShareModal}
                className="px-3 py-2 rounded-xl bg-white hover:bg-blue-50 dark:bg-white/10 dark:hover:bg-white/15 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-white/15 text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>แชร์ / QR</span>
              </button>
            )}
            {startInteractiveTour && (
              <button
                type="button"
                onClick={() => startInteractiveTour()}
                className="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-sky-300 border border-blue-200/80 dark:border-blue-400/30 text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>ทัวร์หน้าจอ</span>
              </button>
            )}
            <button
              type="button"
              onClick={openGuide}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm transition active:scale-95 flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>เปิดคู่มือ</span>
            </button>
          </div>
        </section>
      )}

      {/* Admin Console (Midnight Sapphire Accent) */}
      <section className="bg-[#0b1730] dark:bg-[#0a1428] text-slate-100 rounded-3xl p-5 shadow-lg border border-blue-900/60">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-sky-300 flex items-center justify-center border border-blue-400/30">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white">Admin Console</h3>
              <p className="text-[11px] text-blue-200/70">
                {admin ? 'ยืนยันสิทธิ์ฝั่งเซิร์ฟเวอร์แล้ว' : 'สำหรับผู้จัดก๊วนและแอดมินสนาม'}
              </p>
            </div>
          </div>

          {!admin ? (
            <button
              onClick={auth}
              className="bg-blue-600 hover:bg-blue-500 text-white text-xs px-4 py-2 rounded-xl font-bold shadow-sm transition active:scale-95"
            >
              เข้าสู่ระบบ
            </button>
          ) : (
            <button
              onClick={logout}
              className="bg-rose-600/90 hover:bg-rose-600 text-white text-xs px-4 py-2 rounded-xl font-bold shadow-sm transition active:scale-95"
            >
              ออกจากแอดมิน
            </button>
          )}
        </div>

        {admin && (
          <div className="space-y-4 pt-1">
            {/* Automation & Policy Switches */}
            <div className="bg-slate-950/60 p-4 rounded-2xl border border-blue-900/50 space-y-4">
              <div className="flex justify-between items-center gap-3">
                <div>
                  <div className="text-xs font-bold text-white">ระบบแจ้งเตือน (Push / EnableNotify)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    เปิดเพื่อให้ส่ง Web Push ถึงผู้เล่นเมื่อถึงคิว (แยกอิสระจากแถบประกาศด้านบน)
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={Boolean(enableNotify)}
                    onChange={(e) => toggleEnableNotify && toggleEnableNotify(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500" />
                </label>
              </div>

              {toggleShowAnnouncement && (
                <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white flex items-center gap-2 flex-wrap">
                      <span>แถบประกาศสีฟ้าด้านบน (ShowAnnouncement)</span>
                      {openEditAnnouncement && (
                        <button
                          type="button"
                          onClick={openEditAnnouncement}
                          className="text-[11px] font-bold text-sky-400 hover:text-sky-300 underline underline-offset-2"
                        >
                          แก้ข้อความ
                        </button>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {state?.announcement
                        ? `ข้อความปัจจุบัน: ${state.announcement}`
                        : 'เปิด-ปิดแถบสีฟ้าด้านบนได้อิสระโดยไม่อิงจากระบบแจ้งเตือน'}
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={Boolean(showAnnouncement)}
                      onChange={(e) => toggleShowAnnouncement(e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500" />
                  </label>
                </div>
              )}

              <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                <div>
                  <div className="text-xs font-bold text-white">Auto Match (จัดลงสนามอัตโนมัติบนเซิร์ฟเวอร์)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    ปล่อยคิวลงสนามว่างทันทีเมื่อจบแมตช์ แม้ปิดหน้าจอแอดมิน
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={Boolean(state?.autoMatch)}
                    onChange={(e) => toggleAutoMatch(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500" />
                </label>
              </div>

              <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                <div>
                  <div className="text-xs font-bold text-white">Show Pre-Match (แสดงคิวถัดไปให้ทุกคน)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    แสดงคิวถัดไปชุดเดียวกับหน้าแอดมินบนมือถือผู้เล่นทุกคน
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={Boolean(globalPreview)}
                    onChange={(e) => toggleGlobalPreviewState(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500" />
                </label>
              </div>

              <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                <div>
                  <div className="text-xs font-bold text-white">Auto Approve (อนุมัติเข้าคิวอัตโนมัติ)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    ปิดเป็นค่าเริ่มต้น จะเริ่มอนุมัติอัตโนมัติเฉพาะรายการเช็คอินหลังจากแอดมินกดเปิดใช้งาน (รีเซ็ตเป็นปิดอัตโนมัติในวันใหม่)
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={Boolean(state?.autoApprove)}
                    onChange={(e) => toggleAutoApprove(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-500" />
                </label>
              </div>

              <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                <div>
                  <div className="text-xs font-bold text-white">Enforce Play Time (บังคับช่วงเวลาเปิดก๊วน)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    เปิด Check In และ Auto Match เฉพาะช่วงเวลาที่กำหนดด้านล่าง
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={Boolean(state?.enforcePlayTime)}
                    onChange={(e) => toggleEnforcePlayTime(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500" />
                </label>
              </div>

              {toggleAutoSessionSchedule && (
                <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">เริ่มนับเวลาจริง & จบแมตช์อัตโนมัติตามเวลา</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      จัดลงคอร์ทก่อน {playStartTime} น. จะเริ่มนับเวลาเมื่อถึงเวลาจริง และจบทุกแมตช์อัตโนมัติเมื่อถึง {playEndTime} น.
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={state?.autoSessionSchedule !== false}
                      onChange={(e) => toggleAutoSessionSchedule(e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500" />
                  </label>
                </div>
              )}

              {toggleAllowPlayerFinish && (
                <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">ให้สมาชิกในเกมกดจบแมตช์เอง (AllowPlayerFinish)</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      อนุญาตให้ผู้เล่นที่อยู่ในสนามนั้นกดเป็นตัวแทนจบแมตช์ได้เอง โดยมีหน้าต่างยืนยันและนับถอยหลัง 10 วินาทีให้กดยกเลิกได้
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={Boolean(state?.allowPlayerFinish)}
                      onChange={(e) => toggleAllowPlayerFinish(e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-500" />
                  </label>
                </div>
              )}

              {toggleRequirePwaInstall && (
                <div className="border-t border-slate-800/80 pt-4 flex justify-between items-center gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">บังคับติดตั้งแอปลงหน้าจอก่อนใช้งาน (PWA)</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      ตรวจจับ OS และเบราว์เซอร์อัตโนมัติ ให้สมาชิกติดตั้งแอปลงหน้าจอหลักก่อนเข้าใช้งาน (แจ้งเตือนไม่บังคับ)
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={state?.requirePwaInstall !== false}
                      onChange={(e) => toggleRequirePwaInstall(e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-500" />
                  </label>
                </div>
              )}

              {toggleCheckoutReminder && (
                <div className="border-t border-slate-800/80 pt-4 space-y-2.5">
                  <div className="flex justify-between items-center gap-3">
                    <div>
                      <div className="text-xs font-bold text-white">เตือนออกคิวทุก 30 นาที (Checkout Reminder)</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        ส่งแจ้งเตือนผู้เล่นที่รอคิวทุกครึ่งชั่วโมง อย่าลืมออกจากระบบหากไม่เล่นแล้ว
                        {reminderLastLabel ? ` · ล่าสุด ${reminderLastLabel} น.` : ''}
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={Boolean(state?.checkoutReminderEnabled)}
                        onChange={(e) => toggleCheckoutReminder(e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500" />
                    </label>
                  </div>
                  {sendCheckoutReminderNow && (
                    <button
                      type="button"
                      onClick={sendCheckoutReminderNow}
                      className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.99]"
                    >
                      <BellRing className="w-3.5 h-3.5" /> ส่งแจ้งเตือนอย่าลืมออกคิวทันที
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Play Time & Match Mode */}
            <div className="grid grid-cols-1 gap-3">
              <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-blue-900/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-xs font-bold text-slate-300">เวลาเปิดก๊วน (เวลาไทย)</span>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={playStartTime}
                    onChange={(e) => setPlayStartTime(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="bg-slate-800 text-white text-xs px-2.5 py-2 rounded-xl border border-slate-700 w-28 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <span className="text-slate-500 text-xs">ถึง</span>
                  <input
                    type="time"
                    value={playEndTime}
                    onChange={(e) => setPlayEndTime(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="bg-slate-800 text-white text-xs px-2.5 py-2 rounded-xl border border-slate-700 w-28 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={savePlayTime}
                    className="bg-blue-600 hover:bg-blue-500 text-white text-xs px-3.5 py-2 rounded-xl font-bold active:scale-95 transition"
                  >
                    บันทึก
                  </button>
                </div>
              </div>

              <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-blue-900/50 space-y-3">
                <div>
                  <label className="text-xs font-bold mb-2 block text-slate-300">
                    โหมดจัดคิวหลัก (5 โหมดกระชับ · ซิงค์ข้ามทุกอุปกรณ์)
                  </label>
                  <select
                    value={matchMode}
                    onChange={(e) => updateMatchMode(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-700 rounded-xl text-xs bg-slate-800 text-white outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                  >
                    <option value="balanced">1. Balanced (สมดุลทีม — แนะนำ: แบ่งแต้ม 2 ฝั่งสูสีสุด)</option>
                    <option value="similar-skill">2. Similar Skill (ระดับใกล้กัน — จับ 4 คนฝีมือใกล้เคียงกัน)</option>
                    <option value="skill-gap">3. Skill Gap (พี่เลี้ยง / คละมือ — เก่ง+ใหม่ ชน เก่ง+ใหม่)</option>
                    <option value="random">4. Random (สุ่มสนุก — คละอิสระตามเงื่อนไขที่ติ๊กด้านล่าง)</option>
                    <option value="manual">5. Manual (จัดมือเองทั้งหมด — ปิดคิวอัตโนมัติ)</option>
                  </select>
                </div>

                {updateMatchRules && (
                  <div
                    className={`pt-2.5 border-t border-slate-800/90 space-y-2 ${
                      matchMode === 'manual' ? 'opacity-45 pointer-events-none' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-sky-300 flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        เงื่อนไขเสริม (นำไปใช้กับโหมดที่เลือกทันที)
                      </span>
                      {matchMode === 'manual' && (
                        <span className="text-[10px] font-bold text-slate-400">
                          โหมด Manual ไม่ใช้คิวอัตโนมัติ
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {MATCH_RULE_OPTIONS.map((rule) => {
                        const checked = Boolean(activeRules[rule.key]);
                        return (
                          <label
                            key={rule.key}
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition select-none ${
                              checked
                                ? 'bg-blue-500/15 border-blue-400/50 text-white'
                                : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                updateMatchRules({
                                  ...activeRules,
                                  [rule.key]: e.target.checked,
                                })
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-600 text-blue-600 focus:ring-blue-500 bg-slate-800 shrink-0 cursor-pointer accent-blue-500"
                            />
                            <div className="min-w-0 leading-snug">
                              <div className="text-[11px] font-extrabold text-white">
                                {rule.title}
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {rule.desc}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={executeAutoMatch}
                className="col-span-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold py-3 rounded-xl active:scale-[0.99] flex items-center justify-center gap-2 transition"
              >
                <Play className="w-4 h-4" /> ปล่อยคิวลงสนามว่างทันที
              </button>

              <button
                onClick={openBroadcastModal}
                className="col-span-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                <Megaphone className="w-4 h-4" /> ส่งแจ้งเตือน (รายคน / หลายคน / ทั้งก๊วน)
              </button>

              <button
                onClick={openAddMember}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-1.5 border border-slate-700/80 transition active:scale-95"
              >
                <Plus className="w-4 h-4 text-sky-400" /> เพิ่มสมาชิก (เก่า/ใหม่)
              </button>

              <button
                onClick={openCourtManager}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-1.5 border border-slate-700/80 transition active:scale-95"
              >
                <Settings className="w-4 h-4 text-sky-400" /> จัดการสนาม
                {(state?.scheduledCourts || []).length > 0 && (
                  <span className="bg-amber-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none">
                    +{state.scheduledCourts.length}
                  </span>
                )}
              </button>

              {openMemberManager && (
                <button
                  onClick={openMemberManager}
                  className="col-span-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 border border-blue-500/40 transition active:scale-[0.99]"
                >
                  <Users className="w-4 h-4 text-sky-400" /> จัดการสมาชิกทั้งหมด (แก้ชื่อ / ระดับ / อารมณ์ / ลบซ้ำ)
                </button>
              )}

              <button
                onClick={() => setFullscreen(true)}
                className="col-span-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 border border-slate-700/80 transition active:scale-[0.99]"
              >
                <Monitor className="w-4 h-4 text-sky-400" /> เปิดหน้าจอ Live Board (โหมดเปิดจออัตโนมัติ)
              </button>

              <button
                onClick={exportRegisteredToday}
                className="col-span-2 bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                <Download className="w-4 h-4" /> Export ผู้ลงทะเบียนรายวัน (CSV)
              </button>

              <button
                onClick={showAnalyticsMenu}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-1.5 border border-slate-700/80 transition active:scale-95"
              >
                <PieChart className="w-4 h-4 text-sky-400" /> Analytics
              </button>

              <button
                onClick={showDailyReportMenu}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-1.5 border border-slate-700/80 transition active:scale-95"
              >
                <BarChart2 className="w-4 h-4 text-amber-400" /> Daily Report
              </button>

              <button
                onClick={resetDay}
                className="col-span-2 bg-rose-950/70 hover:bg-rose-900/80 text-rose-300 border border-rose-800/80 text-xs font-bold py-3 rounded-xl mt-1 active:scale-[0.99] flex items-center justify-center gap-2 transition"
              >
                <CalendarX className="w-4 h-4" /> รีเซ็ตระบบรายวัน
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Utility Footer */}
      <div className="text-center pt-1 pb-4 flex flex-col items-center gap-3">
        <div className="flex gap-2 w-full max-w-[260px]">
          <button
            onClick={clearBrowserData}
            className="flex-1 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-800 text-xs font-bold py-2.5 rounded-xl transition border border-blue-100 dark:border-slate-800 flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> ล้างแคช
          </button>
          <button
            onClick={() => window.location.reload()}
            className="flex-1 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-xs font-bold py-2.5 rounded-xl transition border border-blue-200/70 dark:border-blue-800/60 flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> รีเฟรชแอป
          </button>
        </div>
        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
          Badminton Club · v{APP_VERSION}
        </span>
      </div>
    </div>
  );
}
