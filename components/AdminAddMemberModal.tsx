'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { classifyPlayerMatch, normalizePlayerName } from '@/lib/nameMatch';
import { formatSkillValue, getSkillTheme } from '@/lib/skillTheme';
import type { AppState } from '@/lib/types';

type RegistryMember = {
  id: string;
  name: string;
  skill: number;
  type: 'Emp' | 'Guest';
  lastSeen?: string | null;
};

type AdminAddMemberModalProps = {
  isOpen: boolean;
  onClose: () => void;
  state: AppState | null;
  onMemberAdded: (added: { id: string; name: string; autoMatched?: number }) => Promise<void> | void;
};

const ADMIN_SKILL_OPTIONS = [
  { value: 1, label: 'Lv 1 · มือใหม่แกะกล่อง' },
  { value: 1.5, label: 'Lv 1.5' },
  { value: 2, label: 'Lv 2 · มือใหม่เริ่มมีทรง' },
  { value: 2.5, label: 'Lv 2.5' },
  { value: 3, label: 'Lv 3 · มือกลาง มีพื้นฐาน' },
  { value: 3.5, label: 'Lv 3.5' },
  { value: 4, label: 'Lv 4 · มือตึง สายคุมเกมส์' },
  { value: 4.5, label: 'Lv 4.5' },
  { value: 5, label: 'Lv 5 · มือปีศาจ' },
];

