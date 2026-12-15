import {
  Play,
  Check,
  Clock,
  Swords,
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
} from 'lucide-react';
import React, { useState, useEffect } from 'react';
import Swal from 'sweetalert2';

const Toast = Swal.mixin({
  toast: true,
  position: 'top',
  showConfirmButton: false,
  timer: 2500,
  timerProgressBar: true,
  customClass: {
    popup:
      '!bg-slate-900/95 dark:!bg-white/95 !backdrop-blur-md !border-0 !shadow-lg !rounded-full !px-4 !py-2 !w-auto !min-w-0 !mt-4',
    title: '!text-xs !font-bold !text-white dark:!text-slate-900 !m-0 !p-0',
    icon: '!hidden',
  },
});

const formatSkill = (s: number) => {
  const num = Number(s || 0);
  if (!Number.isFinite(num) || num <= 0) return '-';
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
};

export default function HomeTab(props: any) {
  const {
    activeTab,
    state,
    admin,
    startGame,
    previewQueue,
    globalPreview,
    getSkillColor,
    triggerReshuffle,
    lockQueue,
    confirmSpecificMatch,
    cancelManualMatch,
    openCheckIn,
    openSignOut,
    myProfile,
    getMySkillLevel,
    getSkillName,
    enableNotify,
    toggleEnableNotify,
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
    avgMatchDuration = 15,
    requestNotify: parentRequestNotify,
  } = props;

  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(true);
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [notifyPerm, setNotifyPerm] = useState<string>('granted');
  const [localClearing, setLocalClearing] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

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

    const ticker = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(ticker);
  }, []);

  if (activeTab !== 'home') return null;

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
      html: `ต้องการจบแมตช์ที่ <b class="text-emerald-600">${court}</b> ใช่หรือไม่?<br/><span class="text-xs text-slate-500 mt-1.5 block">ระบบจะเคลียร์สนามและส่งผู้เล่นกลับท้ายคิว${state?.autoMatch ? ' พร้อมปล่อยคิวถัดไปอัตโนมัติ' : ''}</span>`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#059669',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'จบแมตช์',
      cancelButtonText: 'ยกเลิก',
      reverseButtons: true,
    }).then(async (r) => {
      if (!r.isConfirmed) return;

      setLocalClearing((prev) => [...prev, court]);
      try {
        const res = await fetch('/api/finish', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ court }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data?.status === 'error' || data?.ok === false) {
          Toast.fire({ title: data?.message || 'ไม่สามารถจบแมตช์ได้ (ตรวจสอบสิทธิ์แอดมิน)' });
          return;
        }
        await refresh(false, true);
        if (data?.autoMatched > 0) {
          Toast.fire({ title: `เคลียร์ ${court} และจัดคิวใหม่ลงสนามอัตโนมัติแล้ว` });
        } else {
          Toast.fire({ title: `เคลียร์สนาม ${court} เรียบร้อยแล้ว` });
        }
      } catch {
        Toast.fire({ title: 'เกิดข้อผิดพลาดในการจบแมตช์' });
      } finally {
        setTimeout(() => {
          setLocalClearing((prev) => prev.filter((c) => c !== court));
        }, 1200);
      }
    });
  };

  const totalCourts = (state?.courtNames || []).length;
  const activeCourtsCount = (state?.playing || []).length;
  const activeWaitingCount = (state?.waiting || []).filter(
    (p: any) => !p.isPaused && !p.is_paused && !String(p.name || '').includes('(พัก)')
  ).length;
  const myQueueNumber = myWaitIndex !== undefined && myWaitIndex >= 0 ? myWaitIndex + 1 : null;
  const playTimeLabel =
    playStartTime && playEndTime ? `${playStartTime} - ${playEndTime}` : '20:00 - 22:30';
  const isPlayTimeClosed = Boolean(state?.enforcePlayTime && state?.isWithinPlayTime === false);
  const mySkill = getMySkillLevel ? getMySkillLevel() : 0;
  const mySkillRounded = Math.ceil(mySkill || 0);

  // Android/Desktop Chrome can enable Web Push directly in browser; iOS Safari requires Add to Home Screen
  const canPromptPushDirectly = (!isIOS || isStandalone) && notifyPerm === 'default';
  const needsIOSInstallHint = isIOS && !isStandalone;

  return (
    <div className="space-y-5 pt-3 pb-8">
      {/* Club & Personal Status Card */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-soft overflow-hidden">
        {/* Top club metrics bar */}
        <div className="px-4 py-3 bg-gradient-to-r from-emerald-600/[0.07] via-teal-500/[0.04] to-transparent dark:from-emerald-500/15 dark:via-teal-500/5 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
              <Clock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>เวลาเปิดก๊วน {playTimeLabel}</span>
            </span>
            {isPlayTimeClosed && (
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                ปิดรับคิวนอกเวลา
              </span>
            )}
            {state?.autoMatch && (
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70">
                <Sparkles className="w-2.5 h-2.5" />
                Auto
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100/90 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/70">
              <Swords className="w-3 h-3" />
              {activeCourtsCount}/{totalCourts || 0} สนาม
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200/70 dark:border-slate-700">
              <Users className="w-3 h-3" />
              รอคิว {activeWaitingCount}
            </span>
          </div>
        </div>

        {/* Personal check-in / pass strip */}
        <div className="p-4 flex items-center justify-between gap-3">
          {myProfile ? (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center text-base font-extrabold shrink-0 shadow-sm ${getSkillColor(mySkillRounded)}`}
                >
                  {myProfile.name?.charAt(0)?.toUpperCase() || '?'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                      {myProfile.name}
                    </span>
                    {mySkill > 0 && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        Lv {formatSkill(mySkill)}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-xs font-semibold">
                    {myActiveCourt ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        กำลังลงสนาม · {myActiveCourt.court}
                      </span>
                    ) : myPending ? (
                      <span className="text-amber-600 dark:text-amber-400">
                        รออนุมัติเข้าคิวจากแอดมิน
                      </span>
                    ) : myQueueNumber ? (
                      <span className="text-sky-700 dark:text-sky-400">
                        คิวที่ #{myQueueNumber}
                        {estWaitMins > 0 ? ` · รอประมาณ ~${estWaitMins} นาที` : ''}
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">
                        {getSkillName ? getSkillName(mySkillRounded) : 'ลงชื่อแล้ว'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                onClick={openSignOut}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-bold border border-rose-200/70 dark:border-rose-900 transition active:scale-95"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกคิว</span>
              </button>
            </>
          ) : (
            <div className="w-full flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">พร้อมลงสนามหรือยัง?</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isPlayTimeClosed
                    ? `เปิดรับ Check In ช่วงเวลา ${playTimeLabel}`
                    : 'Check In เพื่อจองคิวและรับแจ้งเตือนเมื่อถึงรอบของคุณ'}
                </p>
              </div>
              <button
                onClick={openCheckIn}
                disabled={isPlayTimeClosed && !admin}
                className={`shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-extrabold shadow-sm active:scale-95 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isPlayTimeClosed && !admin
                    ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20'
                }`}
              >
                <LogIn className="w-4 h-4" />
                <span>Check In</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Notification Setup Banners */}
      {enableNotify && (needsIOSInstallHint || canPromptPushDirectly) && (
        <div className="space-y-2">
          {needsIOSInstallHint && (
            <div className="bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-2xl px-4 py-3 flex items-start gap-2.5">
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
            <div className="bg-sky-50/90 dark:bg-sky-950/40 border border-sky-200/80 dark:border-sky-800/60 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-sky-950 dark:text-sky-200">เปิดรับการแจ้งเตือนถึงคิว</p>
                  <p className="text-[11px] text-sky-800/80 dark:text-sky-300/80">ระบบจะเตือนทันทีเมื่อใกล้ถึงรอบและเมื่อลงสนาม</p>
                </div>
              </div>
              <button
                onClick={handleRequestNotify}
                className="bg-sky-600 hover:bg-sky-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold shadow-sm active:scale-95 transition shrink-0"
              >
                เปิดใช้งาน
              </button>
            </div>
          )}
        </div>
      )}

      {/* 1. Active Courts */}
      <section>
        <div className="flex items-center justify-between mb-3 px-0.5">
          <h2 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2 tracking-tight">
            <span className="w-7 h-7 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <Play className="w-3.5 h-3.5 fill-current" />
            </span>
            สนามที่กำลังเล่น
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {activeCourtsCount}
            </span>
          </h2>
        </div>

        {totalCourts === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/50 py-10 px-4 text-center">
            <MapPin className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ยังไม่มีข้อมูลสนาม</p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              เมื่อเชื่อมต่อระบบหรือเพิ่มสนามแล้ว รายชื่อคอร์ทจะแสดงที่นี่
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {(state?.courtNames || []).map((cn: string) => {
              const m = (state?.playing || []).find((p: any) => p.court === cn);
              const elapsedMs = m ? Math.max(0, nowMs - new Date(m.startTime).getTime()) : 0;
              const min = m ? Math.max(0, Math.ceil(elapsedMs / 60000)) : 0;
              const started = m ? elapsedMs / 60000 > 1 : false;

              const isClearing = localClearing.includes(cn);
              const isIncoming = (loadingCourts || []).includes(cn);
              const isLoadingState = isClearing || isIncoming;

              const progressPercent = Math.min((min / avgMatchDuration) * 100, 100);
              const isOvertime = min >= avgMatchDuration;

              const renderPlayerTile = (id: string, name: string, skill: number) => {
                const isMe = id === myProfile?.id;
                return (
                  <div
                    className={`relative bg-white dark:bg-slate-900/90 px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 border transition-all ${
                      isMe
                        ? 'border-amber-400 ring-2 ring-amber-400/50 shadow-sm'
                        : 'border-slate-200/70 dark:border-slate-700/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${getSkillColor(Math.ceil(skill))}`}
                        title={`Lv ${formatSkill(skill)}`}
                      />
                      <span className="text-sm font-extrabold truncate text-slate-900 dark:text-slate-100">
                        {name}
                      </span>
                    </div>
                    {isMe && (
                      <span className="shrink-0 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        คุณ
                      </span>
                    )}
                  </div>
                );
              };

              return (
                <div
                  key={cn}
                  className={`relative overflow-hidden rounded-3xl border transition-all ${
                    m && !isLoadingState
                      ? 'border-emerald-200/90 dark:border-emerald-900/70 bg-white dark:bg-slate-900 shadow-soft'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40'
                  }`}
                >
                  {/* Court Card Header */}
                  <div className="relative px-4 py-2.5 flex justify-between items-center border-b border-slate-100 dark:border-slate-800/80">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full ${
                          m && !isLoadingState
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {m && !isLoadingState ? (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        ) : (
                          <MapPin className="w-3 h-3" />
                        )}
                        {cn}
                      </span>
                    </div>

                    {m && !isLoadingState ? (
                      <div
                        className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full tabular-nums ${
                          isOvertime
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>{min} นาที</span>
                      </div>
                    ) : !isLoadingState ? (
                      <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">ว่าง</span>
                    ) : null}

                    {/* Match elapsed progress bar */}
                    {m && !isLoadingState && (
                      <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-slate-100 dark:bg-slate-800">
                        <div
                          className={`h-full transition-all duration-700 ${
                            isOvertime ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Court Body */}
                  <div className="p-3 min-h-[152px] flex flex-col justify-center">
                    {isLoadingState ? (
                      <div className="space-y-2.5 animate-pulse py-1">
                        <div className="flex justify-center">
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 rounded-full inline-flex items-center gap-1.5 border border-emerald-200/70 dark:border-emerald-800/60">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            {isClearing ? 'กำลังเคลียร์สนาม...' : 'กำลังส่งผู้เล่นลงสนาม...'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                          <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                          <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                          <div className="h-10 bg-slate-100 dark:bg-slate-800 rounded-xl" />
                        </div>
                      </div>
                    ) : m ? (
                      <div className="space-y-3">
                        <div className="space-y-1.5 relative">
                          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-sky-50/75 dark:bg-sky-950/25 border border-sky-200/60 dark:border-sky-900/40">
                            {renderPlayerTile(m.p1Id, m.p1Name, m.p1Skill)}
                            {renderPlayerTile(m.p2Id, m.p2Name, m.p2Skill)}
                          </div>

                          <div className="relative flex items-center justify-center py-0.5">
                            <div className="w-full border-t border-dashed border-slate-300 dark:border-slate-700" />
                            <span className="absolute bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[10px] font-black tracking-wider px-2.5 py-0.5 rounded-full shadow-sm">
                              VS
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-rose-50/75 dark:bg-rose-950/25 border border-rose-200/60 dark:border-rose-900/40">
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
                                className={`flex-[0.45] py-2 text-xs font-bold rounded-xl transition active:scale-95 ${
                                  loadingId === `start-${cn}`
                                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {loadingId === `start-${cn}` ? 'รอ...' : 'เริ่มจับเวลา'}
                              </button>
                            )}
                            <button
                              onClick={() => handleSmoothFinish(cn)}
                              className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-sm transition active:scale-95 flex justify-center items-center gap-1.5"
                            >
                              <Check className="w-3.5 h-3.5" /> จบแมตช์
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="py-7 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 gap-1">
                        <span className="text-xs font-bold">สนามว่าง</span>
                        <span className="text-[11px] opacity-80">พร้อมรับคิวถัดไป</span>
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
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div>
              <h2 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2 tracking-tight">
                <span className="w-7 h-7 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-400 flex items-center justify-center">
                  <Bell className="w-3.5 h-3.5" />
                </span>
                คิวถัดไป
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {previewQueue.length}
                </span>
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 ml-9">
                ซิงค์ตรงกับหน้าจอแอดมินแบบเรียลไทม์ (ลำดับอาจปรับตามความเหมาะสม)
              </p>
            </div>

            {admin && swapSource && (
              <button
                onClick={() => setSwapSource(null)}
                className="shrink-0 inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-200 bg-amber-100 dark:bg-amber-950/70 px-3 py-1.5 rounded-xl border border-amber-300/80 dark:border-amber-700 transition active:scale-95"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                แตะคนที่จะสลับ · ยกเลิก
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {previewQueue.map((m: any, idx: number) => {
              const isSending = loadingId === `send-${m.matchId}`;

              return (
                <div
                  key={m.matchId || idx}
                  className={`relative overflow-hidden rounded-3xl border shadow-soft transition-opacity duration-200 bg-white dark:bg-slate-900 ${
                    m.isManual
                      ? 'border-emerald-200/90 dark:border-emerald-800/70'
                      : 'border-sky-200/90 dark:border-sky-800/70'
                  } ${isSending ? 'opacity-50 pointer-events-none' : ''}`}
                >
                  {/* Preview Header */}
                  <div
                    className={`px-4 py-2.5 flex justify-between items-center border-b ${
                      m.isManual
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-100 dark:border-emerald-900/50'
                        : 'bg-sky-50/70 dark:bg-sky-950/35 border-sky-100 dark:border-sky-900/50'
                    }`}
                  >
                    <span
                      className={`text-xs font-extrabold inline-flex items-center gap-1.5 ${
                        m.isManual
                          ? 'text-emerald-700 dark:text-emerald-300'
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
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200 bg-white/90 dark:bg-slate-800 px-2.5 py-0.5 rounded-full border border-slate-200/70 dark:border-slate-700">
                      Q #{idx + 1}
                    </span>
                  </div>

                  {/* Duplicate warning banner */}
                  {m.isDuplicate && (
                    <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200/80 dark:border-amber-800/60 px-4 py-2 flex flex-col gap-0.5">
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
                  <div className="p-3 space-y-3">
                    <div className="space-y-1.5 relative">
                      {[0, 1].map((teamIdx) => (
                        <React.Fragment key={teamIdx}>
                          <div
                            className={`grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl border ${
                              teamIdx === 0
                                ? 'bg-sky-50/60 dark:bg-sky-950/20 border-sky-100 dark:border-sky-900/40'
                                : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-100 dark:border-rose-900/40'
                            }`}
                          >
                            {m.teams[teamIdx]?.map((p: any) => {
                              const isMe = p.id === myProfile?.id;
                              const isSwapSource = swapSource?.playerId === p.id;
                              const canSwap = Boolean(admin);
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
                                  className={`relative px-2.5 py-2.5 rounded-xl text-sm font-extrabold text-center transition-all flex items-center justify-center gap-1.5 ${
                                    canSwap ? 'cursor-pointer active:scale-95' : 'cursor-default'
                                  } ${getSkillColor(Math.ceil(p.skill))} ${
                                    isMe ? 'ring-2 ring-amber-400 shadow-md' : 'border border-black/10'
                                  } ${isSwapSource ? 'ring-2 ring-white dark:ring-slate-900 scale-[1.03] shadow-lg' : ''}`}
                                >
                                  <span className="truncate">{p.name}</span>
                                </button>
                              );
                            })}
                          </div>
                          {teamIdx === 0 && (
                            <div className="relative flex items-center justify-center py-0.5">
                              <div className="w-full border-t border-dashed border-slate-200 dark:border-slate-700" />
                              <span className="absolute bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 text-[10px] font-black px-2 py-0.5 rounded-full">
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
                              className={`flex-1 py-2 text-white text-xs font-bold rounded-xl shadow-sm transition active:scale-95 ${
                                loadingId === `lock-${m.matchId}`
                                  ? 'bg-sky-400'
                                  : 'bg-sky-600 hover:bg-sky-700'
                              }`}
                            >
                              ล็อกคิวนี้
                            </button>
                            <button
                              onClick={() =>
                                handleAction(`send-${m.matchId}`, async () => await confirmSpecificMatch(m))
                              }
                              disabled={isSending}
                              className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition active:scale-95"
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
                              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition active:scale-95 flex items-center justify-center"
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
                                  async () => await confirmSpecificMatch(m, m.courtName)
                                )
                              }
                              disabled={isSending}
                              className={`flex-1 py-2 text-white text-xs font-bold rounded-xl shadow-sm transition active:scale-95 ${
                                isSending ? 'bg-emerald-400' : 'bg-emerald-600 hover:bg-emerald-700'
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
                              className="px-3 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 rounded-xl transition active:scale-95"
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
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-soft">
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white mb-3 flex items-center gap-2">
              <Settings className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> ตั้งค่าด่วนสำหรับแอดมิน
            </h3>
            <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800/70 px-4 py-3 rounded-2xl border border-slate-200/60 dark:border-slate-700/60">
              <div>
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">ระบบแจ้งเตือนและแถบประกาศ</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">เปิดหรือปิดแถบประกาศและการแจ้งเตือน Push ทั้งหมด</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={enableNotify}
                  onChange={(e) => toggleEnableNotify(e.target.checked)}
                />
                <div className="w-10 h-6 bg-slate-300 dark:bg-slate-700 peer-focus:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600" />
              </label>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
