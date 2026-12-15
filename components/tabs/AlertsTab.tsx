import { Bell, CheckCircle2, Smartphone, BellOff, Wrench, Trash2, AlertTriangle } from 'lucide-react';
import Swal from 'sweetalert2';

export default function AlertsTab(props: any) {
  const {
    activeTab,
    admin,
    notifyHistory,
    setNotifyHistory,
    notifyPerm,
    requestNotify,
    myProfile,
    getSkillName,
    getMySkillLevel,
    myWaitIndex,
    amIPlaying,
    triggerNotification,
    enableNotify,
    toggleEnableNotify,
  } = props;

  if (activeTab !== 'notifications') return null;

  const isGranted = notifyPerm === 'granted';

  return (
    <div className="animate-in fade-in duration-150 pt-3 pb-8 space-y-4">
      <div className="flex justify-between items-center px-0.5">
        <h2 className="font-extrabold text-base text-slate-900 dark:text-white">การแจ้งเตือน</h2>
        {notifyHistory.length > 0 && (
          <button
            onClick={() => setNotifyHistory([])}
            className="inline-flex items-center gap-1 text-xs font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 border border-blue-200/70 dark:border-white/[0.1] px-3 py-1.5 rounded-xl transition"
          >
            <Trash2 className="w-3.5 h-3.5" /> ล้างทั้งหมด
          </button>
        )}
      </div>

      {/* Warning banner when global EnableNotify is currently OFF */}
      {enableNotify === false && (
        <div className="apple-glass rounded-2xl p-3.5 border-amber-300/80 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/35 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs leading-snug">
              <p className="font-extrabold text-amber-950 dark:text-amber-200">
                ระบบแจ้งเตือนกลางของก๊วนถูกปิดอยู่
              </p>
              <p className="text-amber-800/90 dark:text-amber-300/80 mt-0.5">
                แอดมินปิดสวิตช์แจ้งเตือนและแถบประกาศไว้ชั่วคราว (Web Push และการแจ้งเตือนอัตโนมัติจะยังไม่ส่ง)
              </p>
            </div>
          </div>
          {admin && toggleEnableNotify && (
            <button
              onClick={() => toggleEnableNotify(true)}
              className="shrink-0 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition active:scale-95"
            >
              เปิดแจ้งเตือน
            </button>
          )}
        </div>
      )}

      {/* Push Permission Status Card */}
      <div className="apple-glass p-4 rounded-[26px] flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              isGranted
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-sky-300 border border-blue-200/80 dark:border-blue-400/30'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">การแจ้งเตือนบนอุปกรณ์</h3>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  isGranted
                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-sky-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {isGranted ? 'เปิดใช้งานแล้ว' : 'ยังไม่เปิด'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              เตือนเมื่อใกล้ถึงคิว (Q #1), เมื่อลงสนาม และเมื่อมีประกาศจากแอดมิน
            </p>
          </div>
        </div>

        <button
          onClick={requestNotify}
          className={`w-full sm:w-auto text-xs font-bold px-4 py-2.5 rounded-xl transition active:scale-95 flex items-center justify-center gap-1.5 shrink-0 ${
            isGranted
              ? 'bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-sky-300 border border-blue-200/80 dark:border-blue-400/30'
              : 'bg-gradient-to-r from-blue-600 to-sky-600 hover:brightness-110 text-white shadow-[0_6px_16px_-4px_rgba(37,99,235,0.5)]'
          }`}
        >
          {isGranted ? <CheckCircle2 className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
          {isGranted ? 'อัปเดตสิทธิ์อุปกรณ์' : 'เปิดใช้งานแจ้งเตือน'}
        </button>
      </div>

      {/* Test Notification Actions */}
      <div className="flex flex-col sm:flex-row gap-2">
        <button
          onClick={() => {
            let msg = `คุณ ${myProfile?.name || 'ยังไม่ Check In'} · ระดับ ${getSkillName(getMySkillLevel())}`;
            if (myWaitIndex !== -1) msg += ` · คิวที่ ${myWaitIndex + 1}`;
            else if (amIPlaying) msg += ` · กำลังลงสนามอยู่`;
            else msg += ` · ยังไม่ได้เข้าคิว`;

            triggerNotification('ทดสอบการแจ้งเตือน', msg, [200, 100, 200], 'home', { force: true });
          }}
          className="flex-1 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white px-4 py-3 rounded-2xl shadow-[0_6px_16px_-4px_rgba(37,99,235,0.45)] transition active:scale-[0.99] flex items-center justify-center gap-2"
        >
          <Bell className="w-4 h-4 text-sky-200" /> ทดสอบแจ้งเตือนในเครื่อง
        </button>

        {admin && (
          <button
            onClick={async () => {
              try {
                const res = await fetch('/api/webpush', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'send',
                    userId: myProfile?.id,
                    title: 'Test WebPush',
                    message: 'ทดสอบส่ง Push จากเซิร์ฟเวอร์',
                  }),
                });
                const data = await res.json();
                if (!res.ok) {
                  Swal.fire({
                    icon: 'error',
                    title: 'ส่ง Push ไม่สำเร็จ',
                    text: data?.error || JSON.stringify(data),
                  });
                } else {
                  Swal.fire({
                    icon: 'success',
                    title: 'ส่ง Push สำเร็จ',
                    text:
                      data?.skippedReason === 'disabled'
                        ? 'แจ้งเตือนกลางของก๊วนถูกปิดอยู่ (EnableNotify = false)'
                        : 'หากมือถือไม่เด้ง ให้กดอัปเดตสิทธิ์บนอุปกรณ์อีกครั้ง',
                  });
                }
              } catch (e: any) {
                Swal.fire({ icon: 'error', title: 'Network Error', text: e.message });
              }
            }}
            className="sm:w-auto text-xs font-bold bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-blue-700 dark:text-sky-300 border border-blue-200/80 dark:border-blue-400/30 px-4 py-3 rounded-2xl transition active:scale-[0.99] flex items-center justify-center gap-1.5"
          >
            <Wrench className="w-4 h-4" /> ทดสอบ Push (Admin)
          </button>
        )}
      </div>

      {/* PWA Hint */}
      {!isGranted && (
        <div className="bg-blue-50/90 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/60 p-4 rounded-2xl flex items-start gap-2.5">
          <Smartphone className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <h4 className="font-bold text-blue-950 dark:text-blue-100">แนะนำสำหรับ iPhone / มือถือ</h4>
            <p className="text-blue-800/90 dark:text-blue-200/80 mt-0.5">
              กดเมนู <b>Share</b> แล้วเลือก <b>Add to Home Screen</b> เพื่อรับแจ้งเตือนได้แม่นยำแม้ปิดหน้าจอ
            </p>
          </div>
        </div>
      )}

      {/* History List */}
      <div className="space-y-2.5">
        {notifyHistory.length === 0 ? (
          <div className="rounded-[26px] apple-glass py-12 text-center flex flex-col items-center gap-2">
            <BellOff className="w-9 h-9 text-blue-300 dark:text-slate-600" />
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ยังไม่มีประวัติการแจ้งเตือน</p>
            <p className="text-xs text-slate-400 dark:text-slate-500">ข้อความแจ้งเตือนเมื่อใกล้ถึงคิวจะถูกเก็บไว้ที่นี่</p>
          </div>
        ) : (
          notifyHistory.map((n: any) => (
            <div
              key={n.id}
              className="apple-glass p-4 rounded-2xl flex gap-3 relative overflow-hidden"
            >
              <div className="w-1 bg-gradient-to-b from-blue-500 to-sky-400 absolute left-0 top-0 bottom-0" />
              <div className="flex-1 pl-2 min-w-0">
                <div className="flex justify-between items-start gap-2 mb-1">
                  <h4 className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                    <span className="truncate">{n.title}</span>
                  </h4>
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">{n.time}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{n.body}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
