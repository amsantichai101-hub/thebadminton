import {
  Check,
  Clock,
  RefreshCw,
  X,
  CheckCircle2,
  Share,
  Bell,
  Settings,
  ArrowRightLeft,
  MapPin,
  Users,
  LogOut,
  LogIn,
  AlertTriangle,
  Sparkles,
  SmilePlus,
  UserPlus,
  Play,
} from 'lucide-react';
import React, { useState, useEffect } from 'react';
import Swal from 'sweetalert2';
import { ShuttlecockIcon } from '@/components/ShuttlecockIcon';
import { getSkillTheme, formatSkillValue, getDisplaySkillNumber } from '@/lib/skillTheme';

const Toast = Swal.mixin({
  toast: true,
  position: 'top',
  showConfirmButton: false,
  timer: 2500,
  timerProgressBar: true,
  customClass: {
    popup:
      '!bg-slate-900/95 dark:!bg-white/95 !border-0 !shadow-lg !rounded-full !px-4 !py-2 !w-auto !min-w-0 !mt-4',
    title: '!text-xs !font-bold !text-white dark:!text-slate-900 !m-0 !p-0',
    icon: '!hidden',
  },
});

const SKILL_LEGEND = [
  { lv: 1, label: 'Lv1' },
  { lv: 2, label: 'Lv2' },
  { lv: 3, label: 'Lv3' },
  { lv: 4, label: 'Lv4' },
  { lv: 5, label: 'Lv5' },
];

const MATCH_MODE_BADGE: Record<string, string> = {
  balanced: 'Balanced',
  'similar-skill': 'Similar',
  'skill-gap': 'Skill Gap',
  random: 'Random',
  manual: 'Manual',
};

/**
 * Computes responsive font size from visible character length (ignoring Thai combining marks)
 * so full player names display without ellipsis truncation.
 */
function getAdaptiveNameClass(rawName: string): string {
  const visibleLen = String(rawName || '')
    .trim()
    .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
  if (visibleLen <= 8) return 'text-[13px] leading-tight';
  if (visibleLen <= 12) return 'text-[11.5px] leading-tight';
  if (visibleLen <= 16) return 'text-[10.5px] leading-tight';
  return 'text-[9.5px] leading-[1.15]';
}

