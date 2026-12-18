'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Cpu,
  Layers,
  LogIn,
  MapPin,
  Monitor,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getSkillTheme } from '@/lib/skillTheme';
import type { AppState, MatchMode } from '@/lib/types';

export type GuideActionId =
  | 'open-checkin'
  | 'open-signout'
  | 'go-home'
  | 'go-queue'
  | 'go-notifications'
  | 'go-profile'
  | 'open-admin-login'
  | 'open-add-member'
  | 'open-court-manager'
  | 'open-live-board'
  | 'start-tour';

type AppGuideModalProps = {
  isOpen: boolean;
  onClose: () => void;
  state: AppState | null;
  admin: boolean;
  onTriggerAction: (action: GuideActionId) => void;
};

const FEATURE_CARDS = [
  {
    icon: LogIn,
    title: 'Check-In / Sign-Out อัจฉริยะ',
    desc: 'พิมพ์ชื่อหรือรหัสเพื่อเช็คอินได้ทันที หากมีชื่อเดิมระบบจับคู่ให้ หากไม่มีถือเป็นชื่อใหม่พร้อมแนะนำชื่อใกล้เคียง เตือนชื่อซ้ำ กู้เซสชั่นอัตโนมัติเมื่อหลุด และออกคิวได้ทั้งชื่อหรือรหัส',
    accent: 'from-blue-600 to-sky-500',
  },
  {
    icon: Clock,
    title: 'จับเวลาสนามจริง & จบแมตช์อัตโนมัติ',
    desc: 'จัดผู้เล่นลงคอร์ทก่อนเวลาเปิดก๊วนได้โดยยังไม่เริ่มนับเวลา ระบบจะเริ่มนับเมื่อถึงเวลาจริง (แอดมินเริ่มก่อนเวลาได้) และจบทุกแมตช์อัตโนมัติทันทีเมื่อหมดเวลาตี',
    accent: 'from-emerald-500 to-teal-500',
  },
  {
    icon: MapPin,
    title: 'จัดการคอร์ท & ตั้งเวลาเพิ่มคอร์ทล่วงหน้า',
    desc: 'แอดมินเพิ่มหรือลดสนามได้ทันที และตั้งเวลาเปิดคอร์ทเสริมอัตโนมัติล่วงหน้าได้ เมื่อถึงเวลาที่กำหนดระบบจะเปิดคอร์ทใหม่และปล่อยคิวลงเล่นให้ทันที',
    accent: 'from-indigo-500 to-blue-600',
  },
  {
    icon: UserPlus,
    title: 'เพิ่มสมาชิกแทนคนไม่มีอุปกรณ์',
    desc: 'แอดมินค้นหาสมาชิกเก่าหรือลงทะเบียนสมาชิกใหม่/Guest เข้าคิวแทนคนที่ไม่ได้พกมือถือได้โดยตรง อนุมัติเข้าคิวทันทีโดยไม่ทับโปรไฟล์ในเครื่องแอดมิน',
    accent: 'from-violet-500 to-purple-600',
  },
  {
    icon: BellRing,
    title: 'แจ้งเตือนครบวงจร + เตือนออกคิวทุก 30 นาที',
    desc: 'แจ้งเตือนเมื่อใกล้ถึงคิว, เมื่อลงสนาม, ป้ายอารมณ์ประจำวัน และแจ้งเตือนทุกครึ่งชั่วโมงอย่าลืมออกจากคิวหากเลิกเล่นแล้ว (แอดมินเปิด-ปิดได้)',
    accent: 'from-amber-500 to-orange-500',
  },
  {
    icon: Trophy,
    title: 'สถิติรายวัน & สถิติสะสมส่วนตัว + Live Board',
    desc: 'หน้าสนามและคิวแสดงจำนวนเกมเฉพาะวันนี้เพื่อความแฟร์ ส่วนหน้าโปรไฟล์มีสถิติเกมและเวลาสะสมทั้งหมดของตัวเอง พร้อมหน้าจอ Live Board เต็มจอสำหรับทีวีหรือแท็บเล็ต',
    accent: 'from-rose-500 to-red-500',
  },
];

