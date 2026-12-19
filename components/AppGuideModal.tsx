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
  | 'open-member-manager'
  | 'open-court-manager'
  | 'open-live-board'
  | 'start-player-tour'
  | 'start-admin-tour';

type AppGuideModalProps = {
  isOpen: boolean;
  onClose: () => void;
  state: AppState | null;
  admin: boolean;
  onTriggerAction: (action: GuideActionId) => void;
};

/* ============================================================================
 * 1. PLAYER GUIDE DATA (Clean, focused ONLY on what a regular player needs)
 * ========================================================================== */

const PLAYER_FEATURES = [
  {
    icon: LogIn,
    title: 'Check-In / ออกคิว อัจฉริยะ',
    desc: 'พิมพ์ชื่อเล่นหรือรหัสเพื่อเข้าคิวได้ทันที ถ้าเคยมาแล้วแตะชื่อเดิมได้เลย ถ้ามาครั้งแรกเลือกระดับฝีมือแล้วลงชื่อ ระบบช่วยแนะนำชื่อใกล้เคียง เตือนชื่อซ้ำ และซิงค์โปรไฟล์กลับอัตโนมัติหากหลุดเซสชั่น',
    accent: 'from-blue-600 to-sky-500',
  },
  {
    icon: Clock,
    title: 'คิวมาก่อนได้เล่นก่อน & เวลาตีจริง (~20 นาที/เกม)',
    desc: 'คิวจะเริ่มนับลำดับเมื่อได้รับการอนุมัติเข้าคิว (มาก่อนได้เล่นก่อน) เวลาประมาณการอิง ~20 นาที/แมตช์หรือเฉลี่ยจริงของวันนั้น (เผื่อช่วงน็อคลูกแมตช์แรกๆ) หากลงคอร์ทก่อนเวลาเปิดจะเริ่มนับเมื่อถึงเวลาจริง และจบอัตโนมัติเมื่อหมดเวลา',
    accent: 'from-emerald-500 to-teal-500',
  },
  {
    icon: CheckCircle2,
    title: 'ตัวแทนในสนามกดจบแมตช์เองได้ (นับถอยหลัง 10 วิ)',
    desc: 'หากแอดมินเปิดโหมดนี้ ผู้เล่นที่อยู่ในสนามนั้นสามารถเป็นตัวแทนกด "จบแมตช์" ได้เอง โดยจะมีหน้าต่างยืนยันและนับถอยหลัง 10 วินาทีให้กดยกเลิกได้ทันทีหากกดพลาด',
    accent: 'from-pink-500 to-rose-500',
  },
  {
    icon: BellRing,
    title: 'ติดตั้งแอปลงหน้าจอ, แจ้งเตือน & แชร์ QR',
    desc: 'ระบบตรวจ OS และเบราว์เซอร์เพื่อให้ติดตั้งแอปได้ทันที (การแจ้งเตือนไม่บังคับ แค่กดอนุญาตได้ตามต้องการ) พร้อมปุ่มแชร์ลิงก์หรือดาวน์โหลด QR Code ชวนเพื่อนเข้าคิวได้ทันที',
    accent: 'from-amber-500 to-orange-500',
  },
  {
    icon: Trophy,
    title: 'จำนวนเกมวันนี้ & สถิติสะสมส่วนตัว',
    desc: 'หน้าสนามและหน้าคิวจะนับเฉพาะเกมที่เล่นในวันนี้ ส่วนในแท็บ "โปรไฟล์" ของคุณจะมีทั้งสถิติวันนี้และสถิติสะสมทั้งหมด (เกมสะสม, เวลาเล่นสะสม, จำนวนวันที่มาตี)',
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

type GuideStepItem = {
  title: string;
  desc: string;
  tip: string;
  actionLabel?: string;
  actionId?: GuideActionId;
};

const PLAYER_STEPS: GuideStepItem[] = [
  {
    title: '1. Check In เข้าคิว',
    desc: 'กดปุ่ม "Check In" ที่หน้าสนาม พิมพ์ชื่อเล่นหรือรหัสพนักงาน ถ้าเคยเล่นที่นี่แล้วแตะชื่อเดิมได้เลย ถ้ามาครั้งแรกให้เลือกระดับฝีมือแล้วกดลงทะเบียน',
    tip: 'หลังลงชื่อแล้ว ลำดับคิวจะเริ่มนับจากเวลาที่ได้รับการอนุมัติเข้าคิว (ถ้าหลุดเซสชั่น ระบบซิงค์กลับให้อัตโนมัติ)',
    actionLabel: 'เปิดหน้า Check In',
    actionId: 'open-checkin',
  },
  {
    title: '2. เช็กคิว, จบแมตช์แทนสนาม และตั้งป้ายอารมณ์',
    desc: 'ดูคอร์ทที่กำลังเล่นและคู่ถัดไปได้ที่หน้า "สนาม" (หากแอดมินเปิดโหมดให้สมาชิกจบแมตช์เอง ตัวแทนในสนามนั้นจะเห็นปุ่มจบแมตช์พร้อมคอนเฟิร์มและนับถอยหลัง 10 วิยกเลิกได้) และตั้งป้ายอารมณ์ได้ตามใจ',
    tip: 'เวลาประมาณการต่อเกมจะอิงค่าเฉลี่ยวันนั้น (~20 นาที/เกม โดยตัดความคลาดเคลื่อนช่วงน็อคลูกแมตช์แรกๆ ออก)',
    actionLabel: 'ไปดูหน้าคิว',
    actionId: 'go-queue',
  },
  {
    title: '3. เปิดแจ้งเตือนบนมือถือ',
    desc: 'ไปที่แท็บ "แจ้งเตือน" แล้วกดเปิดใช้งาน ระบบจะเตือนเมื่อใกล้ถึงรอบ, เมื่อลงคอร์ท และแจ้งเตือนหากยังค้างอยู่ในคิว',
    tip: 'สำหรับ iPhone กด Share -> Add to Home Screen ก่อน จะรับแจ้งเตือนได้แม่นยำแม้ปิดหน้าจอ',
    actionLabel: 'ไปหน้าแจ้งเตือน',
    actionId: 'go-notifications',
  },
  {
    title: '4. ดูสถิติสะสมส่วนตัวของคุณ',
    desc: 'เปิดแท็บ "โปรไฟล์" เพื่อดูจำนวนเกมวันนี้, เวลาเล่นวันนี้ และการ์ด "สถิติสะสมทั้งหมดของคุณ" ทั้งเกมสะสม เวลาสะสม และจำนวนวันที่มาร่วมก๊วน',
    tip: 'สถิติสะสมมีให้ดูเฉพาะในหน้าโปรไฟล์ของตัวเอง ส่วนในคิวรวมจะแสดงเฉพาะเกมวันนี้เท่านั้น',
    actionLabel: 'ไปหน้าโปรไฟล์',
    actionId: 'go-profile',
  },
  {
    title: '5. กดออกคิวเมื่อเลิกเล่น',
    desc: 'เมื่อเล่นเสร็จหรือกำลังจะกลับบ้าน กด "ออกคิว" แล้วพิมพ์ชื่อเล่นหรือรหัสพนักงานของตัวเองได้เลย เพื่อไม่ให้ชื่อค้างในคิวเพื่อนๆ',
    tip: 'สามารถกดออกคิวด้วยชื่อหรือรหัสจากเครื่องไหนก็ได้แม้ยังไม่ได้ผูกโปรไฟล์',
    actionLabel: 'เปิดหน้าออกคิว',
    actionId: 'open-signout',
  },
];

/* ============================================================================
 * 2. ADMIN DETAILED GUIDE DATA (All Admin Features + Matchmaking Math & Examples)
 * ========================================================================== */

const ADMIN_FEATURES_LIST = [
  {
    category: 'ระบบอัตโนมัติใน Admin Console',
    items: [
      {
        name: 'EnableNotify (ระบบแจ้งเตือนกลาง) & ShowAnnouncement (แถบประกาศด้านบน)',
        detail: 'แยกสวิตช์ชัดเจน: EnableNotify คุมเฉพาะการส่ง Web Push ส่วน ShowAnnouncement เปิด-ปิดแถบประกาศสีฟ้าด้านบนได้อิสระโดยไม่กระทบการแจ้งเตือน พร้อมปุ่มแก้ข้อความประกาศได้ทันที',
      },
      {
        name: 'Auto Match (จัดลงสนามอัตโนมัติบนเซิร์ฟเวอร์)',
        detail: 'เมื่อสนามว่าง จบแมตช์ อนุมัติผู้เล่น หรือเปิดคอร์ทเพิ่ม เซิร์ฟเวอร์จะดึงคิวถัดไปลงสนามและส่ง Push เรียกผู้เล่นให้อัตโนมัติแม้ปิดหน้าจอแอดมิน',
      },
      {
        name: 'Show Pre-Match (แสดงคิวถัดไปให้ทุกคน)',
        detail: 'ซิงค์คู่ถัดไปชุดเดียวกับหน้าแอดมินไปแสดงบนมือถือผู้เล่นทุกคนแบบเรียลไทม์',
      },
      {
        name: 'Auto Approve (อนุมัติเข้าคิวอัตโนมัติ)',
        detail: 'ปิดเป็นค่าเริ่มต้น จะเริ่มทำงานเฉพาะรายการเช็คอินหลังจากแอดมินกดเปิดใช้งานเท่านั้น (ไม่ย้อนหลังอนุมัติคิวเก่า และรีเซ็ตเป็นปิดอัตโนมัติเมื่อรีเซ็ตรายวัน)',
      },
      {
        name: 'Enforce Play Time (บังคับช่วงเวลาเปิดก๊วน)',
        detail: 'ล็อกการ Check In ของผู้เล่นทั่วไปและ Auto Match ให้ทำได้เฉพาะในช่วง PlayStartTime - PlayEndTime ที่ตั้งไว้',
      },
      {
        name: 'เริ่มนับเวลาจริง & จบแมตช์อัตโนมัติตามเวลา',
        detail: 'จัดผู้เล่นลงสนามก่อนเวลาเปิดก๊วนได้โดยยังไม่เริ่มนับเวลา ระบบจะเริ่มนับเมื่อถึง PlayStartTime (กด "เริ่มตีก่อนเวลา" ได้) และจบทุกแมตช์ที่เล่นอยู่อัตโนมัติเมื่อถึง PlayEndTime โดยคำนวณเวลารอเฉลี่ย ~20 นาที/เกมหรือเฉลี่ยจริงของวันนั้น (ลดน้ำหนักช่วงน็อคลูกต้นวัน)',
      },
      {
        name: 'AllowPlayerFinish (ให้สมาชิกในเกมกดจบแมตช์เอง)',
        detail: 'เปิดให้ผู้เล่น 4 คนที่อยู่ในสนามนั้นกดเป็นตัวแทนจบแมตช์ได้เอง ระบบจะตรวจสอบสิทธิ์ฝั่งเซิร์ฟเวอร์เฉพาะคนในสนามนั้น พร้อมหน้าต่างยืนยันและนับถอยหลัง 10 วินาทีให้กดยกเลิกได้ก่อนจบจริง',
      },
      {
        name: 'Checkout Reminder (เตือนออกคิวทุก 30 นาที)',
        detail: 'ส่งแจ้งเตือนผู้เล่นที่รอคิวทุกครึ่งชั่วโมงอย่าลืมกดออกคิวหากเลิกเล่นแล้ว เปิด-ปิดได้ตลอด และมีปุ่ม "ส่งแจ้งเตือนทันที"',
      },
    ],
  },
  {
    category: 'การจัดการผู้เล่น สนาม และคิวแบบละเอียด',
    items: [
      {
        name: 'เพิ่มสมาชิกแทนคนไม่มีอุปกรณ์ (เก่า / ใหม่ / Guest)',
        detail: 'เปิดได้ทั้งจากแท็บ "คิว" และ Admin Console ค้นหาสมาชิกเก่าเพื่อกดเข้าคิวใน 1 แตะ (ปรับ Lv ละเอียดทีละ 0.5 ได้) หรือสร้างสมาชิกใหม่/Guest โดยอนุมัติเข้าคิวทันที ไม่ทับโปรไฟล์แอดมิน',
      },
      {
        name: 'จัดการสมาชิกทั้งหมด (แก้ชื่อ / ระดับ / อารมณ์ / รวมและลบรายการซ้ำ)',
        detail: 'ดูทะเบียนสมาชิกทั้งหมด ค้นหา/กรองรายชื่อซ้ำหรือคล้ายกัน แก้ไขชื่อ ระดับฝีมือ ประเภทสมาชิก และป้ายอารมณ์ได้ทันที พร้อมปุ่ม "รวมประวัติ & ลบซ้ำ" ที่ย้ายประวัติการเล่นทั้งหมดไปยังรหัสหลักให้ครบถ้วน',
      },
      {
        name: 'จัดการสนาม & ตั้งเวลาเพิ่มคอร์ทอัตโนมัติ',
        detail: 'เพิ่ม-ลดสนามทันที (ลบสนามที่กำลังมีคนเล่นได้โดยมีหน้าต่างยืนยันและส่งผู้เล่นทั้ง 4 คนกลับไปคิวแรก #1-#4 ทันที) และตั้งเวลาเปิดคอร์ทเสริมล่วงหน้า เช่น เพิ่ม Court 4 ตอน 21:00 น.',
      },
      {
        name: 'คุมคิวบนหน้าสนาม (สลับผู้เล่น / ล็อกคิว / สุ่มคู่ใหม่)',
        detail: 'แตะชื่อผู้เล่น 2 คนบนการ์ดคิวถัดไปเพื่อสลับตำแหน่งกัน, กด "ล็อกคิวนี้" เพื่อตรึงคู่, กด "สุ่มคู่ใหม่" เพื่อสุ่มเฉพาะคู่นั้นในตำแหน่งเดิมโดยไม่ล็อกคิวอัตโนมัติและคำนวณคิวถัดไปใหม่ทั้งหมด (คู่ที่ล็อกไว้แล้วยังคงเดิม)',
      },
      {
        name: 'คุมคิวบนหน้าคิว (อนุมัติ / เลื่อนลำดับ / พักคิว / จับคู่เอง)',
        detail: 'อนุมัติทีละคนหรือเลือกทั้งหมด (เวลาคิวเริ่มนับตอนอนุมัติ), เลื่อนคิวขึ้น-ลง, พักคิวชั่วคราว, แก้ไข Lv, หรือแตะเลือก 4 คนเพื่อแทรกคิวถัดไปเอง',
      },
      {
        name: 'บังคับติดตั้งแอป (PWA) & แชร์ลิงก์/QR Code',
        detail: 'ตรวจจับ Android / iOS / LINE / Chrome / Safari อัตโนมัติเพื่อให้สมาชิกติดตั้งแอปลงหน้าจอ (เปิด-ปิดได้ใน Admin Console ส่วนการแจ้งเตือนไม่บังคับแค่ขึ้นให้กด Allow) พร้อมปุ่มแชร์ลิงก์และดาวน์โหลดรูป QR Code',
      },
      {
        name: 'ส่งแจ้งเตือนรายคน / หลายคน / ทั้งก๊วน, Live Board และรายงาน CSV',
        detail: 'เลือกส่งแจ้งเตือน Push แบบระบุรายคนหรือหลายคนที่ต้องการ (หรือกดไอคอนกระดิ่งหน้าชื่อในหน้าคิวได้ทันที) พร้อมเช็กสถานะว่าคนไหนเปิดรับ Push แล้ว, ส่งประกาศทั้งก๊วน (Broadcast), เปิด Live Board เต็มจอ, ดู Analytics/Daily Report Export CSV และรีเซ็ตรายวันโดยไม่ลบสถิติสะสม',
      },
    ],
  },
];

type SamplePlayer = {
  rank: number;
  name: string;
  lv: number;
  games: number;
  waitMin: number;
};

const SAMPLE_POOL: SamplePlayer[] = [
  { rank: 1, name: 'Jab', lv: 3, games: 0, waitMin: 18 },
  { rank: 2, name: 'Song', lv: 5, games: 0, waitMin: 15 },
  { rank: 3, name: 'Ohm', lv: 5, games: 1, waitMin: 12 },
  { rank: 4, name: 'Ammy', lv: 2, games: 1, waitMin: 10 },
  { rank: 5, name: 'MM', lv: 1, games: 2, waitMin: 8 },
  { rank: 6, name: 'NonP', lv: 4, games: 0, waitMin: 5 },
];

type ModeExampleCard = {
  mode: MatchMode;
  title: string;
  tag: string;
  formula: string;
  bestFor: string;
  teamA: [SamplePlayer, SamplePlayer];
  teamB: [SamplePlayer, SamplePlayer];
  why: string;
};

const ADMIN_MODE_EXAMPLES: ModeExampleCard[] = [
  {
    mode: 'balanced',
    title: '1. Balanced (สมดุลทีม — แนะนำ)',
    tag: 'ค่าเริ่มต้น · แต้มสูสีสุด',
    formula: 'เน้นแบ่งแต้มรวม 2 ฝั่งให้สูสีที่สุด (Diff ต่ำสุด) และคุมความห่างในทีมไม่ให้เกิน 2 พร้อมผสานเงื่อนไข Checkbox ที่ติ๊กไว้',
    bestFor: 'ก๊วนทั่วไปทุกสไตล์ ต้องการเกมสนุกแต้มเบียดกัน',
    teamA: [SAMPLE_POOL[0], SAMPLE_POOL[1]],
    teamB: [SAMPLE_POOL[2], SAMPLE_POOL[3]],
    why: 'ดึงคิว #1 Jab(Lv3)+#2 Song(Lv5) สู้กับ #3 Ohm(Lv5)+#4 Ammy(Lv2) ได้แต้ม 8 vs 7 (Diff = 1) คู่หูไม่ห่างเกินไป และเคารพเงื่อนไข FIFO/เกมเท่ากัน/กันซ้ำตามที่ติ๊ก',
  },
  {
    mode: 'similar-skill',
    title: '2. Similar Skill (ระดับใกล้กัน)',
    tag: 'ฝีมือระดับเดียวกันทั้ง 4 คน',
    formula: 'บีบช่วงฝีมือทั้ง 4 คนให้ใกล้กันที่สุด (Spread ≤ 1) เพื่อให้จังหวะเกมเร็วเท่ากันทั้ง 4 คน',
    bestFor: 'อยากแยกวงมือตึงชนมือตึง มือใหม่ตีกับมือใหม่',
    teamA: [SAMPLE_POOL[0], SAMPLE_POOL[5]],
    teamB: [SAMPLE_POOL[1], SAMPLE_POOL[2]],
    why: 'จับกลุ่มฝีมือใกล้กัน (#1 Jab Lv3, #6 NonP Lv4, #2 Song Lv5, #3 Ohm Lv5) มาตีด้วยกัน แทนการดึงมือใหม่ Lv1-2 มาปะทะมือตึง',
  },
  {
    mode: 'skill-gap',
    title: '3. Skill Gap (พี่เลี้ยง / คละมือ)',
    tag: 'เก่ง+ใหม่ ชน เก่ง+ใหม่',
    formula: 'ให้โบนัสคู่หูในทีมที่ระดับต่างกัน (มือแข็งพามือใหม่) โดยยังคุมแต้มรวม 2 ฝั่งให้สูสี',
    bestFor: 'ก๊วนบริษัทหรือก๊วนซ้อมที่อยากให้รุ่นพี่พารุ่นน้องตี',
    teamA: [SAMPLE_POOL[4], SAMPLE_POOL[1]],
    teamB: [SAMPLE_POOL[3], SAMPLE_POOL[5]],
    why: 'ตั้งใจจับ #5 MM(Lv1)+#2 Song(Lv5) สู้กับ #4 Ammy(Lv2)+#6 NonP(Lv4) ได้แต้มรวม 6 vs 6 (Diff = 0) ทั้งสองฝั่งมีพี่เลี้ยงคุมเกมเหมือนกัน',
  },
  {
    mode: 'random',
    title: '4. Random (สุ่มสนุก)',
    tag: 'สุ่มคละอิสระ + อิง Checkbox',
    formula: 'สุ่มจับคู่คละกันอย่างอิสระ โดยยังเคารพเงื่อนไข Checkbox ทุกข้อที่แอดมินติ๊กไว้ (เช่น มาก่อนเล่นก่อน, กันซ้ำวันนี้, แยกโซน, ห่าง ≤ 1)',
    bestFor: 'ตีสนุกขำๆ เปลี่ยนบรรยากาศ แต่ยังคุมกติกาพื้นฐานได้',
    teamA: [SAMPLE_POOL[0], SAMPLE_POOL[5]],
    teamB: [SAMPLE_POOL[2], SAMPLE_POOL[4]],
    why: 'หากติ๊ก FIFO และกันซ้ำวันนี้ จะยึด #1 Jab ไว้ไม่ให้รอนาน แล้วสุ่มเลือกอีก 3 คนโดยไม่ซ้ำคู่เดิมในวันนั้น',
  },
  {
    mode: 'manual',
    title: '5. Manual (จัดมือเองทั้งหมด)',
    tag: 'แอดมินคุม 100%',
    formula: 'ปิดการสร้างคิวอัตโนมัติ แสดงเฉพาะคู่ที่แอดมินกดเลือก 4 คนจากหน้าคิว (ยังคงเตือนหากซ้ำคู่เดิมวันนี้)',
    bestFor: 'แข่งขันทัวร์นาเมนต์หรือจัดแมตช์ตามตารางเฉพาะกิจ',
    teamA: [SAMPLE_POOL[0], SAMPLE_POOL[1]],
    teamB: [SAMPLE_POOL[2], SAMPLE_POOL[3]],
    why: 'แอดมินเป็นผู้ควบคุม 100% ว่าจะให้ใครจับคู่ใคร ลงสนามไหน โดยระบบช่วยแจ้งเตือนเมื่อคู่ที่จัดไปซ้ำกับประวัติวันนี้',
  },
];

const ADMIN_RULE_CHECKBOXES_GUIDE = [
  {
    name: 'มาก่อนได้เล่นก่อน (FIFO)',
    detail: 'ยึดเวลาหลังอนุมัติเข้าคิวเป็นหลัก ดันคิว #1–#4 ลงสนามก่อน (ถ้าปิด ระบบจะเน้นสมดุล/ฝีมือล้วนโดยไม่ยึดลำดับคิว)',
  },
  {
    name: 'เกลี่ยจำนวนเกมวันนี้ให้เท่ากัน',
    detail: 'ดันผู้เล่นที่เล่นน้อยเกมกว่าวันนี้ลงสนามก่อน (แทนโหมด Fair Play เดิม และใช้ได้กับทุกโหมด)',
  },
  {
    name: 'กันคู่หูซ้ำ / 4 คนเดิมวันนี้',
    detail: 'รอบแรกห้ามจับคู่หูซ้ำหรือ 4 คนเดิมวันนี้เด็ดขาด หากคนเหลือน้อยจริงจะค่อยผ่อนปรนเพื่อให้คิวไม่ตัน',
  },
  {
    name: 'คุมระดับฝีมือห่างกันไม่เกิน 1 เลเวล',
    detail: 'บีบฝีมือทั้ง 4 คนให้ห่างกัน ≤ 1 เลเวล (ในโหมดพี่เลี้ยงจะคุมแต้มรวม 2 ฝั่งต่างกัน ≤ 1 แทน) และผ่อนปรนหากคนในระดับใกล้กันไม่ครบ 4',
  },
  {
    name: 'แยกโซนฝีมือ (Lv1–2.5 / Lv3–5)',
    detail: 'จัดโซนมือใหม่ (1–2.5) และโซนกลาง-ตึง (3–5) แยกกันไม่ปนกัน หากไม่มีโซนใดครบ 4 คนระบบจะคละให้เพื่อให้สนามไม่ว่างค้าง (แทนโหมด Skill Zones เดิม)',
  },
  {
    name: 'เน้นสลับหน้าใหม่ทั้งวัน (3x)',
    detail: 'คูณโทษซ้ำคู่หู/คู่แข่งและคนจากเกมล่าสุด 3 เท่า เพื่อวนเจอเพื่อนใหม่ให้ครบทุกคน (แทนโหมด Remix เดิม)',
  },
];

const ADMIN_STEPS: GuideStepItem[] = [
  {
    title: '1. ตรวจเวลาเปิด-ปิดก๊วน & เปิด Auto Approve เมื่อพร้อม',
    desc: 'ตั้งเวลาเปิด-ปิดก๊วนใน Admin Console และเช็กสวิตช์ "เริ่มนับเวลาจริง & จบแมตช์อัตโนมัติ" ส่วน Auto Approve จะปิดไว้เป็นค่าเริ่มต้น แอดมินค่อยกดเปิดเมื่อพร้อมรับคิวอัตโนมัติ',
    tip: 'ผู้เล่นที่เช็คอินเข้ามาก่อนเปิด Auto Approve จะรออยู่ในแท็บ "รออนุมัติ" และลำดับคิวจะเริ่มนับเมื่อแอดมินกดอนุมัติ',
    actionLabel: 'ไปหน้าโปรไฟล์ / Admin Console',
    actionId: 'go-profile',
  },
  {
    title: '2. เพิ่มสมาชิกแทนคนที่ไม่มีมือถือ',
    desc: 'กด "เพิ่มสมาชิก" จากหน้าคิวหรือ Admin Console ค้นหาสมาชิกเก่าแล้วกดเข้าคิวใน 1 คลิก หรือลงทะเบียนสมาชิกใหม่/Guest ได้เลย (อนุมัติเข้าคิวรอทันที)',
    tip: 'สามารถเพิ่มต่อเนื่องหลายคนได้ในหน้าต่างเดียว และปรับระดับฝีมือละเอียดทีละ 0.5 ก่อนเพิ่มเข้าคิวได้',
    actionLabel: 'เปิดหน้าเพิ่มสมาชิก',
    actionId: 'open-add-member',
  },
  {
    title: '3. เพิ่ม-ลดสนาม & ตั้งเวลาเพิ่มคอร์ทล่วงหน้า',
    desc: 'กด "จัดการสนาม" เพื่อเพิ่มหรือลบสนามทันที และตั้งเวลาเพิ่มคอร์ทเสริมล่วงหน้า (เช่น Court 4 เปิดตอน 21:00 น.) เมื่อถึงเวลาระบบจะเปิดสนามให้อัตโนมัติ',
    tip: 'หากเปิด Auto Match อยู่ ระบบจะดึง 4 คนจากคิวลงคอร์ทที่เปิดใหม่ทันทีเมื่อถึงเวลา',
    actionLabel: 'เปิดหน้าจัดการสนาม',
    actionId: 'open-court-manager',
  },
  {
    title: '4. เลือกโหมดจับคู่ 5 โหมดหลัก + ติ๊กเงื่อนไขเสริม (Checkbox)',
    desc: 'เลือกโหมดหลักที่เหมาะกับวันนั้น (Balanced / Similar Skill / Skill Gap / Random / Manual) แล้วติ๊ก Checkbox เงื่อนไขที่ต้องการ เช่น มาก่อนได้เล่นก่อน, เกลี่ยเกมเท่ากัน, ฝีมือห่าง ≤ 1, แยกโซนฝีมือ, หรือสลับหน้าใหม่ ระบบจะนำเงื่อนไขไปใช้กับโหมดที่เลือกทันที',
    tip: 'สามารถแตะชื่อบนการ์ดคิวถัดไปเพื่อสลับคน กดล็อกคิว หรือกดสุ่มคู่ใหม่ได้ และจัดการแก้ไข/ลบรายชื่อสมาชิกซ้ำได้ในเมนู "จัดการสมาชิกทั้งหมด"',
    actionLabel: 'เปิดหน้าจัดการสมาชิกทั้งหมด',
    actionId: 'open-member-manager',
  },
  {
    title: '5. เปิดแจ้งเตือนออกคิวทุก 30 นาที & Live Board',
    desc: 'เปิดสวิตช์ "เตือนออกคิวทุก 30 นาที" เพื่อกันคนลืมออกคิวตอนกลับบ้าน และเปิด "Live Board" เต็มจอบนทีวีหรือแท็บเล็ตข้างสนาม',
    tip: 'สามารถกดปุ่ม "ส่งแจ้งเตือนอย่าลืมออกคิวทันที" ได้ทุกเมื่อจาก Admin Console',
    actionLabel: 'เปิด Live Board',
    actionId: 'open-live-board',
  },
  {
    title: '6. ปิดก๊วน, Export รายงาน และรีเซ็ตรายวัน',
    desc: 'เมื่อถึง PlayEndTime ระบบจะจบทุกแมตช์ให้อัตโนมัติ แอดมินสามารถดูกราฟ Analytics, ดาวน์โหลด CSV รายวัน และกด "รีเซ็ตระบบรายวัน" เพื่อเตรียมวันถัดไป',
    tip: 'การรีเซ็ตรายวันจะล้างเฉพาะคิว/คอร์ท/ตั้งเวลาคอร์ท และรีเซ็ต Auto Approve เป็นปิด แต่จะเก็บประวัติสะสมของผู้เล่นทุกคนไว้ครบถ้วน',
    actionLabel: 'ไปหน้า Admin Console',
    actionId: 'go-profile',
  },
];

function MiniPlayerBadge({ p }: { p: SamplePlayer }) {
  const theme = getSkillTheme(p.lv);
  return (
    <div className={`px-2 py-1.5 rounded-xl flex items-center justify-between gap-1 text-[11px] font-extrabold ${theme.pill}`}>
      <span className="flex items-center gap-1 min-w-0 truncate">
        <span className={`w-2 h-2 rounded-full shrink-0 ${theme.dot}`} />
        <span className="truncate">
          #{p.rank} {p.name}
        </span>
      </span>
      <span className={`shrink-0 text-[9px] font-black px-1.5 py-0.5 rounded-md ${theme.lvBadge}`}>
        Lv{p.lv}
      </span>
    </div>
  );
}

export default function AppGuideModal({
  isOpen,
  onClose,
  state,
  admin,
  onTriggerAction,
}: AppGuideModalProps) {
  // Regular users ALWAYS stay in 'player' view. Admins can switch between 'admin' (default) and 'player'.
  const [viewRole, setViewRole] = useState<'player' | 'admin'>(admin ? 'admin' : 'player');
  const [playerTab, setPlayerTab] = useState<'basics' | 'guide'>('basics');
  const [adminTab, setAdminTab] = useState<'features' | 'logic' | 'guide'>('logic');
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setViewRole(admin ? 'admin' : 'player');
    setPlayerTab('basics');
    setAdminTab('logic');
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

  const isAdminView = admin && viewRole === 'admin';
  const currentSteps = isAdminView ? ADMIN_STEPS : PLAYER_STEPS;
  const activeStep = currentSteps[Math.min(stepIdx, currentSteps.length - 1)];
  const currentMode = state?.matchMode || 'balanced';

  const runAction = (actionId?: GuideActionId) => {
    if (!actionId) return;
    if (
      (actionId === 'open-add-member' ||
        actionId === 'open-member-manager' ||
        actionId === 'open-court-manager') &&
      !admin
    ) {
      onClose();
      onTriggerAction('open-admin-login');
      return;
    }
    onClose();
    onTriggerAction(actionId);
  };

  return (
    <div
      className="fixed inset-0 z-[145] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl bg-white dark:bg-[#0b1528] rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-blue-200 dark:border-blue-400/25 overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-blue-100 dark:border-white/10 bg-blue-50/70 dark:bg-slate-900/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-2xl text-white flex items-center justify-center shadow-sm shrink-0 ${
                isAdminView
                  ? 'bg-gradient-to-br from-indigo-600 to-blue-600'
                  : 'bg-gradient-to-br from-blue-600 to-sky-500'
              }`}
            >
              {isAdminView ? <ShieldCheck className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h3 id="app-guide-title" className="font-extrabold text-base text-slate-900 dark:text-white leading-tight truncate">
                {isAdminView ? 'คู่มือแอดมินแบบละเอียด & Logic จับคู่' : 'คู่มือการใช้งานสำหรับผู้เล่น'}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {isAdminView
                  ? 'อธิบายทุกฟีเจอร์แอดมิน หลักคำนวณคู่ 5 โหมดหลัก + 6 เงื่อนไข Checkbox'
                  : 'วิธีใช้งานคิว แจ้งเตือน สถิติส่วนตัว และโหมดไกด์ทีละขั้น'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดคู่มือแอป"
            className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/10 flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Admin-only Role Switcher */}
        {admin && (
          <div className="px-5 pt-3 shrink-0">
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-white/10 gap-1">
              <button
                type="button"
                onClick={() => {
                  setViewRole('admin');
                  setStepIdx(0);
                }}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                  viewRole === 'admin'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-indigo-700'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>โหมดคู่มือแอดมิน (ละเอียด)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewRole('player');
                  setStepIdx(0);
                }}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                  viewRole === 'player'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-blue-700'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>มุมมองผู้เล่นทั่วไป</span>
              </button>
            </div>
          </div>
        )}

        {/* Section Tabs */}
        <div className="px-5 pt-3 shrink-0">
          {isAdminView ? (
            <div className="grid grid-cols-3 p-1 rounded-2xl bg-blue-50 dark:bg-white/5 border border-blue-100 dark:border-white/10 gap-1">
              {[
                { id: 'logic' as const, label: 'Logic + ตัวอย่างคู่', icon: Cpu },
                { id: 'features' as const, label: 'ทุกฟีเจอร์แอดมิน', icon: Layers },
                { id: 'guide' as const, label: 'ไกด์แอดมิน', icon: Compass },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAdminTab(id)}
                  className={`py-2 px-2 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                    adminTab === id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:text-blue-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-blue-50 dark:bg-white/5 border border-blue-100 dark:border-white/10 gap-1">
              {[
                { id: 'basics' as const, label: 'วิธีใช้งาน & สิ่งที่ต้องรู้', icon: BookOpen },
                { id: 'guide' as const, label: 'โหมดไกด์ทีละขั้น', icon: Compass },
              ].map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPlayerTab(id)}
                  className={`py-2 px-2 rounded-xl text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                    playerTab === id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:text-blue-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* ==================== PLAYER VIEW ==================== */}
          {!isAdminView && playerTab === 'basics' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PLAYER_FEATURES.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="p-4 rounded-2xl bg-blue-50/70 dark:bg-white/5 border border-blue-100 dark:border-white/10 space-y-2"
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
                      <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Skill Color Reference */}
              <div className="p-4 rounded-2xl bg-white dark:bg-white/5 border border-blue-100 dark:border-white/10 space-y-2.5">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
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
                        <div className="text-[10px] font-bold opacity-90 sm:leading-tight text-right sm:text-left">
                          {s.name} ({s.colorNote})
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ==================== ADMIN: ALL FEATURES ==================== */}
          {isAdminView && adminTab === 'features' && (
            <div className="space-y-4">
              {ADMIN_FEATURES_LIST.map((group) => (
                <div key={group.category} className="space-y-2.5">
                  <h4 className="text-xs font-extrabold text-blue-900 dark:text-sky-300 px-0.5 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                    {group.category}
                  </h4>
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div
                        key={item.name}
                        className="p-3.5 rounded-2xl bg-blue-50/60 dark:bg-white/5 border border-blue-100 dark:border-white/10 space-y-1"
                      >
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {item.name}
                        </div>
                        <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                          {item.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ==================== ADMIN: MATCHMAKING LOGIC + EXAMPLES ==================== */}
          {isAdminView && adminTab === 'logic' && (
            <div className="space-y-4">
              {/* Core 4 Pillars */}
              <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-500/30 space-y-2.5">
                <div className="text-xs font-extrabold text-blue-950 dark:text-sky-200 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  หลักการคำนวณคู่ของเอนจิน (ใช้ร่วมกันทุกโหมด)
                </div>
                <ul className="space-y-1.5 text-[11px] text-slate-800 dark:text-slate-100 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>1. มาก่อนได้เล่นก่อน (FIFO นับจากเวลาอนุมัติหลังเช็คอิน):</b> คิวเรียงตามเวลาที่แอดมินกดอนุมัติเข้าคิว (หรือเวลาที่เพิ่งจบเกมล่าสุด) คิว #1 มีคะแนนยึดหน้าคิวสูงมากเพื่อไม่ให้โดนแซง
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>2. นับเฉพาะคิวและประวัติวันนี้เท่านั้น:</b> ไม่เอาคิวค้างเมื่อวานหรือประวัติการตีวันก่อนมาคำนวณปน
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>3. กันคู่ซ้ำแบบ 2 ชั้น (Strict -&gt; Relaxed):</b> รอบแรกห้ามคู่หูซ้ำและก๊วน 4 คนเดิมซ้ำเด็ดขาด พร้อมลดโอกาสเจอคนจากเกมล่าสุด หากคนเหลือน้อยจริงจึงค่อยผ่อนปรนโดยเลือกคู่ที่ซ้ำน้อยสุดเพื่อให้คิวไม่ตัน
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      <b>4. คำนวณพร้อมกัน 2 สนามเมื่อเหลือ 8 คน (Joint 8-Player):</b> ตรวจครบทั้ง 35 รูปแบบการแบ่ง 2 แมตช์พร้อมกัน ไม่ให้แมตช์ที่สองเหลือเศษคู่พังหรือซ้ำ
                    </span>
                  </li>
                </ul>
              </div>

              {/* Sample Queue Pool Context */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 space-y-2">
                <div className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100">
                  สมมติคิวรอปัจจุบัน (เรียงตามเวลาที่อนุมัติหลังเช็คอิน):
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {SAMPLE_POOL.map((p) => {
                    const theme = getSkillTheme(p.lv);
                    return (
                      <div
                        key={p.rank}
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 flex items-center justify-between gap-1 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-extrabold text-slate-900 dark:text-white truncate">
                            #{p.rank} {p.name}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            รอ {p.waitMin}น. · {p.games} เกม
                          </div>
                        </div>
                        <span className={`shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-md ${theme.lvBadge}`}>
                          Lv{p.lv}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 6 Composable Rule Checkboxes */}
              <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-500/30 space-y-2.5">
                <div className="text-xs font-extrabold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  6 เงื่อนไขเสริม (Checkbox) ที่นำไปใช้ร่วมกับโหมดหลักได้ทุกโหมด
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ADMIN_RULE_CHECKBOXES_GUIDE.map((rule) => (
                    <div
                      key={rule.name}
                      className="p-2.5 rounded-xl bg-white dark:bg-slate-900/80 border border-indigo-100 dark:border-white/10"
                    >
                      <div className="text-[11px] font-extrabold text-slate-900 dark:text-white">
                        {rule.name}
                      </div>
                      <p className="text-[10px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                        {rule.detail}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* All 5 Core Modes with Visual Matchup Examples */}
              <div className="space-y-3">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 px-0.5">
                  ตัวอย่างการจัดคู่จริงของทั้ง 5 โหมดหลัก (ปรับลดจาก 9 โหมดที่ซ้ำซ้อน)
                </div>

                {ADMIN_MODE_EXAMPLES.map((m) => {
                  const isActiveMode = currentMode === m.mode;
                  const sumA = m.teamA[0].lv + m.teamA[1].lv;
                  const sumB = m.teamB[0].lv + m.teamB[1].lv;
                  const diff = Math.abs(sumA - sumB);

                  return (
                    <div
                      key={m.mode}
                      className={`p-4 rounded-2xl border space-y-3 ${
                        isActiveMode
                          ? 'bg-blue-50/90 dark:bg-blue-950/40 border-blue-500 ring-1 ring-blue-400/40'
                          : 'bg-white dark:bg-white/5 border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {m.title}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                            isActiveMode
                              ? 'bg-blue-600 text-white'
                              : 'bg-blue-100 dark:bg-white/10 text-blue-800 dark:text-sky-300'
                          }`}
                        >
                          {isActiveMode ? 'โหมดที่ใช้อยู่ตอนนี้' : m.tag}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                        <b>หลักคำนวณ:</b> {m.formula}
                      </p>

                      {/* Visual Sample Matchup */}
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/90 dark:border-white/10 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <span>ตัวอย่างคู่ที่ได้</span>
                          <span className="font-mono text-blue-700 dark:text-sky-300">
                            ทีม A ({sumA}) vs ทีม B ({sumB}) · Diff = {diff}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-2">
                          <div className="grid grid-cols-2 gap-1.5">
                            <MiniPlayerBadge p={m.teamA[0]} />
                            <MiniPlayerBadge p={m.teamA[1]} />
                          </div>
                          <div className="text-center">
                            <span className="inline-block px-2 py-0.5 rounded-full bg-blue-700 text-white text-[10px] font-black">
                              VS
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <MiniPlayerBadge p={m.teamB[0]} />
                            <MiniPlayerBadge p={m.teamB[1]} />
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug pt-0.5">
                          <b className="text-blue-700 dark:text-sky-300">ทำไมจัดแบบนี้:</b> {m.why}
                        </p>
                      </div>

                      <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        เหมาะกับ: {m.bestFor}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== STEP-BY-STEP GUIDE (PLAYER OR ADMIN) ==================== */}
          {((!isAdminView && playerTab === 'guide') || (isAdminView && adminTab === 'guide')) && (
            <div className="space-y-4">
              {/* Interactive Tour Launch Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
                <div className="space-y-0.5">
                  <div className="text-xs font-extrabold flex items-center gap-1.5">
                    <Compass className="w-4 h-4" />
                    {isAdminView
                      ? 'ทัวร์หน้าจอแอดมิน (Admin Interactive Tour)'
                      : 'ทัวร์หน้าจอผู้เล่น (Player Interactive Tour)'}
                  </div>
                  <p className="text-[11px] text-blue-50 leading-snug">
                    {isAdminView
                      ? 'พาดูจุดคุมคิว, อนุมัติ, เพิ่มสมาชิก, ตั้งเวลาคอร์ท และ Admin Console บนหน้าจอจริงทีละแท็บ'
                      : 'พาดูจุด Check In, เช็กคิว, เปิดแจ้งเตือน และดูสถิติสะสมของคุณบนหน้าจอจริงทีละแท็บ'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => runAction(isAdminView ? 'start-admin-tour' : 'start-player-tour')}
                  className="shrink-0 px-4 py-2.5 rounded-xl bg-white hover:bg-blue-50 text-blue-700 text-xs font-extrabold transition active:scale-95 flex items-center justify-center gap-1.5"
                >
                  <Compass className="w-4 h-4" />
                  <span>เริ่มทัวร์หน้าจอ</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  {isAdminView ? 'ขั้นตอนสำหรับแอดมิน' : 'ขั้นตอนสำหรับผู้เล่น'}
                </span>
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
                        : 'bg-blue-100 dark:bg-white/10'
                    }`}
                  />
                ))}
              </div>

              {/* Active Step Card */}
              <div className="p-5 rounded-2xl bg-blue-50/70 dark:bg-white/5 border border-blue-200 dark:border-white/10 space-y-3">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {activeStep.title}
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {activeStep.desc}
                </p>
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-blue-100 dark:border-white/10 text-[11px] font-semibold text-blue-800 dark:text-sky-300 flex items-start gap-2">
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
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 disabled:opacity-40 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 transition"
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

