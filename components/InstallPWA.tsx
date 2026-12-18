'use client';

import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MoreVertical,
  PlusSquare,
  QrCode,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';

type DetectedOS = 'ios' | 'android' | 'macos' | 'windows' | 'other';
type DetectedBrowser =
  | 'line'
  | 'facebook'
  | 'instagram'
  | 'ios-safari'
  | 'ios-chrome'
  | 'ios-other'
  | 'samsung'
  | 'edge'
  | 'chrome'
  | 'firefox'
  | 'safari'
  | 'other';

export type DeviceEnv = {
  os: DetectedOS;
  browser: DetectedBrowser;
  osLabel: string;
  browserLabel: string;
  isInAppBrowser: boolean;
  isMobile: boolean;
};

export function detectDeviceEnvironment(uaRaw: string, maxTouchPoints = 0): DeviceEnv {
  const ua = (uaRaw || '').toLowerCase();

  const isIPadDesktopUA = /macintosh/.test(ua) && maxTouchPoints > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadDesktopUA;
  const isAndroid = /android/.test(ua);
  const isMacOS = !isIOS && /mac os x|macintosh/.test(ua);
  const isWindows = /windows/.test(ua);

  const os: DetectedOS = isIOS
    ? 'ios'
    : isAndroid
      ? 'android'
      : isMacOS
        ? 'macos'
        : isWindows
          ? 'windows'
          : 'other';

  const osLabel =
    os === 'ios'
      ? 'iPhone / iPad (iOS)'
      : os === 'android'
        ? 'Android'
        : os === 'macos'
          ? 'macOS'
          : os === 'windows'
            ? 'Windows'
            : 'อุปกรณ์ของคุณ';

  const isLine = /\bline\//.test(ua);
  const isFacebook = /fban|fbav|fb_iab|messenger/.test(ua);
  const isInstagram = /instagram/.test(ua);
  const isInAppBrowser = isLine || isFacebook || isInstagram;

  let browser: DetectedBrowser = 'other';
  if (isLine) browser = 'line';
  else if (isFacebook) browser = 'facebook';
  else if (isInstagram) browser = 'instagram';
  else if (isIOS) {
    if (/crios/.test(ua)) browser = 'ios-chrome';
    else if (/safari/.test(ua) && !/fxios|edgios|opios|duckduckgo/.test(ua)) browser = 'ios-safari';
    else browser = 'ios-other';
  } else if (/samsungbrowser/.test(ua)) browser = 'samsung';
  else if (/edg\//.test(ua)) browser = 'edge';
  else if (/chrome|chromium/.test(ua) && !/opr\//.test(ua)) browser = 'chrome';
  else if (/firefox/.test(ua)) browser = 'firefox';
  else if (/safari/.test(ua)) browser = 'safari';

  const browserLabelMap: Record<DetectedBrowser, string> = {
    line: 'LINE (In-App)',
    facebook: 'Facebook / Messenger',
    instagram: 'Instagram',
    'ios-safari': 'Safari',
    'ios-chrome': 'Chrome บน iOS',
    'ios-other': 'เบราว์เซอร์อื่นบน iOS',
    samsung: 'Samsung Internet',
    edge: 'Microsoft Edge',
    chrome: 'Google Chrome',
    firefox: 'Firefox',
    safari: 'Safari',
    other: 'เบราว์เซอร์เว็บ',
  };

  return {
    os,
    browser,
    osLabel,
    browserLabel: browserLabelMap[browser],
    isInAppBrowser,
    isMobile: isIOS || isAndroid,
  };
}

type InstallPWAProps = {
  requireInstall?: boolean;
  admin?: boolean;
  enableNotify?: boolean;
  onAllowNotification?: () => Promise<void> | void;
  onOpenShare?: () => void;
};

const NOTIFY_PROMPT_DISMISSED_KEY = 'badminton_notify_prompt_dismissed';

export default function InstallPWA({
  requireInstall = true,
  admin = false,
  enableNotify = true,
  onAllowNotification,
  onOpenShare,
}: InstallPWAProps) {
  const [mounted, setMounted] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [env, setEnv] = useState<DeviceEnv | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isInstalling, setIsInstalling] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [adminTempBypass, setAdminTempBypass] = useState(false);

  // Optional (non-mandatory) Notification Prompt state
  const [notifyPerm, setNotifyPerm] = useState<string>('default');
  const [showOptionalNotifyPrompt, setShowOptionalNotifyPrompt] = useState(false);
  const [isRequestingNotify, setIsRequestingNotify] = useState(false);

  useEffect(() => {
    setMounted(true);

    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches ||
      (window.navigator as any).standalone === true;

    const standaloneNow = checkStandalone();
    setIsStandalone(standaloneNow);

    const detected = detectDeviceEnvironment(
      window.navigator.userAgent || '',
      window.navigator.maxTouchPoints || 0
    );
    setEnv(detected);

    if ('Notification' in window) {
      setNotifyPerm(Notification.permission);
      if (
        Notification.permission === 'default' &&
        !sessionStorage.getItem(NOTIFY_PROMPT_DISMISSED_KEY)
      ) {
        setShowOptionalNotifyPrompt(true);
      }
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalling(false);
      setJustInstalled(true);
      setIsStandalone(true);
    };

    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => {
      if (checkStandalone()) setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (mq.addEventListener) mq.addEventListener('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mq.removeEventListener) mq.removeEventListener('change', handleDisplayChange);
    };
  }, []);

  const handleInstallNow = async () => {
    if (!deferredPrompt || isInstalling) return;
    setIsInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setJustInstalled(true);
        setIsStandalone(true);
      }
    } catch {
    } finally {
      setIsInstalling(false);
      setDeferredPrompt(null);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {}
  };

  const handleOpenInChromeAndroid = () => {
    try {
      const url = new URL(window.location.href);
      const intentUrl = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;package=com.android.chrome;end`;
      window.location.href = intentUrl;
    } catch {}
  };

  const handleAllowNotifyClick = async () => {
    if (isRequestingNotify) return;
    setIsRequestingNotify(true);
    try {
      if (onAllowNotification) {
        await onAllowNotification();
      } else if ('Notification' in window) {
        await Notification.requestPermission();
      }
      if ('Notification' in window) {
        setNotifyPerm(Notification.permission);
        if (Notification.permission !== 'default') {
          setShowOptionalNotifyPrompt(false);
        }
      }
    } finally {
      setIsRequestingNotify(false);
    }
  };

  const dismissOptionalNotify = () => {
    try {
      sessionStorage.setItem(NOTIFY_PROMPT_DISMISSED_KEY, '1');
    } catch {}
    setShowOptionalNotifyPrompt(false);
  };

  if (!mounted || !env) return null;

  const shouldBlockForInstall = requireInstall && !isStandalone && !adminTempBypass;
  const canShowNotifyDialog =
    !shouldBlockForInstall &&
    enableNotify &&
    showOptionalNotifyPrompt &&
    notifyPerm === 'default' &&
    'Notification' in window;

  // 1) MANDATORY FULL-SCREEN INSTALL GATE (when not opened as installed PWA)
  if (shouldBlockForInstall) {
    const isIosSafari = env.os === 'ios' && env.browser === 'ios-safari';
    const isIosNonSafari = env.os === 'ios' && env.browser !== 'ios-safari';
    const isAndroidInApp = env.os === 'android' && env.isInAppBrowser;
    const isMacSafari = env.os === 'macos' && env.browser === 'safari';
    const canAskNotifyHere =
      enableNotify &&
      'Notification' in window &&
      notifyPerm === 'default' &&
      !env.isInAppBrowser &&
      !isIosSafari;

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mandatory-install-title"
        className="fixed inset-0 z-[200] bg-[#f4f8ff] dark:bg-[#050b18] overflow-y-auto flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#0b1528] rounded-[30px] shadow-2xl border border-blue-200 dark:border-blue-400/25 overflow-hidden my-auto">
          {/* Top Hero */}
          <div className="px-6 pt-7 pb-5 text-center bg-gradient-to-b from-blue-600/10 via-sky-500/5 to-transparent border-b border-blue-100 dark:border-white/10">
            <img
              src="/icon.png"
              alt="Badminton Club"
              className="w-16 h-16 rounded-2xl mx-auto shadow-[0_10px_24px_-6px_rgba(37,99,235,0.5)] bg-white ring-2 ring-blue-100 dark:ring-blue-400/30 mb-3"
            />
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold px-3 py-1 rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-sky-200 mb-2">
              <Smartphone className="w-3.5 h-3.5" />
              <span>
                {env.osLabel} · {env.browserLabel}
              </span>
            </div>
            <h2
              id="mandatory-install-title"
              className="text-lg font-black text-slate-900 dark:text-white tracking-tight"
            >
              กรุณาติดตั้งแอปลงหน้าจอก่อนใช้งาน
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
              เพื่อความลื่นไหล ไม่หลุดเซสชั่น และรับแจ้งเตือนเมื่อถึงคิวลงสนามได้แม่นยำ
            </p>
          </div>

          {/* OS / Browser Specific Install Action */}
          <div className="p-6 space-y-4">
            {deferredPrompt ? (
              <div className="space-y-3">
                <button
                  type="button"
                  disabled={isInstalling}
                  onClick={handleInstallNow}
                  className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 disabled:opacity-60 text-white text-sm font-extrabold shadow-[0_10px_24px_-6px_rgba(37,99,235,0.6)] transition active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  {isInstalling ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>กำลังติดตั้งแอป...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>ติดตั้งแอปทันที (1 คลิก)</span>
                    </>
                  )}
                </button>
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                  กดปุ่มด้านบนแล้วแตะ <b>ติดตั้ง (Install)</b> จากนั้นเปิดแอปจากไอคอนบนหน้าจอ
                </p>
              </div>
            ) : isAndroidInApp ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/35 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  คุณกำลังเปิดผ่าน <b>{env.browserLabel}</b> ซึ่งไม่รองรับการติดตั้งแอปโดยตรง กรุณาเปิดใน <b>Google Chrome</b> เพื่อกดติดตั้งได้ทันที
                </div>
                <button
                  type="button"
                  onClick={handleOpenInChromeAndroid}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 text-white text-sm font-extrabold shadow-md transition active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>เปิดใน Chrome เพื่อติดตั้งทันที</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'คัดลอกลิงก์แล้ว! นำไปวางใน Chrome' : 'คัดลอกลิงก์ไปเปิดใน Chrome'}</span>
                </button>
              </div>
            ) : isIosNonSafari ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/35 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  บน <b>iPhone / iPad</b> ต้องเปิดผ่าน <b>Safari</b> เท่านั้นจึงจะเพิ่มลงหน้าจอโฮมและรับแจ้งเตือนได้ (ตอนนี้เปิดผ่าน {env.browserLabel})
                </div>
                <ol className="space-y-2 text-xs text-slate-700 dark:text-slate-200 bg-blue-50/70 dark:bg-white/5 p-3.5 rounded-2xl border border-blue-100 dark:border-white/10">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">1</span>
                    <span>แตะปุ่มคัดลอกลิงก์ด้านล่าง หรือเลือกเมนู <b>&ldquo;เปิดใน Safari&rdquo;</b></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">2</span>
                    <span>ใน Safari แตะปุ่ม <b>Share (แชร์)</b> แล้วเลือก <b>Add to Home Screen</b></span>
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 text-white text-sm font-extrabold shadow-md transition active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedLink ? 'คัดลอกลิงก์แล้ว! เปิด Safari แล้ววางได้เลย' : 'คัดลอกลิงก์ไปเปิดใน Safari'}</span>
                </button>
              </div>
            ) : isIosSafari ? (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-white/5 border border-blue-200 dark:border-white/10 space-y-2.5 text-xs text-slate-800 dark:text-slate-100">
                  <div className="font-extrabold text-blue-900 dark:text-sky-300">
                    วิธีติดตั้งบน iPhone / iPad (Safari):
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">1</span>
                    <span className="leading-snug">
                      แตะไอคอน <b className="inline-flex items-center gap-0.5 text-blue-700 dark:text-sky-300"><Share className="w-3.5 h-3.5 inline" /> แชร์ (Share)</b> ที่แถบด้านล่างของ Safari
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">2</span>
                    <span className="leading-snug">
                      เลื่อนลงแล้วแตะ <b className="inline-flex items-center gap-0.5 text-blue-700 dark:text-sky-300"><PlusSquare className="w-3.5 h-3.5 inline" /> เพิ่มไปยังหน้าจอโฮม</b> (Add to Home Screen)
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">3</span>
                    <span className="leading-snug">
                      กด <b>เพิ่ม (Add)</b> มุมขวาบน แล้วเปิดแอปจากไอคอน <b>Badminton Club</b> บนหน้าจอหลัก
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                  เมื่อเปิดจากไอคอนหน้าจอโฮม หน้าต่างนี้จะหายไปโดยอัตโนมัติ
                </p>
              </div>
            ) : isMacSafari ? (
              <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-white/5 border border-blue-200 dark:border-white/10 space-y-2 text-xs text-slate-800 dark:text-slate-100">
                <div className="font-extrabold text-blue-900 dark:text-sky-300">วิธีติดตั้งบน macOS Safari:</div>
                <p className="leading-relaxed">
                  คลิกเมนู <b>File (ไฟล์)</b> ด้านบนซ้าย หรือปุ่ม <b>Share</b> แล้วเลือก <b>Add to Dock (เพิ่มไปยัง Dock)</b> จากนั้นเปิดแอปจาก Dock
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-white/5 border border-blue-200 dark:border-white/10 space-y-2 text-xs text-slate-800 dark:text-slate-100">
                  <div className="font-extrabold text-blue-900 dark:text-sky-300">
                    วิธีติดตั้งบน {env.browserLabel}:
                  </div>
                  {env.isMobile ? (
                    <p className="leading-relaxed">
                      แตะปุ่มเมนู <b className="inline-flex items-center"><MoreVertical className="w-3.5 h-3.5 inline" /> (3 จุดมุมขวาบน)</b> แล้วเลือก <b>&ldquo;ติดตั้งแอป&rdquo;</b> หรือ <b>&ldquo;เพิ่มลงในหน้าจอหลัก&rdquo;</b>
                    </p>
                  ) : (
                    <p className="leading-relaxed">
                      คลิกไอคอน <b>ติดตั้งแอป (Install)</b> ที่ด้านขวาของแถบที่อยู่เว็บ (URL bar) หรือเมนู ⋮ -&gt; <b>Install Badminton Club</b>
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition"
                >
                  ตรวจสอบสถานะการติดตั้งอีกครั้ง
                </button>
              </div>
            )}

            {/* Optional Notification Allow Button (non-mandatory) */}
            {canAskNotifyHere && (
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                    <span>แจ้งเตือนถึงคิว (ไม่บังคับ)</span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                    กดอนุญาตไว้ล่วงหน้าเพื่อไม่พลาดรอบลงสนาม
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isRequestingNotify}
                  onClick={handleAllowNotifyClick}
                  className="shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold transition"
                >
                  {isRequestingNotify ? 'รอ...' : 'อนุญาต'}
                </button>
              </div>
            )}

            {/* Share Link / QR Code button accessible even from install gate */}
            {onOpenShare && (
              <button
                type="button"
                onClick={onOpenShare}
                className="w-full py-2.5 px-4 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-blue-400/30 text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
              >
                <QrCode className="w-4 h-4" />
                <span>แชร์ลิงก์ หรือ QR Code ให้เพื่อน</span>
              </button>
            )}

            {admin && (
              <button
                type="button"
                onClick={() => setAdminTempBypass(true)}
                className="w-full py-2 text-[11px] font-bold text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-300 flex items-center justify-center gap-1 transition"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>เข้าสู่โหมดแอดมินชั่วคราว (ไม่ติดตั้ง)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2) NON-MANDATORY OPTIONAL NOTIFICATION ALLOW PROMPT (shown cleanly once inside the app)
  if (canShowNotifyDialog) {
    return (
      <div className="fixed bottom-[84px] left-3 right-3 z-[85] flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-white rounded-2xl border-2 border-blue-500 dark:border-sky-400 shadow-[0_18px_45px_-10px_rgba(15,23,42,0.4)] p-4 space-y-3 animate-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span>เปิดรับการแจ้งเตือนไหม?</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-sky-300">
                    ไม่บังคับ
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                  เตือนเมื่อใกล้ถึงคิวลงสนาม, เตรียมวอร์ม และเตือนออกคิวหากเลิกเล่นแล้ว
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissOptionalNotify}
              aria-label="ปิดคำขอแจ้งเตือน"
              className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={dismissOptionalNotify}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
            >
              ไว้ทีหลัง
            </button>
            <button
              type="button"
              disabled={isRequestingNotify}
              onClick={handleAllowNotifyClick}
              className="flex-1 py-2 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
            >
              {isRequestingNotify ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              <span>อนุญาตการแจ้งเตือน (Allow)</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3) Subtle instant install banner if RequirePwaInstall is turned OFF by admin and user can still 1-click install
  if (!requireInstall && !isStandalone && deferredPrompt && !justInstalled) {
    return (
      <div className="fixed bottom-[84px] right-3 left-3 sm:left-auto sm:w-80 z-[75] bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-400/30 rounded-2xl shadow-xl p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src="/icon.png" alt="Badminton Club" className="w-9 h-9 rounded-xl bg-white shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">ติดตั้งแอปลงหน้าจอ</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">เปิดไวและรับแจ้งเตือนได้แม่นยำ</div>
          </div>
        </div>
        <button
          type="button"
          onClick={handleInstallNow}
          className="shrink-0 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1 transition"
        >
          <Download className="w-3.5 h-3.5" />
          <span>ติดตั้ง</span>
        </button>
      </div>
    );
  }

  if (justInstalled && isStandalone) {
    return (
      <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-emerald-600 text-white text-xs font-extrabold shadow-lg flex items-center gap-1.5">
        <CheckCircle2 className="w-4 h-4" />
        <span>ติดตั้งแอป Badminton Club เรียบร้อยแล้ว!</span>
      </div>
    );
  }

  return null;
}
