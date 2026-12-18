'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MoreVertical,
  PlusSquare,
  QrCode,
  Share,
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
  | 'ios-edge'
  | 'ios-firefox'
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
    else if (/edgios/.test(ua)) browser = 'ios-edge';
    else if (/fxios/.test(ua)) browser = 'ios-firefox';
    else if (/safari/.test(ua) && !/opios|duckduckgo/.test(ua)) browser = 'ios-safari';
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
    'ios-chrome': 'Chrome',
    'ios-edge': 'Microsoft Edge',
    'ios-firefox': 'Firefox',
    'ios-other': 'เบราว์เซอร์บน iOS',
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
const INSTALL_GATE_DEFERRED_KEY = 'badminton_install_deferred_session';

type BrowserInstructionSpec = {
  headline: string;
  steps: string[];
  troubleshoot?: string[];
};

function getBrowserInstructions(env: DeviceEnv): BrowserInstructionSpec {
  if (env.os === 'ios') {
    if (env.browser === 'ios-chrome') {
      return {
        headline: 'วิธีติดตั้งบน Chrome (iPhone / iPad):',
        steps: [
          'แตะปุ่ม แชร์ (กล่องมีลูกศรชี้ขึ้น ↑) ที่ มุมขวาบน ของแถบที่อยู่เว็บ',
          'เลื่อนเมนูลงด้านล่าง แล้วแตะ "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)',
          'แตะ "เพิ่ม" (Add) มุมขวาบน แล้วเปิดแอปจากไอคอนบนหน้าจอหลัก',
        ],
        troubleshoot: [
          'ถ้าไม่เห็นปุ่ม "เพิ่มไปยังหน้าจอโฮม" ให้ปัดเลื่อนหน้าต่างแชร์ลงด้านล่าง หรือแตะ "แก้ไขการทำงาน..." ด้านล่างสุดเพื่อเปิดแสดง',
        ],
      };
    }

    if (env.browser === 'ios-edge' || env.browser === 'ios-firefox') {
      return {
        headline: `วิธีติดตั้งบน ${env.browserLabel} (iPhone / iPad):`,
        steps: [
          'แตะปุ่มเมนู ≡ ที่มุมขวาล่าง แล้วแตะ "แชร์" (Share)',
          'เลื่อนเมนูแชร์ลงด้านล่าง แล้วแตะ "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)',
          'แตะ "เพิ่ม" (Add) แล้วเปิดแอปจากไอคอนบนหน้าจอหลัก',
        ],
        troubleshoot: [
          'หากไม่พบปุ่มนี้ ให้เลื่อนลงด้านล่างสุดของหน้าต่างแชร์แล้วแตะ "แก้ไขการทำงาน..."',
        ],
      };
    }

    // iOS Safari (and other iOS browsers)
    return {
      headline: `วิธีติดตั้งบน ${env.browserLabel} (iPhone / iPad):`,
      steps: [
        'แตะปุ่ม แชร์ (กล่องมีลูกศรชี้ขึ้น ↑) ที่แถบด้านล่างตรงกลาง (ไม่ใช่รูปหนังสือที่เป็นที่คั่นหน้า)',
        'ปัดเลื่อนหน้าต่างแชร์ขึ้น แล้วแตะ "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)',
        'แตะ "เพิ่ม" (Add) มุมขวาบน แล้วเปิดแอปจากไอคอน Badminton Club',
      ],
      troubleshoot: [
        'เห็นแค่ "เพิ่มที่คั่นหน้า" ไม่มี "เพิ่มไปยังหน้าจอโฮม"? ลองปัดเลื่อนเมนูลงมาด้านล่าง หรือกด "แก้ไขการทำงาน..." ด้านล่างสุด',
        'หากมุมซ้ายบนมีคำว่า "เสร็จสิ้น / Done" แสดงว่ากำลังเปิดในหน้าต่างย่อยของ LINE/Facebook ให้แตะไอคอนเข็มทิศ (Safari) มุมขวาล่างเพื่อเปิด Safari เต็มตัวก่อน',
      ],
    };
  }

  if (env.os === 'android') {
    if (env.browser === 'samsung') {
      return {
        headline: 'วิธีติดตั้งบน Samsung Internet:',
        steps: [
          'แตะไอคอนลูกศรลง (↓) ในแถบที่อยู่เว็บ หรือแตะเมนู ≡ มุมขวาล่าง',
          'เลือก "เพิ่มหน้าไปยัง" -> "หน้าจอหลัก" (หรือ "ติดตั้งแอป")',
        ],
      };
    }
    if (env.browser === 'edge') {
      return {
        headline: 'วิธีติดตั้งบน Microsoft Edge (Android):',
        steps: [
          'แตะเมนู ≡ แถบด้านล่างของจอ',
          'แตะ "เพิ่มลงในโทรศัพท์" (Add to phone) แล้วกดยืนยันติดตั้ง',
        ],
      };
    }
    if (env.browser === 'firefox') {
      return {
        headline: 'วิธีติดตั้งบน Firefox (Android):',
        steps: [
          'แตะปุ่มเมนู ⋮ มุมขวาบน (หรือขวาล่าง)',
          'แตะ "ติดตั้ง" (Install) หรือ "เพิ่มไปยังหน้าจอหลัก"',
        ],
      };
    }
    return {
      headline: `วิธีติดตั้งบน ${env.browserLabel} (Android):`,
      steps: [
        'แตะปุ่มเมนู ⋮ มุมขวาบนของเบราว์เซอร์',
        'เลือก "ติดตั้งแอป" (Install app) หรือ "เพิ่มลงในหน้าจอหลัก" (Add to Home screen)',
      ],
    };
  }

  if (env.os === 'macos' && env.browser === 'safari') {
    return {
      headline: 'วิธีติดตั้งบน Safari (macOS):',
      steps: [
        'คลิกเมนู File (ไฟล์) มุมซ้ายบน หรือปุ่ม แชร์ (Share) มุมขวาบน',
        'เลือก "Add to Dock" (เพิ่มไปยัง Dock) แล้วกด Add',
      ],
    };
  }

  if (env.browser === 'firefox') {
    return {
      headline: 'เบราว์เซอร์ Firefox บนคอมพิวเตอร์:',
      steps: [
        'Firefox บนคอมพิวเตอร์ยังไม่รองรับปุ่มติดตั้ง PWA โดยตรง แนะนำเปิดด้วย Chrome หรือ Edge เพื่อกดติดตั้งใน 1 คลิก หรือกดใช้งานผ่านเว็บได้เลย',
      ],
    };
  }

  return {
    headline: `วิธีติดตั้งบน ${env.browserLabel} (${env.osLabel}):`,
    steps: [
      'คลิกไอคอนติดตั้งแอป (รูปหน้าจอมีลูกศร ↓) ที่ด้านขวาสุดของแถบ URL ด้านบน',
      'หรือคลิกเมนู ⋮ มุมขวาบน -> "ติดตั้ง Badminton Club" (Install)',
    ],
  };
}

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
  const [deferredForSession, setDeferredForSession] = useState(false);
  const [manualOpenModal, setManualOpenModal] = useState(false);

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

    setIsStandalone(checkStandalone());

    const detected = detectDeviceEnvironment(
      window.navigator.userAgent || '',
      window.navigator.maxTouchPoints || 0
    );
    setEnv(detected);

    try {
      if (sessionStorage.getItem(INSTALL_GATE_DEFERRED_KEY) === '1') {
        setDeferredForSession(true);
      }
    } catch {}

    // Pick up early-captured beforeinstallprompt from <head> script so we NEVER miss it!
    const earlyPrompt = (window as any).__deferredPwaPrompt;
    if (earlyPrompt) {
      setDeferredPrompt(earlyPrompt);
    }

    if ('Notification' in window) {
      setNotifyPerm(Notification.permission);
      if (
        Notification.permission === 'default' &&
        !sessionStorage.getItem(NOTIFY_PROMPT_DISMISSED_KEY)
      ) {
        setShowOptionalNotifyPrompt(true);
      }
    }

    const handleEarlyPromptReady = () => {
      if ((window as any).__deferredPwaPrompt) {
        setDeferredPrompt((window as any).__deferredPwaPrompt);
      }
    };

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as any).__deferredPwaPrompt = e;
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      (window as any).__deferredPwaPrompt = null;
      setDeferredPrompt(null);
      setIsInstalling(false);
      setJustInstalled(true);
      setIsStandalone(true);
      setManualOpenModal(false);
    };

    const mq = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => {
      if (checkStandalone()) setIsStandalone(true);
    };

    window.addEventListener('badminton:pwa-prompt-ready', handleEarlyPromptReady);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (mq.addEventListener) mq.addEventListener('change', handleDisplayChange);

    return () => {
      window.removeEventListener('badminton:pwa-prompt-ready', handleEarlyPromptReady);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (mq.removeEventListener) mq.removeEventListener('change', handleDisplayChange);
    };
  }, []);

  const handleInstallNow = async () => {
    const promptObj = deferredPrompt || (window as any).__deferredPwaPrompt;
    if (!promptObj || isInstalling) return;
    setIsInstalling(true);
    try {
      await promptObj.prompt();
      const choice = await promptObj.userChoice;
      if (choice?.outcome === 'accepted') {
        setJustInstalled(true);
        setIsStandalone(true);
        setManualOpenModal(false);
      }
    } catch {
    } finally {
      setIsInstalling(false);
      (window as any).__deferredPwaPrompt = null;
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

  const handleContinueWebTemporarily = () => {
    try {
      sessionStorage.setItem(INSTALL_GATE_DEFERRED_KEY, '1');
    } catch {}
    setDeferredForSession(true);
    setManualOpenModal(false);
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

  const showInstallModal =
    !isStandalone && (manualOpenModal || (requireInstall && !deferredForSession));

  const canShowNotifyDialog =
    !showInstallModal &&
    enableNotify &&
    showOptionalNotifyPrompt &&
    notifyPerm === 'default' &&
    'Notification' in window;

  // 1) INSTALL GATE / MODAL (OS & Browser tailored, 1-click install when supported, never traps user)
  if (showInstallModal) {
    const isAndroidInApp = env.os === 'android' && env.isInAppBrowser;
    const isIosInApp = env.os === 'ios' && env.isInAppBrowser;
    const instructions = getBrowserInstructions(env);
    const canAskNotifyHere =
      enableNotify &&
      'Notification' in window &&
      notifyPerm === 'default' &&
      !env.isInAppBrowser &&
      env.os !== 'ios';

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mandatory-install-title"
        className="fixed inset-0 z-[200] bg-[#f4f8ff] dark:bg-[#050b18] overflow-y-auto flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#0b1528] rounded-[30px] shadow-2xl border border-blue-200 dark:border-blue-400/25 overflow-hidden my-auto">
          {/* Hero Header */}
          <div className="px-6 pt-6 pb-5 text-center bg-gradient-to-b from-blue-600/10 via-sky-500/5 to-transparent border-b border-blue-100 dark:border-white/10 relative">
            {manualOpenModal && (
              <button
                type="button"
                onClick={() => setManualOpenModal(false)}
                aria-label="ปิดหน้าต่างติดตั้ง"
                className="absolute right-4 top-4 w-8 h-8 rounded-full bg-white hover:bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-200 border border-slate-200 dark:border-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            )}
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
              ติดตั้งแอปลงหน้าจอหลัก
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              เข้าไว ไม่หลุดคิว และรับแจ้งเตือนเมื่อถึงรอบลงสนามได้แม่นยำ
            </p>
          </div>

          <div className="p-5 space-y-4">
            {/* Case A: Browser supports 1-click native auto-install! */}
            {deferredPrompt ? (
              <div className="space-y-2.5">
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
                  กดปุ่มด้านบนแล้วแตะ <b>ติดตั้ง (Install)</b> แอปจะถูกเพิ่มลงหน้าจอให้อัตโนมัติ
                </p>
              </div>
            ) : isAndroidInApp ? (
              /* Case B: Android In-App Browser (LINE / Facebook / Instagram) */
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/35 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
                  คุณเปิดผ่าน <b>{env.browserLabel}</b> ซึ่งซ่อนปุ่มติดตั้งแอปไว้ กดปุ่มด้านล่างเพื่อเปิดใน <b>Chrome</b> แล้วกดติดตั้งใน 1 คลิกได้เลย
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
                  <span>{copiedLink ? 'คัดลอกลิงก์แล้ว!' : 'คัดลอกลิงก์ไปเปิดในเบราว์เซอร์'}</span>
                </button>
              </div>
            ) : isIosInApp ? (
              /* Case C: iOS In-App Browser (LINE / Facebook / Instagram) */
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/35 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
                  หน้าต่างในแอป <b>{env.browserLabel}</b> ไม่แสดงปุ่ม &ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo; (จะเห็นแค่เพิ่มที่คั่นหน้า) กรุณาเปิดใน <b>Safari หรือ Chrome</b> ก่อนครับ
                </div>
                <ol className="space-y-2 text-xs text-slate-700 dark:text-slate-200 bg-blue-50/70 dark:bg-white/5 p-3.5 rounded-2xl border border-blue-100 dark:border-white/10">
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">1</span>
                    <span>แตะปุ่มเมนู / ไอคอนเข็มทิศ มุมขวาล่าง แล้วเลือก <b>&ldquo;เปิดใน Safari / Chrome&rdquo;</b> หรือคัดลอกลิงก์ด้านล่าง</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0">2</span>
                    <span>แตะปุ่ม <b>แชร์ (Share)</b> แล้วเลือก <b>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</b></span>
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 text-white text-sm font-extrabold shadow-md transition active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  {copiedLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedLink ? 'คัดลอกลิงก์แล้ว! นำไปวางใน Safari / Chrome' : 'คัดลอกลิงก์ไปเปิดใน Safari / Chrome'}</span>
                </button>
              </div>
            ) : (
              /* Case D: Standard Browsers (iOS Safari, iOS Chrome, iOS Edge, iOS Firefox, Android & Desktop fallback) */
              <div className="space-y-3">
                {env.os === 'ios' && (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                    ระบบ iOS ของ Apple ไม่อนุญาตให้เว็บไซต์เพิ่มลงหน้าจออัตโนมัติจากปุ่มเว็บ ต้องแตะผ่านปุ่มแชร์ของ <b>{env.browserLabel}</b> 2 ครั้งตามขั้นตอนด้านล่างครับ:
                  </div>
                )}

                <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-white/5 border border-blue-200 dark:border-white/10 space-y-2.5 text-xs text-slate-800 dark:text-slate-100">
                  <div className="font-extrabold text-blue-900 dark:text-sky-300 flex items-center gap-1.5">
                    {env.os === 'ios' ? (
                      <Share className="w-4 h-4 shrink-0" />
                    ) : env.isMobile ? (
                      <MoreVertical className="w-4 h-4 shrink-0" />
                    ) : (
                      <PlusSquare className="w-4 h-4 shrink-0" />
                    )}
                    <span>{instructions.headline}</span>
                  </div>
                  {instructions.steps.map((step, i) => (
                    <div key={i} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <span className="leading-snug">{step}</span>
                    </div>
                  ))}
                </div>

                {instructions.troubleshoot && instructions.troubleshoot.length > 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/35 space-y-1.5">
                    <div className="text-[11px] font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>ถ้าหาปุ่มไม่เจอ / เห็นแค่ &ldquo;เพิ่มที่คั่นหน้า&rdquo;:</span>
                    </div>
                    {instructions.troubleshoot.map((tip, idx) => (
                      <p key={idx} className="text-[11px] text-amber-950 dark:text-amber-100 leading-snug">
                        • {tip}
                      </p>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'คัดลอกลิงก์แล้ว! นำไปเปิดในเบราว์เซอร์อื่นได้' : 'คัดลอกลิงก์ (กรณีต้องการสลับเบราว์เซอร์)'}</span>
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

            {/* Share Link / QR Code button */}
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

            {/* Never permanently trap user if their browser cannot auto-install */}
            <button
              type="button"
              onClick={handleContinueWebTemporarily}
              className="w-full py-2 text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition"
            >
              {admin
                ? 'ข้ามชั่วคราว (โหมดแอดมิน)'
                : deferredPrompt
                  ? 'ใช้งานผ่านเว็บไปก่อน (ไว้ติดตั้งทีหลัง)'
                  : 'ยังเพิ่มไม่ได้? เข้าใช้งานผ่านเว็บไปก่อน'}
            </button>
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

  // 3) Compact floating install pill when user chose "continue on web" (1-click install or re-open guide)
  if (!isStandalone && !justInstalled && (deferredPrompt || deferredForSession)) {
    return (
      <div className="fixed bottom-[84px] right-3 z-[75]">
        <button
          type="button"
          onClick={() => {
            if (deferredPrompt) {
              handleInstallNow();
            } else {
              setManualOpenModal(true);
            }
          }}
          className="px-3.5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-lg border border-blue-400/50 flex items-center gap-1.5 transition active:scale-95"
        >
          {deferredPrompt ? <Download className="w-3.5 h-3.5" /> : <Compass className="w-3.5 h-3.5" />}
          <span>{deferredPrompt ? 'ติดตั้งแอป (1 คลิก)' : 'วิธีติดตั้งแอป'}</span>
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