const SKILL_GUIDE = [
  { lv: 1, name: 'มือใหม่แกะกล่อง', colorNote: 'เทาเงิน' },
  { lv: 2, name: 'มือใหม่เริ่มมีทรง', colorNote: 'ฟ้าอ่อน' },
  { lv: 3, name: 'มือกลาง มีพื้นฐาน', colorNote: 'น้ำเงิน' },
  { lv: 4, name: 'มือตึง สายคุมเกมส์', colorNote: 'แดง' },
  { lv: 5, name: 'มือปีศาจ', colorNote: 'ม่วง' },
];

const MATCH_MODES_INFO: Array<{
  mode: MatchMode;
  title: string;
  tag: string;
  summary: string;
  bestFor: string;
}> = [
  {
    mode: 'smart',
    title: 'Smart (ค่าเริ่มต้นแนะนำ)',
    tag: 'สมดุลครบทุกด้าน',
    summary: 'บาลานซ์คะแนนสองฝั่งให้ใกล้กันที่สุด คุมระยะห่างคู่หูในทีม (≤ 2) กันคู่ซ้ำวันนี้ เกลี่ยจำนวนเกม และกันคิว #1 รอนาน',
    bestFor: 'ก๊วนทั่วไปที่มีผู้เล่นหลายระดับคละกัน',
  },
  {
    mode: 'balanced',
    title: 'Balanced',
    tag: 'เน้นสูสีที่สุด',
    summary: 'ให้ความสำคัญกับผลต่างคะแนนรวมระหว่าง 2 ทีม (Diff = 0) เป็นอันดับหนึ่ง พร้อมหลีกเลี่ยงคู่ซ้ำวันนี้',
    bestFor: 'อยากให้ทุกเกมสูสี แต้มเบียดกันสนุก',
  },
  {
    mode: 'fair-play',
    title: 'Fair Play',
    tag: 'เกลี่ยเกมเท่าเทียม',
    summary: 'ดันผู้เล่นที่เล่นเกมวันนี้น้อยกว่าและรอคิวนานกว่าให้ได้ลงสนามก่อน ลดปัญหาคนมาช้าหรือคนรอนานได้เล่นน้อย',
    bestFor: 'วันที่คนเยอะ สนามจำกัด อยากให้ทุกคนได้ตีเท่าๆ กัน',
  },
  {
    mode: 'similar-skill',
    title: 'Similar Skill',
    tag: 'ฝีมือระดับเดียวกัน',
    summary: 'จับผู้เล่นทั้ง 4 คนให้อยู่ในระดับฝีมือใกล้เคียงกัน (ห่างกันไม่เกิน 1 เลเวล) เพื่อเกมที่จังหวะเร็วเท่ากัน',
    bestFor: 'ก๊วนที่อยากแยกวงมือใหม่กับวงมือตึงให้ตีมันส์เต็มที่',
  },
  {
    mode: 'skill-gap',
    title: 'Skill Gap',
    tag: 'พี่เลี้ยง + มือใหม่',
    summary: 'จับมือแข็งคู่กับมืออ่อน เจอ มือแข็งคู่กับมืออ่อน ให้คะแนนรวมสองฝั่งสมดุลกันเพื่อช่วยฝึกมือใหม่',
    bestFor: 'ก๊วนฝึกซ้อมหรือก๊วนบริษัทที่อยากให้รุ่นพี่พาเล่น',
  },
  {
    mode: 'remix',
    title: 'Remix',
    tag: 'สลับหน้าใหม่ทั้งวัน',
    summary: 'เน้นกระจายคู่หูและคู่แข่งไม่ให้ซ้ำหน้าตลอดทั้งวัน แม้จะเคยเจอกันมาก่อนก็จะลดโอกาสเจอกันซ้ำให้ต่ำที่สุด',
    bestFor: 'ก๊วนสังคมที่อยากตีวนเจอเพื่อนใหม่ให้ครบทุกคน',
  },
  {
    mode: 'random',
    title: 'Random',
    tag: 'สุ่มสนุก กันซ้ำ',
    summary: 'สุ่มจับคู่แบบคละอิสระโดยยังดึงคิวหน้าๆ มาเล่นและหลีกเลี่ยงคู่ซ้ำวันนี้',
    bestFor: 'ตีสนุกขำๆ ไม่ซีเรียสเรื่องระดับฝีมือ',
  },
  {
    mode: 'manual',
    title: 'Manual',
    tag: 'แอดมินจัดมือเอง',
    summary: 'ปิดการจัดอัตโนมัติ ให้แอดมินเลือก 4 คนจากหน้าคิวเพื่อสร้างแมตช์เองทุกคู่',
    bestFor: 'แข่งขันทัวร์นาเมนต์หรือจัดแมตช์พิเศษตามตาราง',
  },
];

