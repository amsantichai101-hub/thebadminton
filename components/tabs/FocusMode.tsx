import React, { useState, useEffect, useRef } from 'react';
import {
  Minimize2,
  Check,
  Clock,
  RefreshCw,
  MapPin,
  Eye,
  EyeOff,
  Sun,
  Moon,
  AlertTriangle,
  Zap,
  Sparkles,
  Play,
  UserCheck,
} from 'lucide-react';
import Swal from 'sweetalert2';
import { BadmintonBackdrop, ShuttlecockIcon } from '@/components/ShuttlecockIcon';
import { getSkillTheme, formatSkillValue } from '@/lib/skillTheme';

const Toast = Swal.mixin({
  toast: true,
  position: 'top',
  showConfirmButton: false,
  timer: 2500,
  timerProgressBar: true,
  customClass: {
    container: '!z-[10000]',
    popup:
      '!bg-slate-900/95 dark:!bg-white/95 !border-0 !shadow-lg !rounded-full !px-4 !py-2 !w-auto !min-w-0 !mt-4',
    title: '!text-xs !font-bold !text-white dark:!text-slate-900 !m-0 !p-0',
    icon: '!hidden',
  },
});

const MODE_LABELS: Record<string, string> = {
  balanced: 'Balanced',
  'similar-skill': 'Similar',
  'skill-gap': 'Skill Gap',
  random: 'Random',
  manual: 'Manual',
};

function getSidebarNameClass(rawName: string): string {
  const visibleLen = String(rawName || '')
    .trim()
    .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
  if (visibleLen <= 8) return 'text-xs leading-tight';
  if (visibleLen <= 12) return 'text-[11px] leading-tight';
  return 'text-[10px] leading-[1.15]';
}

/** Isolated 1-second clock so the entire court board doesn't re-render every second */
function LiveBoardClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="text-right hidden sm:block">
      <div className="text-2xl font-black tabular-nums tracking-tight text-slate-900 dark:text-white leading-none">
        {now.toLocaleTimeString('th-TH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })}
      </div>
    </div>
  );
}