export default function HomeTab(props: any) {
  const {
    activeTab,
    state,
    admin,
    startGame,
    previewQueue,
    globalPreview,
    triggerReshuffle,
    lockQueue,
    confirmSpecificMatch,
    cancelManualMatch,
    openCheckIn,
    openSignOut,
    openAddMember,
    openMemberManager,
    openBroadcastModal,
    openCourtManager,
    executeAutoMatch,
    myProfile,
    getMySkillLevel,
    getSkillName,
    enableNotify,
    toggleEnableNotify,
    showAnnouncement,
    toggleShowAnnouncement,
    openEditAnnouncement,
    toggleAllowPlayerFinish,
    toggleCheckoutReminder,
    swapSource,
    setSwapSource,
    executePlayerSwap,
    loadingCourts,
    refresh,
    playStartTime,
    playEndTime,
    myActiveCourt,
    myPending,
    myWaitIndex,
    estWaitMins,
    avgMatchDuration = 20,
    requestNotify: parentRequestNotify,
    openMoodPicker,
  } = props;

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(true);
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [notifyPerm, setNotifyPerm] = useState<string>('granted');
  const [localClearing, setLocalClearing] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [playerFinishCountdown, setPlayerFinishCountdown] = useState<{
    court: string;
    secondsLeft: number;
  } | null>(null);
  const finishTriggeredRef = React.useRef<string | null>(null);

  useEffect(() => {
    const checkStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator && (navigator as any).standalone === true);
    setIsStandalone(checkStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    if ('Notification' in window) {
      setNotifyPerm(Notification.permission);
    }

    const ticker = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(ticker);
  }, []);

  const executeFinishMatch = React.useCallback(
    async (court: string, playerId?: string) => {
      setLocalClearing((prev) => (prev.includes(court) ? prev : [...prev, court]));
      try {
        const res = await fetch('/api/finish', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(playerId ? { court, playerId } : { court }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.status === 'error' || data?.ok === false) {
          Toast.fire({ title: data?.message || 'ไม่สามารถจบแมตช์ได้' });
          return;
        }
        await refresh(false, true);
        if (data?.autoMatched > 0) {
          Toast.fire({ title: `เคลียร์ ${court} และจัดคิวใหม่ลงสนามอัตโนมัติแล้ว` });
        } else {
          Toast.fire({ title: `จบแมตช์สนาม ${court} เรียบร้อยแล้ว` });
        }
      } catch {
        Toast.fire({ title: 'เกิดข้อผิดพลาดในการจบแมตช์' });
      } finally {
        setTimeout(() => {
          setLocalClearing((prev) => prev.filter((c) => c !== court));
        }, 1200);
      }
    },
    [refresh]
  );

  // Cancel countdown automatically if the match was already finished externally
  useEffect(() => {
    if (!playerFinishCountdown) return;
    const stillPlaying = (state?.playing || []).some(
      (p: any) => p.court === playerFinishCountdown.court
    );
    if (!stillPlaying) {
      finishTriggeredRef.current = null;
      setPlayerFinishCountdown(null);
    }
  }, [state?.playing, playerFinishCountdown]);

  // 10-second cancelable countdown ticker for player self-finish
  useEffect(() => {
    if (!playerFinishCountdown) return;
    if (playerFinishCountdown.secondsLeft <= 0) {
      const targetCourt = playerFinishCountdown.court;
      if (finishTriggeredRef.current === targetCourt) return;
      finishTriggeredRef.current = targetCourt;
      setPlayerFinishCountdown(null);
      executeFinishMatch(targetCourt, myProfile?.id).finally(() => {
        finishTriggeredRef.current = null;
      });
      return;
    }

    const timer = setTimeout(() => {
      setPlayerFinishCountdown((prev) =>
        prev ? { ...prev, secondsLeft: prev.secondsLeft - 1 } : null
      );
    }, 1000);
    return () => clearTimeout(timer);
  }, [playerFinishCountdown, executeFinishMatch, myProfile?.id]);

  if (activeTab !== 'home') return null;

  const playerMoods: Record<string, { emoji: string; label?: string }> = state?.playerMoods || {};
  const myMood = myProfile?.id ? playerMoods[String(myProfile.id)] : undefined;

  const handleRequestNotify = async () => {
    if (parentRequestNotify) {
      await parentRequestNotify();
      if ('Notification' in window) setNotifyPerm(Notification.permission);
      return;
    }
    if ('Notification' in window) {
      const perm = await Notification.requestPermission();
      setNotifyPerm(perm);
    }
  };

  const handleAction = async (id: string, actionFunc: () => Promise<void> | void) => {
    if (loadingId) return;
    setLoadingId(id);
    try {
      await actionFunc();
    } finally {
      setLoadingId(null);
    }
  };

  const handleSmoothFinish = (court: string) => {
    Swal.fire({
      title: 'จบการแข่งขัน?',
      html: `ต้องการจบแมตช์ที่ <b class="text-blue-600">${court}</b> ใช่หรือไม่?<br/><span class="text-xs text-slate-500 mt-1.5 block">ระบบจะเคลียร์สนามและส่งผู้เล่นกลับท้ายคิว${state?.autoMatch ? ' พร้อมปล่อยคิวถัดไปอัตโนมัติ' : ''}</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'จบแมตช์',
      cancelButtonText: 'ยกเลิก',
      reverseButtons: true,
    }).then(async (r) => {
      if (!r.isConfirmed) return;
      await executeFinishMatch(court);
    });
  };

  const handlePlayerFinishPrompt = (court: string) => {
    if (!myProfile?.id) return;
    Swal.fire({
      title: `ตัวแทนสนามยืนยันจบแมตช์?`,
      html: `ต้องการแจ้งจบแมตช์ที่ <b class="text-blue-600">${court}</b> ใช่หรือไม่?<br/><span class="text-xs text-slate-500 mt-1.5 block">เมื่อกดยืนยัน ระบบจะเริ่ม<b>นับถอยหลัง 10 วินาที</b> ก่อนจบแมตช์จริง (สามารถกดยกเลิกได้ระหว่างนับถอยหลัง)</span>`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'ยืนยัน (นับถอยหลัง 10 วิ)',
      cancelButtonText: 'ยังก่อน',
      reverseButtons: true,
    }).then((r) => {
      if (!r.isConfirmed) return;
      finishTriggeredRef.current = null;
      setPlayerFinishCountdown({ court, secondsLeft: 10 });
    });
  };

  const cancelPlayerFinishCountdown = () => {
    finishTriggeredRef.current = null;
    setPlayerFinishCountdown(null);
    Toast.fire({ title: 'ยกเลิกการจบแมตช์เรียบร้อย' });
  };

  const totalCourts = (state?.courtNames || []).length;
  const activeCourtsCount = (state?.playing || []).length;
  const freeCourtsCount = Math.max(0, totalCourts - activeCourtsCount);
  const activeWaitingCount = (state?.waiting || []).filter(
    (p: any) => !p.isPaused && !p.is_paused && !String(p.name || '').includes('(พัก)')
  ).length;
  const myQueueNumber = myWaitIndex !== undefined && myWaitIndex >= 0 ? myWaitIndex + 1 : null;
  const playTimeLabel =
    playStartTime && playEndTime ? `${playStartTime} - ${playEndTime}` : '20:00 - 22:30';
  const isPlayTimeClosed = Boolean(state?.enforcePlayTime && state?.isWithinPlayTime === false);
  const mySkill = getMySkillLevel ? getMySkillLevel() : 0;
  const mySkillDisplay = getDisplaySkillNumber(mySkill);
  const myTheme = getSkillTheme(mySkill);

  const canPromptPushDirectly = (!isIOS || isStandalone) && notifyPerm === 'default';
  const needsIOSInstallHint = isIOS && !isStandalone;

  return (
    <div className="space-y-5 pt-3 pb-8">
      {/* Hero Club & Personal Pass Card (Apple Blue & White) */}
      <section className="relative rounded-[28px] apple-glass overflow-hidden">
        {/* Top club metrics strip */}
        <div className="relative px-4 py-3 bg-gradient-to-r from-blue-600/[0.08] via-sky-500/[0.05] to-transparent dark:from-blue-500/[0.16] dark:via-sky-400/[0.08] border-b border-blue-100/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
              <span>เวลาเปิดก๊วน {playTimeLabel}</span>
            </span>
            {isPlayTimeClosed && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-400/35">
                ปิดรับคิวนอกเวลา
              </span>
            )}
            {state?.autoSessionSchedule && state?.isBeforePlayStart && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-400/35">
                เริ่มนับเวลา {playStartTime || '20:00'} น.
              </span>
            )}
            {state?.autoSessionSchedule && state?.isAfterPlayEnd && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-700 dark:text-slate-300 border border-slate-400/35">
                หมดเวลาตีแล้ว
              </span>
            )}
            {state?.matchMode && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 border border-blue-200/70 dark:border-white/[0.12]">
                {MATCH_MODE_BADGE[state.matchMode] || state.matchMode}
                {state.matchMode !== 'manual' && state.matchRules?.splitSkillZones ? ' · แยกโซน' : ''}
                {state.matchMode !== 'manual' && state.matchRules?.strictSkillDiff1 ? ' · Lv≤1' : ''}
                {state.matchMode !== 'manual' && state.matchRules?.freshPeers ? ' · สลับหน้าใหม่' : ''}
              </span>
            )}
            {state?.autoMatch && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-600/12 text-blue-700 dark:text-sky-300 border border-blue-400/35">
                <Sparkles className="w-2.5 h-2.5" />
                Auto
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-blue-600/10 text-blue-800 dark:text-sky-200 border border-blue-300/60 dark:border-blue-400/35">
              <ShuttlecockIcon className="w-3.5 h-3.5" />
              {activeCourtsCount}/{totalCourts || 0} สนาม
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-white/[0.07] text-slate-700 dark:text-slate-200 border border-blue-200/70 dark:border-white/[0.1]">
              <Users className="w-3 h-3 text-sky-500 dark:text-sky-400" />
              รอคิว {activeWaitingCount}
            </span>
          </div>
        </div>

        {/* Personal Pass Strip */}
        <div className="relative p-4 flex items-center justify-between gap-3">
          {myProfile ? (
            <>
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center text-lg font-black shrink-0 ${myTheme.avatar}`}
                >
                  {myProfile.name?.charAt(0)?.toUpperCase() || '?'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-extrabold text-[15px] text-slate-900 dark:text-white truncate tracking-tight">
                      {myProfile.name}
                    </span>
                    {mySkillDisplay > 0 && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full ${myTheme.lvBadge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${myTheme.dot}`} />
                        Lv {mySkillDisplay}
                      </span>
                    )}
                    {openMoodPicker && (
                      <button
                        type="button"
                        onClick={openMoodPicker}
                        title="ตั้งป้ายอารมณ์วันนี้"
                        className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full border transition active:scale-95 ${
                          myMood
                            ? 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-200/90 dark:bg-blue-500/20 dark:text-sky-200 dark:border-blue-400/35'
                            : 'bg-white hover:bg-blue-50 text-slate-500 border-slate-200/90 dark:bg-white/[0.06] dark:text-slate-300 dark:border-white/[0.12]'
                        }`}
                      >
                        {myMood ? (
                          <>
                            <span>{myMood.emoji}</span>
                            {myMood.label && <span className="max-w-[90px] truncate">{myMood.label}</span>}
                          </>
                        ) : (
                          <>
                            <SmilePlus className="w-3 h-3 text-blue-600 dark:text-sky-400" />
                            <span>อารมณ์วันนี้</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <div className="mt-1 text-xs font-semibold">
                    {myActiveCourt ? (
                      new Date(myActiveCourt.startTime).getTime() > nowMs ? (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                          <Clock className="w-3.5 h-3.5" />
                          ลงคอร์ท {myActiveCourt.court} แล้ว · เริ่มนับเวลา {playStartTime || '20:00'} น.
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-blue-700 dark:text-sky-300">
                          <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-sky-400 animate-pulse" />
                          กำลังลงสนาม · {myActiveCourt.court}
                        </span>
                      )
                    ) : myPending ? (
                      <span className="text-amber-600 dark:text-amber-300">
                        รออนุมัติเข้าคิวจากแอดมิน
                      </span>
                    ) : myQueueNumber ? (
                      <span className="text-blue-700 dark:text-sky-300">
                        คิวที่ #{myQueueNumber}
                        {estWaitMins === 0
                          ? ' · สนามว่างพร้อมลง'
                          : estWaitMins !== null && estWaitMins > 0
                            ? ` · รอประมาณ ~${estWaitMins} นาที`
                            : ''}
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">
                        {getSkillName ? getSkillName(mySkillDisplay) : 'ลงชื่อแล้ว'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                onClick={openSignOut}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-bold border border-rose-200/90 dark:border-rose-400/30 transition active:scale-95"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกคิว</span>
              </button>
            </>
          ) : (
            <div className="w-full flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
                  พร้อมลงคอร์ทหรือยัง?
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isPlayTimeClosed
                    ? `เปิดรับ Check In ช่วงเวลา ${playTimeLabel}`
                    : 'Check In เพื่อเข้าคิวแบดและรับแจ้งเตือนเมื่อถึงรอบของคุณ'}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {((state?.waiting || []).length > 0 || (state?.pending || []).length > 0) && (
                  <button
                    onClick={openSignOut}
                    title="ออกคิวด้วยชื่อหรือรหัส"
                    className="inline-flex items-center gap-1 px-3 py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-bold border border-rose-200/80 dark:border-rose-400/30 transition active:scale-95"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">ออกคิว</span>
                  </button>
                )}
                <button
                  onClick={openCheckIn}
                  disabled={isPlayTimeClosed && !admin}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs font-extrabold active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
                    isPlayTimeClosed && !admin
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-blue-600 via-blue-600 to-sky-500 hover:brightness-110 text-white shadow-[0_8px_20px_-6px_rgba(37,99,235,0.6),inset_0_1px_0_rgba(255,255,255,0.35)]'
                  }`}
                >
                  <LogIn className="w-4 h-4" />
                  <span>Check In</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Notification Setup Banners */}
      {enableNotify && (needsIOSInstallHint || canPromptPushDirectly) && (
        <div className="space-y-2">
          {needsIOSInstallHint && (
            <div className="apple-glass rounded-2xl px-4 py-3 border-amber-300/70 dark:border-amber-500/35 flex items-start gap-2.5">
              <Share className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs leading-snug">
                <p className="font-bold text-amber-950 dark:text-amber-200">ติดตั้งแอปบน iPhone เพื่อรับแจ้งเตือนถึงคิว</p>
                <p className="text-amber-800/90 dark:text-amber-300/80 mt-0.5">
                  กด Share แล้วเลือก <b>Add to Home Screen</b>
                </p>
              </div>
            </div>
          )}

          {canPromptPushDirectly && (
            <div className="apple-glass rounded-2xl px-4 py-3 border-blue-300/70 dark:border-blue-400/35 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-blue-950 dark:text-blue-100">เปิดรับการแจ้งเตือนถึงคิว</p>
                  <p className="text-[11px] text-blue-800/80 dark:text-sky-200/80">ระบบจะเตือนทันทีเมื่อใกล้ถึงรอบและเมื่อลงสนาม</p>
                </div>
              </div>
              <button
                onClick={handleRequestNotify}
                className="bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-[0_6px_14px_-4px_rgba(37,99,235,0.5)] active:scale-95 transition shrink-0"
              >
                เปิดใช้งาน
              </button>
            </div>
          )}
        </div>
      )}

      {/* 1. Active Courts */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3 px-0.5">
          <h2 className="font-extrabold text-[15px] text-slate-900 dark:text-white flex items-center gap-2.5 tracking-tight">
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shadow-[0_6px_14px_-4px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.4)]">
              <ShuttlecockIcon className="w-4 h-4" />
            </span>
            <span>สนามที่กำลังเล่น</span>
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-white dark:bg-white/[0.08] border border-blue-200/80 dark:border-white/[0.1] text-blue-800 dark:text-sky-200">
              {activeCourtsCount}
            </span>
          </h2>
          {(state?.scheduledCourts || []).length > 0 && (
            <button
              type="button"
              onClick={() => admin && openCourtManager && openCourtManager()}
              className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-400/35 ${
                admin ? 'hover:bg-amber-100 cursor-pointer' : 'cursor-default'
              }`}
            >
              <Clock className="w-3 h-3" />
              <span>
                +{state.scheduledCourts[0].courtName} เวลา {state.scheduledCourts[0].activateAt} น.
                {state.scheduledCourts.length > 1 ? ` (+${state.scheduledCourts.length - 1})` : ''}
              </span>
            </button>
          )}
        </div>

        {totalCourts === 0 ? (
          <div className="rounded-[26px] apple-glass py-10 px-4 text-center">
            <MapPin className="w-8 h-8 text-blue-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ยังไม่มีข้อมูลสนาม</p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              เมื่อเชื่อมต่อระบบหรือเพิ่มสนามแล้ว รายชื่อคอร์ทจะแสดงที่นี่
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(state?.courtNames || []).map((cn: string) => {
              const m = (state?.playing || []).find((p: any) => p.court === cn);
              const startMs = m ? new Date(m.startTime).getTime() : 0;
              const isWaitingForStart = Boolean(m && Number.isFinite(startMs) && startMs > nowMs);
              const waitToStartMin = isWaitingForStart
                ? Math.max(1, Math.ceil((startMs - nowMs) / 60000))
                : 0;
              const elapsedMs = m && !isWaitingForStart ? Math.max(0, nowMs - startMs) : 0;
              const min = m && !isWaitingForStart ? Math.max(1, Math.ceil(elapsedMs / 60000)) : 0;
              const started = m && !isWaitingForStart ? elapsedMs / 60000 > 1 : false;

              const isClearing = localClearing.includes(cn);
              const isIncoming = (loadingCourts || []).includes(cn);
              const isLoadingState = isClearing || isIncoming;

              const progressPercent = isWaitingForStart ? 0 : Math.min((min / avgMatchDuration) * 100, 100);
              const isOvertime = !isWaitingForStart && min >= avgMatchDuration;

              const renderPlayerTile = (id: string, name: string, skill: number) => {
                const isMe = id === myProfile?.id;
                const sTheme = getSkillTheme(skill);
                const mood = playerMoods[String(id)];
                return (
                  <div
                    className={`relative px-2 py-2 rounded-2xl flex items-center justify-between gap-1 ${sTheme.pill} ${
                      isMe ? 'apple-me-glow' : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${sTheme.dot}`}
                        title={`Lv ${formatSkillValue(skill)}`}
                      />
                      <span
                        className={`${getAdaptiveNameClass(name)} font-extrabold tracking-tight whitespace-normal break-words text-left`}
                      >
                        {name}
                      </span>
                    </div>
                    {(mood?.emoji || isMe) && (
                      <span className="shrink-0 flex items-center gap-1">
                        {mood?.emoji && (
                          <span
                            className="text-xs leading-none"
                            title={mood.label ? `${mood.emoji} ${mood.label}` : mood.emoji}
                          >
                            {mood.emoji}
                          </span>
                        )}
                        {isMe && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 leading-none">
                            คุณ
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                );
              };

              return (
                <div
                  key={cn}
                  className={`relative overflow-hidden rounded-[26px] apple-glass apple-card-hover ${
                    m && !isLoadingState ? 'apple-court-live' : ''
                  }`}
                >
                  {m && !isLoadingState && (
                    <div
                      aria-hidden="true"
                      className="absolute top-0 inset-x-6 h-[2px] bg-gradient-to-r from-transparent via-blue-500/90 to-transparent"
                    />
                  )}

                  {/* Court Card Header */}
                  <div className="relative px-4 py-3 flex justify-between items-center border-b border-blue-100/80 dark:border-white/[0.07]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1 rounded-full ${
                          m && !isLoadingState
                            ? 'bg-blue-600/12 text-blue-800 dark:text-sky-200 border border-blue-400/40'
                            : 'bg-blue-50/70 dark:bg-white/[0.06] text-slate-600 dark:text-slate-300 border border-blue-100 dark:border-white/[0.1]'
                        }`}
                      >
                        {m && !isLoadingState ? (
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isWaitingForStart
                                ? 'bg-amber-500'
                                : 'bg-blue-600 dark:bg-sky-400 animate-pulse'
                            }`}
                          />
                        ) : (
                          <MapPin className="w-3 h-3 text-blue-500/80 dark:text-sky-400/80" />
                        )}
                        {cn}
                      </span>
                    </div>

                    {m && !isLoadingState ? (
                      isWaitingForStart ? (
                        <div className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full tabular-nums border bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 border-amber-300/80 dark:border-amber-400/40">
                          <Clock className="w-3.5 h-3.5" />
                          <span>รอเริ่ม {playStartTime || '20:00'} น. (อีก {waitToStartMin} น.)</span>
                        </div>
                      ) : (
                        <div
                          className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full tabular-nums border ${
                            isOvertime
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-400/40'
                              : 'bg-white dark:bg-white/[0.07] text-slate-700 dark:text-slate-200 border-blue-100 dark:border-white/[0.1]'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>{min} นาที</span>
                        </div>
                      )
                    ) : !isLoadingState ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-600/85 dark:text-sky-300/85">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                        ว่าง
                      </span>
                    ) : null}

                    {m && !isLoadingState && (
                      <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-blue-100 dark:bg-white/[0.06] overflow-hidden">
                        <div
                          className={`relative h-full transition-all duration-700 apple-shimmer ${
                            isOvertime
                              ? 'bg-gradient-to-r from-rose-500 to-pink-500'
                              : 'bg-gradient-to-r from-blue-600 via-blue-500 to-sky-400'
                          }`}
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Court Body */}
                  <div className="p-3.5 min-h-[146px] flex flex-col justify-center">
                    {isLoadingState ? (
                      <div className="space-y-2.5 animate-pulse py-1">
                        <div className="flex justify-center">
                          <span className="text-xs font-bold text-blue-700 dark:text-sky-300 bg-blue-50 dark:bg-blue-500/15 px-3 py-1 rounded-full inline-flex items-center gap-1.5 border border-blue-200 dark:border-blue-400/35">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            {isClearing ? 'กำลังเคลียร์สนาม...' : 'กำลังส่งผู้เล่นลงสนาม...'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="h-10 bg-blue-100/60 dark:bg-white/[0.06] rounded-2xl" />
                          <div className="h-10 bg-blue-100/60 dark:bg-white/[0.06] rounded-2xl" />
                          <div className="h-10 bg-blue-100/60 dark:bg-white/[0.06] rounded-2xl" />
                          <div className="h-10 bg-blue-100/60 dark:bg-white/[0.06] rounded-2xl" />
                        </div>
                      </div>
                    ) : m ? (
                      <div className="space-y-3">
                        <div className="space-y-2 relative">
                          {/* Team A Court Half */}
                          <div className="grid grid-cols-2 gap-2 p-2 rounded-[20px] bg-blue-50/70 dark:bg-blue-500/[0.1] border border-blue-200/75 dark:border-blue-400/20">
                            {renderPlayerTile(m.p1Id, m.p1Name, m.p1Skill)}
                            {renderPlayerTile(m.p2Id, m.p2Name, m.p2Skill)}
                          </div>

                          {/* Badminton Net Divider */}
                          <div className="relative flex items-center justify-center py-0.5">
                            <div className="w-full h-[1px] bg-gradient-to-r from-transparent via-blue-300/80 dark:via-blue-400/35 to-transparent" />
                            <span className="absolute inline-flex items-center gap-1 bg-blue-700 dark:bg-white text-white dark:text-blue-950 text-[10px] font-black tracking-wider px-2.5 py-0.5 rounded-full shadow-sm">
                              <ShuttlecockIcon className="w-3 h-3 text-sky-300 dark:text-blue-600" />
                              VS
                            </span>
                          </div>

                          {/* Team B Court Half */}
                          <div className="grid grid-cols-2 gap-2 p-2 rounded-[20px] bg-sky-50/60 dark:bg-indigo-500/[0.1] border border-sky-200/75 dark:border-indigo-400/20">
                            {renderPlayerTile(m.p3Id, m.p3Name, m.p3Skill)}
                            {renderPlayerTile(m.p4Id, m.p4Name, m.p4Skill)}
                          </div>
                        </div>

                        {admin && (
                          <div className="flex gap-2 pt-1">
                            {!started && (
                              <button
                                onClick={() => handleAction(`start-${cn}`, async () => await startGame(cn))}
                                disabled={loadingId === `start-${cn}`}
                                className={`flex-[0.45] py-2 text-xs font-bold rounded-xl border transition active:scale-95 ${
                                  loadingId === `start-${cn}`
                                    ? 'bg-slate-100 dark:bg-white/[0.05] text-slate-400 border-transparent'
                                    : 'bg-white hover:bg-blue-50 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-100 border-blue-200/80 dark:border-white/[0.1]'
                                }`}
                              >
                                {loadingId === `start-${cn}`
                                  ? 'รอ...'
                                  : isWaitingForStart
                                    ? 'เริ่มตีก่อนเวลา'
                                    : 'เริ่มจับเวลา'}
                              </button>
                            )}
                            <button
                              onClick={() => handleSmoothFinish(cn)}
                              className="flex-1 py-2 bg-gradient-to-r from-rose-500 to-red-600 hover:brightness-110 text-white text-xs font-bold rounded-xl shadow-[0_6px_14px_-4px_rgba(225,29,72,0.5)] transition active:scale-95 flex justify-center items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" /> จบแมตช์
                            </button>
                          </div>
                        )}

                        {!admin &&
                          state?.allowPlayerFinish &&
                          myProfile?.id &&
                          [m.p1Id, m.p2Id, m.p3Id, m.p4Id].includes(myProfile.id) && (
                            <div className="pt-1">
                              {playerFinishCountdown?.court === cn ? (
                                <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-500/50 space-y-2">
                                  <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-rose-800 dark:text-rose-200">
                                    <span className="flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 animate-pulse" />
                                      กำลังจบแมตช์ในอีก {playerFinishCountdown.secondsLeft} วินาที...
                                    </span>
                                    <span className="tabular-nums font-black text-rose-600 dark:text-rose-300">
                                      {playerFinishCountdown.secondsLeft}s
                                    </span>
                                  </div>
                                  <div className="w-full h-1.5 rounded-full bg-rose-200 dark:bg-rose-900 overflow-hidden">
                                    <div
                                      className="h-full bg-rose-600 dark:bg-rose-400 transition-all duration-1000 linear"
                                      style={{
                                        width: `${Math.max(0, (playerFinishCountdown.secondsLeft / 10) * 100)}%`,
                                      }}
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={cancelPlayerFinishCountdown}
                                    className="w-full py-2 px-3 rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-900 dark:text-white border border-rose-300 dark:border-rose-500/40 text-xs font-extrabold transition active:scale-95 flex items-center justify-center gap-1.5"
                                  >
                                    <X className="w-3.5 h-3.5 text-rose-600" />
                                    <span>ยกเลิกการจบแมตช์</span>
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handlePlayerFinishPrompt(cn)}
                                  className="w-full py-2.5 bg-gradient-to-r from-rose-500 to-red-600 hover:brightness-110 text-white text-xs font-extrabold rounded-xl shadow-[0_6px_14px_-4px_rgba(225,29,72,0.45)] transition active:scale-95 flex justify-center items-center gap-1.5"
                                >
                                  <Check className="w-3.5 h-3.5" /> จบแมตช์ (ตัวแทนสนาม)
                                </button>
                              )}
                            </div>
                          )}
                      </div>
                    ) : (
                      /* Sleek Empty Court Blueprint (Blue & White) */
                      <div className="relative py-6 px-4 rounded-2xl border border-dashed border-blue-300/70 dark:border-blue-400/25 bg-gradient-to-b from-blue-50/60 to-white dark:from-blue-500/[0.06] dark:to-transparent flex flex-col items-center justify-center gap-1.5 overflow-hidden">
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-6 top-1/2 border-t border-dashed border-blue-300/45 dark:border-blue-400/20"
                        />
                        <div className="relative w-9 h-9 rounded-2xl bg-blue-100/80 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 flex items-center justify-center text-blue-600 dark:text-sky-300">
                          <ShuttlecockIcon className="w-4 h-4" />
                        </div>
                        <span className="relative text-xs font-extrabold text-blue-950 dark:text-slate-200">
                          สนามว่าง
                        </span>
                        <span className="relative text-[11px] font-medium text-slate-400 dark:text-slate-400">
                          พร้อมรับคิวถัดไป
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Preview Queue (Single Source of Truth from Server) */}
      {globalPreview && previewQueue && previewQueue.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex flex-col gap-2 px-0.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-extrabold text-[15px] text-slate-900 dark:text-white flex items-center gap-2.5 tracking-tight">
                  <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-[0_6px_14px_-4px_rgba(37,99,235,0.5),inset_0_1px_0_rgba(255,255,255,0.4)]">
                    <Bell className="w-4 h-4" />
                  </span>
                  <span>คิวถัดไป</span>
                  <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-white dark:bg-white/[0.08] border border-blue-200/80 dark:border-white/[0.1] text-blue-800 dark:text-sky-200">
                    {previewQueue.length}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 ml-10">
                  ซิงค์ตรงกับหน้าจอแอดมินแบบเรียลไทม์ (ลำดับอาจปรับตามความเหมาะสม)
                </p>
              </div>

              {admin && swapSource && (
                <button
                  onClick={() => setSwapSource(null)}
                  className="shrink-0 inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-400/20 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-400/50 transition active:scale-95"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  แตะคนที่จะสลับ · ยกเลิก
                </button>
              )}
            </div>

            {/* Compact Blue-White Skill Legend */}
            <div className="ml-10 flex items-center gap-2 flex-wrap">
              {SKILL_LEGEND.map(({ lv, label }) => {
                const t = getSkillTheme(lv);
                return (
                  <span
                    key={lv}
                    className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-white/[0.05] border border-blue-100 dark:border-white/[0.08] text-slate-600 dark:text-slate-300"
                  >
                    <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                    {label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {previewQueue.map((m: any, idx: number) => {
              const isSending = loadingId === `send-${m.matchId}`;
              const hasMeInMatch = m.teams
                ?.flat()
                .some((p: any) => String(p.id) === String(myProfile?.id));

              return (
                <div
                  key={m.matchId || idx}
                  className={`relative overflow-hidden rounded-[26px] apple-glass apple-card-hover ${
                    m.isManual ? 'apple-queue-confirmed' : 'apple-queue-auto'
                  } ${
                    hasMeInMatch
                      ? 'ring-2 ring-amber-400/80 shadow-[0_12px_28px_-10px_rgba(245,158,11,0.3)]'
                      : ''
                  } ${isSending ? 'opacity-50 pointer-events-none' : ''}`}
                >
                  <div
                    aria-hidden="true"
                    className={`absolute top-0 inset-x-8 h-[2px] bg-gradient-to-r from-transparent ${
                      hasMeInMatch
                        ? 'via-amber-400/95'
                        : m.isManual
                        ? 'via-blue-600/90'
                        : 'via-sky-400/90'
                    } to-transparent`}
                  />

                  {/* Preview Header */}
                  <div
                    className={`px-4 py-2.5 flex justify-between items-center border-b ${
                      m.isManual
                        ? 'bg-blue-600/[0.08] dark:bg-blue-500/[0.12] border-blue-200/70 dark:border-blue-400/[0.18]'
                        : 'bg-sky-500/[0.07] dark:bg-sky-400/[0.08] border-sky-200/60 dark:border-sky-400/[0.15]'
                    }`}
                  >
                    <span
                      className={`text-xs font-extrabold inline-flex items-center gap-1.5 ${
                        m.isManual
                          ? 'text-blue-700 dark:text-blue-300'
                          : 'text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {isSending ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : m.isManual ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      {isSending ? 'กำลังดำเนินการ...' : m.isManual ? 'ยืนยันคิวแล้ว' : 'คิวอัตโนมัติ'}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {m.qualityTag && !m.isDuplicate && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-600/10 text-blue-700 dark:bg-blue-500/20 dark:text-sky-300 border border-blue-300/60 dark:border-blue-400/30">
                          {m.qualityTag}
                        </span>
                      )}
                      {hasMeInMatch && (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950">
                          รอบของคุณ
                        </span>
                      )}
                      <span className="text-xs font-extrabold text-blue-900 dark:text-slate-100 bg-white dark:bg-white/[0.1] px-2.5 py-0.5 rounded-full border border-blue-200/80 dark:border-white/[0.14] tabular-nums">
                        Q #{idx + 1}
                      </span>
                    </div>
                  </div>

                  {/* Duplicate warning banner */}
                  {m.isDuplicate && (
                    <div className="bg-amber-50 dark:bg-amber-500/12 border-b border-amber-300/60 dark:border-amber-400/35 px-4 py-2 flex flex-col gap-0.5">
                      <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        คู่นี้ซ้ำกับประวัติวันนี้
                      </span>
                      {m.reasons && m.reasons.length > 0 && (
                        <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300/90 leading-snug">
                          {m.reasons.join(', ')}
                        </span>
                      )}
                      {admin && (
                        <span className="text-[11px] text-amber-700/90 dark:text-amber-400/90 mt-0.5">
                          แตะชื่อเพื่อสลับผู้เล่น หรือกดสุ่มใหม่ด้านล่าง
                        </span>
                      )}
                    </div>
                  )}

                  {/* Teams */}
                  <div className="p-3.5 space-y-3">
                    <div className="space-y-2 relative">
                      {[0, 1].map((teamIdx) => (
                        <React.Fragment key={teamIdx}>
                          <div
                            className={`grid grid-cols-2 gap-2 p-2 rounded-[20px] border ${
                              teamIdx === 0
                                ? 'bg-blue-50/70 dark:bg-blue-500/[0.09] border-blue-200/75 dark:border-blue-400/20'
                                : 'bg-sky-50/60 dark:bg-indigo-500/[0.09] border-sky-200/75 dark:border-indigo-400/20'
                            }`}
                          >
                            {m.teams[teamIdx]?.map((p: any) => {
                              const isMe = p.id === myProfile?.id;
                              const isSwapSource = swapSource?.playerId === p.id;
                              const canSwap = Boolean(admin);
                              const pTheme = getSkillTheme(p.skill);
                              const mood = playerMoods[String(p.id)];

                              return (
                                <button
                                  type="button"
                                  key={p.id}
                                  disabled={!canSwap}
                                  onClick={() => {
                                    if (!canSwap) return;
                                    if (swapSource) {
                                      executePlayerSwap(m.matchId, p.id);
                                    } else {
                                      setSwapSource({ matchId: m.matchId, playerId: p.id });
                                    }
                                  }}
                                  className={`relative px-2 py-2.5 rounded-2xl font-extrabold transition flex items-center justify-between gap-1 ${
                                    canSwap ? 'cursor-pointer hover:brightness-95 active:scale-95' : 'cursor-default'
                                  } ${pTheme.pill} ${
                                    isMe ? 'apple-me-glow' : ''
                                  } ${
                                    isSwapSource
                                      ? 'ring-2 ring-blue-600 dark:ring-sky-300 scale-[1.03] shadow-lg'
                                      : ''
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5 min-w-0 flex-1">
                                    <span
                                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${pTheme.dot}`}
                                      title={`Lv ${formatSkillValue(p.skill)}`}
                                    />
                                    <span
                                      className={`${getAdaptiveNameClass(p.name)} tracking-tight whitespace-normal break-words text-left`}
                                    >
                                      {p.name}
                                    </span>
                                  </span>
                                  {(mood?.emoji || isMe) && (
                                    <span className="shrink-0 flex items-center gap-1">
                                      {mood?.emoji && (
                                        <span
                                          className="text-xs leading-none"
                                          title={mood.label ? `${mood.emoji} ${mood.label}` : mood.emoji}
                                        >
                                          {mood.emoji}
                                        </span>
                                      )}
                                      {isMe && (
                                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 leading-none">
                                          คุณ
                                        </span>
                                      )}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                          {teamIdx === 0 && (
                            <div className="relative flex items-center justify-center py-0.5">
                              <div className="w-full h-[1px] bg-gradient-to-r from-transparent via-blue-200 dark:via-white/[0.16] to-transparent" />
                              <span className="absolute inline-flex items-center gap-1 bg-blue-700 dark:bg-white text-white dark:text-blue-950 text-[10px] font-black px-2.5 py-0.5 rounded-full shadow-sm">
                                <ShuttlecockIcon className="w-3 h-3 text-sky-300 dark:text-blue-600" />
                                VS
                              </span>
                            </div>
                          )}
                        </React.Fragment>
                      ))}
                    </div>

                    {admin && (
                      <div className="flex gap-2 pt-1">
                        {!m.isManual ? (
                          <>
                            <button
                              onClick={() => handleAction(`lock-${m.matchId}`, async () => await lockQueue(m))}
                              disabled={loadingId === `lock-${m.matchId}`}
                              className={`flex-1 py-2 text-white text-xs font-bold rounded-xl shadow-[0_6px_14px_-4px_rgba(14,165,233,0.5)] transition active:scale-95 ${
                                loadingId === `lock-${m.matchId}`
                                  ? 'bg-sky-400'
                                  : 'bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110'
                              }`}
                            >
                              ล็อกคิวนี้
                            </button>
                            <button
                              onClick={() =>
                                handleAction(`send-${m.matchId}`, async () => await confirmSpecificMatch(m))
                              }
                              disabled={isSending}
                              className="flex-1 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110 text-white text-xs font-bold rounded-xl shadow-[0_6px_14px_-4px_rgba(37,99,235,0.5)] transition active:scale-95"
                            >
                              ส่งลงสนาม
                            </button>
                            <button
                              onClick={() =>
                                handleAction(`reshuffle-${m.matchId}`, async () => await triggerReshuffle(m))
                              }
                              disabled={loadingId === `reshuffle-${m.matchId}`}
                              aria-label="สุ่มใหม่"
                              title="สุ่มคู่ใหม่"
                              className="px-3 py-2 bg-white hover:bg-blue-50 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-blue-200/80 dark:border-white/[0.1] text-slate-700 dark:text-slate-100 text-xs font-bold rounded-xl transition active:scale-95 flex items-center justify-center"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() =>
                                handleAction(
                                  `send-${m.matchId}`,
                                  async () =>
                                    await confirmSpecificMatch(
                                      m,
                                      m.courtName && (state?.courtNames || []).includes(m.courtName)
                                        ? m.courtName
                                        : undefined
                                    )
                                )
                              }
                              disabled={isSending}
                              className={`flex-1 py-2 text-white text-xs font-bold rounded-xl shadow-[0_6px_14px_-4px_rgba(37,99,235,0.5)] transition active:scale-95 ${
                                isSending
                                  ? 'bg-blue-400'
                                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:brightness-110'
                              }`}
                            >
                              ส่งลงสนาม
                            </button>
                            <button
                              onClick={() =>
                                handleAction(`cancel-${m.matchId}`, async () => await cancelManualMatch(m))
                              }
                              disabled={loadingId === `cancel-${m.matchId}`}
                              aria-label="ยกเลิกคิวนี้"
                              className="px-3 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-400/35 rounded-xl transition active:scale-95"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Admin Quick Settings */}
      {admin && (
        <section className="pt-2">
          <div className="apple-glass rounded-[26px] p-4">
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Settings className="w-4 h-4 text-blue-600 dark:text-sky-400" /> ตั้งค่าด่วนสำหรับแอดมิน
            </h3>
            <div className="space-y-2.5">
              <div className="flex items-center justify-between bg-blue-50/60 dark:bg-white/[0.04] px-4 py-3 rounded-2xl border border-blue-100 dark:border-white/[0.08]">
                <div>
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">ระบบแจ้งเตือน (Push)</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">เปิดหรือปิดการส่งแจ้งเตือน Push ทั้งหมด (แยกจากแถบประกาศ)</div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={enableNotify}
                    onChange={(e) => toggleEnableNotify(e.target.checked)}
                  />
                  <div className="w-10 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600" />
                </label>
              </div>

              {toggleShowAnnouncement && (
                <div className="flex items-center justify-between gap-2 bg-blue-50/60 dark:bg-white/[0.04] px-4 py-3 rounded-2xl border border-blue-100 dark:border-white/[0.08]">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 flex-wrap">
                      <span>แถบประกาศสีฟ้าด้านบน</span>
                      {openEditAnnouncement && (
                        <button
                          type="button"
                          onClick={openEditAnnouncement}
                          className="text-[10px] font-bold text-blue-700 dark:text-sky-300 underline underline-offset-2"
                        >
                          แก้ข้อความ
                        </button>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {state?.announcement
                        ? `ข้อความ: ${state.announcement}`
                        : 'เปิด-ปิดอิสระจากระบบแจ้งเตือน (ยังไม่มีข้อความประกาศ)'}
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={Boolean(showAnnouncement)}
                      onChange={(e) => toggleShowAnnouncement(e.target.checked)}
                    />
                    <div className="w-10 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500" />
                  </label>
                </div>
              )}

              {toggleAllowPlayerFinish && (
                <div className="flex items-center justify-between bg-blue-50/60 dark:bg-white/[0.04] px-4 py-3 rounded-2xl border border-blue-100 dark:border-white/[0.08]">
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">ให้สมาชิกในเกมกดจบแมตช์เอง</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">ตัวแทนในสนามกดจบได้ พร้อมคอนเฟิร์มและนับถอยหลัง 10 วิให้ยกเลิก</div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={Boolean(state?.allowPlayerFinish)}
                      onChange={(e) => toggleAllowPlayerFinish(e.target.checked)}
                    />
                    <div className="w-10 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-500" />
                  </label>
                </div>
              )}

              {toggleCheckoutReminder && (
                <div className="flex items-center justify-between bg-blue-50/60 dark:bg-white/[0.04] px-4 py-3 rounded-2xl border border-blue-100 dark:border-white/[0.08]">
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">เตือนออกคิวทุก 30 นาที</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">แจ้งเตือนผู้เล่นในคิวไม่ให้ลืมกดออกหากเลิกเล่นแล้ว</div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={Boolean(state?.checkoutReminderEnabled)}
                      onChange={(e) => toggleCheckoutReminder(e.target.checked)}
                    />
                    <div className="w-10 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-500" />
                  </label>
                </div>
              )}

              {(executeAutoMatch || openAddMember || openCourtManager || openMemberManager) && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {executeAutoMatch && (
                    <button
                      type="button"
                      disabled={
                        loadingId === 'quick-auto-match' ||
                        freeCourtsCount === 0 ||
                        (activeWaitingCount < 4 && (previewQueue?.length || 0) === 0)
                      }
                      onClick={() =>
                        handleAction('quick-auto-match', async () => await executeAutoMatch())
                      }
                      className="col-span-2 py-3 px-3.5 rounded-xl bg-gradient-to-r from-blue-600 via-blue-600 to-sky-500 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-extrabold shadow-[0_6px_16px_-4px_rgba(37,99,235,0.45)] flex items-center justify-center gap-2 transition active:scale-[0.99]"
                    >
                      {loadingId === 'quick-auto-match' ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4 fill-current" />
                      )}
                      <span>
                        {freeCourtsCount > 0
                          ? `ปล่อยคิวลงสนามว่างทันที (ว่าง ${freeCourtsCount} คอร์ท)`
                          : 'ปล่อยคิวลงสนามว่างทันที (สนามเต็มทุกคอร์ท)'}
                      </span>
                    </button>
                  )}
                  {openAddMember && (
                    <button
                      type="button"
                      onClick={openAddMember}
                      className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> เพิ่มสมาชิกแทน
                    </button>
                  )}
                  {openCourtManager && (
                    <button
                      type="button"
                      onClick={openCourtManager}
                      className="py-2.5 px-3 rounded-xl bg-white hover:bg-blue-50 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-800 dark:text-slate-100 border border-blue-200/80 dark:border-white/[0.1] text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
                    >
                      <Settings className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" /> จัดการ/ตั้งเวลาคอร์ท
                    </button>
                  )}
                  {openMemberManager && (
                    <button
                      type="button"
                      onClick={openMemberManager}
                      className="py-2.5 px-3 rounded-xl bg-white hover:bg-blue-50 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-800 dark:text-slate-100 border border-blue-200/80 dark:border-white/[0.1] text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
                    >
                      <Users className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" /> จัดการสมาชิกทั้งหมด
                    </button>
                  )}
                  {openBroadcastModal && (
                    <button
                      type="button"
                      onClick={openBroadcastModal}
                      className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
                    >
                      <Bell className="w-3.5 h-3.5" /> แจ้งเตือน (ระบุคน/กลุ่ม)
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