type GuideStepItem = {
  title: string;
  desc: string;
  tip: string;
  actionLabel?: string;
  actionId?: GuideActionId;
};

const PLAYER_STEPS: GuideStepItem[] = [
  {
    title: '1. Check In เข้าคิวอัจฉริยะ',
    desc: 'กดปุ่ม "Check In" ที่หน้าสนาม พิมพ์ชื่อเล่นหรือรหัสพนักงาน หากเคยมาแล้วแตะชื่อเดิมได้เลย หากมาครั้งแรกเลือกระดับฝีมือแล้วลงชื่อ ระบบจะเตือนถ้ามีชื่อใกล้เคียงเพื่อกันซ้ำ',
    tip: 'ถ้าหลุดเซสชั่นหรือเผลอปิดเว็บ ระบบจะซิงค์โปรไฟล์กลับให้อัตโนมัติเมื่อเปิดเข้ามาใหม่',
    actionLabel: 'เปิดหน้า Check In',
    actionId: 'open-checkin',
  },
  {
    title: '2. ติดตามคิว & ตั้งป้ายอารมณ์วันนี้',
    desc: 'ดูคอร์ทที่กำลังเล่นและคิวถัดไปได้ที่หน้า "สนาม" หรือดูลำดับคิวทั้งหมดในแท็บ "คิว" พร้อมแตะปุ่ม "อารมณ์วันนี้" เพื่อบอกเพื่อนว่าวันนี้ฟิตหรือขอเบาๆ',
    tip: 'หากจัดลงคอร์ทก่อนเวลาเปิดก๊วน ระบบจะขึ้นป้าย "รอเริ่มตี" และเริ่มนับเวลาเมื่อถึงเวลาจริง',
    actionLabel: 'ไปหน้าคิว',
    actionId: 'go-queue',
  },
  {
    title: '3. เปิดแจ้งเตือนเพื่อไม่พลาดรอบลงสนาม',
    desc: 'กด "เปิดใช้งาน" แจ้งเตือนบนอุปกรณ์ ระบบจะเตือนเมื่อใกล้ถึงคิว, เมื่อลงสนาม และเตือนทุก 30 นาทีหากยังค้างอยู่ในคิว',
    tip: 'สำหรับ iPhone แนะนำกด Share -> Add to Home Screen ก่อนเปิดแจ้งเตือน',
    actionLabel: 'ไปหน้าแจ้งเตือน',
    actionId: 'go-notifications',
  },
  {
    title: '4. ดูสถิติวันนี้และสถิติสะสมของตัวเอง',
    desc: 'ในแท็บ "โปรไฟล์" คุณจะเห็นทั้งจำนวนเกม/เวลาเล่นวันนี้ และการ์ด "สถิติสะสมทั้งหมดของคุณ" (เกมสะสม, เวลาสะสม, จำนวนวันที่มา)',
    tip: 'หน้าคิวรวมจะแสดงเฉพาะเกมรายวัน เพื่อให้จัดคิวได้ยุติธรรมทุกวัน',
    actionLabel: 'ไปหน้าโปรไฟล์',
    actionId: 'go-profile',
  },
  {
    title: '5. ออกจากคิวเมื่อเลิกเล่น',
    desc: 'กดปุ่ม "ออกคิว" แล้วพิมพ์ชื่อเล่นหรือรหัสพนักงานของตัวเองก็ได้ เพื่อให้ระบบไม่จับคู่ชื่อค้างไว้ในคิวเพื่อนๆ',
    tip: 'ออกคิวได้แม้ใช้เครื่องอื่นหรือยังไม่ได้ผูกโปรไฟล์ในเครื่องนั้น',
    actionLabel: 'เปิดหน้าออกคิว',
    actionId: 'open-signout',
  },
];

