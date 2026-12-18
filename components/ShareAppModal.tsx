'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, QrCode, Share2, X } from 'lucide-react';

type ShareAppModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

export default function ShareAppModal({ isOpen, onClose }: ShareAppModalProps) {
  const [appUrl, setAppUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const url = window.location.origin;
    setAppUrl(url);
    setCopied(false);
    setSharedFeedback(null);

    let cancelled = false;
    QRCode.toDataURL(url, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0b1730',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!appUrl) return;
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setSharedFeedback('คัดลอกลิงก์เรียบร้อยแล้ว');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setSharedFeedback('ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกลิงก์ด้านบน');
    }
  };

  const handleNativeShare = async () => {
    if (!appUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Badminton Club · ระบบคิวแบดมินตัน',
          text: 'เข้าคิวแบดมินตัน ดูสนามสด และรับแจ้งเตือนเมื่อถึงรอบของคุณได้เลย:',
          url: appUrl,
        });
        setSharedFeedback('แชร์ลิงก์เรียบร้อยแล้ว');
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  const handleDownloadQrPng = async () => {
    if (!qrDataUrl) return;
    try {
      const canvas = document.createElement('canvas');
      const W = 720;
      const H = 880;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Clean branded white & royal blue poster card
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);

      const grad = ctx.createLinearGradient(0, 0, W, 140);
      grad.addColorStop(0, '#1d4ed8');
      grad.addColorStop(1, '#0284c7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, 140);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Badminton Club', W / 2, 72);

      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '600 22px sans-serif';
      ctx.fillText('สแกน QR เพื่อเข้าคิวแบดมินตันและติดตั้งแอป', W / 2, 114);

      const img = new Image();
      img.onload = () => {
        const qrSize = 520;
        const x = (W - qrSize) / 2;
        const y = 190;
        ctx.drawImage(img, x, y, qrSize, qrSize);

        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 24px monospace';
        ctx.textAlign = 'center';
        const displayUrl = appUrl.length > 44 ? `${appUrl.slice(0, 41)}...` : appUrl;
        ctx.fillText(displayUrl, W / 2, 775);

        ctx.fillStyle = '#64748b';
        ctx.font = '500 20px sans-serif';
        ctx.fillText('แนะนำเปิดด้วย Chrome (Android) หรือ Safari (iPhone)', W / 2, 822);

        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = 'badminton-club-qr.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setSharedFeedback('บันทึกรูป QR Code (PNG) เรียบร้อยแล้ว');
      };
      img.src = qrDataUrl;
    } catch {
      const a = document.createElement('a');
      a.href = qrDataUrl;
      a.download = 'badminton-club-qr.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[210] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-app-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-blue-200 dark:border-blue-400/25 overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100 dark:border-white/10 bg-blue-50/70 dark:bg-slate-900/90 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shadow-sm">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 id="share-app-title" className="font-extrabold text-base text-slate-900 dark:text-white leading-tight">
                แชร์ลิงก์ & QR Code แอป
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                ให้เพื่อนสแกนเข้าคิวหรือแชร์ลงกลุ่ม LINE ได้ทันที
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างแชร์"
            className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* QR Card */}
          <div className="p-5 rounded-3xl bg-blue-50/70 dark:bg-white/5 border border-blue-200/80 dark:border-white/10 flex flex-col items-center gap-3">
            <div className="p-3 bg-white rounded-2xl shadow-md border border-blue-100">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code เข้าแอป Badminton Club"
                  className="w-52 h-52 sm:w-56 sm:h-56 object-contain"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-xs font-bold text-slate-400">
                  กำลังสร้าง QR Code...
                </div>
              )}
            </div>
            <div className="text-center space-y-0.5 max-w-full">
              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                Badminton Club · สแกนเพื่อเข้าคิว
              </div>
              <div className="text-[11px] font-mono text-blue-700 dark:text-sky-300 break-all px-2">
                {appUrl}
              </div>
            </div>
          </div>

          {sharedFeedback && (
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/35 text-xs font-bold text-emerald-800 dark:text-emerald-200 text-center">
              {sharedFeedback}
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 text-white text-xs font-extrabold shadow-[0_8px_20px_-6px_rgba(37,99,235,0.55)] transition active:scale-[0.99] flex items-center justify-center gap-2"
            >
              <Share2 className="w-4 h-4" />
              <span>แชร์ลิงก์ทันที</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</span>
              </button>

              <button
                type="button"
                disabled={!qrDataUrl}
                onClick={handleDownloadQrPng}
                className="py-2.5 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 disabled:opacity-50 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-blue-400/30 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
              >
                <Download className="w-4 h-4" />
                <span>บันทึกรูป QR</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