/* ============================================================================
 * 3. SEPARATE INTERACTIVE TOURS (Player vs Admin) WITH HIGH-CONTRAST CARD
 * ========================================================================== */

export type TourStepConfig = {
  tab: 'home' | 'queue' | 'notifications' | 'profile';
  title: string;
  body: string;
  badge: string;
};

export const PLAYER_TOUR_STEPS: TourStepConfig[] = [
  {
    tab: 'home',
    badge: 'ไกด์ผู้เล่น 1/4 · หน้าสนาม',
    title: 'เช็คอิน ดูสนาม และตัวแทนจบแมตช์เอง',
    body: 'กด Check In เพื่อเข้าคิว ดูเวลาเล่นของแต่ละสนาม (เฉลี่ย ~20 นาที/เกมตามจริงในวันนั้น) หากแอดมินเปิดโหมดให้สมาชิกจบแมตช์เอง ผู้เล่นในสนามนั้นกดจบพร้อมนับถอยหลัง 10 วิยกเลิกได้',
  },
  {
    tab: 'queue',
    badge: 'ไกด์ผู้เล่น 2/4 · หน้าคิว',
    title: 'เช็กลำดับคิวรอ (มาก่อนได้เล่นก่อน)',
    body: 'ดูอันดับคิวของคุณ เวลาที่เข้าคิวหลังได้รับการอนุมัติ จำนวนเกมที่เล่นวันนี้ และป้ายอารมณ์ของเพื่อนๆ ในก๊วน',
  },
  {
    tab: 'notifications',
    badge: 'ไกด์ผู้เล่น 3/4 · การแจ้งเตือน',
    title: 'เปิดแจ้งเตือนบนมือถือ',
    body: 'กดเปิดใช้งานแจ้งเตือนเพื่อรับเสียงเตือนทันทีเมื่อใกล้ถึงคิว, เมื่อลงคอร์ท และแจ้งเตือนหากลืมกดออกคิวตอนเลิกเล่น',
  },
  {
    tab: 'profile',
    badge: 'ไกด์ผู้เล่น 4/4 · โปรไฟล์ส่วนตัว',
    title: 'สถิติวันนี้, สถิติสะสม และปุ่มออกคิว',
    body: 'ดูเกมและเวลาเล่นสะสมทั้งหมดของตัวเอง เปลี่ยนป้ายอารมณ์วันนี้ และกดออกคิวด้วยชื่อหรือรหัสได้จากหน้านี้',
  },
];