const ADMIN_STEPS: GuideStepItem[] = [
  {
    title: '1. เข้าสู่ระบบ Admin Console',
    desc: 'ไปที่แท็บ "โปรไฟล์" เลื่อนลงไปที่กล่อง Admin Console แล้วกรอก Admin PIN เพื่อปลดล็อกสิทธิ์จัดการสนาม คิว และการตั้งค่าทั้งหมด',
    tip: 'สิทธิ์แอดมินซิงค์ผ่านเซิร์ฟเวอร์อย่างปลอดภัย ไม่หายเมื่อรีเฟรช',
    actionLabel: 'เปิดหน้าโปรไฟล์ / แอดมิน',
    actionId: 'go-profile',
  },
  {
    title: '2. เพิ่มสมาชิกให้คนที่ไม่มีมือถือ',
    desc: 'กด "เพิ่มสมาชิก" (ในหน้าคิวหรือ Admin Console) ค้นหาสมาชิกเก่าเพื่อกดเข้าคิวใน 1 แตะ หรือสลับไปแท็บ "สมาชิกใหม่ / Guest" เพื่อสร้างและอนุมัติเข้าคิวทันที',
    tip: 'สามารถเพิ่มต่อเนื่องหลายคนได้เลยในหน้าต่างเดียว และปรับระดับฝีมือละเอียดทีละ 0.5 ได้',
    actionLabel: 'เปิดหน้าเพิ่มสมาชิก',
    actionId: 'open-add-member',
  },
  {
    title: '3. เพิ่ม-ลดคอร์ท & ตั้งเวลาเพิ่มคอร์ทอัตโนมัติ',
    desc: 'กด "จัดการสนาม" เพื่อเพิ่มหรือลบสนามทันที และใช้ส่วน "ตั้งเวลาเพิ่มสนามอัตโนมัติ" กำหนดชื่อคอร์ทกับเวลา (เช่น Court 4 เวลา 21:00 น.) เมื่อถึงเวลาระบบจะเปิดคอร์ทให้เอง',
    tip: 'หากเปิด Auto Match อยู่ ระบบจะดึง 4 คนจากคิวลงคอร์ทใหม่ให้อัตโนมัติทันทีที่ถึงเวลา',
    actionLabel: 'เปิดหน้าจัดการสนาม',
    actionId: 'open-court-manager',
  },
  {
    title: '4. เลือกโหมดจับคู่, สลับคน, และสุ่มคู่ใหม่',
    desc: 'เลือกโหมดจัดคู่ได้ 8 แบบใน Admin Console ที่หน้าสนามแอดมินแตะชื่อผู้เล่นในคิวถัดไปเพื่อสลับตำแหน่ง กดล็อกคิว หรือกดปุ่มสุ่มคู่ใหม่ (คำนวณฝั่งเซิร์ฟเวอร์โดยเลี่ยงคู่ซ้ำวันนี้)',
    tip: 'โหมด Smart เหมาะกับก๊วนทั่วไป ส่วน Fair Play เหมาะกับวันที่คนเยอะอยากเกลี่ยเกมให้เท่ากัน',
    actionLabel: 'ไปหน้าสนาม',
    actionId: 'go-home',
  },
  {
    title: '5. ตั้งเวลาเปิด-ปิดก๊วน & เตือนออกคิวทุก 30 นาที',
    desc: 'ตั้งเวลาเปิด-ปิดก๊วน (เวลาไทย) และเปิดสวิตช์ "เริ่มนับเวลาจริง & จบแมตช์อัตโนมัติตามเวลา" พร้อมเปิดสวิตช์ "เตือนออกคิวทุก 30 นาที" หรือกดส่งเตือนทันทีได้ตลอด',
    tip: 'ถ้าต้องการเริ่มนับเวลาก่อนเวลาเปิดก๊วน สามารถกด "เริ่มตีก่อนเวลา" บนการ์ดคอร์ทนั้นได้',
    actionLabel: 'ไปตั้งค่าในโปรไฟล์',
    actionId: 'go-profile',
  },
  {
    title: '6. เปิด Live Board & Export รายงานประจำวัน',
    desc: 'กด "Live Board" เพื่อแสดงคอร์ทและคิวถัดไปเต็มจอบนทีวี/แท็บเล็ต (พร้อมจอกันดับ) และดูสถิติหรือดาวน์โหลด CSV รายวันได้ที่เมนู Analytics / Daily Report',
    tip: 'หลังจบก๊วนกด "รีเซ็ตระบบรายวัน" เพื่อล้างคิวค้างสำหรับวันถัดไปโดยไม่ลบประวัติสะสม',
    actionLabel: 'เปิด Live Board',
    actionId: 'open-live-board',
  },
];

