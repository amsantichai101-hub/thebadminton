'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  X,
  Send,
  Users,
  Megaphone,
  Search,
  Check,
  Bell,
  BellOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { AppState } from '@/lib/types';
import { getSkillTheme, formatSkillValue } from '@/lib/skillTheme';

type AdminNotifyModalProps = {
  isOpen: boolean;
  onClose: () => void;
  state: AppState | null;
  initialSelectedIds?: string[];
};

type RecipientCandidate = {
  id: string;
  name: string;
  skill: number;
  status: 'playing' | 'waiting' | 'pending' | 'offline';
  statusLabel: string;
  devices: number;
};

const QUICK_TEMPLATES = [
  {
    label: 'เรียกเตรียมลงสนาม',
    title: '🏸 ถึงคิวแล้วครับ!',
    message: 'รบกวนเตรียมตัววอร์มรอที่หน้าสนามได้เลยครับ',
  },
  {
    label: 'เตือนออกคิว',
    title: '🔔 แจ้งเตือนจากแอดมิน',
    message: 'หากเลิกเล่นหรือกลับบ้านแล้ว รบกวนกด "ออกคิว" ด้วยนะครับ',
  },
  {
    label: 'เรียกเข้าคอร์ททันที',
    title: '📢 ประกาศเรียกผู้เล่น',
    message: 'สนามพร้อมแล้วครับ รบกวนลงสนามได้เลยตอนนี้',
  },
];