export const ADMIN_TOUR_STEPS: TourStepConfig[] = [
  {
    tab: 'home',
    badge: 'ไกด์แอดมิน 1/4 · หน้าสนาม',
    title: 'คุมคอร์ท, สลับคน, ล็อกคิว และสุ่มคู่ใหม่',
    body: 'แตะชื่อผู้เล่น 2 คนในคิวถัดไปเพื่อสลับตำแหน่ง กดล็อกคิวหรือสุ่มใหม่ (เซิร์ฟเวอร์เลี่ยงคู่ซ้ำวันนี้) กด "เริ่มตีก่อนเวลา" หรือ "จบแมตช์" และใช้ปุ่มลัดจัดการคอร์ทด้านล่างได้ทันที',
  },
  {
    tab: 'queue',
    badge: 'ไกด์แอดมิน 2/4 · หน้าคิว & อนุมัติ',
    title: 'เพิ่มสมาชิกแทนคนไม่มีมือถือ & อนุมัติเข้าคิว',
    body: 'กดปุ่ม "เพิ่มสมาชิก" มุมขวาบนเพื่อเพิ่มสมาชิกเก่า/ใหม่ได้ทันที ส่วนแท็บ "รออนุมัติ" เมื่อกดอนุมัติระบบจะเริ่มนับเวลาคิวมาก่อนได้เล่นก่อนตั้งแต่ตอนนั้น',
  },
  {
    tab: 'notifications',
    badge: 'ไกด์แอดมิน 3/4 · การแจ้งเตือน',
    title: 'ตรวจสอบสิทธิ์และทดสอบ Push ของเซิร์ฟเวอร์',
    body: 'เช็กสถานะเปิด-ปิดแจ้งเตือนกลางของก๊วน (EnableNotify) และกด "ทดสอบ Push (Admin)" เพื่อตรวจว่าระบบส่งแจ้งเตือนทำงานปกติ',
  },
  {
    tab: 'profile',
    badge: 'ไกด์แอดมิน 4/4 · Admin Console',
    title: '5 โหมดหลัก + 6 เงื่อนไข Checkbox & จัดการสมาชิก',
    body: 'เลือกโหมดจับคู่ 5 โหมดหลักพร้อมติ๊กเงื่อนไขเสริม, จัดการสมาชิกทั้งหมด (แก้ชื่อ/Lv/อารมณ์/รวมซ้ำ), เปิด-ปิด Auto Approve, จบแมตช์โดยผู้เล่น, ตั้งเวลาคอร์ท และ Export CSV ได้ครบที่นี่',
  },
];

