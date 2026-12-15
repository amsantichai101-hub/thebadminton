import {
  User,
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
} from 'lucide-react';

const formatSkill = (s: number) => {
  const num = Number(s || 0);
  if (!Number.isFinite(num) || num <= 0) return '-';
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
};

export default function ProfileTab(props: any) {
  const {
    activeTab,
    myProfile,
    openCheckIn,
    getSkillColor,
    getMySkillLevel,
    getSkillName,
    realPlayCount,
    realPlayTime,
    openSignOut,
    myPlayHistory,
    admin,
    auth,
    logout,
    state,
    globalPreview,
    playStartTime,
    setPlayStartTime,
    playEndTime,
    setPlayEndTime,
    savePlayTime,
    matchMode,
    updateMatchMode,
    toggleAutoMatch,
    toggleAutoApprove,
    toggleEnforcePlayTime,
    executeAutoMatch,
    openBroadcastModal,
    openAddMember,
    openCourtManager,
    setFullscreen,
    exportRegisteredToday,
    showAnalyticsMenu,
    showDailyReportMenu,
    resetDay,
    clearBrowserData,
    APP_VERSION,
    toggleGlobalPreviewState,
  } = props;

  if (activeTab !== 'profile') return null;

  const rawSkill = getMySkillLevel ? getMySkillLevel() : 0;
  const skillLevel = Math.ceil(rawSkill || 0);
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
    <div className="animate-in fade-in duration-200 pt-3 pb-8 space-y-5">
      <h2 className="font-extrabold text-base text-slate-900 dark:text-white px-0.5">โปรไฟล์ส่วนตัว</h2>

      {!myProfile ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-6 text-center shadow-soft flex flex-col items-center gap-3">
          <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/60 dark:border-emerald-800/60 rounded-2xl flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <User className="w-8 h-8" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-slate-900 dark:text-white">ยังไม่ได้ Check In เข้าคิว</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              ลงชื่อเพื่อดูสถิติการเล่นวันนี้และรับการแจ้งเตือนเมื่อถึงคิว
            </p>
          </div>
          <button
            onClick={openCheckIn}
            className="w-full max-w-xs mt-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm py-3 rounded-xl active:scale-95 transition shadow-sm flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4" /> Check In เข้าคิว
          </button>
        </div>
      ) : (
        <>
          {/* Player Profile Card */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-5 shadow-soft relative overflow-hidden">
            <div className="absolute top-0 right-0 w-40 h-40 bg-emerald-500/10 dark:bg-emerald-500/15 rounded-full blur-3xl -mr-14 -mt-14 pointer-events-none" />

            <div className="flex items-center gap-4 mb-5 relative z-10">
              <div
                className={`w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-black shadow-md shrink-0 ${getSkillColor(
                  skillLevel
                )}`}
              >
                {myProfile.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-xl text-slate-900 dark:text-white truncate">
                  {myProfile.name}
                </h3>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  ID: {myProfile.id}
                </div>
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 px-2.5 py-0.5 rounded-full border border-emerald-200/70 dark:border-emerald-800/60">
                    Lv {formatSkill(rawSkill)} · {getSkillName(skillLevel)}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5 relative z-10">
              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 p-4 rounded-2xl text-center">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1 mb-1">
                  <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> เล่นไปแล้ววันนี้
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  {realPlayCount} <span className="text-xs font-bold text-slate-500">เกม</span>
                </div>
              </div>

              <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 p-4 rounded-2xl text-center">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1 mb-1">
                  <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> เวลาโดยประมาณ
                </div>
                <div className="text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                  ~{realPlayTime} <span className="text-xs font-bold text-slate-500">นาที</span>
                </div>
              </div>
            </div>

            <button
              onClick={openSignOut}
              className="w-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 font-bold text-xs py-3 rounded-xl transition active:scale-[0.99] border border-rose-200/70 dark:border-rose-800/60 flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> ออกจากระบบคิว (Sign Out)
            </button>
          </section>

          {/* Today's Match History */}
          <section>
            <h3 className="font-extrabold text-sm text-slate-700 dark:text-slate-300 mb-2.5 flex items-center gap-2 px-0.5">
              <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> ประวัติการลงสนามวันนี้
            </h3>
            <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl p-4 shadow-soft">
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
                      <div className="flex-1 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-between gap-2">
                        <div className="font-bold text-xs text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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

      {/* Admin Console */}
      <section className="bg-slate-900 dark:bg-slate-900/95 text-slate-100 rounded-3xl p-5 shadow-lg border border-slate-800">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/25">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white">Admin Console</h3>
              <p className="text-[11px] text-slate-400">
                {admin ? 'ยืนยันสิทธิ์ฝั่งเซิร์ฟเวอร์แล้ว' : 'สำหรับผู้จัดก๊วนและแอดมินสนาม'}
              </p>
            </div>
          </div>

          {!admin ? (
            <button
              onClick={auth}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs px-4 py-2 rounded-xl font-bold shadow-sm transition active:scale-95"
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
            <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800 space-y-4">
              <div className="flex justify-between items-center gap-3">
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
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500" />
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
                  <div className="text-xs font-bold text-white">Auto Approve (อนุมัติพนักงานเก่าอัตโนมัติ)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    พนักงานที่เคยลงทะเบียนแล้ว Check In เข้าคิวรอได้ทันทีไม่ต้องรอกดอนุมัติ
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={Boolean(state?.autoApprove)}
                    onChange={(e) => toggleAutoApprove(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-violet-500" />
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
            </div>

            {/* Play Time & Match Mode */}
            <div className="grid grid-cols-1 gap-3">
              <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <span className="text-xs font-bold text-slate-300">เวลาเปิดก๊วน (เวลาไทย)</span>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={playStartTime}
                    onChange={(e) => setPlayStartTime(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="bg-slate-800 text-white text-xs px-2.5 py-2 rounded-xl border border-slate-700 w-28 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-slate-500 text-xs">ถึง</span>
                  <input
                    type="time"
                    value={playEndTime}
                    onChange={(e) => setPlayEndTime(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="bg-slate-800 text-white text-xs px-2.5 py-2 rounded-xl border border-slate-700 w-28 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    onClick={savePlayTime}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs px-3.5 py-2 rounded-xl font-bold active:scale-95 transition"
                  >
                    บันทึก
                  </button>
                </div>
              </div>

              <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800">
                <label className="text-xs font-bold mb-2 block text-slate-300">
                  โหมดจัดคิว (ซิงค์ข้ามทุกอุปกรณ์)
                </label>
                <select
                  value={matchMode}
                  onChange={(e) => updateMatchMode(e.target.value)}
                  className="w-full px-3 py-2.5 border border-slate-700 rounded-xl text-xs bg-slate-800 text-white outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="smart">Smart (ในทีมห่าง ≤ 2, ระหว่างทีมห่าง ≤ 1, กันคู่ซ้ำ)</option>
                  <option value="balanced">Balanced (สมดุลทีมใกล้เคียงที่สุด)</option>
                  <option value="random">Random (สุ่มจับคู่แบบกันคู่ซ้ำ)</option>
                  <option value="skill-gap">Skill Gap (คละมือแข็ง+มือใหม่ เจอ คละคู่)</option>
                  <option value="similar-skill">Similar Skill (ฝีมือระดับใกล้เคียงกัน ≤ 1)</option>
                  <option value="manual">Manual (จัดมือเองทั้งหมด)</option>
                </select>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={executeAutoMatch}
                className="col-span-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold py-3 rounded-xl active:scale-[0.99] flex items-center justify-center gap-2 transition"
              >
                <Play className="w-4 h-4" /> ปล่อยคิวลงสนามว่างทันที
              </button>

              <button
                onClick={openBroadcastModal}
                className="col-span-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                <Megaphone className="w-4 h-4" /> ส่งแจ้งเตือนกลุ่ม (Broadcast)
              </button>

              <button
                onClick={openAddMember}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-1.5 border border-slate-700/80 transition active:scale-95"
              >
                <Plus className="w-4 h-4 text-emerald-400" /> เพิ่มสมาชิก
              </button>

              <button
                onClick={openCourtManager}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-1.5 border border-slate-700/80 transition active:scale-95"
              >
                <Settings className="w-4 h-4 text-sky-400" /> จัดการสนาม
              </button>

              <button
                onClick={() => setFullscreen(true)}
                className="col-span-2 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 border border-slate-700/80 transition active:scale-[0.99]"
              >
                <Monitor className="w-4 h-4 text-emerald-400" /> เปิดหน้าจอ Live Board (โหมดเปิดจออัตโนมัติ)
              </button>

              <button
                onClick={exportRegisteredToday}
                className="col-span-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition active:scale-[0.99]"
              >
                <Download className="w-4 h-4" /> รายงานผู้ลงทะเบียนวันนี้
              </button>

              <button
                onClick={showAnalyticsMenu}
                className="bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold py-3 rounded-xl flex items-center justify-center gap-1.5 border border-slate-700/80 transition active:scale-95"
              >
                <PieChart className="w-4 h-4 text-violet-400" /> Analytics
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
            className="flex-1 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold py-2.5 rounded-xl transition border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> ล้างแคช
          </button>
          <button
            onClick={() => window.location.reload()}
            className="flex-1 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-xs font-bold py-2.5 rounded-xl transition border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center gap-1.5"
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
