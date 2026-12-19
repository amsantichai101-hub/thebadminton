'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Loader2, LogOut, Search, X } from 'lucide-react';
import { classifyPlayerMatch } from '@/lib/nameMatch';
import { formatSkillValue, getSkillTheme } from '@/lib/skillTheme';
import type { AppState } from '@/lib/types';

type ActiveQueueCandidate = {
  id: string;
  name: string;
  skill: number;
  status: 'waiting' | 'pending' | 'playing';
  court?: string;
  queueRank?: number;
};

type SmartSignOutModalProps = {
  isOpen: boolean;
  onClose: () => void;
  state: AppState | null;
  myProfile: { id: string; name: string } | null;
  onSignedOut: (signedOutId: string, signedOutName: string) => Promise<void> | void;
};

export default function SmartSignOutModal({
  isOpen,
  onClose,
  state,
  myProfile,
  onSignedOut,
}: SmartSignOutModalProps) {
  const [query, setQuery] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<ActiveQueueCandidate | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverCandidates, setServerCandidates] = useState<
    Array<{ id: string; name: string; skill: number }>
  >([]);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery(myProfile?.name || myProfile?.id || '');
    setSelectedCandidate(null);
    setErrorMsg(null);
    setServerCandidates([]);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, [isOpen, myProfile]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, onClose]);

  const allActive = useMemo<ActiveQueueCandidate[]>(() => {
    const out: ActiveQueueCandidate[] = [];
    const seen = new Set<string>();

    (state?.playing || []).forEach((c) => {
      const slots = [
        { id: c.p1Id, name: c.p1Name, skill: c.p1Skill },
        { id: c.p2Id, name: c.p2Name, skill: c.p2Skill },
        { id: c.p3Id, name: c.p3Name, skill: c.p3Skill },
        { id: c.p4Id, name: c.p4Name, skill: c.p4Skill },
      ];
      for (const sl of slots) {
        const id = String(sl.id || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({
          id,
          name: String(sl.name || id),
          skill: Number(sl.skill ?? 2),
          status: 'playing',
          court: c.court,
        });
      }
    });

    (state?.waiting || []).forEach((p, idx) => {
      const id = String(p.id || '').trim();
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({
        id,
        name: String(p.name || id).replace(/\s*\(พัก\)\s*/g, '').trim(),
        skill: Number(p.skill ?? 2),
        status: 'waiting',
        queueRank: idx + 1,
      });
    });

    (state?.pending || []).forEach((p) => {
      const id = String(p.id || '').trim();
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({
        id,
        name: String(p.name || id),
        skill: Number(p.skill ?? 2),
        status: 'pending',
      });
    });

    return out;
  }, [state]);

  const filteredCandidates = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return allActive.slice(0, 6);
    return allActive
      .map((p) => ({ p, cls: classifyPlayerMatch(trimmed, p.id, p.name) }))
      .filter((x) => Boolean(x.cls))
      .sort((a, b) => (b.cls?.similarity ?? 0) - (a.cls?.similarity ?? 0))
      .map((x) => x.p)
      .slice(0, 6);
  }, [query, allActive]);

  if (!isOpen) return null;

  const submitSignOut = async (overrideId?: string) => {
    const targetInput = (overrideId || selectedCandidate?.id || query).trim();
    if (!targetInput) {
      setErrorMsg('กรุณากรอกชื่อเล่นหรือรหัสผู้เล่นที่ต้องการออกคิว');
      return;
    }

    if (selectedCandidate?.status === 'playing' && !overrideId) {
      setErrorMsg(
        `${selectedCandidate.name} กำลังลงสนามอยู่ที่คอร์ท ${selectedCandidate.court} กรุณารอจบแมตช์ก่อนออกคิว`
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setServerCandidates([]);
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: targetInput }),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        setErrorMsg(data?.message || 'ออกคิวไม่สำเร็จ');
        if (Array.isArray(data?.candidates) && data.candidates.length > 0) {
          setServerCandidates(data.candidates);
        } else if (Array.isArray(data?.suggestions) && data.suggestions.length > 0) {
          setServerCandidates(data.suggestions);
        }
        return;
      }

      await onSignedOut(String(data.id || targetInput), String(data.name || targetInput));
      onClose();
    } catch {
      setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จหรือหมดเวลา กรุณาลองใหม่');
    } finally {
      clearTimeout(abortTimer);
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[140] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="smart-signout-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-rose-200/80 dark:border-rose-400/25 overflow-hidden max-h-[85vh] flex flex-col"
      >
        <div className="px-5 py-4 border-b border-rose-100 dark:border-white/[0.08] bg-gradient-to-r from-rose-500/[0.09] via-red-500/[0.04] to-transparent flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 text-white flex items-center justify-center shadow-sm">
              <LogOut className="w-4 h-4" />
            </div>
            <div>
              <h3 id="smart-signout-title" className="font-extrabold text-base text-slate-900 dark:text-white leading-tight">
                ออกจากคิว (Sign Out)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                พิมพ์ชื่อเล่น หรือ รหัสพนักงาน เพื่อออกจากคิวได้เลย
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="ปิดหน้าต่างออกคิว"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitSignOut();
          }}
          className="p-5 space-y-4 overflow-y-auto flex-1"
        >
          <div>
            <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1.5">
              ชื่อเล่น หรือ รหัสพนักงานที่ต้องการออกคิว
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-rose-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedCandidate(null);
                  setErrorMsg(null);
                  setServerCandidates([]);
                }}
                placeholder="พิมพ์ชื่อเล่น หรือรหัส..."
                autoComplete="off"
                className="w-full pl-10 pr-9 py-3 rounded-2xl border border-rose-200 dark:border-rose-400/30 bg-rose-50/30 dark:bg-slate-900/80 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-rose-500 transition"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedCandidate(null);
                    setErrorMsg(null);
                    inputRef.current?.focus();
                  }}
                  className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Matching active players */}
          {filteredCandidates.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                รายชื่อในคิวตอนนี้ (แตะเพื่อเลือก)
              </div>
              {filteredCandidates.map((p) => {
                const isSelected = selectedCandidate?.id === p.id;
                const sTheme = getSkillTheme(p.skill);
                const isPlaying = p.status === 'playing';
                return (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => {
                      setSelectedCandidate(p);
                      setQuery(p.name);
                      setErrorMsg(
                        isPlaying
                          ? `${p.name} กำลังลงสนามอยู่ที่คอร์ท ${p.court} กรุณารอจบแมตช์ก่อนออกคิว`
                          : null
                      );
                    }}
                    className={`w-full text-left p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 transition ${
                      isSelected
                        ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-400 dark:border-rose-400/50'
                        : 'bg-white dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.08] hover:border-rose-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${sTheme.avatar}`}>
                        {p.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                          <span className="truncate">{p.name}</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${sTheme.lvBadge}`}>
                            Lv {formatSkillValue(p.skill)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                          ID: {p.id}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isPlaying
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-sky-300'
                          : p.status === 'waiting'
                            ? 'bg-slate-100 text-slate-600 dark:bg-white/[0.08] dark:text-slate-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                      }`}
                    >
                      {isPlaying ? `เล่นอยู่ ${p.court}` : p.status === 'waiting' ? `คิว #${p.queueRank}` : 'รออนุมัติ'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Server ambiguous / suggestion chips */}
          {serverCandidates.length > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/35 space-y-2">
              <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                เลือกรายชื่อที่ต้องการออกคิว:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {serverCandidates.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    onClick={() => submitSignOut(c.id)}
                    className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-500/40 text-slate-800 dark:text-slate-100 hover:bg-rose-50 transition"
                  >
                    {c.name} (ID {c.id})
                  </button>
                ))}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/35 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 text-xs font-bold transition"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !query.trim() || selectedCandidate?.status === 'playing'}
              className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-rose-500 to-red-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold shadow-[0_8px_20px_-6px_rgba(225,29,72,0.5)] transition active:scale-[0.99] flex items-center justify-center gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>กำลังออกคิว...</span>
                </>
              ) : (
                <>
                  <LogOut className="w-4 h-4" />
                  <span>ยืนยันออกจากคิว</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