export default function AdminAddMemberModal({
  isOpen,
  onClose,
  state,
  onMemberAdded,
}: AdminAddMemberModalProps) {
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [registry, setRegistry] = useState<RegistryMember[]>([]);
  const [loadingRegistry, setLoadingRegistry] = useState(false);

  // Existing search state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMember, setSelectedMember] = useState<RegistryMember | null>(null);
  const [existingSkill, setExistingSkill] = useState<number>(2);

  // New member state
  const [newName, setNewName] = useState('');
  const [newEmpId, setNewEmpId] = useState('');
  const [newSkill, setNewSkill] = useState<number>(2);
  const [confirmNewDup, setConfirmNewDup] = useState(false);

  // Feedback
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const [addedCount, setAddedCount] = useState(0);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMode('existing');
    setSearchQuery('');
    setSelectedMember(null);
    setNewName('');
    setNewEmpId('');
    setNewSkill(2);
    setConfirmNewDup(false);
    setErrorMsg(null);
    setSuccessBanner(null);
    setAddedCount(0);

    let cancelled = false;
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 12000);
    setLoadingRegistry(true);
    fetch('/api/player', { cache: 'no-store', signal: controller.signal })
      .then((res) => res.json().catch(() => ({})))
      .then((data) => {
        if (cancelled) return;
        const rows = Array.isArray(data?.list) ? data.list : [];
        setRegistry(
          rows.map((r: any) => ({
            id: String(r.id || '').trim(),
            name: String(r.name || r.id || '').trim(),
            skill: Number(r.latest_skill ?? r.skill ?? 2) || 2,
            type: r.type === 'Guest' ? 'Guest' : 'Emp',
            lastSeen: r.last_seen ?? null,
          }))
        );
      })
      .catch(() => {
        if (!cancelled) setRegistry([]);
      })
      .finally(() => {
        clearTimeout(abortTimer);
        if (!cancelled) setLoadingRegistry(false);
      });

    return () => {
      cancelled = true;
      clearTimeout(abortTimer);
      controller.abort();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isSubmitting, onClose]);

  const activeStatusMap = useMemo(() => {
    const map = new Map<string, { status: 'playing' | 'waiting' | 'pending'; court?: string }>();
    for (const c of state?.playing || []) {
      for (const pid of [c.p1Id, c.p2Id, c.p3Id, c.p4Id]) {
        if (pid) map.set(String(pid).trim(), { status: 'playing', court: c.court });
      }
    }
    for (const p of state?.waiting || []) {
      const id = String(p.id || '').trim();
      if (id && !map.has(id)) map.set(id, { status: 'waiting' });
    }
    for (const p of state?.pending || []) {
      const id = String(p.id || '').trim();
      if (id && !map.has(id)) map.set(id, { status: 'pending' });
    }
    return map;
  }, [state]);

  const filteredExisting = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) {
      // Show inactive recent members first so Admin can tap returning players in 1 click
      return [...registry]
        .sort((a, b) => {
          const actA = activeStatusMap.has(a.id) ? 1 : 0;
          const actB = activeStatusMap.has(b.id) ? 1 : 0;
          if (actA !== actB) return actA - actB;
          return String(b.lastSeen || '').localeCompare(String(a.lastSeen || ''));
        })
        .slice(0, 30);
    }

    const typeScore: Record<string, number> = {
      exact_id: 4,
      exact_name: 3,
      contains: 2,
      similar: 1,
    };

    return registry
      .map((m) => ({ m, cls: classifyPlayerMatch(q, m.id, m.name) }))
      .filter((x) => Boolean(x.cls))
      .sort((a, b) => {
        const actA = activeStatusMap.has(a.m.id) ? 1 : 0;
        const actB = activeStatusMap.has(b.m.id) ? 1 : 0;
        if (actA !== actB) return actA - actB;
        const ts =
          (typeScore[b.cls?.matchType || 'similar'] || 0) -
          (typeScore[a.cls?.matchType || 'similar'] || 0);
        if (ts !== 0) return ts;
        return (b.cls?.similarity ?? 0) - (a.cls?.similarity ?? 0);
      })
      .map((x) => x.m)
      .slice(0, 25);
  }, [registry, searchQuery, activeStatusMap]);

  const similarExistingForNew = useMemo(() => {
    const q = newName.trim();
    if (q.length < 1) return [];
    const normQ = normalizePlayerName(q);
    return registry
      .map((m) => ({ m, cls: classifyPlayerMatch(q, m.id, m.name) }))
      .filter(
        (x) =>
          Boolean(x.cls) &&
          (normalizePlayerName(x.m.name) === normQ || (x.cls?.similarity ?? 0) >= 0.65)
      )
      .sort((a, b) => (b.cls?.similarity ?? 0) - (a.cls?.similarity ?? 0))
      .map((x) => x.m)
      .slice(0, 4);
  }, [newName, registry]);

  if (!isOpen) return null;

  const submitExistingMember = async (member: RegistryMember, skillToUse?: number) => {
    if (isSubmitting) return;
    if (activeStatusMap.has(member.id)) {
      setErrorMsg(`${member.name} อยู่ในคิวหรือกำลังลงสนามวันนี้แล้ว`);
      return;
    }

    const finalSkill = skillToUse ?? member.skill;
    const overrideSkill = Math.abs(finalSkill - member.skill) > 0.01;

    setIsSubmitting(true);
    setAddingId(member.id);
    setErrorMsg(null);
    setSuccessBanner(null);

    try {
      const res = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: member.id,
          name: member.name,
          skill: finalSkill,
          isGuest: false,
          autoApprove: true,
          adminDirectAdd: true,
          overrideSkill,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        setErrorMsg(data?.message || 'เพิ่มสมาชิกเข้าคิวไม่สำเร็จ');
        return;
      }

      if ((data?.queueStatus || data?.status) === 'pending' && data?.id) {
        await fetch('/api/approve', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: data.id }),
        }).catch(() => null);
      }

      if (overrideSkill) {
        setRegistry((prev) =>
          prev.map((r) => (r.id === member.id ? { ...r, skill: finalSkill } : r))
        );
      }

      setSelectedMember(null);
      setSearchQuery('');
      setAddedCount((c) => c + 1);
      setSuccessBanner(
        data?.autoMatched > 0
          ? `เพิ่ม ${data.name || member.name} เข้าคิวและปล่อยลงสนามอัตโนมัติแล้ว!`
          : `เพิ่ม ${data.name || member.name} เข้าคิวรอเรียบร้อย (เพิ่มต่อได้เลย)`
      );
      await onMemberAdded({
        id: String(data.id || member.id),
        name: String(data.name || member.name),
        autoMatched: data?.autoMatched,
      });
    } catch {
      setErrorMsg('เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setIsSubmitting(false);
      setAddingId(null);
    }
  };

  const submitNewMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);
    setSuccessBanner(null);

    const trimmedName = newName.trim();
    const cleanedId = newEmpId.trim().replace(/^0+/, '');
    if (!trimmedName) {
      setErrorMsg('กรุณากรอกชื่อเล่นของสมาชิกใหม่');
      return;
    }
    if (cleanedId && !/^\d{3,}$/.test(cleanedId)) {
      setErrorMsg('รหัสพนักงานต้องเป็นตัวเลขอย่างน้อย 3 หลัก (หรือเว้นว่างเพื่อสร้างรหัส Guest อัตโนมัติ)');
      return;
    }
    if (similarExistingForNew.length > 0 && !confirmNewDup) {
      setErrorMsg('พบชื่อซ้ำหรือใกล้เคียงกับสมาชิกเก่าด้านล่าง กรุณาเลือกสมาชิกเดิมหรือติ๊กยืนยันว่าเป็นคนใหม่');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: cleanedId,
          name: trimmedName,
          skill: newSkill,
          isGuest: !cleanedId,
          autoApprove: true,
          adminDirectAdd: true,
          confirmNew: true,
          forceNew: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        setErrorMsg(data?.message || 'ลงทะเบียนสมาชิกใหม่ไม่สำเร็จ');
        return;
      }

      if ((data?.queueStatus || data?.status) === 'pending' && data?.id) {
        await fetch('/api/approve', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: data.id }),
        }).catch(() => null);
      }

      const addedId = String(data.id || cleanedId);
      const addedName = String(data.name || trimmedName);
      setRegistry((prev) => [
        {
          id: addedId,
          name: addedName,
          skill: Number(data.skill ?? newSkill),
          type: data.type === 'Guest' || !cleanedId ? 'Guest' : 'Emp',
          lastSeen: new Date().toISOString(),
        },
        ...prev.filter((r) => r.id !== addedId),
      ]);

      setNewName('');
      setNewEmpId('');
      setNewSkill(2);
      setConfirmNewDup(false);
      setAddedCount((c) => c + 1);
      setSuccessBanner(
        `ลงทะเบียนและเพิ่ม ${addedName} (ID ${addedId}) เข้าคิวเรียบร้อย!`
      );
      await onMemberAdded({
        id: addedId,
        name: addedName,
        autoMatched: data?.autoMatched,
      });
      setTimeout(() => newNameInputRef.current?.focus(), 60);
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
        aria-labelledby="admin-add-member-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-blue-100 dark:border-blue-400/20 overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100/90 dark:border-white/[0.08] bg-gradient-to-r from-blue-600/[0.09] via-sky-500/[0.05] to-transparent flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 id="admin-add-member-title" className="font-extrabold text-base text-slate-900 dark:text-white leading-tight">
                แอดมินเพิ่มสมาชิกเข้าคิวแทน
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                สำหรับสมาชิกที่ไม่มีมือถือ · เลือกสมาชิกเก่าหรือสร้างสมาชิกใหม่ได้ทันที (อนุมัติอัตโนมัติ)
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="ปิดหน้าต่างเพิ่มสมาชิก"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4 shrink-0">
          <div className="grid grid-cols-2 p-1 rounded-2xl bg-blue-50/80 dark:bg-white/[0.05] border border-blue-100 dark:border-white/[0.08] gap-1">
            <button
              type="button"
              onClick={() => {
                setMode('existing');
                setErrorMsg(null);
                setTimeout(() => searchInputRef.current?.focus(), 40);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                mode === 'existing'
                  ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-blue-700'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>สมาชิกเก่า ({registry.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('new');
                setErrorMsg(null);
                if (searchQuery.trim() && !newName.trim() && !/^\d+$/.test(searchQuery.trim())) {
                  setNewName(searchQuery.trim());
                }
                setTimeout(() => newNameInputRef.current?.focus(), 40);
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                mode === 'new'
                  ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-blue-700'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>สมาชิกใหม่ / Guest</span>
            </button>
          </div>
        </div>

        {/* Feedback Banners */}
        {(successBanner || errorMsg) && (
          <div className="px-5 pt-3 shrink-0 space-y-2">
            {successBanner && (
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/35 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{successBanner}</span>
              </div>
            )}
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/35 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {mode === 'existing' ? (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSelectedMember(null);
                    setErrorMsg(null);
                  }}
                  placeholder="พิมพ์ชื่อเล่นหรือรหัสสมาชิกเก่าเพื่อค้นหา..."
                  autoComplete="off"
                  className="w-full pl-10 pr-9 py-3 rounded-2xl border border-blue-200 dark:border-blue-400/30 bg-blue-50/40 dark:bg-slate-900/80 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500 transition"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedMember(null);
                      searchInputRef.current?.focus();
                    }}
                    className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 flex items-center justify-center absolute right-3 top-1/2 -translate-y-1/2"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Optional Skill Override Panel when member selected */}
              {selectedMember && (
                <div className="p-3.5 rounded-2xl bg-blue-50/90 dark:bg-blue-500/15 border border-blue-300 dark:border-blue-400/40 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${getSkillTheme(existingSkill).avatar}`}
                      >
                        {selectedMember.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          {selectedMember.name}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                          ID: {selectedMember.id} · {selectedMember.type}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedMember(null)}
                      className="text-xs font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                    >
                      ยกเลิก
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={existingSkill}
                      onChange={(e) => setExistingSkill(Number(e.target.value))}
                      className="flex-1 px-3 py-2 rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {ADMIN_SKILL_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() => submitExistingMember(selectedMember, existingSkill)}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold transition active:scale-95 flex items-center gap-1.5 shrink-0"
                    >
                      {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                      <span>เพิ่มเข้าคิว</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Member Registry List */}
              {loadingRegistry ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                  <span className="text-xs font-bold">กำลังโหลดรายชื่อสมาชิกเก่า...</span>
                </div>
              ) : filteredExisting.length === 0 ? (
                <div className="py-8 px-4 rounded-2xl border border-dashed border-blue-200 dark:border-white/[0.1] text-center space-y-2.5">
                  <Users className="w-8 h-8 text-blue-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    ไม่พบสมาชิกชื่อ &ldquo;{searchQuery}&rdquo; ในระบบ
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setNewName(searchQuery.trim());
                      setMode('new');
                      setTimeout(() => newNameInputRef.current?.focus(), 40);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition active:scale-95"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    ลงทะเบียน &ldquo;{searchQuery.trim()}&rdquo; เป็นสมาชิกใหม่
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-0.5">
                    {searchQuery.trim()
                      ? `ผลการค้นหา (${filteredExisting.length} คน)`
                      : 'สมาชิกที่เคยมาร่วมก๊วน (แตะปุ่มเพื่อเพิ่มเข้าคิว หรือแตะแถวเพื่อปรับ Lv ก่อนเพิ่ม)'}
                  </div>
                  {filteredExisting.map((m) => {
                    const live = activeStatusMap.get(m.id);
                    const sTheme = getSkillTheme(m.skill);
                    const isAddingThis = addingId === m.id;
                    return (
                      <div
                        key={m.id}
                        onClick={() => {
                          if (live || isSubmitting) return;
                          setSelectedMember(m);
                          setExistingSkill(m.skill);
                          setErrorMsg(null);
                        }}
                        className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 transition ${
                          live
                            ? 'bg-slate-50/80 dark:bg-white/[0.02] border-slate-200/70 dark:border-white/[0.06] opacity-65'
                            : selectedMember?.id === m.id
                              ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-400 dark:border-blue-400/50 cursor-pointer'
                              : 'bg-white dark:bg-white/[0.04] border-slate-200/90 dark:border-white/[0.08] hover:border-blue-300 cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${sTheme.avatar}`}
                          >
                            {m.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                              <span className="truncate">{m.name}</span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${sTheme.lvBadge}`}>
                                Lv {formatSkillValue(m.skill)}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                              ID: {m.id} · {m.type}
                            </div>
                          </div>
                        </div>

                        {live ? (
                          <span className="shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-200/80 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300">
                            {live.status === 'playing'
                              ? `เล่นอยู่ ${live.court}`
                              : live.status === 'waiting'
                                ? 'อยู่ในคิวแล้ว'
                                : 'รออนุมัติ'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={(e) => {
                              e.stopPropagation();
                              submitExistingMember(m, m.skill);
                            }}
                            className="shrink-0 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-extrabold transition active:scale-95 flex items-center gap-1"
                          >
                            {isAddingThis ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <UserPlus className="w-3.5 h-3.5" />
                            )}
                            <span>เข้าคิว</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <form onSubmit={submitNewMember} className="space-y-4">
              <div>
                <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1.5">
                  ชื่อเล่นสมาชิกใหม่ *
                </label>
                <input
                  ref={newNameInputRef}
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setConfirmNewDup(false);
                    setErrorMsg(null);
                  }}
                  placeholder="เช่น Jab, Song, Ohm"
                  autoComplete="off"
                  className="w-full px-3.5 py-3 rounded-2xl border border-blue-200 dark:border-blue-400/30 bg-blue-50/40 dark:bg-slate-900/80 text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-blue-500 transition"
                />
              </div>

              {/* Duplicate / Similar existing member warning */}
              {similarExistingForNew.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300/90 dark:border-amber-400/35 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>พบชื่อซ้ำหรือใกล้เคียงกับสมาชิกเก่า (แตะเพื่อใช้ชื่อเดิมได้เลย)</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {similarExistingForNew.map((m) => {
                      const isActive = activeStatusMap.has(m.id);
                      return (
                        <button
                          key={`sim-${m.id}`}
                          type="button"
                          disabled={isActive || isSubmitting}
                          onClick={() => submitExistingMember(m, m.skill)}
                          className="text-[11px] font-bold px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-500/40 text-slate-800 dark:text-slate-100 hover:bg-blue-50 disabled:opacity-50 transition"
                        >
                          {m.name} (Lv {formatSkillValue(m.skill)} · ID {m.id}){isActive ? ' · อยู่ในคิวแล้ว' : ' · เพิ่มเลย'}
                        </button>
                      );
                    })}
                  </div>
                  <label className="flex items-start gap-2 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmNewDup}
                      onChange={(e) => setConfirmNewDup(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-amber-600 shrink-0"
                    />
                    <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                      ยืนยันว่าคนนี้เป็นสมาชิกใหม่ (ไม่ใช่รายชื่อเดิมด้านบน)
                    </span>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1.5">
                    รหัสพนักงาน (เว้นว่าง = Guest)
                  </label>
                  <input
                    type="text"
                    value={newEmpId}
                    onChange={(e) => setNewEmpId(e.target.value)}
                    placeholder="เช่น 12345 หรือเว้นว่าง"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1.5">
                    ระดับฝีมือ (Level)
                  </label>
                  <select
                    value={newSkill}
                    onChange={(e) => setNewSkill(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {ADMIN_SKILL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !newName.trim()}
                className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold shadow-[0_8px_20px_-6px_rgba(37,99,235,0.5)] transition active:scale-[0.99] flex items-center justify-center gap-2"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>กำลังลงทะเบียนและเพิ่มเข้าคิว...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>ลงทะเบียนใหม่และเพิ่มเข้าคิวทันที</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-blue-100/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            {addedCount > 0 ? `เพิ่มเข้าคิวไปแล้ว ${addedCount} คนในรอบนี้` : 'ไม่กระทบโปรไฟล์ในเครื่องแอดมิน'}
          </span>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-extrabold transition"
          >
            เสร็จสิ้น
          </button>
        </div>
      </div>
    </div>
  );
}
