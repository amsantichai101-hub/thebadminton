'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Loader2,
  MapPin,
  Play,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { AppState, ScheduledCourt } from '@/lib/types';

type CourtManagerModalProps = {
  isOpen: boolean;
  onClose: () => void;
  state: AppState | null;
  onAddCourtNow: (courtName: string) => Promise<boolean>;
  onRemoveCourt: (courtName: string) => Promise<void> | void;
  onScheduleCourt: (courtName: string, activateAt: string) => Promise<{ ok: boolean; message?: string }>;
  onRemoveScheduledCourt: (id: string) => Promise<void>;
  onActivateScheduledCourt: (id: string) => Promise<void>;
};

function getSuggestedNextCourtName(existing: string[], scheduled: ScheduledCourt[]): string {
  const used = new Set([
    ...existing.map((c) => c.toLowerCase()),
    ...scheduled.map((s) => s.courtName.toLowerCase()),
  ]);
  for (let i = 1; i <= 20; i++) {
    const candidate = `Court ${i}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `Court ${existing.length + scheduled.length + 1}`;
}

function getDefaultScheduleTimeHHMM(): string {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  // Round up to nearest 5 minutes in Asia/Bangkok
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  let hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '21');
  if (hour === 24) hour = 0;
  let minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const rounded = Math.ceil(minute / 5) * 5;
  if (rounded >= 60) {
    hour = (hour + 1) % 24;
    minute = 0;
  } else {
    minute = rounded;
  }
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export default function CourtManagerModal({
  isOpen,
  onClose,
  state,
  onAddCourtNow,
  onRemoveCourt,
  onScheduleCourt,
  onRemoveScheduledCourt,
  onActivateScheduledCourt,
}: CourtManagerModalProps) {
  const courtNames = useMemo(() => state?.courtNames || [], [state?.courtNames]);
  const scheduledCourts = useMemo(() => state?.scheduledCourts || [], [state?.scheduledCourts]);

  const [newCourtName, setNewCourtName] = useState('');
  const [schedCourtName, setSchedCourtName] = useState('');
  const [schedTime, setSchedTime] = useState('21:00');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!isOpen) return;
    setNewCourtName('');
    setSchedCourtName(getSuggestedNextCourtName(courtNames, scheduledCourts));
    setSchedTime(getDefaultScheduleTimeHHMM());
    setSchedError(null);
    setNowMs(Date.now());
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, [isOpen, courtNames, scheduledCourts]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, busyAction, onClose]);

  if (!isOpen) return null;

  const playingCourtSet = new Set((state?.playing || []).map((p) => p.court));

  const submitAddNow = async () => {
    const trimmed = newCourtName.trim();
    if (!trimmed || busyAction) return;
    setBusyAction('add-now');
    try {
      const ok = await onAddCourtNow(trimmed);
      if (ok) setNewCourtName('');
    } finally {
      setBusyAction(null);
    }
  };

  const submitSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = schedCourtName.trim();
    if (!trimmed || !schedTime || busyAction) return;
    setSchedError(null);
    setBusyAction('schedule');
    try {
      const res = await onScheduleCourt(trimmed, schedTime);
      if (!res.ok) {
        setSchedError(res.message || 'ตั้งเวลาเพิ่มสนามไม่สำเร็จ');
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => !busyAction && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="court-manager-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] w-full sm:max-w-md overflow-hidden shadow-2xl border border-blue-100 dark:border-blue-400/20 max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100/90 dark:border-white/[0.08] bg-gradient-to-r from-blue-600/[0.08] via-sky-500/[0.04] to-transparent flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shadow-sm">
              <Settings className="w-4 h-4" />
            </div>
            <div>
              <h3 id="court-manager-title" className="font-extrabold text-base text-slate-900 dark:text-white leading-tight">
                จัดการสนาม & ตั้งเวลาเพิ่มคอร์ท
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                เพิ่ม-ลดสนามทันที หรือตั้งเวลาเปิดสนามเพิ่มอัตโนมัติ
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            aria-label="ปิดหน้าต่างจัดการสนาม"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.15] flex items-center justify-center text-slate-600 dark:text-slate-300 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* 1. Active Courts (Add/Remove Now) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                สนามที่เปิดใช้งานอยู่ ({courtNames.length})
              </h4>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newCourtName}
                onChange={(e) => setNewCourtName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submitAddNow()}
                placeholder={`ชื่อสนาม (เช่น ${getSuggestedNextCourtName(courtNames, scheduledCourts)})`}
                className="flex-1 px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400"
              />
              <button
                type="button"
                disabled={Boolean(busyAction) || !newCourtName.trim()}
                onClick={submitAddNow}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 rounded-xl font-extrabold text-xs shadow-sm active:scale-95 transition flex items-center gap-1 shrink-0"
              >
                {busyAction === 'add-now' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>เพิ่มเลย</span>
              </button>
            </div>

            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
              {courtNames.length === 0 ? (
                <div className="text-center text-xs text-slate-400 py-5 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                  ยังไม่มีสนามในระบบ
                </div>
              ) : (
                courtNames.map((c) => {
                  const isPlaying = playingCourtSet.has(c);
                  return (
                    <div
                      key={c}
                      className="flex justify-between items-center bg-blue-50/60 dark:bg-white/[0.04] px-3.5 py-2.5 rounded-xl border border-blue-100 dark:border-white/[0.08]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                        <span className="font-bold text-sm text-slate-800 dark:text-slate-100 truncate">
                          {c}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isPlaying
                              ? 'bg-blue-600/15 text-blue-700 dark:text-sky-300'
                              : 'bg-slate-200/80 dark:bg-white/[0.08] text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isPlaying ? 'กำลังเล่น' : 'ว่าง'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => onRemoveCourt(c)}
                        aria-label={`ลบสนาม ${c}`}
                        title={isPlaying ? 'กำลังมีผู้เล่นใช้งาน กรุณาจบแมตช์ก่อนลบ' : `ลบ ${c}`}
                        className={`p-2 rounded-lg transition active:scale-95 ${
                          isPlaying
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/60'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* 2. Scheduled Auto-Add Courts */}
          <section className="pt-4 border-t border-blue-100 dark:border-white/[0.08] space-y-3">
            <div>
              <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-500" />
                ตั้งเวลาเพิ่มสนามอัตโนมัติ ({scheduledCourts.length})
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                กำหนดชื่อสนามและเวลา (เวลาไทย) ระบบจะเพิ่มสนามและเปิดรับคิวให้อัตโนมัติเมื่อถึงเวลา
              </p>
            </div>

            <form onSubmit={submitSchedule} className="p-3.5 rounded-2xl bg-sky-50/70 dark:bg-white/[0.04] border border-sky-200/80 dark:border-white/[0.08] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                    ชื่อสนามใหม่
                  </label>
                  <input
                    type="text"
                    value={schedCourtName}
                    onChange={(e) => {
                      setSchedCourtName(e.target.value);
                      setSchedError(null);
                    }}
                    placeholder="เช่น Court 4"
                    className="w-full px-3 py-2 rounded-xl border border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                    เวลาเปิดเพิ่ม (เวลาไทย)
                  </label>
                  <input
                    type="time"
                    value={schedTime}
                    onChange={(e) => {
                      setSchedTime(e.target.value);
                      setSchedError(null);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              {schedError && (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  {schedError}
                </p>
              )}

              <button
                type="submit"
                disabled={Boolean(busyAction) || !schedCourtName.trim() || !schedTime}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold transition active:scale-[0.99] flex items-center justify-center gap-1.5"
              >
                {busyAction === 'schedule' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                <span>ตั้งเวลาเพิ่มสนามอัตโนมัติ</span>
              </button>
            </form>

            {scheduledCourts.length > 0 && (
              <div className="space-y-2">
                {scheduledCourts.map((sc) => {
                  const diffMins = Math.max(
                    0,
                    Math.ceil((new Date(sc.activateIso).getTime() - nowMs) / 60000)
                  );
                  return (
                    <div
                      key={sc.id}
                      className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-500/12 border border-amber-200/90 dark:border-amber-400/30 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="truncate">{sc.courtName}</span>
                        </div>
                        <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 mt-0.5">
                          เปิดอัตโนมัติ {sc.activateAt} น. {diffMins > 0 ? `(อีก ~${diffMins} นาที)` : '(กำลังเปิด...)'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={async () => {
                            setBusyAction(`act-${sc.id}`);
                            try {
                              await onActivateScheduledCourt(sc.id);
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          title="เปิดสนามนี้ทันที"
                          className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold flex items-center gap-1 transition active:scale-95"
                        >
                          {busyAction === `act-${sc.id}` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>เปิดเลย</span>
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={async () => {
                            setBusyAction(`del-${sc.id}`);
                            try {
                              await onRemoveScheduledCourt(sc.id);
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                          aria-label={`ยกเลิกตั้งเวลา ${sc.courtName}`}
                          className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 transition active:scale-95"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