export default function FocusMode(props: any) {
  const {
    state,
    admin,
    setFullscreen,
    startGame,
    loadingCourts,
    refresh,
    globalPreview,
    previewQueue,
    avgMatchDuration = 20,
    theme,
    toggleTheme,
    toggleAutoMatch,
    executeAutoMatch,
    handleApproveAllPending,
  } = props;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showSidebar, setShowSidebar] = useState<boolean>(true);
  const [localClearing, setLocalClearing] = useState<string[]>([]);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [kioskAwake, setKioskAwake] = useState<boolean>(false);
  const kioskWakeLockRef = useRef<any>(null);

  const playerMoods: Record<string, { emoji: string; label?: string }> = state?.playerMoods || {};

  // Elapsed-minute refresh every 10s so scheduled start time flips smoothly
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  // Auto-acquire Screen Wake Lock for unattended TV / Tablet Live Board
  useEffect(() => {
    let active = true;

    const acquireWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && !document.hidden) {
          const sentinel = await (navigator as any).wakeLock.request('screen');
          if (!active) {
            sentinel.release().catch(() => null);
            return;
          }
          kioskWakeLockRef.current = sentinel;
          setKioskAwake(true);
          sentinel.addEventListener('release', () => {
            if (active) setKioskAwake(false);
          });
        }
      } catch {
        setKioskAwake(false);
      }
    };

    acquireWakeLock();

    const onVisChange = () => {
      if (!document.hidden && !kioskWakeLockRef.current) {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisChange);
      if (kioskWakeLockRef.current) {
        kioskWakeLockRef.current.release().catch(() => null);
        kioskWakeLockRef.current = null;
      }
    };
  }, []);

  const handleSmoothFinish = (court: string) => {
    Swal.fire({
      title: 'จบการแข่งขัน?',
      html: `ต้องการจบแมตช์ที่ <b class="text-blue-600">${court}</b> ใช่หรือไม่?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'จบแมตช์',
      cancelButtonText: 'ยกเลิก',
      reverseButtons: true,
      customClass: {
        container: '!z-[10000]',
      },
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
          Toast.fire({ title: data?.message || 'ไม่สามารถจบแมตช์ได้' });
          return;
        }
        await refresh(false, true);
        if (data?.autoMatched > 0) {
          Toast.fire({ title: `เคลียร์ ${court} และส่งคิวถัดไปลงสนามอัตโนมัติแล้ว` });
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

  const handleAction = async (id: string, actionFunc: () => Promise<void> | void) => {
    if (loadingId) return;
    setLoadingId(id);
    try {
      await actionFunc();
    } finally {
      setLoadingId(null);
    }
  };

  const isSidebarVisible = globalPreview && previewQueue?.length > 0 && showSidebar;
  const activeCount = (state?.playing || []).length;
  const totalCourts = (state?.courtNames || []).length;
  const pendingCount = (state?.pending || []).length;
  const waitingActiveCount = (state?.waiting || []).filter(
    (p: any) => !p.isPaused && !p.is_paused && !String(p.name || '').includes('(พัก)')
  ).length;

  const PlayerMagnet = ({ id, name, skill }: { id?: string; name: string; skill: number }) => {
    const sTheme = getSkillTheme(skill);
    const mood = id ? playerMoods[String(id)] : undefined;
    const visibleLen = String(name || '')
      .trim()
      .replace(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g, '').length;
    const sizeCls =
      visibleLen <= 8
        ? 'text-sm xl:text-base leading-tight'
        : visibleLen <= 13
          ? 'text-xs xl:text-sm leading-tight'
          : 'text-[11px] xl:text-xs leading-[1.15]';

    return (
      <div
        className={`flex items-center justify-between gap-1.5 px-2.5 py-2.5 rounded-2xl w-full ${sTheme.pill}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className={`w-3 h-3 rounded-full shrink-0 ${sTheme.dot}`} title={`Lv ${formatSkillValue(skill)}`} />
          <div className={`${sizeCls} font-extrabold text-left tracking-tight whitespace-normal break-words`}>
            {name}
          </div>
        </div>
        {mood?.emoji && (
          <span className="text-sm shrink-0 leading-none" title={mood.label || mood.emoji}>
            {mood.emoji}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-[9999] court-surface flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      <BadmintonBackdrop />
      {/* Top Broadcast Header */}
      <header className="relative z-10 bg-white/85 dark:bg-[#081226]/88 backdrop-blur-xl border-b border-blue-100 dark:border-blue-400/15 px-4 py-3 flex flex-wrap justify-between items-center gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <img
            src="/icon.png"
            alt="Badminton Club"
            className="w-10 h-10 rounded-2xl shadow-[0_6px_16px_-4px_rgba(37,99,235,0.4)] bg-white shrink-0"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black tracking-tight leading-none text-blue-950 dark:text-white">
                LIVE BOARD
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-sky-300">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-sky-400 animate-pulse" />
                {activeCount}/{totalCourts} สนาม
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                โหมด {MODE_LABELS[state?.matchMode || 'balanced'] || 'Balanced'}
              </span>
              {kioskAwake && (
                <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  <Zap className="w-3 h-3 fill-current" /> จอกันดับเปิดอยู่
                </span>
              )}
            </div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5">
              รอคิว {waitingActiveCount} คน · เวลาเปิดก๊วน {state?.playStartTime || '20:00'} - {state?.playEndTime || '22:30'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {admin && (
            <div className="flex items-center gap-1.5">
              {pendingCount > 0 && handleApproveAllPending && (
                <button
                  onClick={() => handleAction('approve-all', handleApproveAllPending)}
                  disabled={loadingId === 'approve-all'}
                  className="h-9 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold transition active:scale-95 flex items-center gap-1.5 shadow-sm"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>อนุมัติทั้งหมด ({pendingCount})</span>
                </button>
              )}

              {toggleAutoMatch && (
                <button
                  onClick={() =>
                    handleAction('toggle-auto', async () => await toggleAutoMatch(!state?.autoMatch))
                  }
                  disabled={loadingId === 'toggle-auto'}
                  className={`h-9 px-3 rounded-xl text-xs font-extrabold transition active:scale-95 flex items-center gap-1.5 border ${
                    state?.autoMatch
                      ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600'
                      : 'bg-white hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-blue-200/80 dark:border-slate-700'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Auto: {state?.autoMatch ? 'ON' : 'OFF'}</span>
                </button>
              )}

              {executeAutoMatch && activeCount < totalCourts && (
                <button
                  onClick={() => handleAction('fill-free', executeAutoMatch)}
                  disabled={loadingId === 'fill-free'}
                  className="h-9 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold transition active:scale-95 flex items-center gap-1.5 shadow-sm"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">ปล่อยคิวว่าง</span>
                </button>
              )}
            </div>
          )}

          <LiveBoardClock />

          <div className="flex gap-1.5">
            {toggleTheme && (
              <button
                onClick={toggleTheme}
                aria-label="สลับโหมดสี"
                className="h-10 w-10 rounded-xl bg-white hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 border border-blue-200/70 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition active:scale-95"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-blue-600" />}
              </button>
            )}

            {globalPreview && previewQueue?.length > 0 && (
              <button
                onClick={() => setShowSidebar(!showSidebar)}
                aria-label="แสดงหรือซ่อนแถบคิวถัดไป"
                className={`h-10 px-3 rounded-xl transition active:scale-95 flex items-center justify-center gap-1.5 font-bold text-xs border ${
                  showSidebar
                    ? 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/20 dark:text-sky-300 dark:border-blue-400/30'
                    : 'bg-white text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                {showSidebar ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span className="hidden md:inline">คิวถัดไป</span>
              </button>
            )}

            <button
              onClick={() => setFullscreen(false)}
              aria-label="ออกจากโหมดเต็มจอ"
              className="h-10 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition active:scale-95 flex items-center gap-1.5 text-xs font-bold shadow-sm"
            >
              <Minimize2 className="w-4 h-4" />
              <span className="hidden sm:inline">ออก</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Board Area */}
      <div
        className={`relative z-10 flex-1 p-4 grid grid-cols-1 gap-4 overflow-hidden ${
          isSidebarVisible ? 'lg:grid-cols-4 2xl:grid-cols-5' : ''
        }`}
      >
        {/* Active Courts Grid */}
        <div
          className={`overflow-y-auto pr-1 ${
            isSidebarVisible ? 'lg:col-span-3 2xl:col-span-4' : 'col-span-full'
          }`}
        >
          {totalCourts === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-500">
              <MapPin className="w-12 h-12 mb-3 opacity-40" />
              <p className="text-lg font-extrabold">ยังไม่มีข้อมูลสนาม</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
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

                return (
                  <div
                    key={cn}
                    className={`relative flex flex-col rounded-[26px] apple-glass overflow-hidden ${
                      m && !isLoadingState ? 'apple-court-live' : ''
                    }`}
                  >
                    <div className="relative px-4 py-3 flex justify-between items-center border-b border-blue-100/80 dark:border-white/[0.08]">
                      <span
                        className={`font-extrabold text-sm flex items-center gap-2 ${
                          m && !isLoadingState
                            ? 'text-blue-700 dark:text-sky-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {m && !isLoadingState ? (
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              isWaitingForStart
                                ? 'bg-amber-500'
                                : 'bg-blue-600 dark:bg-sky-400 animate-pulse'
                            }`}
                          />
                        ) : (
                          <MapPin className="w-4 h-4 text-blue-500/80" />
                        )}
                        {cn}
                      </span>

                      {m && !isLoadingState && (
                        isWaitingForStart ? (
                          <div className="inline-flex items-center gap-1.5 font-extrabold text-[11px] px-2.5 py-1 rounded-full tabular-nums bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            <Clock className="w-3.5 h-3.5" /> รอเริ่ม {state?.playStartTime || '20:00'} (อีก {waitToStartMin} น.)
                          </div>
                        ) : (
                          <div
                            className={`inline-flex items-center gap-1.5 font-extrabold text-xs px-2.5 py-1 rounded-full tabular-nums ${
                              isOvertime
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 animate-pulse'
                                : 'bg-blue-50 text-blue-800 dark:bg-white/[0.08] dark:text-slate-200'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" /> {min} นาที
                          </div>
                        )
                      )}

                      {m && !isLoadingState && (
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-blue-100 dark:bg-white/[0.07]">
                          <div
                            className={`h-full transition-all duration-700 ${
                              isOvertime ? 'bg-rose-500' : 'bg-gradient-to-r from-blue-600 to-sky-400'
                            }`}
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 p-3 flex flex-col justify-center relative min-h-[180px]">
                      {isLoadingState ? (
                        <div className="flex flex-col items-center justify-center gap-3 animate-pulse">
                          <span className="text-xs font-bold text-blue-700 dark:text-sky-300 bg-blue-50 dark:bg-blue-950/60 px-3.5 py-1.5 rounded-full flex items-center gap-2 border border-blue-200 dark:border-blue-800">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            {isClearing ? 'กำลังเคลียร์สนาม...' : 'กำลังจัดผู้เล่น...'}
                          </span>
                          <div className="w-full grid grid-cols-2 gap-2">
                            <div className="h-10 bg-blue-100/70 dark:bg-slate-800 rounded-xl" />
                            <div className="h-10 bg-blue-100/70 dark:bg-slate-800 rounded-xl" />
                            <div className="h-10 bg-blue-100/70 dark:bg-slate-800 rounded-xl" />
                            <div className="h-10 bg-blue-100/70 dark:bg-slate-800 rounded-xl" />
                          </div>
                        </div>
                      ) : m ? (
                        <div className="flex flex-col h-full justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-2 gap-2 bg-blue-50/75 dark:bg-blue-950/35 p-2 rounded-2xl border border-blue-200/70 dark:border-blue-500/20">
                              <PlayerMagnet id={m.p1Id} name={m.p1Name} skill={m.p1Skill} />
                              <PlayerMagnet id={m.p2Id} name={m.p2Name} skill={m.p2Skill} />
                            </div>

                            <div className="relative flex items-center justify-center py-0.5">
                              <div className="w-full border-t border-dashed border-blue-200 dark:border-blue-400/25" />
                              <span className="absolute bg-blue-700 dark:bg-white text-white dark:text-blue-950 text-[10px] font-black px-2.5 py-0.5 rounded-full">
                                VS
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 bg-sky-50/60 dark:bg-indigo-950/35 p-2 rounded-2xl border border-sky-200/70 dark:border-indigo-400/20">
                              <PlayerMagnet id={m.p3Id} name={m.p3Name} skill={m.p3Skill} />
                              <PlayerMagnet id={m.p4Id} name={m.p4Name} skill={m.p4Skill} />
                            </div>
                          </div>

                          {admin && (
                            <div className="flex gap-2">
                              {!started && (
                                <button
                                  onClick={() => handleAction(`start-${cn}`, async () => await startGame(cn))}
                                  disabled={loadingId === `start-${cn}`}
                                  className="flex-[0.45] py-2 bg-white hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-blue-200/80 dark:border-slate-700 text-xs font-bold rounded-xl transition active:scale-95"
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
                                className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-sm transition active:scale-95 flex justify-center items-center gap-1.5"
                              >
                                <Check className="w-3.5 h-3.5" /> จบแมตช์
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="flex-1 rounded-2xl border border-dashed border-blue-300/70 dark:border-blue-400/25 bg-blue-50/40 dark:bg-blue-950/20 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-2">
                          <div className="w-11 h-11 rounded-2xl bg-blue-100/80 dark:bg-blue-500/15 border border-blue-200/80 dark:border-blue-400/30 flex items-center justify-center text-blue-600 dark:text-sky-300">
                            <ShuttlecockIcon className="w-6 h-6" />
                          </div>
                          <span className="text-sm font-extrabold text-blue-950 dark:text-slate-200">สนามว่าง</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sidebar Next Up Queue */}
        {isSidebarVisible && (
          <aside className="apple-glass rounded-[26px] p-4 flex flex-col overflow-hidden lg:col-span-1">
            <div className="flex items-center justify-between mb-3 px-0.5">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                คิวถัดไป
              </h2>
              <span className="bg-blue-600 text-white px-2.5 py-0.5 rounded-full text-xs font-extrabold">
                {previewQueue.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {previewQueue.map((m: any, idx: number) => (
                <div
                  key={m.matchId || idx}
                  className={`p-3 rounded-2xl border ${
                    m.isManual
                      ? 'bg-blue-50/65 dark:bg-blue-950/35 border-blue-200/80 dark:border-blue-500/30'
                      : 'bg-white/80 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700'
                  }`}
                >
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      Q #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {m.qualityTag && !m.isDuplicate && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-600/10 text-blue-700 dark:bg-blue-500/20 dark:text-sky-300">
                          {m.qualityTag}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                          m.isManual
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200'
                            : 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200'
                        }`}
                      >
                        {m.isManual ? 'ล็อกคิวแล้ว' : 'คิวอัตโนมัติ'}
                      </span>
                    </div>
                  </div>

                  {m.isDuplicate && (
                    <div className="bg-amber-100 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 text-[10px] font-bold px-2 py-1 mb-2 rounded-lg flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span className="truncate">ซ้ำ: {m.reasons?.join(', ')}</span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {[0, 1].map((tIdx) => (
                      <div key={tIdx} className="grid grid-cols-2 gap-1.5">
                        {m.teams[tIdx]?.map((p: any) => {
                          const pt = getSkillTheme(p.skill);
                          const mood = playerMoods[String(p.id)];
                          return (
                            <div
                              key={p.id}
                              className={`px-2 py-2 rounded-xl font-extrabold flex items-center justify-between gap-1 ${pt.pill}`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0 flex-1">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${pt.dot}`}
                                  title={`Lv ${formatSkillValue(p.skill)}`}
                                />
                                <span className={`${getSidebarNameClass(p.name)} whitespace-normal break-words text-left`}>
                                  {p.name}
                                </span>
                              </span>
                              {mood?.emoji && <span className="text-xs shrink-0 leading-none">{mood.emoji}</span>}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
