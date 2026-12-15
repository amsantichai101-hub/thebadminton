import React, { useState, useEffect, useRef } from 'react';
import {
  Minimize2,
  Check,
  Clock,
  Users,
  Monitor,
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

const Toast = Swal.mixin({
  toast: true,
  position: 'top',
  showConfirmButton: false,
  timer: 2500,
  timerProgressBar: true,
  customClass: {
    container: '!z-[10000]',
    popup:
      '!bg-slate-900/95 dark:!bg-white/95 !backdrop-blur-md !border-0 !shadow-lg !rounded-full !px-4 !py-2 !w-auto !min-w-0 !mt-4',
    title: '!text-xs !font-bold !text-white dark:!text-slate-900 !m-0 !p-0',
    icon: '!hidden',
  },
});

const MODE_LABELS: Record<string, string> = {
  smart: 'Smart',
  balanced: 'Balanced',
  random: 'Random',
  'skill-gap': 'Skill Gap',
  'similar-skill': 'Similar',
  manual: 'Manual',
};

export default function FocusMode(props: any) {
  const {
    state,
    admin,
    setFullscreen,
    getSkillColor,
    startGame,
    loadingCourts,
    refresh,
    globalPreview,
    previewQueue,
    avgMatchDuration = 15,
    theme,
    toggleTheme,
    toggleAutoMatch,
    executeAutoMatch,
    handleApproveAllPending,
  } = props;

  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [showSidebar, setShowSidebar] = useState<boolean>(true);
  const [localClearing, setLocalClearing] = useState<string[]>([]);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [kioskAwake, setKioskAwake] = useState<boolean>(false);
  const kioskWakeLockRef = useRef<any>(null);

  // Live clock ticker (1s)
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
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
      html: `ต้องการจบแมตช์ที่ <b class="text-emerald-600">${court}</b> ใช่หรือไม่?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#059669',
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
  const nowMs = currentTime.getTime();

  const PlayerMagnet = ({ name, skill }: { name: string; skill: number }) => (
    <div className="flex items-center gap-2.5 px-3 py-2.5 bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-slate-200/80 dark:border-slate-700/80 w-full overflow-hidden">
      <div
        className={`w-3.5 h-3.5 rounded-full shrink-0 ${getSkillColor(Math.ceil(skill))}`}
        title={`Lv ${skill}`}
      />
      <div className="text-sm xl:text-base font-extrabold leading-tight truncate text-slate-900 dark:text-white flex-1 text-left">
        {name}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[9999] bg-[#f4f7f6] dark:bg-[#090e14] court-surface flex flex-col overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Top Broadcast Header */}
      <header className="bg-white/95 dark:bg-[#0d141d]/95 border-b border-slate-200/80 dark:border-slate-800 px-4 py-3 flex flex-wrap justify-between items-center gap-3 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black tracking-tight leading-none">LIVE BOARD</h1>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {activeCount}/{totalCourts} สนาม
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                โหมด {MODE_LABELS[state?.matchMode || 'smart'] || 'Smart'}
              </span>
              {kioskAwake && (
                <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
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
          {/* Admin Quick Controls directly on Live Board */}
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
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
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

          <div className="text-right hidden sm:block">
            <div className="text-2xl font-black tabular-nums tracking-tight text-slate-900 dark:text-white leading-none">
              {currentTime.toLocaleTimeString('th-TH', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </div>
          </div>

          <div className="flex gap-1.5">
            {toggleTheme && (
              <button
                onClick={toggleTheme}
                aria-label="สลับโหมดสี"
                className="h-10 w-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition active:scale-95"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>
            )}

            {globalPreview && previewQueue?.length > 0 && (
              <button
                onClick={() => setShowSidebar(!showSidebar)}
                aria-label="แสดงหรือซ่อนแถบคิวถัดไป"
                className={`h-10 px-3 rounded-xl transition active:scale-95 flex items-center justify-center gap-1.5 font-bold text-xs ${
                  showSidebar
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {showSidebar ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                <span className="hidden md:inline">คิวถัดไป</span>
              </button>
            )}

            <button
              onClick={() => setFullscreen(false)}
              aria-label="ออกจากโหมดเต็มจอ"
              className="h-10 px-3 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 rounded-xl transition active:scale-95 flex items-center gap-1.5 text-xs font-bold"
            >
              <Minimize2 className="w-4 h-4" />
              <span className="hidden sm:inline">ออก</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Board Area */}
      <div
        className={`flex-1 p-4 grid grid-cols-1 gap-4 overflow-hidden ${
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
                const elapsedMs = m ? Math.max(0, nowMs - new Date(m.startTime).getTime()) : 0;
                const min = m ? Math.max(0, Math.ceil(elapsedMs / 60000)) : 0;
                const started = m ? elapsedMs / 60000 > 1 : false;

                const isClearing = localClearing.includes(cn);
                const isIncoming = (loadingCourts || []).includes(cn);
                const isLoadingState = isClearing || isIncoming;

                const progressPercent = Math.min((min / avgMatchDuration) * 100, 100);
                const isOvertime = min >= avgMatchDuration;

                return (
                  <div
                    key={cn}
                    className={`relative flex flex-col rounded-3xl border shadow-soft transition-all overflow-hidden ${
                      m && !isLoadingState
                        ? 'border-emerald-200 dark:border-emerald-900/70 bg-white dark:bg-slate-900'
                        : 'border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40'
                    }`}
                  >
                    <div className="relative px-4 py-3 flex justify-between items-center border-b border-slate-100 dark:border-slate-800">
                      <span
                        className={`font-extrabold text-sm flex items-center gap-2 ${
                          m && !isLoadingState
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {m && !isLoadingState ? (
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                        ) : (
                          <MapPin className="w-4 h-4" />
                        )}
                        {cn}
                      </span>

                      {m && !isLoadingState && (
                        <div
                          className={`inline-flex items-center gap-1.5 font-extrabold text-xs px-2.5 py-1 rounded-full tabular-nums ${
                            isOvertime
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300 animate-pulse'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5" /> {min} นาที
                        </div>
                      )}

                      {m && !isLoadingState && (
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-100 dark:bg-slate-800">
                          <div
                            className={`h-full transition-all duration-1000 ${
                              isOvertime ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 p-3 flex flex-col justify-center relative min-h-[180px]">
                      {isLoadingState ? (
                        <div className="flex flex-col items-center justify-center gap-3 animate-pulse">
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-3.5 py-1.5 rounded-full flex items-center gap-2 border border-emerald-200 dark:border-emerald-800">
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            {isClearing ? 'กำลังเคลียร์สนาม...' : 'กำลังจัดผู้เล่น...'}
                          </span>
                          <div className="w-full grid grid-cols-2 gap-2">
                            <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-xl" />
                            <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-xl" />
                            <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-xl" />
                            <div className="h-10 bg-slate-200 dark:bg-slate-800 rounded-xl" />
                          </div>
                        </div>
                      ) : m ? (
                        <div className="flex flex-col h-full justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-2 gap-2 bg-sky-50/75 dark:bg-sky-950/25 p-2 rounded-2xl border border-sky-200/60 dark:border-sky-900/40">
                              <PlayerMagnet name={m.p1Name} skill={m.p1Skill} />
                              <PlayerMagnet name={m.p2Name} skill={m.p2Skill} />
                            </div>

                            <div className="relative flex items-center justify-center py-0.5">
                              <div className="w-full border-t border-dashed border-slate-300 dark:border-slate-700" />
                              <span className="absolute bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[10px] font-black px-2.5 py-0.5 rounded-full">
                                VS
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 bg-rose-50/75 dark:bg-rose-950/25 p-2 rounded-2xl border border-rose-200/60 dark:border-rose-900/40">
                              <PlayerMagnet name={m.p3Name} skill={m.p3Skill} />
                              <PlayerMagnet name={m.p4Name} skill={m.p4Skill} />
                            </div>
                          </div>

                          {admin && (
                            <div className="flex gap-2">
                              {!started && (
                                <button
                                  onClick={() => handleAction(`start-${cn}`, async () => await startGame(cn))}
                                  disabled={loadingId === `start-${cn}`}
                                  className="flex-[0.45] py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl transition active:scale-95"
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
                        <div className="flex-1 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center text-slate-400 dark:text-slate-600 gap-1.5">
                          <Users className="w-8 h-8 opacity-50" />
                          <span className="text-sm font-extrabold">สนามว่าง</span>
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
          <aside className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-3xl p-4 flex flex-col border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-soft lg:col-span-1">
            <div className="flex items-center justify-between mb-3 px-0.5">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                คิวถัดไป
              </h2>
              <span className="bg-emerald-600 text-white px-2.5 py-0.5 rounded-full text-xs font-extrabold">
                {previewQueue.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {previewQueue.map((m: any, idx: number) => (
                <div
                  key={m.matchId || idx}
                  className={`p-3 rounded-2xl border ${
                    m.isManual
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/70'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                      Q #{idx + 1}
                    </span>
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                        m.isManual
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300'
                      }`}
                    >
                      {m.isManual ? 'ล็อกคิวแล้ว' : 'คิวอัตโนมัติ'}
                    </span>
                  </div>

                  {m.isDuplicate && (
                    <div className="bg-amber-100 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-300 text-[10px] font-bold px-2 py-1 mb-2 rounded-lg flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span className="truncate">ซ้ำ: {m.reasons?.join(', ')}</span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="grid grid-cols-2 gap-1.5">
                      {m.teams[0]?.map((p: any) => (
                        <div
                          key={p.id}
                          className={`px-2 py-2 rounded-xl text-xs font-extrabold text-center truncate shadow-sm ${getSkillColor(
                            Math.ceil(p.skill)
                          )}`}
                        >
                          {p.name}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {m.teams[1]?.map((p: any) => (
                        <div
                          key={p.id}
                          className={`px-2 py-2 rounded-xl text-xs font-extrabold text-center truncate shadow-sm ${getSkillColor(
                            Math.ceil(p.skill)
                          )}`}
                        >
                          {p.name}
                        </div>
                      ))}
                    </div>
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
