'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  LogIn,
  RefreshCw,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { classifyPlayerMatch, normalizePlayerName } from '@/lib/nameMatch';
import { formatSkillValue, getSkillTheme } from '@/lib/skillTheme';
import type { AppState } from '@/lib/types';

export type SmartCandidate = {
  id: string;
  name: string;
  skill: number;
  type: 'Emp' | 'Guest';
  matchType?: 'exact_id' | 'exact_name' | 'contains' | 'similar';
  similarity?: number;
  activeStatus?: 'playing' | 'waiting' | 'pending' | null;
  activeCourt?: string;
  queueRank?: number;
};

type SmartCheckInModalProps = {
  isOpen: boolean;
  onClose: () => void;
  state: AppState | null;
  initialQuery?: string;
  onSyncProfile: (player: { id: string; name: string; skill?: number }, msg?: string) => void;
  onCheckInSuccess: (
    player: { id: string; name: string; skill: number; queueStatus?: string },
    msg: string
  ) => Promise<void> | void;
};

const SKILL_OPTIONS = [
  { value: 1, label: 'Lv 1 · มือใหม่แกะกล่อง' },
  { value: 2, label: 'Lv 2 · มือใหม่เริ่มมีทรง' },
  { value: 3, label: 'Lv 3 · มือกลาง มีพื้นฐาน' },
  { value: 4, label: 'Lv 4 · มือตึง สายคุมเกมส์' },
  { value: 5, label: 'Lv 5 · มือปีศาจ' },
];

