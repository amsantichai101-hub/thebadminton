'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  X,
  Search,
  Users,
  AlertTriangle,
  Edit3,
  Trash2,
  GitMerge,
  Loader2,
  Check,
  RefreshCw,
  SmilePlus,
  RotateCcw,
} from 'lucide-react';
import {
  getSkillTheme,
  formatSkillValue,
  MOOD_PRESETS,
} from '@/lib/skillTheme';
import type { ManagedMember, DuplicateGroup } from '@/lib/types';

type AdminMemberManagerModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onChanged?: () => Promise<void> | void;
};

const SKILL_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

export default function AdminMemberManagerModal({
  isOpen,
  onClose,
  onChanged,
}: AdminMemberManagerModalProps) {
  const [members, setMembers] = useState<ManagedMember[]>([]);
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'duplicates' | 'active' | 'mood'>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSkill, setEditSkill] = useState<number>(2);
  const [editType, setEditType] = useState<'Emp' | 'Guest'>('Emp');
  const [editMoodEmoji, setEditMoodEmoji] = useState('');
  const [editMoodLabel, setEditMoodLabel] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch('/api/members', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        setError(data?.message || 'ไม่สามารถโหลดรายชื่อสมาชิกได้');
        return;
      }
      setMembers(Array.isArray(data.members) ? data.members : []);
      setDuplicateGroups(Array.isArray(data.duplicateGroups) ? data.duplicateGroups : []);
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      setError(isAbort ? 'โหลดข้อมูลนานเกินกำหนด กรุณากดลองใหม่' : 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
    } finally {
      clearTimeout(timer);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setFilter('all');
      setEditingId(null);
      setConfirmDeleteId(null);
      setNotice(null);
      fetchMembers();
    }
  }, [isOpen, fetchMembers]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyId) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, busyId, onClose]);

  const duplicateMemberIds = useMemo(() => {
    const set = new Set<string>();
    for (const g of duplicateGroups) {
      for (const m of g.members) set.add(m.id);
    }
    return set;
  }, [duplicateGroups]);

  const filteredMembers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return members.filter((m) => {
      if (filter === 'duplicates' && !duplicateMemberIds.has(m.id)) return false;
      if (filter === 'active' && !m.activeStatus) return false;
      if (filter === 'mood' && !m.mood?.emoji) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        (m.mood?.label || '').toLowerCase().includes(q)
      );
    });
  }, [members, query, filter, duplicateMemberIds]);

  const startEdit = (m: ManagedMember) => {
    setConfirmDeleteId(null);
    setEditingId(m.id);
    setEditName(m.name);
    setEditSkill(m.skill);
    setEditType(m.type);
    setEditMoodEmoji(m.mood?.emoji || '');
    setEditMoodLabel(m.mood?.label || '');
  };

  const postAction = async (payload: Record<string, unknown>, key: string) => {
    setBusyId(key);
    setError(null);
    setNotice(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.ok === false) {
        setError(data?.message || 'ดำเนินการไม่สำเร็จ');
        return false;
      }
      setNotice(data?.message || 'บันทึกเรียบร้อย');
      await fetchMembers();
      if (onChanged) await onChanged();
      return true;
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      setError(isAbort ? 'คำขอใช้เวลานานเกินกำหนด กรุณาลองใหม่' : 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ');
      return false;
    } finally {
      clearTimeout(timer);
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    const moodPayload = editMoodEmoji.trim()
      ? { emoji: editMoodEmoji.trim(), label: editMoodLabel.trim() }
      : { clear: true };
    const ok = await postAction(
      {
        action: 'update',
        id: editingId,
        name: editName.trim(),
        skill: editSkill,
        type: editType,
        mood: moodPayload,
      },
      `save-${editingId}`
    );
    if (ok) {
      setEditingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    const ok = await postAction({ action: 'delete', id }, `del-${id}`);
    if (ok) {
      setConfirmDeleteId(null);
      if (editingId === id) setEditingId(null);
    }
  };

  const handleMerge = async (keepId: string, removeId: string) => {
    await postAction(
      { action: 'merge_duplicate', keepId, removeId },
      `merge-${keepId}-${removeId}`
    );
  };

  if (!isOpen) return null;

  const activeCount = members.filter((m) => Boolean(m.activeStatus)).length;
  const moodCount = members.filter((m) => Boolean(m.mood?.emoji)).length;

  return (
    <div
      className="fixed inset-0 z-[142] bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={() => !busyId && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] border border-blue-200/80 dark:border-blue-400/20 shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100 dark:border-white/[0.08] bg-gradient-to-r from-blue-50/90 to-white dark:from-blue-950/50 dark:to-transparent flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white truncate">
                จัดการสมาชิกทั้งหมด ({members.length})
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                แก้ไขชื่อ ระดับฝีมือ ป้ายอารมณ์ และรวม/ลบรายการซ้ำ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={loading || Boolean(busyId)}
              onClick={fetchMembers}
              aria-label="รีเฟรชรายชื่อสมาชิก"
              className="w-9 h-9 rounded-xl bg-white hover:bg-blue-50 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] border border-blue-200/70 dark:border-white/[0.1] text-slate-600 dark:text-slate-200 flex items-center justify-center transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              disabled={Boolean(busyId)}
              onClick={onClose}
              aria-label="ปิดหน้าต่างจัดการสมาชิก"
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-200 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-white/[0.06] space-y-2.5 bg-slate-50/60 dark:bg-slate-900/40 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาชื่อสมาชิก, รหัส, หรือป้ายอารมณ์..."
              className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all' as const, label: `ทั้งหมด (${members.length})` },
              {
                id: 'duplicates' as const,
                label: `ชื่อซ้ำ/คล้าย (${duplicateGroups.length} กลุ่ม)`,
                warn: duplicateGroups.length > 0,
              },
              { id: 'active' as const, label: `อยู่ในคิววันนี้ (${activeCount})` },
              { id: 'mood' as const, label: `มีป้ายอารมณ์ (${moodCount})` },
            ].map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition active:scale-95 ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : tab.warn
                        ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300/80 dark:border-amber-400/35'
                        : 'bg-white dark:bg-white/[0.05] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.1]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs font-bold">
              {error}
            </div>
          )}
          {notice && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto overscroll-contain flex-1 space-y-4">
          {loading && members.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
              <span className="text-xs font-bold">กำลังโหลดรายชื่อสมาชิกทั้งหมด...</span>
            </div>
          ) : (
            <>
              {/* Duplicate Groups Quick Merger */}
              {(filter === 'duplicates' || (filter === 'all' && !query && duplicateGroups.length > 0)) && (
                <div className="rounded-2xl border border-amber-300/80 dark:border-amber-500/35 bg-amber-50/75 dark:bg-amber-950/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      พบรายชื่อซ้ำหรือคล้ายกัน {duplicateGroups.length} กลุ่ม
                    </span>
                    <span className="text-[10px] font-bold text-amber-800/80 dark:text-amber-300/80">
                      กด &ldquo;รวมประวัติ&rdquo; เพื่อเก็บตัวหลักและลบตัวซ้ำ
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {duplicateGroups.map((group) => {
                      const primary = group.members[0];
                      const extras = group.members.slice(1);
                      return (
                        <div
                          key={group.key}
                          className="rounded-xl bg-white dark:bg-slate-900/90 border border-amber-200/80 dark:border-amber-500/25 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                                ตัวหลัก (เก็บไว้)
                              </span>
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                {primary.name}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500">
                                {primary.id} · Lv {formatSkillValue(primary.skill)} · มา {primary.totalVisits} ครั้ง
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1.5 pl-2 border-l-2 border-amber-300 dark:border-amber-500/40">
                            {extras.map((dup) => {
                              const mergeKey = `merge-${primary.id}-${dup.id}`;
                              const isMerging = busyId === mergeKey;
                              return (
                                <div
                                  key={dup.id}
                                  className="flex items-center justify-between gap-2 flex-wrap py-1"
                                >
                                  <div className="min-w-0">
                                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                                      {dup.name}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-500 ml-1.5">
                                      {dup.id} · Lv {formatSkillValue(dup.skill)} · มา {dup.totalVisits} ครั้ง
                                    </span>
                                    {dup.activeStatus === 'playing' && (
                                      <span className="ml-1.5 text-[10px] font-bold text-rose-600">
                                        (กำลังเล่นใน {dup.activeCourt})
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={Boolean(busyId) || dup.activeStatus === 'playing'}
                                      onClick={() => handleMerge(primary.id, dup.id)}
                                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-[11px] font-extrabold inline-flex items-center gap-1 transition active:scale-95"
                                    >
                                      {isMerging ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <GitMerge className="w-3 h-3" />
                                      )}
                                      <span>รวมประวัติ & ลบซ้ำ</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Member List */}
              {filteredMembers.length === 0 ? (
                <div className="py-10 text-center text-xs font-semibold text-slate-400">
                  ไม่พบสมาชิกที่ตรงกับเงื่อนไข
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredMembers.map((m) => {
                    const theme = getSkillTheme(m.skill);
                    const isEditing = editingId === m.id;
                    const isConfirmingDel = confirmDeleteId === m.id;
                    const isDup = duplicateMemberIds.has(m.id);

                    return (
                      <div
                        key={m.id}
                        className={`rounded-2xl border p-3 transition ${
                          isEditing
                            ? 'bg-blue-50/70 dark:bg-blue-950/35 border-blue-400 dark:border-blue-500/60'
                            : 'bg-white dark:bg-slate-900/75 border-slate-200/80 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm font-black shrink-0 ${theme.avatar}`}
                            >
                              {m.name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                  {m.name}
                                </span>
                                <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md ${theme.lvBadge}`}>
                                  Lv {formatSkillValue(m.skill)}
                                </span>
                                {m.mood?.emoji && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/20 text-blue-800 dark:text-sky-200 border border-blue-200/80 dark:border-blue-400/30">
                                    {m.mood.emoji} {m.mood.label || ''}
                                  </span>
                                )}
                                {m.activeStatus && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                                    {m.activeStatus === 'playing'
                                      ? `เล่นอยู่ (${m.activeCourt})`
                                      : m.activeStatus === 'waiting'
                                        ? 'รอคิว'
                                        : 'รออนุมัติ'}
                                  </span>
                                )}
                                {isDup && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300">
                                    ซ้ำ/คล้าย
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                                ID: {m.id} · {m.type} · มา {m.totalVisits} ครั้ง
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={Boolean(busyId)}
                              onClick={() => (isEditing ? setEditingId(null) : startEdit(m))}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border inline-flex items-center gap-1 transition active:scale-95 ${
                                isEditing
                                  ? 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white border-transparent'
                                  : 'bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-blue-700 dark:text-sky-300 border-blue-200/80 dark:border-blue-400/30'
                              }`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{isEditing ? 'ปิด' : 'แก้ไข'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(busyId) || m.activeStatus === 'playing'}
                              title={
                                m.activeStatus === 'playing'
                                  ? 'กำลังลงสนามอยู่ จบแมตช์ก่อนลบ'
                                  : 'ลบสมาชิกนี้'
                              }
                              onClick={() => {
                                setEditingId(null);
                                setConfirmDeleteId(isConfirmingDel ? null : m.id);
                              }}
                              className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-40 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-200/80 dark:border-rose-400/30 transition active:scale-95"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Inline Delete Confirm */}
                        {isConfirmingDel && (
                          <div className="mt-3 pt-2.5 border-t border-rose-200 dark:border-rose-500/30 flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                              ยืนยันลบ &ldquo;{m.name}&rdquo; ({m.id}) ออกจากทะเบียนสมาชิก?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(busyId)}
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(busyId)}
                                onClick={() => handleDelete(m.id)}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1"
                              >
                                {busyId === `del-${m.id}` && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                )}
                                <span>ยืนยันลบ</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Inline Edit Form */}
                        {isEditing && (
                          <form
                            onSubmit={handleSaveEdit}
                            className="mt-3 pt-3 border-t border-blue-200/80 dark:border-blue-400/20 space-y-3"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div className="sm:col-span-2">
                                <label className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase block mb-1">
                                  ชื่อสมาชิก
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase block mb-1">
                                  ประเภท
                                </label>
                                <select
                                  value={editType}
                                  onChange={(e) =>
                                    setEditType(e.target.value === 'Guest' ? 'Guest' : 'Emp')
                                  }
                                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                                >
                                  <option value="Emp">สมาชิก (Emp)</option>
                                  <option value="Guest">ขาจร (Guest)</option>
                                </select>
                              </div>
                            </div>

                            <div>
                              <label className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase block mb-1">
                                ระดับฝีมือ (Lv {formatSkillValue(editSkill)})
                              </label>
                              <div className="flex flex-wrap gap-1.5">
                                {SKILL_STEPS.map((lv) => (
                                  <button
                                    key={lv}
                                    type="button"
                                    onClick={() => setEditSkill(lv)}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold border transition ${
                                      Number(editSkill) === lv
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.12]'
                                    }`}
                                  >
                                    {lv}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase flex items-center gap-1">
                                  <SmilePlus className="w-3.5 h-3.5 text-blue-600" />
                                  ป้ายอารมณ์
                                </label>
                                {editMoodEmoji && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditMoodEmoji('');
                                      setEditMoodLabel('');
                                    }}
                                    className="text-[10px] font-bold text-rose-600 inline-flex items-center gap-1"
                                  >
                                    <RotateCcw className="w-3 h-3" /> ล้างอารมณ์
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {MOOD_PRESETS.slice(0, 6).map((pr) => {
                                  const picked =
                                    editMoodEmoji === pr.emoji && editMoodLabel === pr.label;
                                  return (
                                    <button
                                      key={pr.label}
                                      type="button"
                                      onClick={() => {
                                        setEditMoodEmoji(pr.emoji);
                                        setEditMoodLabel(pr.label);
                                      }}
                                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition ${
                                        picked
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.12]'
                                      }`}
                                    >
                                      {pr.emoji} {pr.label}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  maxLength={8}
                                  value={editMoodEmoji}
                                  onChange={(e) => setEditMoodEmoji(e.target.value)}
                                  placeholder="อิโมจิ"
                                  className="w-16 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-slate-900 text-center text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                                />
                                <input
                                  type="text"
                                  maxLength={16}
                                  value={editMoodLabel}
                                  onChange={(e) => setEditMoodLabel(e.target.value)}
                                  placeholder="ข้อความอารมณ์สั้นๆ (ไม่ใส่ก็ได้)"
                                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.14] bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
                                />
                              </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                disabled={Boolean(busyId)}
                                onClick={() => setEditingId(null)}
                                className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold"
                              >
                                ยกเลิก
                              </button>
                              <button
                                type="submit"
                                disabled={Boolean(busyId) || !editName.trim()}
                                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
                              >
                                {busyId === `save-${m.id}` ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>กำลังบันทึก...</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    <span>บันทึกการแก้ไข</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
