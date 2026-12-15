'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Download, X, Smartphone } from 'lucide-react';

export default function InstallPWA() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showPopup, setShowPopup] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || (window.navigator as any).standalone) {
      setIsStandalone(true);
      return;
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIosDevice);

    if (isIosDevice) {
      setShowPopup(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowPopup(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setShowPopup(false);
      }
      setDeferredPrompt(null);
    }
  };

  if (isStandalone || !showPopup) return null;

  return (
    <div className="fixed bottom-24 left-4 right-4 md:left-auto md:right-5 md:bottom-6 md:w-96 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-4 rounded-3xl shadow-2xl z-[70] border border-slate-200 dark:border-slate-800 animate-in slide-in-from-bottom-4 duration-300">
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">ติดตั้งแอปลงเครื่อง</h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">เพื่อรับแจ้งเตือนถึงคิวได้ทันที</p>
          </div>
        </div>
        <button
          onClick={() => setShowPopup(false)}
          aria-label="ปิดหน้าต่างติดตั้งแอป"
          className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-700 dark:text-slate-400 flex items-center justify-center"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {isIOS ? (
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          บน iPhone ให้กดปุ่ม <strong>Share (แชร์)</strong> ด้านล่าง แล้วเลือก <strong>Add to Home Screen</strong>
        </p>
      ) : deferredPrompt ? (
        <Button
          onClick={handleInstallClick}
          className="w-full mt-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl py-2.5 flex items-center justify-center gap-2"
        >
          <Download className="w-4 h-4" /> ติดตั้งแอปลงหน้าจอหลัก
        </Button>
      ) : (
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          หากเปิดผ่าน LINE หรือ Facebook ให้เลือก <strong>เปิดใน Chrome / Safari</strong> เพื่อติดตั้งแอป
        </p>
      )}
    </div>
  );
}