export default function AdminNotifyModal({
  isOpen,
  onClose,
  state,
  initialSelectedIds = [],
}: AdminNotifyModalProps) {
  const [mode, setMode] = useState<'targeted' | 'broadcast'>('targeted');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('📢 แจ้งเตือนจากแอดมินก๊วนแบด');
  const [message, setMessage] = useState('');
  const [broadcastDate, setBroadcastDate] = useState('');

  const [subscribedCounts, setSubscribedCounts] = useState<Record<string, number>>({});
  const [extraSubscribers, setExtraSubscribers] = useState<
    Array<{ id: string; name: string; skill: number; devices: number }>
  >([]);
  const [loadingSubs, setLoadingSubs] = useState(false);

  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [unsubscribedWarning, setUnsubscribedWarning] = useState<string | null>(null);

  const loadSubscribers = useCallback(async () => {
    setLoadingSubs(true);
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch('/api/webpush', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setSubscribedCounts(data.subscribedCounts || {});
        setExtraSubscribers(Array.isArray(data.subscribers) ? data.subscribers : []);
      }
    } catch {
      // Non-fatal: still allow picking from active state
    } finally {
      clearTimeout(t);
      setLoadingSubs(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setMode('targeted');
    setSelectedIds(initialSelectedIds.filter(Boolean));
    setSearch('');
    setTitle('📢 แจ้งเตือนจากแอดมินก๊วนแบด');
    setMessage('');
    setBroadcastDate('');
    setError(null);
    setResultMsg(null);
    setUnsubscribedWarning(null);
    loadSubscribers();
  }, [isOpen, initialSelectedIds, loadSubscribers]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, sending, onClose]);

  const candidates = useMemo<RecipientCandidate[]>(() => {
    const map = new Map<string, RecipientCandidate>();

    // 1) Currently playing
    for (const c of state?.playing || []) {
      const slots = [
        { id: c.p1Id, name: c.p1Name, skill: c.p1Skill },
        { id: c.p2Id, name: c.p2Name, skill: c.p2Skill },
        { id: c.p3Id, name: c.p3Name, skill: c.p3Skill },
        { id: c.p4Id, name: c.p4Name, skill: c.p4Skill },
      ];
      for (const sl of slots) {
        const id = String(sl.id || '').trim();
        if (!id || map.has(id)) continue;
        map.set(id, {
          id,
          name: String(sl.name || id).trim(),
          skill: Number(sl.skill ?? 2),
          status: 'playing',
          statusLabel: `เล่นอยู่ · ${c.court}`,
          devices: subscribedCounts[id] ?? 0,
        });
      }
    }

    // 2) Waiting queue
    (state?.waiting || []).forEach((p, idx) => {
      const id = String(p.id || '').trim();
      if (!id || map.has(id)) return;
      const cleanName = String(p.name || id)
        .replace(/\s*\(พัก\)\s*/g, '')
        .trim();
      map.set(id, {
        id,
        name: cleanName || id,
        skill: Number(p.skill ?? 2),
        status: 'waiting',
        statusLabel: p.isPaused ? `พักคิว (#${idx + 1})` : `รอคิว #${idx + 1}`,
        devices: subscribedCounts[id] ?? 0,
      });
    });

    // 3) Pending queue
    for (const p of state?.pending || []) {
      const id = String(p.id || '').trim();
      if (!id || map.has(id)) continue;
      map.set(id, {
        id,
        name: String(p.name || id).trim(),
        skill: Number(p.skill ?? 2),
        status: 'pending',
        statusLabel: 'รออนุมัติ',
        devices: subscribedCounts[id] ?? 0,
      });
    }

    // 4) Other subscribed members not currently in today's queue
    for (const sub of extraSubscribers) {
      const id = String(sub.id || '').trim();
      if (!id || map.has(id)) continue;
      map.set(id, {
        id,
        name: String(sub.name || id).trim(),
        skill: Number(sub.skill ?? 2),
        status: 'offline',
        statusLabel: 'ไม่ได้อยู่ในคิวตอนนี้',
        devices: sub.devices,
      });
    }

    return Array.from(map.values());
  }, [state, subscribedCounts, extraSubscribers]);

  const candidateById = useMemo(() => {
    const m = new Map<string, RecipientCandidate>();
    for (const c of candidates) m.set(c.id, c);
    return m;
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.statusLabel.toLowerCase().includes(q)
    );
  }, [candidates, search]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectGroup = (filterFn: (c: RecipientCandidate) => boolean) => {
    const ids = candidates.filter(filterFn).map((c) => c.id);
    setSelectedIds(ids);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;

    const cleanTitle = title.trim();
    const cleanMsg = message.trim();
    if (!cleanTitle) {
      setError('กรุณาใส่หัวข้อการแจ้งเตือน');
      return;
    }
    if (!cleanMsg) {
      setError('กรุณาใส่ข้อความที่ต้องการส่ง');
      return;
    }
    if (mode === 'targeted' && selectedIds.length === 0) {
      setError('กรุณาเลือกผู้รับอย่างน้อย 1 คน');
      return;
    }

    setSending(true);
    setError(null);
    setResultMsg(null);
    setUnsubscribedWarning(null);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const payload =
        mode === 'targeted'
          ? {
              action: 'send',
              userIds: selectedIds,
              title: cleanTitle,
              message: cleanMsg,
              url: '/?tab=home',
            }
          : {
              action: 'broadcast',
              date: broadcastDate || undefined,
              title: cleanTitle,
              message: cleanMsg,
              url: '/?tab=home',
            };

      const res = await fetch('/api/webpush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || data?.ok === false) {
        setError(data?.error || data?.message || 'ไม่สามารถส่งแจ้งเตือนได้');
        if (Array.isArray(data?.unsubscribedIds) && data.unsubscribedIds.length > 0) {
          const names = data.unsubscribedIds
            .map((id: string) => candidateById.get(id)?.name || id)
            .join(', ');
          setUnsubscribedWarning(`ยังไม่เปิดรับแจ้งเตือนบนอุปกรณ์: ${names}`);
        }
        return;
      }

      if (mode === 'targeted') {
        const sentDevices = data?.successCount ?? 0;
        const subPlayers = data?.subscribedPlayers ?? selectedIds.length;
        setResultMsg(
          `ส่งแจ้งเตือนถึง ${subPlayers}/${selectedIds.length} คน (${sentDevices} อุปกรณ์) เรียบร้อยแล้ว`
        );
        if (Array.isArray(data?.unsubscribedIds) && data.unsubscribedIds.length > 0) {
          const names = data.unsubscribedIds
            .map((id: string) => candidateById.get(id)?.name || id)
            .join(', ');
          setUnsubscribedWarning(`หมายเหตุ — ยังไม่ได้เปิดรับ Push: ${names}`);
        }
      } else {
        setResultMsg(
          `ส่งแจ้งเตือนกลุ่มสำเร็จ ${data?.count ?? 0} จาก ${data?.total ?? 0} อุปกรณ์`
        );
      }
      setMessage('');
    } catch (err: unknown) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      setError(
        isAbort
          ? 'ส่งแจ้งเตือนใช้เวลานานเกินกำหนด กรุณาลองใหม่'
          : 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ'
      );
    } finally {
      clearTimeout(timer);
      setSending(false);
    }
  };

  if (!isOpen) return null;

  const playingCount = candidates.filter((c) => c.status === 'playing').length;
  const waitingCount = candidates.filter((c) => c.status === 'waiting').length;
  const pendingCount = candidates.filter((c) => c.status === 'pending').length;
  const subscribedCount = candidates.filter((c) => c.devices > 0).length;
  const notifyDisabled = state?.enableNotify === false;

  return (
    <div
      className="fixed inset-0 z-[144] bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={() => !sending && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] border border-blue-200/80 dark:border-blue-400/20 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100 dark:border-white/[0.08] bg-gradient-to-r from-indigo-50/90 to-white dark:from-indigo-950/50 dark:to-transparent flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white truncate">
                ส่งแจ้งเตือนสมาชิก (Push)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                ส่งระบุรายคน เลือกหลายคน หรือประกาศทั้งก๊วนได้ทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={sending}
            onClick={onClose}
            aria-label="ปิดหน้าต่างส่งแจ้งเตือน"
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-600 dark:text-slate-200 flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-3 shrink-0">
          <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 gap-1">
            <button
              type="button"
              onClick={() => {
                setMode('targeted');
                setError(null);
              }}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                mode === 'targeted'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>ระบุรายคน / หลายคน ({selectedIds.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('broadcast');
                setError(null);
              }}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                mode === 'broadcast'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>ส่งทั้งหมด (Broadcast)</span>
            </button>
          </div>
        </div>

        {/* Form & Body */}
        <form
          onSubmit={handleSubmit}
          className="p-5 overflow-y-auto overscroll-contain flex-1 space-y-4"
        >
          {notifyDisabled && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                ระบบแจ้งเตือนกลาง (EnableNotify) ถูกปิดอยู่ กรุณาเปิดสวิตช์ใน Admin Console ก่อนส่งแจ้งเตือน
              </span>
            </div>
          )}

          {mode === 'targeted' ? (
            <div className="space-y-2.5">
              {/* Quick Group Selectors */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => selectGroup((c) => c.status === 'playing')}
                  disabled={playingCount === 0}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-blue-50 hover:bg-blue-100 disabled:opacity-40 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300 border border-blue-200/80 dark:border-blue-400/30 transition"
                >
                  กำลังเล่น ({playingCount})
                </button>
                <button
                  type="button"
                  onClick={() => selectGroup((c) => c.status === 'waiting')}
                  disabled={waitingCount === 0}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-sky-50 hover:bg-sky-100 disabled:opacity-40 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-400/30 transition"
                >
                  รอคิว ({waitingCount})
                </button>
                {pendingCount > 0 && (
                  <button
                    type="button"
                    onClick={() => selectGroup((c) => c.status === 'pending')}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-400/30 transition"
                  >
                    รออนุมัติ ({pendingCount})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => selectGroup((c) => c.devices > 0)}
                  disabled={subscribedCount === 0}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-400/30 transition"
                >
                  เปิดรับ Push ({subscribedCount})
                </button>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300 transition"
                  >
                    ล้างที่เลือก
                  </button>
                )}
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาชื่อเล่นหรือรหัสผู้เล่นเพื่อเลือกส่ง..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Selected Recipients Chips */}
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200/80 dark:border-indigo-500/30">
                  {selectedIds.map((id) => {
                    const c = candidateById.get(id);
                    const hasPush = (c?.devices ?? subscribedCounts[id] ?? 0) > 0;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-400/35 text-[11px] font-extrabold text-slate-800 dark:text-white"
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${hasPush ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                          title={hasPush ? 'เปิดรับ Push แล้ว' : 'ยังไม่เปิดรับ Push'}
                        />
                        <span>{c?.name || id}</span>
                        <button
                          type="button"
                          onClick={() => toggleId(id)}
                          aria-label={`เอา ${c?.name || id} ออก`}
                          className="text-slate-400 hover:text-rose-500 ml-0.5"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Scrollable Recipient List */}
              <div className="max-h-48 overflow-y-auto overscroll-contain space-y-1.5 pr-0.5 border border-slate-200/80 dark:border-white/[0.08] rounded-2xl p-2 bg-slate-50/50 dark:bg-slate-900/40">
                {loadingSubs && candidates.length === 0 ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin" /> กำลังโหลดรายชื่อ...
                  </div>
                ) : filteredCandidates.length === 0 ? (
                  <div className="py-6 text-center text-xs font-semibold text-slate-400">
                    ไม่พบผู้เล่นที่ตรงกับคำค้นหา
                  </div>
                ) : (
                  filteredCandidates.map((c) => {
                    const isChecked = selectedIds.includes(c.id);
                    const theme = getSkillTheme(c.skill);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleId(c.id)}
                        className={`w-full px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition ${
                          isChecked
                            ? 'bg-indigo-50 dark:bg-indigo-500/20 border-indigo-400 dark:border-indigo-400/60'
                            : 'bg-white dark:bg-slate-900/80 border-slate-200/70 dark:border-white/[0.08] hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                              isChecked
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isChecked && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                {c.name}
                              </span>
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${theme.lvBadge}`}>
                                Lv{formatSkillValue(c.skill)}
                              </span>
                              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                {c.statusLabel}
                              </span>
                            </div>
                          </div>
                        </div>

                        {c.devices > 0 ? (
                          <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                            <Bell className="w-3 h-3" />
                            <span>รับได้ ({c.devices})</span>
                          </span>
                        ) : (
                          <span className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-400 dark:text-slate-500">
                            <BellOff className="w-3 h-3" />
                            <span>ยังไม่เปิด</span>
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block">
                กรองวันที่ลงทะเบียนแจ้งเตือน (เว้นว่าง = ส่งทุกอุปกรณ์ที่ลงทะเบียนไว้)
              </label>
              <input
                type="date"
                value={broadcastDate}
                onChange={(e) => setBroadcastDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          )}

          {/* Quick Message Templates */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-extrabold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              ข้อความด่วน (แตะเติมอัตโนมัติ)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => {
                    setTitle(tpl.title);
                    setMessage(tpl.message);
                  }}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-100 hover:bg-blue-50 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/[0.08] transition"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Title & Message Fields */}
          <div className="space-y-2.5">
            <div>
              <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                หัวข้อการแจ้งเตือน
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น ประกาศจากก๊วนแบดมินตัน"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 block mb-1">
                ข้อความ
              </label>
              <textarea
                required
                rows={3}
                maxLength={240}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="พิมพ์ข้อความที่ต้องการส่งถึงผู้เล่น..."
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
              />
            </div>
          </div>

          {/* Feedback Banners */}
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-200 text-xs font-bold">
              {error}
            </div>
          )}
          {resultMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{resultMsg}</span>
            </div>
          )}
          {unsubscribedWarning && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-500/35 text-amber-800 dark:text-amber-200 text-[11px] font-semibold">
              {unsubscribedWarning}
            </div>
          )}

          {/* Submit */}
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
            >
              ปิด
            </button>
            <button
              type="submit"
              disabled={
                sending ||
                notifyDisabled ||
                (mode === 'targeted' && selectedIds.length === 0)
              }
              className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-extrabold shadow-md flex items-center justify-center gap-2 transition active:scale-[0.99]"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>กำลังส่งแจ้งเตือน...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>
                    {mode === 'targeted'
                      ? `ส่งแจ้งเตือนถึง ${selectedIds.length} คนที่เลือก`
                      : 'ส่งแจ้งเตือนกลุ่มทั้งหมด (Broadcast)'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