export default function SmartCheckInModal({
  isOpen,
  onClose,
  state,
  initialQuery = '',
  onSyncProfile,
  onCheckInSuccess,
}: SmartCheckInModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [selectedExisting, setSelectedExisting] = useState<SmartCandidate | null>(null);
  const [forceNewMode, setForceNewMode] = useState(false);
  const [empIdInput, setEmpIdInput] = useState('');
  const [skillInput, setSkillInput] = useState<number>(2);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);

  const [remoteMatches, setRemoteMatches] = useState<SmartCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverWarning, setServerWarning] = useState<{
    message: string;
    candidates: SmartCandidate[];
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setQuery(initialQuery || '');
    setSelectedExisting(null);
    setForceNewMode(false);
    setEmpIdInput('');
    setSkillInput(2);
    setConfirmDuplicate(false);
    setRemoteMatches([]);
    setErrorMsg(null);
    setServerWarning(null);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, [isOpen, initialQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, onClose]);

  // Live active players from current state (for instant auto-sync detection)
  const liveActivePlayers = useMemo<SmartCandidate[]>(() => {
    const out: SmartCandidate[] = [];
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
          type: id.startsWith('9') && id.length >= 8 ? 'Guest' : 'Emp',
          activeStatus: 'playing',
          activeCourt: c.court,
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
        type: p.type === 'Guest' ? 'Guest' : 'Emp',
        activeStatus: 'waiting',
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
        type: p.type === 'Guest' ? 'Guest' : 'Emp',
        activeStatus: 'pending',
      });
    });

    return out;
  }, [state]);

  // Debounced smart server lookup
  useEffect(() => {
    if (!isOpen) return;
    const trimmed = query.trim();
    setErrorMsg(null);
    setServerWarning(null);
    setConfirmDuplicate(false);

    if (trimmed.length < 1) {
      setRemoteMatches([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setIsSearching(true);
    const timer = setTimeout(async () => {
      const abortTimer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`/api/player?q=${encodeURIComponent(trimmed)}&smart=1`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        const list = Array.isArray(data?.list) ? data.list : [];
        setRemoteMatches(
          list.map((p: any) => ({
            id: String(p.id),
            name: String(p.name || p.id),
            skill: Number(p.skill ?? 2),
            type: p.type === 'Guest' ? 'Guest' : 'Emp',
            matchType: p.matchType,
            similarity: p.similarity,
            activeStatus: p.activeStatus ?? null,
            activeCourt: p.activeCourt,
          }))
        );
      } catch {
        if (!cancelled) setRemoteMatches([]);
      } finally {
        clearTimeout(abortTimer);
        if (!cancelled) setIsSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [query, isOpen]);

  // Merge live active matches + remote registry matches, deduplicated & ranked
  const mergedCandidates = useMemo<SmartCandidate[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const byId = new Map<string, SmartCandidate>();
    for (const p of liveActivePlayers) {
      const cls = classifyPlayerMatch(trimmed, p.id, p.name);
      if (!cls) continue;
      byId.set(p.id, {
        ...p,
        matchType: cls.matchType,
        similarity: cls.similarity,
      });
    }

    for (const r of remoteMatches) {
      const existing = byId.get(r.id);
      if (existing) {
        byId.set(r.id, {
          ...r,
          activeStatus: existing.activeStatus ?? r.activeStatus,
          activeCourt: existing.activeCourt ?? r.activeCourt,
          queueRank: existing.queueRank,
        });
      } else {
        byId.set(r.id, r);
      }
    }

    const typeScore: Record<string, number> = {
      exact_id: 4,
      exact_name: 3,
      contains: 2,
      similar: 1,
    };

    return Array.from(byId.values())
      .sort((a, b) => {
        const ts = (typeScore[b.matchType || 'similar'] || 0) - (typeScore[a.matchType || 'similar'] || 0);
        if (ts !== 0) return ts;
        const sim = (b.similarity || 0) - (a.similarity || 0);
        if (Math.abs(sim) > 0.01) return sim;
        const actA = a.activeStatus ? 1 : 0;
        const actB = b.activeStatus ? 1 : 0;
        return actB - actA;
      })
      .slice(0, 8);
  }, [query, liveActivePlayers, remoteMatches]);

  const activeMatches = useMemo(
    () => mergedCandidates.filter((c) => Boolean(c.activeStatus)),
    [mergedCandidates]
  );

  const inactiveRegistryMatches = useMemo(
    () => mergedCandidates.filter((c) => !c.activeStatus),
    [mergedCandidates]
  );

  const exactRegistryMatch = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return null;
    const exacts = inactiveRegistryMatches.filter(
      (c) => c.matchType === 'exact_id' || c.matchType === 'exact_name'
    );
    return exacts.length === 1 ? exacts[0] : null;
  }, [query, inactiveRegistryMatches]);

  const hasExactOrSimilarConflict = useMemo(() => {
    if (selectedExisting) return false;
    const normQ = normalizePlayerName(query);
    if (!normQ) return false;
    return mergedCandidates.some(
      (c) =>
        normalizePlayerName(c.name) === normQ ||
        (c.similarity ?? 0) >= 0.68
    );
  }, [mergedCandidates, query, selectedExisting]);

  if (!isOpen) return null;

  const trimmedQuery = query.trim();
  const isNumericQuery = /^\d{3,}$/.test(trimmedQuery);
  const showNewPlayerForm =
    !selectedExisting &&
    trimmedQuery.length >= 1 &&
    (forceNewMode || (!isSearching && !exactRegistryMatch && activeMatches.length === 0));

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    // 1) Selected existing player -> check in using their exact ID/name/skill
    const targetExisting = selectedExisting || (!forceNewMode ? exactRegistryMatch : null);
    if (targetExisting) {
      if (targetExisting.activeStatus) {
        onSyncProfile(
          { id: targetExisting.id, name: targetExisting.name, skill: targetExisting.skill },
          `ซิงค์โปรไฟล์ ${targetExisting.name} เข้าเครื่องเรียบร้อย`
        );
        onClose();
        return;
      }

      setIsSubmitting(true);
      try {
        const res = await fetch('/api/checkin', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            id: targetExisting.id,
            name: targetExisting.name,
            skill: targetExisting.skill,
            isGuest: false,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && data?.alreadyActive) {
          onSyncProfile(
            {
              id: String(data.id || targetExisting.id),
              name: String(data.name || targetExisting.name),
              skill: Number(data.skill ?? targetExisting.skill),
            },
            `${data.message || 'คุณอยู่ในคิวแล้ว'} · ซิงค์โปรไฟล์ให้เรียบร้อย`
          );
          onClose();
          return;
        }
        if (!res.ok || data?.ok === false) {
          setErrorMsg(data?.message || 'Check In ไม่สำเร็จ');
          return;
        }
        await onCheckInSuccess(
          {
            id: String(data.id || targetExisting.id),
            name: String(data.name || targetExisting.name),
            skill: Number(data.skill ?? targetExisting.skill),
            queueStatus: data.queueStatus,
          },
          data.queueStatus === 'waiting'
            ? `Check In ${data.name || targetExisting.name} เข้าคิวรอเรียบร้อย!`
            : `ลงชื่อ ${data.name || targetExisting.name} แล้ว รอแอดมินอนุมัติ`
        );
        onClose();
      } catch {
        setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // 2) Active match found by exact name/ID -> auto-sync directly!
    const exactActive = activeMatches.find(
      (c) => c.matchType === 'exact_id' || c.matchType === 'exact_name'
    );
    if (exactActive && !forceNewMode) {
      onSyncProfile(
        { id: exactActive.id, name: exactActive.name, skill: exactActive.skill },
        `พบชื่อ ${exactActive.name} ในคิววันนี้แล้ว · ซิงค์โปรไฟล์ให้อัตโนมัติ`
      );
      onClose();
      return;
    }

    // 3) New player registration
    if (!trimmedQuery) {
      setErrorMsg('กรุณากรอกชื่อเล่นหรือรหัสพนักงาน');
      return;
    }
    if (isNumericQuery && !empIdInput.trim()) {
      setErrorMsg('ไม่พบรหัสพนักงานนี้ในระบบ กรุณาพิมพ์ชื่อเล่นเพื่อลงทะเบียนใหม่');
      return;
    }

    const cleanedEmpId = empIdInput.trim().replace(/^0+/, '');
    if (cleanedEmpId && !/^\d{3,}$/.test(cleanedEmpId)) {
      setErrorMsg('รหัสพนักงานต้องเป็นตัวเลขอย่างน้อย 3 หลัก (หรือเว้นว่างเพื่อใช้รหัส Guest)');
      return;
    }

    if ((hasExactOrSimilarConflict || serverWarning) && !confirmDuplicate) {
      setErrorMsg('พบชื่อซ้ำหรือใกล้เคียงในระบบ กรุณาเลือกชื่อเดิมด้านบน หรือติ๊กยืนยันว่าเป็นชื่อใหม่');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: cleanedEmpId,
          name: trimmedQuery,
          skill: skillInput,
          isGuest: !cleanedEmpId,
          confirmNew: confirmDuplicate,
          forceNew: forceNewMode || confirmDuplicate,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.status === 409 && data?.alreadyActive) {
        onSyncProfile(
          {
            id: String(data.id || cleanedEmpId),
            name: String(data.name || trimmedQuery),
            skill: Number(data.skill ?? skillInput),
          },
          `${data.message || 'พบชื่อในคิวแล้ว'} · ซิงค์โปรไฟล์ให้อัตโนมัติ`
        );
        onClose();
        return;
      }

      if (
        res.status === 409 &&
        (data?.error === 'DUPLICATE_NAME_CHOICE' ||
          data?.error === 'SIMILAR_NAME_WARNING' ||
          data?.error === 'DUPLICATE_NAME_WARNING')
      ) {
        setServerWarning({
          message: data.message || 'พบชื่อซ้ำหรือใกล้เคียงในระบบ',
          candidates: Array.isArray(data.candidates) ? data.candidates : [],
        });
        setForceNewMode(true);
        return;
      }

      if (!res.ok || data?.ok === false) {
        setErrorMsg(data?.message || 'Check In ไม่สำเร็จ');
        return;
      }

      await onCheckInSuccess(
        {
          id: String(data.id),
          name: String(data.name || trimmedQuery),
          skill: Number(data.skill ?? skillInput),
          queueStatus: data.queueStatus,
        },
        data.queueStatus === 'waiting'
          ? `ลงทะเบียนและเข้าคิวรอเรียบร้อย (${data.name || trimmedQuery})`
          : `ลงทะเบียนใหม่เรียบร้อย รอแอดมินอนุมัติ (${data.name || trimmedQuery})`
      );
      onClose();
    } catch {
      setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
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
        aria-labelledby="smart-checkin-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-blue-100 dark:border-blue-400/20 overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100/90 dark:border-white/[0.08] bg-gradient-to-r from-blue-600/[0.08] via-sky-500/[0.04] to-transparent flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 id="smart-checkin-title" className="font-extrabold text-base text-slate-900 dark:text-white leading-tight">
                Check In อัจฉริยะ
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                พิมพ์ชื่อหรือรหัส · ระบบเช็กชื่อเดิม แนะนำชื่อใกล้เคียง และซิงค์ให้อัตโนมัติ
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="ปิดหน้าต่าง Check In"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Unified Smart Search Input */}
          <div>
            <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1.5">
              ชื่อเล่น หรือ รหัสพนักงาน
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedExisting(null);
                  setForceNewMode(false);
                }}
                placeholder="เช่น Jab, Song, หรือ 19318"
                autoComplete="off"
                className="w-full pl-10 pr-10 py-3 rounded-2xl border border-blue-200 dark:border-blue-400/30 bg-blue-50/40 dark:bg-slate-900/80 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500 transition"
              />
              {isSearching ? (
                <Loader2 className="w-4 h-4 text-blue-500 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
              ) : query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedExisting(null);
                    setForceNewMode(false);
                    setServerWarning(null);
                    setErrorMsg(null);
                    inputRef.current?.focus();
                  }}
                  className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Selected Existing Player Banner */}
          {selectedExisting && (
            <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 border border-blue-300 dark:border-blue-400/40 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black shrink-0 ${getSkillTheme(selectedExisting.skill).avatar}`}
                >
                  {selectedExisting.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                      {selectedExisting.name}
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${getSkillTheme(selectedExisting.skill).lvBadge}`}>
                      Lv {formatSkillValue(selectedExisting.skill)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    ID: {selectedExisting.id} · {selectedExisting.type}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedExisting(null)}
                className="text-xs font-bold text-blue-700 dark:text-sky-300 hover:underline shrink-0"
              >
                เปลี่ยน
              </button>
            </div>
          )}

          {/* Active in Today's Queue -> Instant Auto-Sync Suggestions */}
          {!selectedExisting && activeMatches.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold text-blue-700 dark:text-sky-300 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                พบชื่อในคิววันนี้แล้ว (กดซิงค์เข้าเครื่องนี้ได้เลย ไม่ต้องต่อคิวใหม่)
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                {activeMatches.map((p) => {
                  const sTheme = getSkillTheme(p.skill);
                  const statusLabel =
                    p.activeStatus === 'playing'
                      ? `กำลังลงสนาม · ${p.activeCourt}`
                      : p.activeStatus === 'waiting'
                        ? `รอคิว${p.queueRank ? ` #${p.queueRank}` : ''}`
                        : 'รออนุมัติ';
                  return (
                    <div
                      key={`active-${p.id}`}
                      className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-400/35 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${sTheme.avatar}`}>
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                            <span className="truncate">{p.name}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${sTheme.lvBadge}`}>
                              Lv {formatSkillValue(p.skill)}
                            </span>
                          </div>
                          <div className="text-[10px] font-semibold text-blue-700 dark:text-sky-300">
                            {statusLabel} · ID {p.id}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSyncProfile(
                            { id: p.id, name: p.name, skill: p.skill },
                            `ซิงค์โปรไฟล์ ${p.name} เข้าเครื่องเรียบร้อย`
                          );
                          onClose();
                        }}
                        className="shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold transition active:scale-95"
                      >
                        ซิงค์เลย
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Existing Registry Matches & Similar Name Suggestions */}
          {!selectedExisting && inactiveRegistryMatches.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                  รายชื่อเดิม / ชื่อใกล้เคียงในระบบ (แตะเพื่อใช้ชื่อเดิม)
                </span>
                {!forceNewMode && (
                  <button
                    type="button"
                    onClick={() => setForceNewMode(true)}
                    className="text-[11px] font-bold text-blue-600 dark:text-sky-400 hover:underline"
                  >
                    + ลงทะเบียนเป็นคนใหม่
                  </button>
                )}
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                {inactiveRegistryMatches.map((p) => {
                  const sTheme = getSkillTheme(p.skill);
                  const isExact = p.matchType === 'exact_id' || p.matchType === 'exact_name';
                  return (
                    <button
                      type="button"
                      key={`reg-${p.id}`}
                      onClick={() => {
                        setSelectedExisting(p);
                        setForceNewMode(false);
                        setServerWarning(null);
                        setErrorMsg(null);
                      }}
                      className={`w-full text-left p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 transition active:scale-[0.99] ${
                        isExact
                          ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-300 dark:border-blue-400/40 hover:bg-blue-100/70'
                          : 'bg-white dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.08] hover:border-blue-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${sTheme.avatar}`}>
                          {p.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span className="truncate">{p.name}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${sTheme.lvBadge}`}>
                              Lv {formatSkillValue(p.skill)}
                            </span>
                            {isExact ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-600 text-white">
                                ตรงกัน
                              </span>
                            ) : p.matchType === 'similar' ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                                ชื่อใกล้เคียง
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                            ID: {p.id} · {p.type}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-extrabold text-blue-600 dark:text-sky-300 px-2.5 py-1 rounded-xl bg-blue-100/70 dark:bg-blue-500/20">
                        เลือก
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Server Duplicate / Similar Warning Box */}
          {serverWarning && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>{serverWarning.message}</span>
              </div>
              {serverWarning.candidates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {serverWarning.candidates.map((c) => (
                    <button
                      type="button"
                      key={`warn-${c.id}`}
                      onClick={() => {
                        setSelectedExisting(c);
                        setServerWarning(null);
                        setForceNewMode(false);
                        setErrorMsg(null);
                      }}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-500/40 text-slate-800 dark:text-slate-100 hover:bg-amber-100 transition"
                    >
                      ใช้ชื่อเดิม: {c.name} (ID {c.id})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Inline New Player Registration Section (Auto-shown when no exact match or user chose New) */}
          {showNewPlayerForm && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-blue-100 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800 dark:text-white flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  ลงทะเบียนผู้เล่นใหม่: &ldquo;{trimmedQuery}&rdquo;
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                    รหัสพนักงาน (เว้นว่าง = Guest)
                  </label>
                  <input
                    type="text"
                    value={empIdInput}
                    onChange={(e) => setEmpIdInput(e.target.value)}
                    placeholder="เช่น 12345 หรือเว้นว่าง"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
                    ระดับฝีมือ (Level)
                  </label>
                  <select
                    value={skillInput}
                    onChange={(e) => setSkillInput(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {SKILL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(hasExactOrSimilarConflict || serverWarning) && (
                <label className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300/80 dark:border-amber-400/35 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmDuplicate}
                    onChange={(e) => setConfirmDuplicate(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                  />
                  <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200 leading-snug">
                    ยืนยันว่าต้องการลงทะเบียนเป็นคนใหม่ (ไม่ใช่รายชื่อเดิมหรือชื่อใกล้เคียงที่แสดงด้านบน)
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/35 text-xs font-bold text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Submit Footer */}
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
              disabled={isSubmitting || !trimmedQuery}
              className="flex-1 py-3 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold shadow-[0_8px_20px_-6px_rgba(37,99,235,0.55)] transition active:scale-[0.99] flex items-center justify-center gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>กำลังดำเนินการ...</span>
                </>
              ) : selectedExisting ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Check In ด้วยชื่อ {selectedExisting.name}</span>
                </>
              ) : !forceNewMode && exactRegistryMatch ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Check In ด้วยข้อมูลเดิม ({exactRegistryMatch.name})</span>
                </>
              ) : !forceNewMode &&
                activeMatches.some((c) => c.matchType === 'exact_id' || c.matchType === 'exact_name') ? (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>ซิงค์โปรไฟล์เข้าเครื่องทันที</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>ลงทะเบียนใหม่และ Check In</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