export default function AppGuideModal({
  isOpen,
  onClose,
  state,
  admin,
  onTriggerAction,
}: AppGuideModalProps) {
  const [activeSection, setActiveSection] = useState<'features' | 'logic' | 'guide'>('features');
  const [guideRole, setGuideRole] = useState<'player' | 'admin'>(admin ? 'admin' : 'player');
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setGuideRole(admin ? 'admin' : 'player');
    setStepIdx(0);
  }, [isOpen, admin]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentSteps = guideRole === 'admin' ? ADMIN_STEPS : PLAYER_STEPS;
  const activeStep = currentSteps[Math.min(stepIdx, currentSteps.length - 1)];
  const currentMode = state?.matchMode || 'smart';

  const runAction = (actionId?: GuideActionId) => {
    if (!actionId) return;
    if ((actionId === 'open-add-member' || actionId === 'open-court-manager') && !admin) {
      onClose();
      onTriggerAction('open-admin-login');
      return;
    }
    onClose();
    onTriggerAction(actionId);
  };

  return (
    <div
      className="fixed inset-0 z-[145] bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-blue-100 dark:border-blue-400/20 overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100/90 dark:border-white/[0.08] bg-gradient-to-r from-blue-600/[0.09] via-sky-500/[0.05] to-transparent flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-blue-600 to-sky-500 text-white flex items-center justify-center shadow-sm">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 id="app-guide-title" className="font-extrabold text-base text-slate-900 dark:text-white leading-tight">
                คู่มือ & ความสามารถแอปทั้งหมด
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                ดูฟีเจอร์ทั้งหมด, Logic การจับคู่ 8 โหมด และโหมดไกด์ใช้งานทีละขั้น
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดคู่มือแอป"
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-5 pt-3.5 shrink-0">
          <div className="grid grid-cols-3 p-1 rounded-2xl bg-blue-50/80 dark:bg-white/[0.05] border border-blue-100 dark:border-white/[0.08] gap-1">
            {[
              { id: 'features' as const, label: 'ความสามารถแอป', icon: Layers },
              { id: 'logic' as const, label: 'Logic จับคู่', icon: Cpu },
              { id: 'guide' as const, label: 'โหมดไกด์', icon: Compass },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveSection(id)}
                className={`py-2.5 px-2 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                  activeSection === id
                    ? 'bg-gradient-to-b from-blue-600 to-blue-700 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-blue-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {activeSection === 'features' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FEATURE_CARDS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="p-4 rounded-2xl bg-blue-50/45 dark:bg-white/[0.04] border border-blue-100/90 dark:border-white/[0.08] space-y-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-8 h-8 rounded-xl bg-gradient-to-br ${item.accent} text-white flex items-center justify-center shrink-0 shadow-sm`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <h4 className="text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                          {item.title}
                        </h4>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Skill Color System Reference */}
              <div className="p-4 rounded-2xl bg-white dark:bg-white/[0.03] border border-blue-100 dark:border-white/[0.08] space-y-2.5">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  ความหมายสีระดับฝีมือ (Skill Level)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {SKILL_GUIDE.map((s) => {
                    const theme = getSkillTheme(s.lv);
                    return (
                      <div
                        key={s.lv}
                        className={`p-2.5 rounded-xl flex sm:flex-col items-center sm:items-start justify-between gap-1.5 ${theme.pill}`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${theme.dot}`} />
                          <span className="text-xs font-black">Lv {s.lv}</span>
                        </div>
                        <div className="text-[10px] font-bold opacity-85 sm:leading-tight text-right sm:text-left">
                          {s.name} ({s.colorNote})
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {activeSection === 'logic' && (
            <>
              {/* Core Rules */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-600/[0.08] via-sky-500/[0.05] to-transparent border border-blue-200/80 dark:border-blue-400/25 space-y-2.5">
                <div className="text-xs font-extrabold text-blue-950 dark:text-sky-200 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  หลักการทำงานของเอนจินจัดคู่อัจฉริยะ
                </div>
                <ul className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>นับเฉพาะวันปัจจุบัน:</b> ใช้เฉพาะรายชื่อในคิววันนี้ ประวัติการตีวันนี้ และจำนวนเกมวันนี้เท่านั้น ไม่นำสถิติวันก่อนมาปน
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>กันคู่ซ้ำและคู่แข่งติดกัน:</b> หลีกเลี่ยงคู่หูเดิม ก๊วน 4 คนเดิม และลดการเจอคนเดิมซ้ำในเกมถัดไปทันที
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>คำนวณพร้อมกัน 2 สนาม (Joint 8-Player):</b> เมื่อเหลือ 8 คนสุดท้าย ระบบคำนวณแบ่ง 2 แมตช์พร้อมกัน (35 รูปแบบ) ไม่ให้คู่สุดท้ายพังหรือซ้ำ
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>กันคิวแรกหลุด & สุ่มใหม่ฝั่งเซิร์ฟเวอร์:</b> คิวที่รอนานสุดจะได้สิทธิ์ลงก่อนเสมอ และกดสุ่มใหม่จะตัดคู่นั้นทิ้งแล้วเลือกคู่ใหม่ที่ไม่ซ้ำ
                    </span>
                  </li>
                </ul>
              </div>

              {/* All 8 Modes */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200 px-0.5">
                  โหมดการจับคู่ทั้งหมด (8 รูปแบบ)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MATCH_MODES_INFO.map((m) => {
                    const isActiveMode = currentMode === m.mode;
                    return (
                      <div
                        key={m.mode}
                        className={`p-3.5 rounded-2xl border space-y-1.5 ${
                          isActiveMode
                            ? 'bg-blue-50/90 dark:bg-blue-500/15 border-blue-400 dark:border-blue-400/50 ring-1 ring-blue-400/40'
                            : 'bg-white dark:bg-white/[0.04] border-slate-200/90 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                            {m.title}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              isActiveMode
                                ? 'bg-blue-600 text-white'
                                : 'bg-blue-100/80 dark:bg-white/[0.08] text-blue-800 dark:text-sky-300'
                            }`}
                          >
                            {isActiveMode ? 'กำลังใช้อยู่' : m.tag}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {m.summary}
                        </p>
                        <p className="text-[10px] font-bold text-blue-700 dark:text-sky-300">
                          เหมาะกับ: {m.bestFor}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {activeSection === 'guide' && (
            <div className="space-y-4">
              {/* Interactive Screen Tour Launch Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
                <div className="space-y-0.5">
                  <div className="text-xs font-extrabold flex items-center gap-1.5">
                    <Compass className="w-4 h-4" />
                    โหมดไกด์พาชมหน้าจอจริง (Interactive Tour)
                  </div>
                  <p className="text-[11px] text-blue-50/90 leading-snug">
                    สลับพาดูทีละแท็บ (สนาม → คิว → แจ้งเตือน → โปรไฟล์) พร้อมคำอธิบายบนหน้าจอจริง
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => runAction('start-tour')}
                  className="shrink-0 px-4 py-2.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 text-xs font-extrabold transition active:scale-95 flex items-center justify-center gap-1.5"
                >
                  <Compass className="w-4 h-4" />
                  <span>เริ่มทัวร์หน้าจอ</span>
                </button>
              </div>

              {/* Role Toggle */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-white/[0.06] gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setGuideRole('player');
                      setStepIdx(0);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition flex items-center gap-1.5 ${
                      guideRole === 'player'
                        ? 'bg-white dark:bg-blue-600 text-blue-700 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>ไกด์ผู้เล่น ({PLAYER_STEPS.length} ขั้น)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGuideRole('admin');
                      setStepIdx(0);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition flex items-center gap-1.5 ${
                      guideRole === 'admin'
                        ? 'bg-white dark:bg-blue-600 text-blue-700 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>ไกด์แอดมิน ({ADMIN_STEPS.length} ขั้น)</span>
                  </button>
                </div>

                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  ขั้นตอนที่ {stepIdx + 1} / {currentSteps.length}
                </span>
              </div>

              {/* Step Progress Dots */}
              <div className="flex gap-1.5">
                {currentSteps.map((st, idx) => (
                  <button
                    key={st.title}
                    type="button"
                    onClick={() => setStepIdx(idx)}
                    aria-label={`ไปยังขั้นตอนที่ ${idx + 1}`}
                    className={`h-2 flex-1 rounded-full transition-all ${
                      idx <= stepIdx
                        ? 'bg-blue-600 dark:bg-sky-400'
                        : 'bg-blue-100 dark:bg-white/[0.1]'
                    }`}
                  />
                ))}
              </div>

              {/* Active Step Card */}
              <div className="p-5 rounded-2xl bg-blue-50/55 dark:bg-white/[0.04] border border-blue-200/80 dark:border-white/[0.09] space-y-3">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {activeStep.title}
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {activeStep.desc}
                </p>
                <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900/70 border border-blue-100 dark:border-white/[0.08] text-[11px] font-semibold text-blue-800 dark:text-sky-300 flex items-start gap-2">
                  <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-600 dark:text-sky-400" />
                  <span>เคล็ดลับ: {activeStep.tip}</span>
                </div>

                {activeStep.actionLabel && activeStep.actionId && (
                  <button
                    type="button"
                    onClick={() => runAction(activeStep.actionId)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition active:scale-95"
                  >
                    {activeStep.actionId === 'open-live-board' ? (
                      <Monitor className="w-3.5 h-3.5" />
                    ) : activeStep.actionId === 'open-court-manager' ? (
                      <Settings className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5" />
                    )}
                    <span>{activeStep.actionLabel}</span>
                  </button>
                )}
              </div>

              {/* Prev / Next Controls */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ก่อนหน้า</span>
                </button>
                {stepIdx < currentSteps.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setStepIdx((s) => Math.min(currentSteps.length - 1, s + 1))}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition"
                  >
                    <span>ถัดไป</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>เข้าใจแล้ว เริ่มใช้งานเลย</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export type TourStepConfig = {
  tab: 'home' | 'queue' | 'notifications' | 'profile';
  title: string;
  body: string;
  badge: string;
};

export const INTERACTIVE_TOUR_STEPS: TourStepConfig[] = [
  {
    tab: 'home',
    badge: '1/4 · หน้าสนาม',
    title: 'เช็คอิน, ดูสนามสด และคิวถัดไป',
    body: 'กด Check In / ออกคิวได้ที่การ์ดด้านบน ดูเวลาเล่นจริงของแต่ละคอร์ท (รอเริ่มตีอัตโนมัติตามเวลาเปิดก๊วน) และดูคู่ถัดไปแบบเรียลไทม์',
  },
  {
    tab: 'queue',
    badge: '2/4 · หน้าคิว',
    title: 'ดูลำดับคิวรอ & อนุมัติผู้เล่น',
    body: 'ตรวจสอบอันดับคิว จำนวนเกมที่เล่นวันนี้ และป้ายอารมณ์เพื่อนร่วมก๊วน แอดมินสามารถเพิ่มสมาชิกแทนคนไม่มีมือถือ เลื่อนคิว พักคิว หรือเลือก 4 คนจับคู่เองได้ที่นี่',
  },
  {
    tab: 'notifications',
    badge: '3/4 · การแจ้งเตือน',
    title: 'เปิดแจ้งเตือนบนอุปกรณ์และดูประวัติ',
    body: 'กดเปิดสิทธิ์แจ้งเตือนเพื่อรับเสียงเตือนเมื่อใกล้ถึงคิว, ลงสนาม และเตือนทุก 30 นาทีอย่าลืมออกคิวหากเลิกเล่นแล้ว',
  },
  {
    tab: 'profile',
    badge: '4/4 · โปรไฟล์ & แอดมิน',
    title: 'สถิติสะสมส่วนตัว & แผงควบคุมแอดมิน',
    body: 'ดูเกมวันนี้และสถิติสะสมทั้งหมดของคุณ ส่วนแอดมินสามารถเลือกโหมดจับคู่ทั้ง 8 แบบ จัดการ/ตั้งเวลาเพิ่มคอร์ท ตั้งเวลาเปิด-ปิดก๊วน และ Export CSV ได้จากหน้านี้',
  },
];

export function InteractiveGuideBar({
  stepIndex,
  onNext,
  onPrev,
  onClose,
}: {
  stepIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}) {
  const step = INTERACTIVE_TOUR_STEPS[stepIndex];
  if (!step) return null;
  const isLast = stepIndex >= INTERACTIVE_TOUR_STEPS.length - 1;

  return (
    <div className="fixed bottom-[82px] left-3 right-3 z-[90] flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-[#0b1730]/96 dark:bg-slate-900/96 text-white border border-blue-400/40 shadow-2xl p-4 backdrop-blur-md space-y-2.5 animate-in slide-in-from-bottom-4 duration-200">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-500/25 text-sky-300 border border-blue-400/35">
            <Compass className="w-3 h-3" />
            โหมดไกด์ · {step.badge}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดโหมดไกด์"
            className="text-[11px] font-bold text-slate-300 hover:text-white flex items-center gap-1"
          >
            <span>ปิด</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div>
          <div className="text-sm font-extrabold text-white">{step.title}</div>
          <p className="text-xs text-blue-100/85 mt-1 leading-relaxed">{step.body}</p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={onPrev}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-35 text-xs font-bold flex items-center gap-1 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ก่อนหน้า</span>
          </button>
          <div className="flex gap-1">
            {INTERACTIVE_TOUR_STEPS.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex ? 'w-5 bg-sky-400' : 'w-1.5 bg-white/25'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={isLast ? onClose : onNext}
            className="px-3.5 py-1.5 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-extrabold flex items-center gap-1 transition"
          >
            <span>{isLast ? 'เสร็จสิ้น' : 'ถัดไป'}</span>
            {isLast ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