export function InteractiveGuideBar({
  role,
  stepIndex,
  onNext,
  onPrev,
  onClose,
}: {
  role: 'player' | 'admin';
  stepIndex: number;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}) {
  const steps = role === 'admin' ? ADMIN_TOUR_STEPS : PLAYER_TOUR_STEPS;
  const step = steps[stepIndex];
  if (!step) return null;
  const isLast = stepIndex >= steps.length - 1;

  return (
    <div className="fixed bottom-[84px] left-3 right-3 z-[90] flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-2 border-blue-600 dark:border-sky-400 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.45)] p-4 space-y-2.5 animate-in slide-in-from-bottom-4 duration-200">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full ${
              role === 'admin'
                ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/25 dark:text-indigo-200'
                : 'bg-blue-100 text-blue-800 dark:bg-blue-500/25 dark:text-sky-200'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            {step.badge}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดโหมดไกด์"
            className="text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white flex items-center gap-1 px-2 py-0.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <span>ปิด</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div>
          <div className="text-sm font-extrabold text-slate-900 dark:text-white">{step.title}</div>
          <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">
            {step.body}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={onPrev}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center gap-1 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ก่อนหน้า</span>
          </button>
          <div className="flex gap-1.5">
            {steps.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-5 bg-blue-600 dark:bg-sky-400'
                    : 'w-1.5 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={isLast ? onClose : onNext}
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1 transition"
          >
            <span>{isLast ? 'เสร็จสิ้น' : 'ถัดไป'}</span>
            {isLast ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
