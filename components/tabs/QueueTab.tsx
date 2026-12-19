import {
  Users,
  UserPlus,
  Search,
  CheckCircle2,
  UserCheck,
  Play,
  Pause,
  Edit3,
  X,
  Check,
  Eye,
  ArrowUp,
  ArrowDown,
  Clock,
  Bell,
} from 'lucide-react';
import { getSkillTheme, formatSkillValue } from '@/lib/skillTheme';

export default function QueueTab(props: any) {
  const {
    activeTab,
    state,
    showAnnouncement,
    queueSubTab,
    setQueueSubTab,
    searchQueue,
    setSearchQueue,
    searchPending,
    setSearchPending,
    admin,
    selected,
    handleMatchSelected,
    selectedPending,
    setSelectedPending,
    handleBulkApprove,
    myProfile,
    manualPreviews,
    autoMatches,
    toggleSelect,
    togglePause,
    handleReorderPlayer,
    openAdminEditPlayer,
    handleAdminCheckout,
    handleApproveProcess,
    handleRejectPlayer,
    openAddMember,
    openNotifyForPlayer,
  } = props;

  if (activeTab !== 'queue') return null;

  const hasAnnouncement = Boolean(
    state?.announcement && (showAnnouncement ?? state?.showAnnouncement !== false)
  );
  const waitingList = state?.waiting || [];
  const pendingList = state?.pending || [];
  const playerMoods: Record<string, { emoji: string; label?: string }> = state?.playerMoods || {};

  const filteredWaiting = waitingList.filter((p: any) =>
    `${p.name} ${p.id}`.toLowerCase().includes(searchQueue.toLowerCase())
  );
  const filteredPending = pendingList.filter((p: any) =>
    `${p.name} ${p.id}`.toLowerCase().includes(searchPending.toLowerCase())
  );

  const currentSearch = queueSubTab === 'waiting' ? searchQueue : searchPending;
  const setCurrentSearch = queueSubTab === 'waiting' ? setSearchQueue : setSearchPending;

  const manualPreviewIds = new Set(
    (manualPreviews || []).flatMap((m: any) => m.teams.flat().map((ap: any) => String(ap.id)))
  );
  const autoPreviewIds = new Set(
    (autoMatches || []).flatMap((m: any) => m.teams.flat().map((ap: any) => String(ap.id)))
  );

  const allPendingSelected =
    filteredPending.length > 0 &&
    filteredPending.every((p: any) => selectedPending.includes(p.id));

  return (
    <div className="animate-in fade-in duration-150 pb-8">
      {/* Sticky Controls Header */}
      <div
        className={`sticky ${
          hasAnnouncement ? 'top-[100px]' : 'top-[64px]'
        } bg-[#f4f8ff]/92 dark:bg-[#050b18]/92 backdrop-blur-xl pt-2 pb-2 z-40 border-b border-blue-100/80 dark:border-white/[0.08] space-y-2`}
      >
        {/* Sub-tab Segmented Control */}
        <div className="grid grid-cols-2 p-1 apple-glass rounded-2xl gap-1">
          <button
            onClick={() => setQueueSubTab('waiting')}
            className={`py-2 text-xs font-extrabold rounded-xl transition flex items-center justify-center gap-1.5 ${
              queueSubTab === 'waiting'
                ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[0_4px_12px_-3px_rgba(37,99,235,0.5)]'
                : 'text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>คิวรอเล่น ({waitingList.length})</span>
          </button>

          <button
            onClick={() => setQueueSubTab('pending')}
            className={`py-2 text-xs font-extrabold rounded-xl transition flex items-center justify-center gap-1.5 ${
              queueSubTab === 'pending'
                ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-[0_4px_12px_-3px_rgba(37,99,235,0.5)]'
                : 'text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-slate-200'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>รออนุมัติ</span>
            {pendingList.length > 0 && (
              <span className="bg-rose-500 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-full leading-none">
                {pendingList.length}
              </span>
            )}
          </button>
        </div>

        {/* Search Bar + Admin Quick Add Member */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-blue-400 pointer-events-none" />
            <input
              type="text"
              placeholder={
                queueSubTab === 'waiting'
                  ? 'ค้นหาชื่อหรือรหัสพนักงานในคิว...'
                  : 'ค้นหาชื่อหรือรหัสผู้รออนุมัติ...'
              }
              value={currentSearch}
              onChange={(e) => setCurrentSearch(e.target.value)}
              className="w-full pl-9 pr-8 py-2 apple-glass rounded-xl text-sm outline-none text-slate-900 dark:text-white placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/60 transition"
            />
            {currentSearch && (
              <button
                onClick={() => setCurrentSearch('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-blue-50 dark:bg-slate-800 text-slate-500 hover:text-slate-700 dark:text-slate-400 flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {admin && openAddMember && (
            <button
              type="button"
              onClick={openAddMember}
              title="เพิ่มสมาชิกเก่า/ใหม่ให้คนที่ไม่มีมือถือ"
              className="shrink-0 px-3 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 text-white text-xs font-extrabold shadow-sm active:scale-95 transition flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              <span className="hidden sm:inline">เพิ่มสมาชิก</span>
            </button>
          )}
        </div>

        {/* Admin Bulk Action Bars */}
        {admin && selected.length > 0 && queueSubTab === 'waiting' && (
          <button
            onClick={handleMatchSelected}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold py-3 rounded-xl shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
          >
            <Users className="w-4 h-4" />
            จัดทีมแทรกคิวถัดไป ({selected.length}/4 คน)
          </button>
        )}

        {admin && queueSubTab === 'pending' && filteredPending.length > 0 && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (allPendingSelected) {
                  setSelectedPending([]);
                } else {
                  setSelectedPending(filteredPending.map((p: any) => p.id));
                }
              }}
              className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 transition shrink-0"
            >
              {allPendingSelected ? 'ยกเลิกเลือกทั้งหมด' : `เลือกทั้งหมด (${filteredPending.length})`}
            </button>

            {selectedPending.length > 0 && (
              <button
                onClick={handleBulkApprove}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold py-2.5 rounded-xl shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                อนุมัติที่เลือก ({selectedPending.length} คน)
              </button>
            )}
          </div>
        )}
      </div>

      {/* Player List */}
      <div className="space-y-2 pt-2.5">
        {queueSubTab === 'waiting' ? (
          waitingList.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-blue-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/40 py-12 text-center flex flex-col items-center gap-2">
              <Users className="w-9 h-9 text-blue-300 dark:text-slate-600" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ยังไม่มีผู้เล่นรอคิว</p>
              <p className="text-xs text-slate-400 dark:text-slate-500">รายชื่อที่อนุมัติแล้วจะมาแสดงเรียงลำดับที่นี่</p>
            </div>
          ) : filteredWaiting.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-blue-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/40 py-10 text-center">
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ไม่พบผู้เล่น "{searchQueue}"</p>
            </div>
          ) : (
            filteredWaiting.map((p: any, i: number) => {
              const originalIdx = waitingList.findIndex((wp: any) => wp.id === p.id);
              const rank = originalIdx !== -1 ? originalIdx + 1 : i + 1;
              const isSel = selected.includes(p.id);
              const isMe = p.id === myProfile?.id;
              const isPaused = Boolean(p.isPaused || p.is_paused || String(p.name || '').includes('(พัก)'));
              const displayName = String(p.name || '').replace(/\s*\(พัก\)\s*/g, '').trim();
              const playCount = Number(p.playCount ?? p.play_count ?? 0);
              const selIndex = selected.indexOf(p.id);
              const teamBadge =
                selIndex !== -1 ? (
                  selIndex < 2 ? (
                    <span className="bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md">
                      Team A
                    </span>
                  ) : (
                    <span className="bg-rose-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md">
                      Team B
                    </span>
                  )
                ) : null;

              const isManualPrev = manualPreviewIds.has(String(p.id));
              const isAutoPrev = autoPreviewIds.has(String(p.id));
              const inPreviewStatus = isManualPrev ? 'จับคู่แล้ว' : isAutoPrev ? 'คิวถัดไป' : null;
              const mood = playerMoods[String(p.id)];
              const pTheme = getSkillTheme(p.skill);
              const queueTimeLabel = (() => {
                const raw = p.ts || p.timestamp;
                if (!raw) return '';
                const d = new Date(raw);
                if (Number.isNaN(d.getTime())) return '';
                return d.toLocaleTimeString('th-TH', {
                  timeZone: 'Asia/Bangkok',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                });
              })();

              return (
                <div
                  key={p.id}
                  onClick={() => {
                    if (!admin || isPaused || inPreviewStatus === 'จับคู่แล้ว') return;
                    toggleSelect(p.id);
                  }}
                  className={`queue-row-opt px-3 py-2.5 rounded-[18px] apple-glass apple-card-hover flex flex-col gap-1.5 ${
                    admin && !isPaused && inPreviewStatus !== 'จับคู่แล้ว'
                      ? 'cursor-pointer hover:border-blue-400/70'
                      : ''
                  } ${inPreviewStatus === 'จับคู่แล้ว' ? 'opacity-95' : ''} ${
                    isSel
                      ? 'ring-2 ring-blue-500 shadow-[0_0_20px_-6px_rgba(37,99,235,0.45)]'
                      : isPaused
                      ? 'opacity-65'
                      : isMe
                      ? 'apple-me-glow'
                      : ''
                  }`}
                >
                  {/* Row 1: Rank + Avatar + Name + Compact Details */}
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-[11px] font-extrabold text-slate-400 dark:text-slate-500 w-5 text-center tabular-nums shrink-0">
                        #{rank}
                      </span>

                      <div
                        className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${pTheme.avatar}`}
                      >
                        {displayName.charAt(0).toUpperCase()}
                      </div>

                      <div className="min-w-0 flex-1 flex items-center gap-1.5">
                        <span
                          className={`text-[13px] font-extrabold truncate ${
                            isPaused
                              ? 'line-through text-slate-500'
                              : 'text-slate-900 dark:text-white'
                          }`}
                        >
                          {displayName}
                        </span>
                        {isMe && (
                          <span className="shrink-0 text-[9px] bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 font-black px-1.5 py-0.5 rounded-full">
                            คุณ
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Right side of Row 1: compact detail metadata */}
                    <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                      {playCount > 0 && (
                        <span
                          title="จำนวนเกมที่เล่นวันนี้"
                          className="px-1.5 py-0.5 rounded-md bg-blue-50/80 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 border border-blue-100/90 dark:border-white/[0.08]"
                        >
                          {playCount} เกม
                        </span>
                      )}
                      {queueTimeLabel && (
                        <span
                          title="เวลาที่ได้รับการอนุมัติ/กลับเข้าคิวรอ (มาก่อนได้เล่นก่อน)"
                          className="inline-flex items-center gap-0.5"
                        >
                          <Clock className="w-2.5 h-2.5" />
                          {queueTimeLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Middle: Badges between Row 1 and Row 2 */}
                  <div className="flex items-center gap-1.5 flex-wrap pl-7">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full ${pTheme.lvBadge}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${pTheme.dot}`} />
                      Lv {formatSkillValue(p.skill)}
                    </span>
                    {isPaused && (
                      <span className="text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/35 font-bold px-1.5 py-0.5 rounded-full">
                        พักคิว
                      </span>
                    )}
                    {teamBadge}
                    {inPreviewStatus && (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 border ${
                          inPreviewStatus === 'จับคู่แล้ว'
                            ? 'bg-blue-600/10 text-blue-700 dark:text-blue-300 border-blue-400/35'
                            : 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-400/35'
                        }`}
                      >
                        <Eye className="w-3 h-3" />
                        {inPreviewStatus}
                      </span>
                    )}
                    {mood?.emoji && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/20 text-blue-800 dark:text-sky-200 border border-blue-200/80 dark:border-blue-400/30">
                        <span>{mood.emoji}</span>
                        {mood.label && <span className="max-w-[96px] truncate">{mood.label}</span>}
                      </span>
                    )}
                  </div>

                  {/* Row 2: Admin Actions */}
                  {admin && (
                    <div
                      className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-blue-100/80 dark:border-white/[0.07]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1">
                        {handleReorderPlayer && !searchQueue && (
                          <>
                            <button
                              onClick={() => handleReorderPlayer(p.id, 'up')}
                              disabled={originalIdx <= 0}
                              title="เลื่อนคิวขึ้น"
                              aria-label={`เลื่อน ${displayName} ขึ้น`}
                              className="h-7 w-7 bg-blue-50 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-30 text-blue-700 dark:text-slate-300 rounded-lg flex items-center justify-center active:scale-95 transition border border-blue-100 dark:border-white/[0.08]"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleReorderPlayer(p.id, 'down')}
                              disabled={originalIdx >= waitingList.length - 1}
                              title="เลื่อนคิวลง"
                              aria-label={`เลื่อน ${displayName} ลง`}
                              className="h-7 w-7 bg-blue-50 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-30 text-blue-700 dark:text-slate-300 rounded-lg flex items-center justify-center active:scale-95 transition border border-blue-100 dark:border-white/[0.08]"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1 flex-wrap justify-end">
                        <button
                          onClick={() => togglePause(p)}
                          title={isPaused ? 'กลับเข้าคิว' : 'พักคิวชั่วคราว'}
                          aria-label={isPaused ? `ให้ ${displayName} กลับเข้าคิว` : `พักคิว ${displayName}`}
                          className="h-7 px-2 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 rounded-lg flex items-center justify-center gap-1 text-[11px] font-bold active:scale-95 transition border border-amber-200/70 dark:border-amber-800/60"
                        >
                          {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                          <span>{isPaused ? 'กลับคิว' : 'พัก'}</span>
                        </button>

                        {openNotifyForPlayer && (
                          <button
                            onClick={() => openNotifyForPlayer(p.id)}
                            title={`ส่งแจ้งเตือนถึง ${displayName}`}
                            aria-label={`ส่งแจ้งเตือนถึง ${displayName}`}
                            className="h-7 px-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 rounded-lg flex items-center justify-center gap-1 text-[11px] font-bold active:scale-95 transition border border-indigo-200/70 dark:border-indigo-800/60"
                          >
                            <Bell className="w-3 h-3" />
                            <span>เตือน</span>
                          </button>
                        )}

                        <button
                          onClick={() => openAdminEditPlayer(p)}
                          title="แก้ไขข้อมูลผู้เล่น"
                          aria-label={`แก้ไข ${displayName}`}
                          className="h-7 px-2 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 rounded-lg flex items-center justify-center gap-1 text-[11px] font-bold active:scale-95 transition border border-sky-200/70 dark:border-sky-800/60"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>แก้</span>
                        </button>

                        <button
                          onClick={() => handleAdminCheckout(p)}
                          title="นำออกจากคิว"
                          aria-label={`นำ ${displayName} ออกจากคิว`}
                          className="h-7 px-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 rounded-lg flex items-center justify-center gap-1 text-[11px] font-bold active:scale-95 transition border border-rose-200/70 dark:border-rose-800/60"
                        >
                          <X className="w-3 h-3" />
                          <span>ออก</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )
        ) : pendingList.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-blue-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/40 py-12 text-center flex flex-col items-center gap-2">
            <UserCheck className="w-9 h-9 text-blue-300 dark:text-slate-600" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ไม่มีรายการรออนุมัติ</p>
            <p className="text-xs text-slate-400 dark:text-slate-500">คำขอ Check In ใหม่จะปรากฏที่นี่</p>
          </div>
        ) : filteredPending.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-blue-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/40 py-10 text-center">
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ไม่พบผู้เล่น "{searchPending}"</p>
          </div>
        ) : (
          filteredPending.map((p: any) => {
            const isChecked = selectedPending.includes(p.id);
            const pTheme = getSkillTheme(p.skill);
            return (
              <div
                key={p.id}
                className={`px-3 py-2.5 rounded-[18px] border flex flex-col gap-1.5 transition ${
                  isChecked
                    ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/40'
                    : 'apple-glass'
                }`}
              >
                {/* Row 1: Select + Avatar + Name + ID Detail */}
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {admin && (
                      <button
                        type="button"
                        aria-label={`เลือก ${p.name}`}
                        onClick={() => {
                          if (!isChecked) setSelectedPending((prev: any) => [...prev, p.id]);
                          else setSelectedPending((prev: any) => prev.filter((id: any) => id !== p.id));
                        }}
                        className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition ${
                          isChecked
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                        }`}
                      >
                        {isChecked && <Check className="w-3 h-3" />}
                      </button>
                    )}

                    <div
                      className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 ${pTheme.avatar}`}
                    >
                      {p.name.charAt(0).toUpperCase()}
                    </div>

                    <span className="text-[13px] font-extrabold text-slate-900 dark:text-white truncate">
                      {p.name}
                    </span>
                  </div>

                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    ID {p.id}
                  </span>
                </div>

                {/* Middle: Badges */}
                <div className="flex items-center gap-1.5 flex-wrap pl-7">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full ${pTheme.lvBadge}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${pTheme.dot}`} />
                    Lv {formatSkillValue(p.skill)}
                  </span>
                  {(!p.playCount || p.playCount === 0) && (
                    <span className="bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] px-2 py-0.5 rounded-full font-bold">
                      ใหม่
                    </span>
                  )}
                </div>

                {/* Row 2: Admin Actions */}
                {admin && (
                  <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-blue-100/80 dark:border-white/[0.07]">
                    <button
                      onClick={() => handleApproveProcess(p)}
                      className="h-7 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[11px] font-bold shadow-sm active:scale-95 transition flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> อนุมัติเข้าคิว
                    </button>
                    <button
                      onClick={() => handleRejectPlayer(p.id)}
                      aria-label={`ปฏิเสธ ${p.name}`}
                      className="h-7 px-2.5 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 rounded-lg text-[11px] font-bold active:scale-95 transition border border-rose-200/70 dark:border-rose-800/60 flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> ปฏิเสธ
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
