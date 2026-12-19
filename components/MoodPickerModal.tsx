'use client';

import React, { useState, useEffect } from 'react';
import { X, Sparkles, RotateCcw, Loader2 } from 'lucide-react';
import { MOOD_PRESETS, CUSTOM_MOOD_EMOJIS } from '@/lib/skillTheme';

export type PlayerMoodData = {
  emoji: string;
  label?: string;
  updatedAt?: string;
};

type MoodPickerModalProps = {
  isOpen: boolean;
  onClose: () => void;
  currentMood?: PlayerMoodData | null;
  playerName?: string;
  saving?: boolean;
  onSelectMood: (emoji: string, label: string) => Promise<void> | void;
  onClearMood: () => Promise<void> | void;
};

export default function MoodPickerModal({
  isOpen,
  onClose,
  currentMood,
  playerName,
  saving = false,
  onSelectMood,
  onClearMood,
}: MoodPickerModalProps) {
  const [customEmoji, setCustomEmoji] = useState(currentMood?.emoji || '🔥');
  const [customLabel, setCustomLabel] = useState(currentMood?.label || '');
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCustomEmoji(currentMood?.emoji || '🔥');
      setCustomLabel(currentMood?.label || '');
      setPendingKey(null);
    }
  }, [isOpen, currentMood]);

  if (!isOpen) return null;

  const isBusy = saving || pendingKey !== null;

  const handleClose = () => {
    if (isBusy) return;
    onClose();
  };

  const handleSelectPreset = async (emoji: string, label: string, key: string) => {
    if (isBusy) return;
    setPendingKey(key);
    try {
      await onSelectMood(emoji, label);
      onClose();
    } finally {
      setPendingKey(null);
    }
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || !customEmoji.trim()) return;
    setPendingKey('custom');
    try {
      await onSelectMood(customEmoji.trim(), customLabel.trim());
      onClose();
    } finally {
      setPendingKey(null);
    }
  };

  const handleClear = async () => {
    if (isBusy) return;
    setPendingKey('clear');
    try {
      await onClearMood();
      onClose();
    } finally {
      setPendingKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[28px] bg-white dark:bg-[#0c162a] border border-blue-200/80 dark:border-blue-400/20 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100/80 dark:border-white/[0.08] flex items-center justify-between bg-gradient-to-r from-blue-50/90 to-white dark:from-blue-950/40 dark:to-transparent">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-700 text-white flex items-center justify-center shadow-[0_6px_14px_-4px_rgba(37,99,235,0.55)] shrink-0">
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                ตั้งป้ายอารมณ์วันนี้
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isBusy
                  ? 'กำลังบันทึกป้ายอารมณ์ให้เพื่อนในก๊วนเห็น...'
                  : playerName
                    ? `${playerName} · แสดงให้เพื่อนในก๊วนเห็นทันที`
                    : 'แสดงบนการ์ดชื่อและคิวของคุณ'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={handleClose}
            aria-label="ปิดหน้าต่างเลือกอารมณ์"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 disabled:opacity-40 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Visible Saving Banner */}
        {isBusy && (
          <div
            role="status"
            aria-live="polite"
            className="px-5 py-2.5 bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-2"
          >
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>
              {pendingKey === 'clear' ? 'กำลังเอาป้ายอารมณ์ออก...' : 'กำลังบันทึกป้ายอารมณ์...'}
            </span>
          </div>
        )}

        <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto overscroll-contain">
          {/* Quick Presets */}
          <div>
            <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 mb-2 uppercase tracking-wider">
              เลือกด่วน (แตะครั้งเดียวติดเลย)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MOOD_PRESETS.map((preset) => {
                const key = `${preset.emoji}-${preset.label}`;
                const isSelected =
                  currentMood?.emoji === preset.emoji && (currentMood?.label || '') === preset.label;
                const isThisSaving = pendingKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSelectPreset(preset.emoji, preset.label, key)}
                    className={`px-3 py-2.5 rounded-2xl border text-left flex items-center gap-2 transition active:scale-95 disabled:cursor-wait ${
                      isThisSaving
                        ? 'bg-blue-600 text-white border-blue-600 shadow-[0_6px_16px_-4px_rgba(37,99,235,0.55)] ring-2 ring-blue-300'
                        : isSelected
                          ? 'bg-blue-600 text-white border-blue-600 shadow-[0_6px_16px_-4px_rgba(37,99,235,0.55)]'
                          : `${preset.tone} hover:brightness-95 ${isBusy ? 'opacity-50' : ''}`
                    }`}
                  >
                    {isThisSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <span className="text-lg leading-none shrink-0">{preset.emoji}</span>
                    )}
                    <span className="text-xs font-extrabold truncate">
                      {isThisSaving ? 'กำลังบันทึก...' : preset.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Emoji + Tag */}
          <form onSubmit={handleSaveCustom} className="pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-3">
            <div className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              หรือตั้งเองตามใจ
            </div>

            <div className="flex flex-wrap gap-1.5">
              {CUSTOM_MOOD_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  disabled={isBusy}
                  onClick={() => setCustomEmoji(em)}
                  className={`w-9 h-9 rounded-xl text-lg flex items-center justify-center border transition active:scale-90 disabled:opacity-50 ${
                    customEmoji === em
                      ? 'bg-blue-600/15 border-blue-500 ring-2 ring-blue-500/40 scale-105'
                      : 'bg-slate-50 dark:bg-white/[0.05] border-slate-200/80 dark:border-white/[0.08] hover:bg-blue-50 dark:hover:bg-white/[0.1]'
                  }`}
                >
                  {em}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <div className="w-12 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-xl shrink-0">
                {customEmoji}
              </div>
              <input
                type="text"
                maxLength={16}
                disabled={isBusy}
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder="ข้อความสั้นๆ (ไม่ใส่ก็ได้ เช่น เบาๆ นะ)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isBusy || !customEmoji.trim()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold shadow-sm active:scale-95 transition shrink-0 inline-flex items-center gap-1.5"
              >
                {pendingKey === 'custom' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>บันทึก...</span>
                  </>
                ) : (
                  'ติดป้าย'
                )}
              </button>
            </div>
          </form>

          {currentMood && (
            <button
              type="button"
              disabled={isBusy}
              onClick={handleClear}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-slate-600 dark:text-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-95"
            >
              {pendingKey === 'clear' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> กำลังเอาป้ายอารมณ์ออก...
                </>
              ) : (
                <>
                  <RotateCcw className="w-3.5 h-3.5" /> เอาป้ายอารมณ์ออก
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
