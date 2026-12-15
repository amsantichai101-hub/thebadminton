'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import Swal from 'sweetalert2'
import type { AppState, MatchMode, PreviewMatch, WaitingPlayer as Player } from '@/lib/types'
import { extractBestMatch } from '@/utils/matchmaking'
import { supabase } from '@/lib/supabaseClient'
import {
  Home as HomeIcon,
  Users,
  Bell,
  User,
  Sun,
  Moon,
  Monitor,
  Trash2,
  Settings,
  Edit3,
  X,
  Plus,
  MapPin,
  AlertCircle,
  Zap,
  WifiOff,
  RefreshCw,
  ShieldCheck,
  Lock,
} from 'lucide-react'

import HomeTab from '@/components/tabs/HomeTab'
import QueueTab from '@/components/tabs/QueueTab'
import AlertsTab from '@/components/tabs/AlertsTab'
import ProfileTab from '@/components/tabs/ProfileTab'
import FocusMode from '@/components/tabs/FocusMode'

const APP_VERSION = '3.0.0'
const REALTIME_TABLES = [
  'active_courts',
  'player_queue',
  'pending_queue',
  'manual_previews',
  'system_config',
] as const

const EMPTY_STATE: AppState = {
  courtNames: [],
  announcement: '',
  autoMatch: false,
  globalShowPreview: true,
  enableNotify: true,
  autoApprove: false,
  enforcePlayTime: false,
  isWithinPlayTime: true,
  playStartTime: '20:00',
  playEndTime: '22:30',
  matchMode: 'smart',
  courtCount: 0,
  avgMatchDuration: 15,
  isAdmin: false,
  waiting: [],
  pending: [],
  playing: [],
  previewQueue: [],
  manualPreviews: [],
  serverTime: '',
}

const extractTimeFromId = (id: string) => {
  if (!id) return Date.now()
  const match = id.match(/-(\d{10,})/)
  return match ? parseInt(match[1], 10) : Date.now()
}

const urlBase64ToUint8Array = (base64String: string) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i)
  return outputArray
}

const isPlayerPaused = (p: any) =>
  Boolean(p?.isPaused || p?.is_paused || String(p?.name || '').includes('(พัก)'))

const Toast = Swal.mixin({
  toast: true,
  position: 'top',
  showConfirmButton: false,
  timer: 2500,
  timerProgressBar: true,
  customClass: {
    popup:
      '!bg-slate-800/90 dark:!bg-white/90 !backdrop-blur-md !border-0 !shadow-lg !rounded-full !px-4 !py-2 !w-auto !min-w-0 !mt-4',
    title: '!text-[12px] !font-bold !text-white dark:!text-slate-900 !m-0 !p-0',
    icon: '!hidden',
  },
})

export default function Home() {
  const [state, setState] = useState<AppState | null>(null)
  const [admin, setAdmin] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [fullscreen, setFullscreen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')

  const [isLoading, setIsLoading] = useState(true)
  const [isGlobalProcessing, setIsGlobalProcessing] = useState(false)
  const [connectionError, setConnectionError] = useState<string | null>(null)
  const [hasRealState, setHasRealState] = useState(false)

  const [loadingCourts, setLoadingCourts] = useState<string[]>([])
  const [myProfile, setMyProfile] = useState<{ id: string; name: string } | null>(null)
  const [searchPending, setSearchPending] = useState('')
  const [searchQueue, setSearchQueue] = useState('')
  const [selectedPending, setSelectedPending] = useState<string[]>([])
  const [matchMode, setMatchMode] = useState<MatchMode>('smart')
  const [globalPreview, setGlobalPreview] = useState(true)
  const [playStartTime, setPlayStartTime] = useState('20:00')
  const [playEndTime, setPlayEndTime] = useState('22:30')

  const [enableNotify, setEnableNotify] = useState(true)
  const enableNotifyRef = useRef(true)

  const [activeTab, setActiveTab] = useState<'home' | 'queue' | 'notifications' | 'profile'>('home')
  const [queueSubTab, setQueueSubTab] = useState<'waiting' | 'pending'>('waiting')
  const [notifyHistory, setNotifyHistory] = useState<
    { id: number; title: string; body: string; time: string; isRead: boolean }[]
  >([])
  const [myPlayHistory, setMyPlayHistory] = useState<any[]>([])

  const [capsuleAlert, setCapsuleAlert] = useState<{
    title: string
    body: string
    visible: boolean
    onClick?: () => void
  }>({ title: '', body: '', visible: false })

  const [isCourtManagerOpen, setIsCourtManagerOpen] = useState(false)
  const [newCourtName, setNewCourtName] = useState('')

  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false)
  const [adminPinInput, setAdminPinInput] = useState('')
  const [adminPinError, setAdminPinError] = useState<string | null>(null)
  const [isSubmittingPin, setIsSubmittingPin] = useState(false)

  const [showStaleSessionModal, setShowStaleSessionModal] = useState(false)
  const [swapSource, setSwapSource] = useState<{ matchId: string; playerId: string } | null>(null)

  const wakeLockRef = useRef<any>(null)
  const [isAwake, setIsAwake] = useState(false)
  const [notifyPerm, setNotifyPerm] = useState<string>('default')
  const [onlineCount, setOnlineCount] = useState<number>(1)

  const isConfirmingMatchRef = useRef(false)
  const prevStatusRef = useRef<string>('idle')
  const refreshInFlightRef = useRef<Promise<void> | null>(null)
  const refreshSeqRef = useRef(0)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const realtimeConnectedRef = useRef(false)

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      localStorage.setItem('theme', next)
      document.documentElement.classList.toggle('dark', next === 'dark')
      return next
    })
  }

  // Server is the Single Source of Truth for previewQueue and manualPreviews
  const previewQueue: PreviewMatch[] = globalPreview ? state?.previewQueue || [] : []
  const manualPreviews: PreviewMatch[] = state?.manualPreviews || []
  const autoMatches: PreviewMatch[] = previewQueue.filter((m) => !m.isManual)

  const activeWaiting = (state?.waiting || []).filter((p) => !isPlayerPaused(p))
  const myWaitIndex = activeWaiting.findIndex((p) => p.id === myProfile?.id)
  const myPending = state?.pending?.find((p) => p.id === myProfile?.id)
  const myQueueData = state?.waiting?.find((p) => p.id === myProfile?.id)

  const myActiveCourt = state?.playing?.find(
    (c) =>
      c.p1Id === myProfile?.id ||
      c.p2Id === myProfile?.id ||
      c.p3Id === myProfile?.id ||
      c.p4Id === myProfile?.id
  )
  const amIPlaying = !!myActiveCourt
  const playDurationMs = myActiveCourt ? Date.now() - new Date(myActiveCourt.startTime).getTime() : 0

  const courtsCount = state?.courtCount && state.courtCount > 0 ? state.courtCount : 1
  const avgMatchDuration =
    state?.avgMatchDuration && state.avgMatchDuration > 0 ? state.avgMatchDuration : 15

  const estWaitMins = (() => {
    if (myWaitIndex === -1 || !myProfile) return 0
    const teamIndex = Math.floor(myWaitIndex / 4)
    const groupsToCollect = teamIndex + 1

    const courtRemaining = (state?.playing || []).map((c) => {
      const elapsed = (Date.now() - new Date(c.startTime).getTime()) / 60000
      return Math.max(avgMatchDuration - elapsed, 0)
    })

    while (courtRemaining.length < courtsCount) courtRemaining.push(0)

    const timeline = courtRemaining.sort((a, b) => a - b)
    let estimatedFinish = 0

    for (let i = 0; i < groupsToCollect; i++) {
      const nextAvailable = timeline.shift() ?? 0
      const finishTime = nextAvailable + avgMatchDuration
      timeline.push(finishTime)
      timeline.sort((a, b) => a - b)
      if (i === groupsToCollect - 1) estimatedFinish = finishTime
    }
    return Math.max(1, Math.ceil(estimatedFinish))
  })()

  const getSkillColor = (skill: number | undefined) => {
    switch (skill) {
      case 1:
        return 'bg-slate-500 text-white border-slate-600'
      case 2:
        return 'bg-emerald-600 text-white border-emerald-700'
      case 3:
        return 'bg-sky-600 text-white border-sky-700'
      case 4:
        return 'bg-rose-600 text-white border-rose-700'
      case 5:
        return 'bg-violet-600 text-white border-violet-700'
      default:
        return 'bg-slate-300 text-slate-800 border-slate-400'
    }
  }

  const getMySkillLevel = () => {
    if (myQueueData) return myQueueData.skill
    if (myPending) return myPending.skill
    if (myActiveCourt) {
      if (myActiveCourt.p1Id === myProfile?.id) return myActiveCourt.p1Skill
      if (myActiveCourt.p2Id === myProfile?.id) return myActiveCourt.p2Skill
      if (myActiveCourt.p3Id === myProfile?.id) return myActiveCourt.p3Skill
      if (myActiveCourt.p4Id === myProfile?.id) return myActiveCourt.p4Skill
    }
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('myProfileSkill')
      if (stored) return Number(stored)
    }
    return 0
  }

  const getSkillName = (s: number) =>
    ['มือใหม่แกะกล่อง', 'มือใหม่เริ่มมีทรง', 'มือกลางมีพื้นฐาน', 'มือตึงสายคุมเกมส์', 'มือปีศาจ'][
      Math.max(1, Math.min(5, Math.ceil(s || 0))) - 1
    ] || 'ไม่ระบุ'

  const withTimeout = async <T,>(p: Promise<T>, ms: number, label: string): Promise<T> => {
    let t: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<T>((_, reject) => {
      t = setTimeout(() => reject(new Error(`Timeout: ${label} (${ms}ms)`)), ms)
    })
    try {
      return await Promise.race([p, timeout])
    } finally {
      if (t) clearTimeout(t)
    }
  }

  const fetchWithTimeout = async (url: string, options: RequestInit, ms: number) => {
    const controller = new AbortController()
    const t = setTimeout(() => controller.abort(), ms)
    try {
      return await fetch(url, { ...options, signal: controller.signal })
    } finally {
      clearTimeout(t)
    }
  }

  const persistNotifyHistory = useCallback(
    (
      updater: (
        prev: { id: number; title: string; body: string; time: string; isRead: boolean }[]
      ) => { id: number; title: string; body: string; time: string; isRead: boolean }[]
    ) => {
      setNotifyHistory((prev) => {
        const next = updater(prev).slice(0, 50)
        try {
          localStorage.setItem('badminton_notify_history', JSON.stringify(next))
        } catch {}
        return next
      })
    },
    []
  )

  const addNotification = useCallback(
    (title: string, body: string) => {
      persistNotifyHistory((prev) => [
        {
          id: Date.now() + Math.floor(Math.random() * 1000),
          title,
          body,
          time: new Date().toLocaleTimeString('th-TH', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          isRead: false,
        },
        ...prev,
      ])
    },
    [persistNotifyHistory]
  )

  const playAlertSound = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(880, ctx.currentTime)
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.12)
      gain.gain.setValueAtTime(0.08, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start()
      osc.stop(ctx.currentTime + 0.36)
    } catch {}
  }

  const refresh = useCallback(async (showLoader = false, forceClearCache = false) => {
    if (!forceClearCache && refreshInFlightRef.current) {
      return refreshInFlightRef.current
    }

    const seq = ++refreshSeqRef.current
    if (showLoader) {
      setIsGlobalProcessing(true)
      setIsLoading(true)
    }

    const run = (async () => {
      try {
        const headers: HeadersInit | undefined = forceClearCache
          ? { 'Cache-Control': 'no-cache, no-store, must-revalidate', Pragma: 'no-cache' }
          : undefined
        const res = await fetch('/api/state', { cache: 'no-store', headers })
        const d = await res.json().catch(() => ({}))

        if (seq !== refreshSeqRef.current) return

        if (!res.ok || d?.error) {
          setConnectionError(
            d?.message || 'ไม่สามารถเชื่อมต่อข้อมูลสนามได้ในขณะนี้ (ตรวจสอบการตั้งค่า Supabase หรืออินเทอร์เน็ต)'
          )
          setHasRealState(false)
          setState((prev) => prev ?? EMPTY_STATE)
          return
        }

        setConnectionError(null)
        setHasRealState(true)
        setState(d as AppState)
        setAdmin(Boolean(d.isAdmin))
        if (d.globalShowPreview !== undefined) setGlobalPreview(Boolean(d.globalShowPreview))
        if (d.playStartTime) setPlayStartTime(d.playStartTime)
        if (d.playEndTime) setPlayEndTime(d.playEndTime)
        if (d.matchMode) setMatchMode(d.matchMode)

        const notifyVal =
          d.enableNotify !== undefined ? d.enableNotify === 'true' || d.enableNotify === true : true
        setEnableNotify(notifyVal)
        enableNotifyRef.current = notifyVal
      } catch {
        if (seq !== refreshSeqRef.current) return
        setConnectionError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง')
        setHasRealState(false)
        setState((prev) => prev ?? EMPTY_STATE)
      } finally {
        if (showLoader) {
          setIsLoading(false)
          setIsGlobalProcessing(false)
        }
      }
    })()

    refreshInFlightRef.current = run
    try {
      await run
    } finally {
      if (refreshInFlightRef.current === run) {
        refreshInFlightRef.current = null
      }
    }
  }, [])

  const scheduleRefresh = useCallback(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null
      refresh(false)
    }, 600)
  }, [refresh])

  const fetchProfileHistory = useCallback(async (profileOverride?: { id: string; name: string } | null) => {
    const target = profileOverride ?? myProfile
    if (!target?.id) return
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 10)
    try {
      const res = await fetch(
        `/api/report?date=${encodeURIComponent(today)}&playerId=${encodeURIComponent(target.id)}`,
        { cache: 'no-store' }
      )
      if (res.ok) {
        const data = await res.json()
        setMyPlayHistory(data.tableData || [])
      }
    } catch {}
  }, [myProfile])

  const handleTabClick = useCallback(
    (tab: 'home' | 'queue' | 'notifications' | 'profile') => {
      setActiveTab(tab)
      if (tab === 'profile') {
        fetchProfileHistory()
      }
      if (tab === 'notifications') {
        persistNotifyHistory((prev) => prev.map((n) => (n.isRead ? n : { ...n, isRead: true })))
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [fetchProfileHistory, persistNotifyHistory]
  )

  const triggerNotification = useCallback(
    async (title: string, body: string, vibratePattern: number[], targetTab?: 'home' | 'queue') => {
      if (!enableNotifyRef.current) return

      playAlertSound()
      addNotification(title, body)

      try {
        if ('vibrate' in navigator) navigator.vibrate(vibratePattern)
      } catch {}

      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          // Use ServiceWorkerRegistration.showNotification first (required on Android Chrome)
          const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/') : null
          if (reg && 'showNotification' in reg) {
            await reg.showNotification(title, {
              body,
              icon: '/icon.png',
              badge: '/icon.png',
              data: { url: targetTab ? `/?tab=${targetTab}` : '/?tab=home' },
            })
          } else {
            const n = new Notification(title, { body, icon: '/icon.png', badge: '/icon.png' })
            n.onclick = () => {
              window.focus()
              if (targetTab) handleTabClick(targetTab)
            }
            setTimeout(() => n.close(), 8000)
          }
        } catch {}
      }

      setCapsuleAlert({
        title,
        body,
        visible: true,
        onClick: () => targetTab && handleTabClick(targetTab),
      })
      setTimeout(() => setCapsuleAlert((prev) => ({ ...prev, visible: false })), 6000)
    },
    [addNotification, handleTabClick]
  )

  // Local status transition alerts (in-app / foreground)
  useEffect(() => {
    if (!myProfile || !hasRealState || !state || !enableNotifyRef.current) return

    const isPlaying = amIPlaying
    const isInPreview = previewQueue.some((m) =>
      m.teams.flat().some((p) => String(p.id) === String(myProfile.id))
    )
    const isApproaching = myWaitIndex >= 0 && myWaitIndex < 8

    let currentStatus = 'waiting'
    if (isPlaying) currentStatus = 'playing'
    else if (isInPreview) currentStatus = 'preview'
    else if (isApproaching) currentStatus = 'approaching'

    if (currentStatus !== prevStatusRef.current) {
      if (currentStatus === 'approaching' && prevStatusRef.current === 'waiting') {
        triggerNotification(
          'ใกล้ถึงคิวของคุณแล้ว!',
          'คุณอยู่ใน 8 คิวแรก เตรียมตัววอร์มร่างกายได้เลย',
          [200, 100, 200],
          'queue'
        )
      } else if (
        currentStatus === 'preview' &&
        prevStatusRef.current !== 'preview' &&
        prevStatusRef.current !== 'playing'
      ) {
        triggerNotification(
          'ถึงคิวของคุณแล้ว!',
          'รายชื่อถูกจัดลงคิวถัดไปเตรียมลงสนาม กรุณาสแตนด์บาย',
          [300, 100, 300],
          'home'
        )
      } else if (currentStatus === 'playing' && prevStatusRef.current !== 'idle') {
        triggerNotification(
          `ลงสนามได้เลย · ${myActiveCourt?.court || ''}`,
          'ถึงรอบลงสนามของคุณแล้ว ตรวจสอบคู่แข่งที่หน้าสนาม',
          [400, 150, 400],
          'home'
        )
      }
      prevStatusRef.current = currentStatus
    }
  }, [state, hasRealState, myProfile, myWaitIndex, previewQueue, amIPlaying, myActiveCourt, triggerNotification])

  // Initial load + Debounced Scoped Realtime + Adaptive Fallback Polling + SW push listener
  useEffect(() => {
    const savedTheme = (localStorage.getItem('theme') as 'light' | 'dark') || 'light'
    setTheme(savedTheme)
    document.documentElement.classList.toggle('dark', savedTheme === 'dark')

    try {
      const savedProfile = localStorage.getItem('myProfile')
      if (savedProfile) setMyProfile(JSON.parse(savedProfile))
    } catch {}

    try {
      const savedNotify = localStorage.getItem('badminton_notify_history')
      if (savedNotify) setNotifyHistory(JSON.parse(savedNotify))
    } catch {}

    if ('Notification' in window) {
      setNotifyPerm(Notification.permission)
    }

    // Listen to Service Worker push messages to sync AlertsTab history
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED') {
        addNotification(event.data.title || 'Badminton Club', event.data.body || '')
      }
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage)
    }

    refresh(true)

    // Scoped Realtime: listen ONLY to the 5 state tables + 600ms debounce
    let stateChannel: any = null
    let presenceChannel: any = null
    let pollTimer: ReturnType<typeof setInterval> | null = null

    const restartPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
      }
      if (document.hidden) return
      // 45s fallback when Realtime is connected, 15s when disconnected (never 5s hammering!)
      const pollMs = realtimeConnectedRef.current ? 45000 : 15000
      pollTimer = setInterval(() => {
        if (!document.hidden) refresh(false)
      }, pollMs)
    }

    if (supabase) {
      let ch = supabase.channel('badminton-state-sync')
      for (const tbl of REALTIME_TABLES) {
        ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: tbl }, () => {
          scheduleRefresh()
        })
      }
      stateChannel = ch.subscribe((status: string) => {
        realtimeConnectedRef.current = status === 'SUBSCRIBED'
        restartPolling()
      })

      // Online counter via Supabase Realtime Presence (ZERO DB writes!)
      const presenceKey = `client-${Math.random().toString(36).slice(2, 10)}`
      presenceChannel = supabase.channel('badminton-online-presence', {
        config: { presence: { key: presenceKey } },
      })
      presenceChannel
        .on('presence', { event: 'sync' }, () => {
          const presenceState = presenceChannel.presenceState()
          const count = Object.keys(presenceState || {}).length
          if (count > 0) setOnlineCount(count)
        })
        .subscribe(async (status: string) => {
          if (status === 'SUBSCRIBED') {
            await presenceChannel.track({ online_at: new Date().toISOString() }).catch(() => null)
          }
        })
    } else {
      // Lightweight fallback if Supabase client isn't configured yet
      fetch('/api/online')
        .then((r) => r.json())
        .then((d) => {
          if (d?.online) setOnlineCount(d.online)
        })
        .catch(() => null)
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (pollTimer) {
          clearInterval(pollTimer)
          pollTimer = null
        }
      } else {
        refresh(false)
        restartPolling()
      }
    }

    restartPolling()
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      if (pollTimer) clearInterval(pollTimer)
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage)
      }
      if (supabase && stateChannel) supabase.removeChannel(stateChannel)
      if (supabase && presenceChannel) supabase.removeChannel(presenceChannel)
    }
  }, [refresh, scheduleRefresh, addNotification])

  // Stale session guard: NEVER trigger during connection error or before real state loads
  useEffect(() => {
    if (!myProfile || !hasRealState || !state || connectionError) {
      setShowStaleSessionModal(false)
      return
    }

    const isInWaiting = (state.waiting || []).some((p) => p.id === myProfile.id)
    const isInPending = (state.pending || []).some((p) => p.id === myProfile.id)
    const isPlaying = (state.playing || []).some(
      (c) =>
        c.p1Id === myProfile.id ||
        c.p2Id === myProfile.id ||
        c.p3Id === myProfile.id ||
        c.p4Id === myProfile.id
    )

    setShowStaleSessionModal(!isInWaiting && !isInPending && !isPlaying)
  }, [state, hasRealState, connectionError, myProfile])

  // Admin config helper
  const saveConfigKey = async (key: string, value: string, successMsg?: string) => {
    setIsGlobalProcessing(true)
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', key, value }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'บันทึกการตั้งค่าไม่สำเร็จ (ตรวจสอบสิทธิ์แอดมิน)' })
        return null
      }
      await refresh(false, true)
      if (successMsg) Toast.fire({ title: successMsg })
      return data
    } catch {
      Toast.fire({ title: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' })
      return null
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const toggleGlobalPreviewState = async (checked: boolean) => {
    setGlobalPreview(checked)
    if (admin) {
      await saveConfigKey('GlobalShowPreview', String(checked), 'อัปเดตการแสดงคิวถัดไปแล้ว')
    }
  }

  const toggleEnableNotify = async (checked: boolean) => {
    setEnableNotify(checked)
    enableNotifyRef.current = checked
    if (admin) {
      await saveConfigKey(
        'EnableNotify',
        String(checked),
        `${checked ? 'เปิด' : 'ปิด'}ระบบแจ้งเตือนและแถบประกาศแล้ว`
      )
    }
  }

  const toggleAutoMatch = async (checked: boolean) => {
    if (!admin) return
    const data = await saveConfigKey(
      'AutoMatch',
      String(checked),
      checked ? 'เปิดระบบ Auto Match บนเซิร์ฟเวอร์แล้ว' : 'ปิดระบบ Auto Match แล้ว'
    )
    if (checked && data?.autoMatched > 0) {
      Toast.fire({ title: `เปิด Auto Match และปล่อยคิวลงสนาม ${data.autoMatched} คอร์ทแล้ว` })
    }
  }

  const toggleAutoApprove = async (checked: boolean) => {
    if (!admin) return
    await saveConfigKey(
      'AutoApprove',
      String(checked),
      checked ? 'เปิดอนุมัติพนักงานเก่าอัตโนมัติแล้ว' : 'ปิดอนุมัติอัตโนมัติแล้ว'
    )
  }

  const toggleEnforcePlayTime = async (checked: boolean) => {
    if (!admin) return
    await saveConfigKey(
      'EnforcePlayTime',
      String(checked),
      checked ? 'เปิดบังคับเวลาเปิด-ปิดก๊วนแล้ว' : 'ปิดการบังคับเวลาเปิด-ปิดก๊วนแล้ว'
    )
  }

  const updateMatchMode = async (mode: MatchMode) => {
    setMatchMode(mode)
    if (!admin) return
    await saveConfigKey('MatchMode', mode, `เปลี่ยนโหมดจัดคิวเป็น ${mode} แล้ว`)
  }

  const savePlayTime = async () => {
    if (!admin) return
    setIsGlobalProcessing(true)
    try {
      const r1 = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', key: 'PlayStartTime', value: playStartTime }),
      })
      const r2 = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', key: 'PlayEndTime', value: playEndTime }),
      })
      if (!r1.ok || !r2.ok) {
        Toast.fire({ title: 'บันทึกเวลาเปิดก๊วนไม่สำเร็จ' })
        return
      }
      await refresh(false, true)
      Toast.fire({ title: `บันทึกเวลาเปิดก๊วน ${playStartTime} - ${playEndTime} แล้ว` })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  // Real server-side auto-match trigger for Admin
  const executeAutoMatch = async () => {
    if (!admin) return
    setIsGlobalProcessing(true)
    try {
      const res = await fetch('/api/match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: matchMode }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.status === 'error') {
        Toast.fire({ title: data?.message || 'ไม่สามารถปล่อยคิวอัตโนมัติได้' })
        return
      }
      await refresh(false, true)
      Toast.fire({ title: data?.message || 'ดำเนินการเรียบร้อย' })
    } catch {
      Toast.fire({ title: 'เกิดข้อผิดพลาดระหว่างเชื่อมต่อ' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const executePlayerSwap = async (targetMatchId: string, targetPlayerId: string) => {
    if (!admin || !swapSource) return
    const { matchId: sourceMatchId, playerId: sourcePlayerId } = swapSource

    if (sourceMatchId === targetMatchId && sourcePlayerId === targetPlayerId) {
      setSwapSource(null)
      return
    }

    setIsGlobalProcessing(true)
    try {
      const allPreviews = [...previewQueue]
      const sMatchIdx = allPreviews.findIndex((m) => m.matchId === sourceMatchId)
      const tMatchIdx = allPreviews.findIndex((m) => m.matchId === targetMatchId)

      if (sMatchIdx === -1 || tMatchIdx === -1) {
        Toast.fire({ title: 'ไม่พบข้อมูลคิวที่ต้องการสลับ' })
        setSwapSource(null)
        return
      }

      const maxIdx = Math.max(sMatchIdx, tMatchIdx)
      const existingManualIds = new Set(manualPreviews.map((m) => m.matchId))

      for (let i = 0; i < maxIdx; i++) {
        const m = allPreviews[i]
        if (i === sMatchIdx || i === tMatchIdx) continue
        if (!existingManualIds.has(m.matchId)) {
          const timeOffset = Date.now() - 10000 + i
          const newMatchId = `U-pinned-${timeOffset}-${Math.floor(Math.random() * 10000)}`
          await fetch('/api/manual-queue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              court_name: newMatchId,
              p1_id: m.teams[0][0].id,
              p2_id: m.teams[0][1].id,
              p3_id: m.teams[1][0].id,
              p4_id: m.teams[1][1].id,
            }),
          })
        }
      }

      let pSource: any = null
      let pTarget: any = null
      let sTeamIdx = -1
      let sPlayerIdx = -1
      let tTeamIdx = -1
      let tPlayerIdx = -1

      allPreviews[sMatchIdx].teams.forEach((t, tIdx) => {
        const pIdx = t.findIndex((p) => String(p.id) === String(sourcePlayerId))
        if (pIdx > -1) {
          pSource = { ...t[pIdx] }
          sTeamIdx = tIdx
          sPlayerIdx = pIdx
        }
      })

      allPreviews[tMatchIdx].teams.forEach((t, tIdx) => {
        const pIdx = t.findIndex((p) => String(p.id) === String(targetPlayerId))
        if (pIdx > -1) {
          pTarget = { ...t[pIdx] }
          tTeamIdx = tIdx
          tPlayerIdx = pIdx
        }
      })

      if (!pSource || !pTarget) {
        Toast.fire({ title: 'ไม่พบข้อมูลผู้เล่นที่ต้องการสลับ' })
        setSwapSource(null)
        return
      }

      const sMatch = JSON.parse(JSON.stringify(allPreviews[sMatchIdx]))
      const tMatch =
        sourceMatchId === targetMatchId
          ? sMatch
          : JSON.parse(JSON.stringify(allPreviews[tMatchIdx]))

      sMatch.teams[sTeamIdx][sPlayerIdx] = pTarget
      tMatch.teams[tTeamIdx][tPlayerIdx] = pSource

      const baseTime = Date.now() - 5000
      const finalSMatchId = sMatch.matchId.startsWith('auto-')
        ? `U-swap-${baseTime + sMatchIdx}-${Math.floor(Math.random() * 10000)}`
        : sMatch.matchId
      const finalTMatchId =
        sourceMatchId !== targetMatchId
          ? tMatch.matchId.startsWith('auto-')
            ? `U-swap-${baseTime + tMatchIdx}-${Math.floor(Math.random() * 10000)}`
            : tMatch.matchId
          : finalSMatchId

      const r1 = await fetch('/api/manual-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          court_name: finalSMatchId,
          p1_id: sMatch.teams[0][0].id,
          p2_id: sMatch.teams[0][1].id,
          p3_id: sMatch.teams[1][0].id,
          p4_id: sMatch.teams[1][1].id,
        }),
      })
      if (!r1.ok) throw new Error('Swap save failed')

      if (sourceMatchId !== targetMatchId) {
        const r2 = await fetch('/api/manual-queue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            court_name: finalTMatchId,
            p1_id: tMatch.teams[0][0].id,
            p2_id: tMatch.teams[0][1].id,
            p3_id: tMatch.teams[1][0].id,
            p4_id: tMatch.teams[1][1].id,
          }),
        })
        if (!r2.ok) throw new Error('Swap save failed')
      }

      setSwapSource(null)
      await refresh(false, true)
      Toast.fire({ title: 'สลับตัวผู้เล่นเรียบร้อย' })
    } catch {
      Toast.fire({ title: 'เกิดข้อผิดพลาดในการสลับคิว' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const requestNotify = async () => {
    if (!myProfile) return Toast.fire({ title: 'กรุณา Check in ก่อนเปิดแจ้งเตือน' })
    if (!('Notification' in window)) return Toast.fire({ title: 'เบราว์เซอร์ไม่รองรับการแจ้งเตือน' })
    if (!('serviceWorker' in navigator) || !('PushManager' in window))
      return Toast.fire({ title: 'อุปกรณ์นี้ไม่รองรับ Web Push' })

    Swal.fire({
      title: 'กำลังอัปเดตการแจ้งเตือน...',
      toast: true,
      position: 'top',
      showConfirmButton: false,
      allowOutsideClick: false,
      didOpen: () => Swal.showLoading(),
    })

    try {
      let perm = Notification.permission
      if (perm === 'default') {
        perm = await withTimeout(Notification.requestPermission(), 15000, 'Notification.requestPermission')
      }
      setNotifyPerm(perm)
      if (perm !== 'granted') {
        Toast.fire({ title: 'ยังไม่ได้รับอนุญาตแจ้งเตือน' })
        return
      }

      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
      if (!vapidPublicKey) {
        Toast.fire({ title: 'ยังไม่ได้ตั้งค่า VAPID Public Key ใน .env' })
        return
      }

      const reg = await withTimeout(
        (async () => {
          const existing = await navigator.serviceWorker.getRegistration('/')
          return existing || (await navigator.serviceWorker.register('/sw.js', { scope: '/' }))
        })(),
        15000,
        'serviceWorker.register'
      )

      let sub = await withTimeout(reg.pushManager.getSubscription(), 10000, 'pushManager.getSubscription')
      if (!sub) {
        sub = await withTimeout(
          reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          }),
          20000,
          'pushManager.subscribe'
        )
      }

      const res = await fetchWithTimeout(
        '/api/webpush',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'subscribe', subscription: sub, userId: myProfile.id }),
        },
        15000
      )

      const data = await res.json().catch(() => ({} as any))
      if (!res.ok) {
        Toast.fire({ title: `อัปเดตไม่สำเร็จ: ${data?.error || res.status}` })
        return
      }

      Toast.fire({ title: 'เปิดรับแจ้งเตือนบนอุปกรณ์เรียบร้อย' })
    } catch (e: any) {
      Toast.fire({ title: `ทำรายการไม่สำเร็จ: ${e?.message || 'Unknown error'}` })
    } finally {
      Swal.close()
    }
  }

  const toggleWakeLock = async () => {
    if (isAwake) {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release()
        } catch {}
        wakeLockRef.current = null
      }
      setIsAwake(false)
      Toast.fire({ title: 'ปิดโหมดห้ามจอดับแล้ว' })
    } else {
      try {
        if ('wakeLock' in navigator) {
          wakeLockRef.current = await (navigator as any).wakeLock.request('screen')
          setIsAwake(true)
          Toast.fire({ title: 'เปิดโหมดห้ามหน้าจอดับแล้ว' })
          wakeLockRef.current.addEventListener('release', () => setIsAwake(false))
        } else {
          Toast.fire({ title: 'เบราว์เซอร์นี้ไม่รองรับโหมดห้ามจอดับ' })
        }
      } catch (err: any) {
        Toast.fire({ title: `ล็อกหน้าจอไม่ได้: ${err.message}` })
      }
    }
  }

  const handleForceSignOut = async () => {
    if (myProfile?.id) {
      setIsGlobalProcessing(true)
      try {
        await fetch('/api/checkout', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: myProfile.id }),
        }).catch(() => null)
      } finally {
        setIsGlobalProcessing(false)
      }
    }
    localStorage.removeItem('myProfile')
    localStorage.removeItem('myProfileSkill')
    sessionStorage.removeItem('justCheckedIn')
    setMyProfile(null)
    setMyPlayHistory([])
    setShowStaleSessionModal(false)
    prevStatusRef.current = 'idle'
    await refresh(false, true)
    Toast.fire({ title: 'ออกจากระบบเรียบร้อย สามารถ Check-in ใหม่ได้ทันที' })
  }

  const clearBrowserData = () => {
    Swal.fire({
      title: 'ล้างข้อมูลเบราว์เซอร์?',
      text: 'จะลบโปรไฟล์และประวัติแจ้งเตือนในเครื่องนี้',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ล้างข้อมูล',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444',
    }).then(async (r) => {
      if (!r.isConfirmed) return
      localStorage.removeItem('myProfile')
      localStorage.removeItem('myProfileSkill')
      localStorage.removeItem('badminton_notify_history')
      sessionStorage.clear()
      setMyProfile(null)
      setMyPlayHistory([])
      setNotifyHistory([])
      setSelected([])
      setSelectedPending([])
      prevStatusRef.current = 'idle'
      await refresh(false, true)
      Toast.fire({ title: 'ล้างข้อมูลในเครื่องเรียบร้อย' })
    })
  }

  const openCourtManager = () => setIsCourtManagerOpen(true)

  const handleAddCourt = async () => {
    const trimmed = newCourtName.trim()
    if (!trimmed) return
    const currentCourts = [...(state?.courtNames || []), trimmed]
    const ok = await saveConfigKey('Courts', currentCourts.join(', '), `เพิ่มสนาม ${trimmed} แล้ว`)
    if (ok) setNewCourtName('')
  }

  const handleRemoveCourt = async (courtToRemove: string) => {
    const isCourtActive = (state?.playing || []).some((p) => p.court === courtToRemove)
    if (isCourtActive) {
      Swal.fire({
        title: 'ไม่สามารถลบสนามได้',
        text: `${courtToRemove} กำลังมีผู้เล่นใช้งานอยู่ กรุณากดจบแมตช์ก่อนลบ`,
        icon: 'warning',
        confirmButtonColor: '#059669',
        confirmButtonText: 'เข้าใจแล้ว',
      })
      return
    }

    Swal.fire({
      title: `ยืนยันลบ ${courtToRemove}?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'ลบสนาม',
      cancelButtonText: 'ยกเลิก',
    }).then(async (result) => {
      if (!result.isConfirmed) return
      const currentCourts = (state?.courtNames || []).filter((c) => c !== courtToRemove)
      await saveConfigKey('Courts', currentCourts.join(', '), `ลบสนาม ${courtToRemove} แล้ว`)
    })
  }

  const handleApproveProcess = async (p: any) => {
    const playerInDb = state?.pending?.find((pendingP) => pendingP.id === p.id) || p
    Swal.fire({
      title: 'ตรวจสอบข้อมูลก่อนอนุมัติ',
      html: `
        <div class="flex flex-col gap-3 text-left mt-2">
          <div><label class="text-[10px] font-bold text-slate-500">Employee ID</label><input id="apId" value="${playerInDb.id}" class="w-full p-2.5 border border-slate-300 rounded-lg text-sm outline-none"></div>
          <div><label class="text-[10px] font-bold text-slate-500">Display Name</label><input id="apName" value="${playerInDb.name}" class="w-full p-2.5 border border-slate-300 rounded-lg text-sm outline-none"></div>
          <div><label class="text-[10px] font-bold text-slate-500">Skill Level</label>
            <select id="apSkill" class="w-full p-2.5 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="1" ${Number(playerInDb.skill) === 1 ? 'selected' : ''}>1 (มือใหม่)</option>
              <option value="1.5" ${Number(playerInDb.skill) === 1.5 ? 'selected' : ''}>1.5 (มือใหม่ เริ่มได้)</option>
              <option value="2" ${Number(playerInDb.skill) === 2 ? 'selected' : ''}>2 (เริ่มมีทรง)</option>
              <option value="2.5" ${Number(playerInDb.skill) === 2.5 ? 'selected' : ''}>2.5 (เริ่มมีทรงแล้ว)</option>
              <option value="3" ${Number(playerInDb.skill) === 3 ? 'selected' : ''}>3 (มีพื้นฐาน)</option>
              <option value="3.5" ${Number(playerInDb.skill) === 3.5 ? 'selected' : ''}>3.5 (พื้นฐานดี)</option>
              <option value="4" ${Number(playerInDb.skill) === 4 ? 'selected' : ''}>4 (สายคุม)</option>
              <option value="4.5" ${Number(playerInDb.skill) === 4.5 ? 'selected' : ''}>4.5 (สายคุมเกมส์)</option>
              <option value="5" ${Number(playerInDb.skill) === 5 ? 'selected' : ''}>5 (มือปีศาจ)</option>
            </select>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'บันทึกและอนุมัติ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#059669',
      preConfirm: () => ({
        oldId: p.id,
        newId: (document.getElementById('apId') as HTMLInputElement).value.trim(),
        name: (document.getElementById('apName') as HTMLInputElement).value.trim(),
        skill: Number((document.getElementById('apSkill') as HTMLSelectElement).value),
      }),
    }).then(async (r) => {
      if (!r.isConfirmed || !r.value) return
      setIsGlobalProcessing(true)
      try {
        const upRes = await fetch('/api/update-player', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(r.value),
        })
        const upData = await upRes.json().catch(() => ({}))
        if (!upRes.ok || upData?.ok === false) {
          Toast.fire({ title: upData?.message || 'อัปเดตข้อมูลผู้เล่นไม่สำเร็จ' })
          return
        }

        const appRes = await fetch('/api/approve', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: r.value.newId }),
        })
        const appData = await appRes.json().catch(() => ({}))
        if (!appRes.ok || appData?.ok === false) {
          Toast.fire({ title: appData?.message || 'อนุมัติไม่สำเร็จ' })
          return
        }

        await refresh(false, true)
        Toast.fire({ title: 'อนุมัติเข้าคิวเรียบร้อย' })
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  // Atomic bulk approve in ONE single API call!
  const approveIdsBatch = async (ids: string[]) => {
    if (ids.length === 0) return
    setIsGlobalProcessing(true)
    try {
      const res = await fetch('/api/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'อนุมัติไม่สำเร็จ' })
        return
      }
      setSelectedPending([])
      await refresh(false, true)
      Toast.fire({
        title: `อนุมัติแล้ว ${data?.approvedCount ?? ids.length} คน${
          data?.autoMatched > 0 ? ` · จัดลงสนาม ${data.autoMatched} คอร์ท` : ''
        }`,
      })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const handleBulkApprove = () => approveIdsBatch(selectedPending)
  const handleApproveAllPending = () => approveIdsBatch((state?.pending || []).map((p) => p.id))

  const handleRejectPlayer = async (id: string) => {
    Swal.fire({
      title: 'ปฏิเสธคำขอ?',
      text: 'คำขอนี้จะถูกลบออกจากรายการรออนุมัติ',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'ปฏิเสธ',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444',
    }).then(async (r) => {
      if (!r.isConfirmed) return
      setIsGlobalProcessing(true)
      try {
        const res = await fetch('/api/reject', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          Toast.fire({ title: data?.message || 'ปฏิเสธคำขอไม่สำเร็จ' })
          return
        }
        await refresh(false, true)
        Toast.fire({ title: 'ปฏิเสธคำขอแล้ว' })
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  // Uses dedicated `is_paused` column (never mutates player name or rounds skill!)
  const togglePause = async (p: any) => {
    const nextPaused = !isPlayerPaused(p)
    setIsGlobalProcessing(true)
    try {
      const res = await fetch('/api/update-player', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: p.id, isPaused: nextPaused }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'อัปเดตสถานะพักคิวไม่สำเร็จ' })
        return
      }
      await refresh(false, true)
      Toast.fire({ title: nextPaused ? 'พักคิวชั่วคราวแล้ว' : 'กลับเข้าคิวปกติแล้ว' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const handleReorderPlayer = async (playerId: string, direction: 'up' | 'down') => {
    if (!admin) return
    setIsGlobalProcessing(true)
    try {
      const res = await fetch('/api/reorder', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ playerId, direction }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'เลื่อนลำดับคิวไม่สำเร็จ' })
        return
      }
      await refresh(false, true)
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const handleAdminCheckout = async (p: any) => {
    setIsGlobalProcessing(true)
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: p.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'นำออกจากคิวไม่สำเร็จ' })
        return
      }
      await refresh(false, true)
      Toast.fire({ title: `นำ ${p.name} ออกจากคิวแล้ว` })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const toggleSelect = (pId: string) => {
    if (!admin) return
    setSelected((prev) => {
      if (prev.includes(pId)) return prev.filter((x) => x !== pId)
      if (prev.length >= 4) return prev
      return [...prev, pId]
    })
  }

  const handleMatchSelected = async () => {
    if (selected.length !== 4) return Toast.fire({ title: 'กรุณาเลือกผู้เล่นให้ครบ 4 คน' })

    const selectedPlayers =
      (selected.map((id) => state?.waiting?.find((p) => p.id === id)).filter(Boolean) as Player[]) || []
    if (selectedPlayers.length !== 4) return Toast.fire({ title: 'ดึงข้อมูลผู้เล่นไม่ครบ' })

    setIsGlobalProcessing(true)
    try {
      const matchId = `M-inserted-${Date.now()}-${Math.floor(Math.random() * 10000)}`
      const res = await fetch('/api/manual-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          court_name: matchId,
          p1_id: selectedPlayers[0].id,
          p2_id: selectedPlayers[1].id,
          p3_id: selectedPlayers[2].id,
          p4_id: selectedPlayers[3].id,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'จัดทีมแทรกคิวไม่สำเร็จ' })
        return
      }
      setSelected([])
      await refresh(false, true)
      Toast.fire({ title: 'จัดทีมแทรกคิวถัดไปเรียบร้อย' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const cancelManualMatch = async (prepMatch: any) => {
    setIsGlobalProcessing(true)
    try {
      if (!prepMatch.matchId.startsWith('auto-')) {
        const res = await fetch('/api/manual-queue', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: prepMatch.dbId, court_name: prepMatch.matchId }),
        })
        if (!res.ok) {
          Toast.fire({ title: 'ยกเลิกคิวไม่สำเร็จ' })
          return
        }
      }
      await refresh(false, true)
      Toast.fire({ title: 'ยกเลิกคิวที่ล็อกไว้แล้ว' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const lockQueue = async (prepMatch: any) => {
    setIsGlobalProcessing(true)
    try {
      const baseTime = prepMatch.matchId.startsWith('auto-')
        ? Date.now()
        : extractTimeFromId(prepMatch.matchId)
      const matchId = `M-locked-${baseTime}-${Math.floor(Math.random() * 10000)}`

      if (prepMatch.dbId && !prepMatch.matchId.startsWith('auto-')) {
        await fetch('/api/manual-queue', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: prepMatch.dbId, court_name: prepMatch.matchId }),
        }).catch(() => null)
      }

      const res = await fetch('/api/manual-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          court_name: matchId,
          p1_id: prepMatch.teams[0][0].id,
          p2_id: prepMatch.teams[0][1].id,
          p3_id: prepMatch.teams[1][0].id,
          p4_id: prepMatch.teams[1][1].id,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'ล็อกคิวไม่สำเร็จ' })
        return
      }
      await refresh(false, true)
      Toast.fire({ title: 'ล็อกคิวถัดไปเรียบร้อย' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const triggerReshuffle = async (matchData?: any) => {
    const targetIndex = previewQueue.findIndex((m) => m.matchId === matchData?.matchId)
    if (targetIndex === -1) return

    setIsGlobalProcessing(true)
    try {
      const precedingMatches = previewQueue.slice(0, targetIndex)
      const existingManualIds = new Set(manualPreviews.map((m) => m.matchId))
      const pinnedPlayerIds = new Set<string>()

      for (let i = 0; i < precedingMatches.length; i++) {
        const m = precedingMatches[i]
        m.teams.flat().forEach((p) => pinnedPlayerIds.add(String(p.id)))

        if (!existingManualIds.has(m.matchId)) {
          const timeOffset = Date.now() - 10000 + i
          const newMatchId = `U-pinned-${timeOffset}-${Math.floor(Math.random() * 10000)}`
          await fetch('/api/manual-queue', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              court_name: newMatchId,
              p1_id: m.teams[0][0].id,
              p2_id: m.teams[0][1].id,
              p3_id: m.teams[1][0].id,
              p4_id: m.teams[1][1].id,
            }),
          })
        }
      }

      const availableWaiters = activeWaiting.filter((p) => !pinnedPlayerIds.has(String(p.id)))
      if (availableWaiters.length < 4) {
        Toast.fire({ title: 'ผู้เล่นรอคิวว่างไม่ครบ 4 คน ไม่สามารถสุ่มใหม่ได้' })
        return
      }

      // Fisher-Yates shuffle
      const shuffled = [...availableWaiters]
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
      }
      const bestMatch = extractBestMatch(shuffled, []) || {
        teams: [
          [shuffled[0], shuffled[1]],
          [shuffled[2], shuffled[3]],
        ],
      }

      const baseTime = matchData.matchId.startsWith('auto-')
        ? Date.now()
        : extractTimeFromId(matchData.matchId)
      const newReshuffledId = `U-reshuffle-${baseTime}-${Math.floor(Math.random() * 10000)}`

      if (matchData.dbId && !matchData.matchId.startsWith('auto-')) {
        await fetch('/api/manual-queue', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: matchData.dbId, court_name: matchData.matchId }),
        }).catch(() => null)
      }

      const saveRes = await fetch('/api/manual-queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          court_name: newReshuffledId,
          p1_id: bestMatch.teams[0][0].id,
          p2_id: bestMatch.teams[0][1].id,
          p3_id: bestMatch.teams[1][0].id,
          p4_id: bestMatch.teams[1][1].id,
        }),
      })
      if (!saveRes.ok) {
        Toast.fire({ title: 'บันทึกคิวที่สุ่มใหม่ไม่สำเร็จ' })
        return
      }

      await refresh(false, true)
      Toast.fire({ title: 'สุ่มคู่ใหม่และอัปเดตคิวแล้ว' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  // Atomic start match (server deletes manual_previews atomically only on success)
  const confirmSpecificMatch = async (matchData: any, targetCourtName?: string) => {
    if (!admin || isConfirmingMatchRef.current) return
    isConfirmingMatchRef.current = true

    const courtToLoad = targetCourtName || ''
    if (courtToLoad) setLoadingCourts((prev) => [...prev, courtToLoad])

    setIsGlobalProcessing(true)
    try {
      const ids = [
        matchData.teams[0][0].id,
        matchData.teams[0][1].id,
        matchData.teams[1][0].id,
        matchData.teams[1][1].id,
      ]

      const res = await fetch('/api/manual-match', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ids,
          court: targetCourtName || undefined,
          manualPreviewId: matchData.dbId ?? null,
          manualCourtName:
            matchData.matchId && !String(matchData.matchId).startsWith('auto-')
              ? matchData.matchId
              : null,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.status === 'error' || data?.ok === false) {
        Toast.fire({ title: data?.message || 'ส่งผู้เล่นลงสนามไม่สำเร็จ' })
        return
      }

      await refresh(false, true)
      Toast.fire({ title: `ส่งลงสนาม ${data?.court || ''} เรียบร้อย!` })
    } catch {
      Toast.fire({ title: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จระหว่างส่งลงสนาม' })
    } finally {
      isConfirmingMatchRef.current = false
      setIsGlobalProcessing(false)
      setTimeout(() => {
        if (courtToLoad) setLoadingCourts((prev) => prev.filter((c) => c !== courtToLoad))
      }, 1200)
    }
  }

  const startGame = async (courtName: string) => {
    setIsGlobalProcessing(true)
    try {
      const res = await fetch('/api/start-game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ court: courtName }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok === false) {
        Toast.fire({ title: data?.message || 'เริ่มจับเวลาไม่สำเร็จ' })
        return
      }
      await refresh(false, true)
      Toast.fire({ title: 'เริ่มจับเวลาใหม่แล้ว' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const openCheckIn = () => {
    Swal.fire({
      title: 'Check In เข้าคิว',
      html: `
        <style> .swal2-container .swal2-popup { overflow: visible !important; padding-bottom: 2rem; } </style>
        <div class="flex flex-col gap-4 text-left w-full relative">
          <input type="hidden" id="currentMode" value="search">
          <input type="hidden" id="hidId">
          <input type="hidden" id="hidName">
          <input type="hidden" id="hidSkill">

          <div class="flex p-1 bg-slate-100 rounded-lg shadow-inner gap-1">
            <button type="button" id="tabSearch" class="flex-1 py-2 text-[11px] font-bold rounded-md shadow-sm bg-white text-emerald-700 transition-all">เคยมีข้อมูล</button>
            <button type="button" id="tabNew" class="flex-1 py-2 text-[11px] font-bold rounded-md text-slate-500 hover:text-slate-700 transition-all">มาครั้งแรก</button>
            <button type="button" id="tabSync" class="flex-1 py-2 text-[11px] font-bold rounded-md text-rose-500 hover:text-rose-700 transition-all">กู้คืนโปรไฟล์</button>
          </div>

          <div id="secSearch" class="flex flex-col gap-2 min-h-[180px]">
             <label class="text-[10px] font-bold text-slate-500 block uppercase">ค้นหาด้วยชื่อ หรือ รหัสพนักงาน</label>
             <div class="flex gap-2 relative">
                <input id="swSearch" class="w-full p-3 border border-emerald-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-emerald-500 outline-none placeholder-slate-400" placeholder="พิมพ์ชื่อ หรือรหัส..." autocomplete="off">
                <button id="swClearBtn" type="button" class="bg-slate-200 hover:bg-slate-300 text-slate-600 font-bold px-3 rounded-lg shadow-sm hidden transition">✕</button>
             </div>

             <div id="swTableContainer" class="w-full bg-white border border-slate-200 shadow-sm rounded-lg hidden max-h-48 overflow-y-auto mt-1"></div>

             <div id="searchSelectedPreview" class="hidden mt-2 p-4 bg-emerald-50 border border-emerald-200 rounded-xl shadow-sm text-sm">
                <div class="text-[10px] text-emerald-600 font-black mb-2 tracking-widest uppercase">เลือกผู้เล่นนี้แล้ว</div>
                <div class="flex justify-between items-center bg-white p-2 rounded-lg shadow-sm">
                  <div class="flex flex-col">
                    <span id="previewName" class="font-bold text-slate-700 text-base"></span>
                    <span id="previewId" class="text-[10px] font-mono text-slate-400"></span>
                  </div>
                  <span id="previewSkill" class="bg-emerald-600 text-white text-[10px] px-2.5 py-1 rounded-md font-bold shadow-sm"></span>
                </div>
                <p class="text-[10px] text-slate-500 mt-3 text-center">กดปุ่ม Check In ด้านล่างเพื่อเข้าคิวได้เลย</p>
             </div>
          </div>

          <div id="secNew" class="hidden flex-col gap-3 min-h-[180px]">
              <label class="flex items-center gap-2 text-sm font-bold text-slate-600 bg-amber-50 border border-amber-200 p-3 rounded-lg cursor-pointer hover:bg-amber-100 transition shadow-sm">
                <input type="checkbox" id="swGuest" class="w-4 h-4 text-amber-600"> <span class="flex flex-col">Guest <span class="text-[10px] font-normal text-slate-500">ไม่มีรหัสพนักงาน ระบบจะออกรหัส Guest ให้อัตโนมัติ</span></span>
              </label>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-1">
                  <div>
                      <label class="text-[10px] font-bold text-slate-500 mb-1 block uppercase">Employee No. (รหัสพนักงาน)</label>
                      <input id="swID" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="เช่น 12345" value="${myProfile?.id && !myProfile.id.startsWith('9') ? myProfile.id : ''}">
                  </div>
                  <div>
                      <label class="text-[10px] font-bold text-slate-500 mb-1 block uppercase">Display Name (ชื่อเล่น)</label>
                      <input id="swName" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="ชื่อเล่น" value="${myProfile?.name || ''}">
                  </div>
              </div>

              <div class="mt-1">
                  <label class="text-[10px] font-bold text-slate-500 mb-1 block uppercase">Level (เลือกระดับฝีมือตามจริง)</label>
                  <select id="swSkill" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-emerald-500 outline-none">
                    <option value="1">1 (มือใหม่แกะกล่อง)</option>
                    <option value="2" selected>2 (มือใหม่เริ่มมีทรง)</option>
                    <option value="3">3 (มือกลาง มีพื้นฐาน)</option>
                    <option value="4">4 (มือตึง สายคุมเกมส์)</option>
                    <option value="5">5 (มือปีศาจ)</option>
                  </select>
              </div>
          </div>

          <div id="secSync" class="hidden flex-col gap-2 min-h-[180px]">
             <div class="bg-rose-50 border border-rose-200 p-3 rounded-lg mb-2">
                <p class="text-xs text-rose-700 font-bold mb-1">ใช้เมื่อมีชื่ออยู่ในคิวแล้ว</p>
                <p class="text-[10px] text-rose-600 leading-tight">กรณีเปลี่ยนมือถือหรือล้างแคช ค้นหาชื่อเพื่อผูกโปรไฟล์กลับโดยไม่ต้องต่อคิวใหม่</p>
             </div>
             <input id="syncSearchInput" class="w-full p-3 border border-rose-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-rose-500 outline-none placeholder-slate-400" placeholder="ค้นหาชื่อในคิว..." autocomplete="off">
             <div id="syncTableContainer" class="w-full bg-white border border-slate-200 shadow-sm rounded-lg hidden max-h-48 overflow-y-auto mt-1"></div>
          </div>
        </div>
      `,
      didOpen: () => {
        const currentMode = document.getElementById('currentMode') as HTMLInputElement
        const tabSearch = document.getElementById('tabSearch') as HTMLButtonElement
        const tabNew = document.getElementById('tabNew') as HTMLButtonElement
        const tabSync = document.getElementById('tabSync') as HTMLButtonElement
        const secSearch = document.getElementById('secSearch') as HTMLDivElement
        const secNew = document.getElementById('secNew') as HTMLDivElement
        const secSync = document.getElementById('secSync') as HTMLDivElement

        const switchTab = (mode: string) => {
          currentMode.value = mode
          tabSearch.className =
            mode === 'search'
              ? 'flex-1 py-2 text-[11px] font-bold rounded-md shadow-sm bg-white text-emerald-700 transition-all'
              : 'flex-1 py-2 text-[11px] font-bold rounded-md text-slate-500 hover:text-slate-700 transition-all bg-transparent shadow-none'
          tabNew.className =
            mode === 'new'
              ? 'flex-1 py-2 text-[11px] font-bold rounded-md shadow-sm bg-white text-emerald-700 transition-all'
              : 'flex-1 py-2 text-[11px] font-bold rounded-md text-slate-500 hover:text-slate-700 transition-all bg-transparent shadow-none'
          tabSync.className =
            mode === 'sync'
              ? 'flex-1 py-2 text-[11px] font-bold rounded-md shadow-sm bg-rose-500 text-white transition-all'
              : 'flex-1 py-2 text-[11px] font-bold rounded-md text-rose-500 hover:text-rose-700 transition-all bg-transparent shadow-none'

          secSearch.classList.toggle('hidden', mode !== 'search')
          secSearch.classList.toggle('flex', mode === 'search')
          secNew.classList.toggle('hidden', mode !== 'new')
          secNew.classList.toggle('flex', mode === 'new')
          secSync.classList.toggle('hidden', mode !== 'sync')
          secSync.classList.toggle('flex', mode === 'sync')
        }

        tabSearch.onclick = () => switchTab('search')
        tabNew.onclick = () => switchTab('new')
        tabSync.onclick = () => switchTab('sync')

        const swSearch = document.getElementById('swSearch') as HTMLInputElement
        const swTableContainer = document.getElementById('swTableContainer') as HTMLDivElement
        const swClearBtn = document.getElementById('swClearBtn') as HTMLButtonElement
        const searchSelectedPreview = document.getElementById('searchSelectedPreview') as HTMLDivElement
        const hidId = document.getElementById('hidId') as HTMLInputElement
        const hidName = document.getElementById('hidName') as HTMLInputElement
        const hidSkill = document.getElementById('hidSkill') as HTMLInputElement

        const lockFields = (p: any) => {
          hidId.value = p.id
          hidName.value = p.name
          hidSkill.value = String(p.skill ?? 2)
          document.getElementById('previewId')!.textContent = 'ID: ' + p.id
          document.getElementById('previewName')!.textContent = p.name
          document.getElementById('previewSkill')!.textContent = 'Lv ' + (p.skill ?? 2)
          searchSelectedPreview.classList.remove('hidden')
          swSearch.classList.add('hidden')
          swTableContainer.classList.add('hidden')
          swClearBtn.classList.remove('hidden')
        }

        const unlockFields = () => {
          hidId.value = ''
          hidName.value = ''
          hidSkill.value = ''
          searchSelectedPreview.classList.add('hidden')
          swSearch.classList.remove('hidden')
          swSearch.value = ''
          swClearBtn.classList.add('hidden')
          swTableContainer.innerHTML = ''
          swSearch.focus()
        }

        swClearBtn.addEventListener('click', unlockFields)

        let timeout: ReturnType<typeof setTimeout>
        swSearch.addEventListener('input', () => {
          clearTimeout(timeout)
          swTableContainer.innerHTML = ''
          if (swSearch.value.trim().length < 2) {
            swTableContainer.classList.add('hidden')
            return
          }
          timeout = setTimeout(async () => {
            try {
              const res = await fetch(`/api/player?q=${encodeURIComponent(swSearch.value.trim())}`)
              const data = await res.json()
              const playerList = Array.isArray(data)
                ? data
                : data.list || data.data || (data.found ? [data] : [])
              swTableContainer.classList.remove('hidden')
              if (playerList.length > 0) {
                const table = document.createElement('table')
                table.className = 'w-full text-left text-xs'
                table.innerHTML =
                  '<thead class="bg-slate-100 sticky top-0"><tr><th class="p-2">ID</th><th class="p-2">Name</th><th class="p-2 text-center">Lv</th><th class="p-2 text-center">Action</th></tr></thead>'
                const tbody = document.createElement('tbody')
                playerList.forEach((p: any) => {
                  const tr = document.createElement('tr')
                  tr.className = 'border-b border-slate-100 hover:bg-emerald-50 transition-colors cursor-pointer'
                  tr.onmousedown = (e) => {
                    e.preventDefault()
                    lockFields(p)
                  }
                  const tdId = document.createElement('td')
                  tdId.className = 'p-2 font-bold text-emerald-700'
                  tdId.textContent = p.id
                  const tdName = document.createElement('td')
                  tdName.className = 'p-2 font-medium'
                  tdName.textContent = p.name
                  const tdLv = document.createElement('td')
                  tdLv.className = 'p-2 text-center'
                  tdLv.innerHTML = `<span class="bg-slate-200 px-1.5 py-0.5 rounded font-bold">${p.skill ?? 2}</span>`
                  const tdAction = document.createElement('td')
                  tdAction.className = 'p-2 text-center'
                  const btn = document.createElement('button')
                  btn.type = 'button'
                  btn.className =
                    'bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded shadow-sm font-bold'
                  btn.textContent = 'เลือก'
                  tdAction.appendChild(btn)
                  tr.append(tdId, tdName, tdLv, tdAction)
                  tbody.appendChild(tr)
                })
                table.appendChild(tbody)
                swTableContainer.appendChild(table)
              } else {
                swTableContainer.innerHTML =
                  '<div class="p-4 text-center text-slate-400 text-xs">ไม่พบข้อมูลผู้เล่น<br/>(กดแท็บ "มาครั้งแรก" ด้านบนเพื่อลงทะเบียน)</div>'
              }
            } catch {}
          }, 300)
        })

        const swGuest = document.getElementById('swGuest') as HTMLInputElement
        const swID = document.getElementById('swID') as HTMLInputElement

        swGuest.addEventListener('change', (e) => {
          const isGuest = (e.target as HTMLInputElement).checked
          swID.disabled = isGuest
          if (isGuest) {
            swID.classList.add('bg-slate-100', 'cursor-not-allowed', 'opacity-50')
            swID.value = ''
          } else {
            swID.classList.remove('bg-slate-100', 'cursor-not-allowed', 'opacity-50')
          }
        })

        const syncSearchInput = document.getElementById('syncSearchInput') as HTMLInputElement
        const syncTableContainer = document.getElementById('syncTableContainer') as HTMLDivElement

        syncSearchInput.addEventListener('input', () => {
          const q = syncSearchInput.value.trim().toLowerCase()
          syncTableContainer.innerHTML = ''
          if (!q) {
            syncTableContainer.classList.add('hidden')
            return
          }
          const activeList = [
            ...(state?.waiting || []),
            ...(state?.pending || []),
            ...(state?.playing || []).flatMap((c) => [
              { id: c.p1Id, name: c.p1Name, skill: c.p1Skill },
              { id: c.p2Id, name: c.p2Name, skill: c.p2Skill },
              { id: c.p3Id, name: c.p3Name, skill: c.p3Skill },
              { id: c.p4Id, name: c.p4Name, skill: c.p4Skill },
            ]),
          ]
          const uniqueMap = new Map(activeList.map((p) => [p.id, p]))
          const matches = Array.from(uniqueMap.values()).filter(
            (p) => p.name.toLowerCase().includes(q) || String(p.id).toLowerCase().includes(q)
          )
          syncTableContainer.classList.remove('hidden')
          if (matches.length === 0) {
            syncTableContainer.innerHTML =
              '<div class="p-4 text-center text-slate-400 text-xs">ไม่พบรายชื่อในคิวตอนนี้</div>'
            return
          }
          matches.forEach((p) => {
            const row = document.createElement('div')
            row.className =
              'flex justify-between items-center p-2.5 border-b border-slate-100 hover:bg-rose-50 text-xs'
            const info = document.createElement('div')
            info.innerHTML = `<div class="font-bold text-slate-800">${p.name}</div><div class="text-[10px] text-slate-400 font-mono">ID: ${p.id}</div>`
            const btn = document.createElement('button')
            btn.type = 'button'
            btn.className = 'bg-rose-500 hover:bg-rose-600 text-white px-3 py-1 rounded font-bold'
            btn.textContent = 'Sync Device'
            btn.onclick = () => {
              const restored = { id: p.id, name: p.name }
              localStorage.setItem('myProfile', JSON.stringify(restored))
              localStorage.setItem('myProfileSkill', String(p.skill ?? 2))
              setMyProfile(restored)
              Swal.close()
              setActiveTab('home')
              Toast.fire({ title: `กู้คืนโปรไฟล์ ${p.name} เรียบร้อย` })
            }
            row.append(info, btn)
            syncTableContainer.appendChild(row)
          })
        })
      },
      showCancelButton: true,
      confirmButtonText: 'Check In',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#059669',
      preConfirm: async () => {
        const mode = (document.getElementById('currentMode') as HTMLInputElement).value
        if (mode === 'sync') {
          Swal.showValidationMessage('กรุณากดปุ่ม Sync Device ที่รายชื่อของคุณ')
          return false
        } else if (mode === 'search') {
          const id = (document.getElementById('hidId') as HTMLInputElement).value
          const name = (document.getElementById('hidName') as HTMLInputElement).value
          const skill = (document.getElementById('hidSkill') as HTMLInputElement).value
          if (!id) {
            Swal.showValidationMessage('กรุณาค้นหาและเลือกรายชื่อก่อน หรือไปที่แท็บมาครั้งแรก')
            return false
          }
          return { id, name, skill: Number(skill), isGuest: false }
        } else {
          const swGuest = document.getElementById('swGuest') as HTMLInputElement
          const idVal = (document.getElementById('swID') as HTMLInputElement).value.trim().replace(/^0+/, '')
          const nameVal = (document.getElementById('swName') as HTMLInputElement).value.trim()
          const swSkill = document.getElementById('swSkill') as HTMLSelectElement
          const isGuest = swGuest.checked

          if (!isGuest && !idVal) {
            Swal.showValidationMessage('กรุณากรอกรหัสพนักงาน หรือเลือกเป็น Guest')
            return false
          }
          if (!nameVal) {
            Swal.showValidationMessage('กรุณากรอกชื่อเล่น')
            return false
          }

          if (!isGuest) {
            try {
              const res = await fetch(`/api/player?q=${encodeURIComponent(nameVal)}`)
              const data = await res.json()
              const playerList = Array.isArray(data)
                ? data
                : data.list || data.data || (data.found ? [data] : [])
              const isDup = playerList.some(
                (p: any) => p.name && p.name.toLowerCase() === nameVal.toLowerCase() && p.id !== idVal
              )
              if (isDup) {
                Swal.showValidationMessage('ชื่อนี้มีคนใช้แล้ว กรุณาเพิ่มนามสกุลย่อหรือตัวอักษรเพื่อไม่ให้ซ้ำ')
                return false
              }
            } catch {}
          }
          return { id: isGuest ? '' : idVal, name: nameVal, skill: Number(swSkill.value), isGuest }
        }
      },
    }).then(async (r) => {
      if (!r.isConfirmed || !r.value) return

      setIsGlobalProcessing(true)
      try {
        const res = await fetch('/api/checkin', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(r.value),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.status === 'error' || data?.ok === false) {
          Toast.fire({ title: data?.message || 'Check In ไม่สำเร็จ' })
          return
        }

        const confirmedId = String(data?.id || r.value.id)
        const confirmedName = String(data?.name || r.value.name)
        const newProfile = { id: confirmedId, name: confirmedName }
        localStorage.setItem('myProfile', JSON.stringify(newProfile))
        localStorage.setItem('myProfileSkill', String(data?.skill ?? r.value.skill))
        setMyProfile(newProfile)
        setActiveTab('home')
        await refresh(false, true)

        if (data?.status === 'waiting') {
          Toast.fire({ title: 'Check In และเข้าคิวรอเรียบร้อย!' })
        } else if (data?.status === 'already_active') {
          Toast.fire({ title: 'คุณอยู่ในระบบคิวแล้ว ซิงค์โปรไฟล์ให้เรียบร้อย' })
        } else {
          Toast.fire({ title: 'Check In เรียบร้อย รอแอดมินอนุมัติเข้าคิว' })
        }
      } catch {
        Toast.fire({ title: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ' })
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  const openSignOut = () => {
    Swal.fire({
      title: 'ออกจากคิว (Sign Out)',
      html: `
        <div class="text-left text-xs mb-2 text-slate-500 font-bold uppercase tracking-wider">ยืนยันชื่อหรือรหัสพนักงานของคุณ:</div>
        <input id="soSearch" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-rose-500 outline-none" placeholder="รหัสพนักงานหรือชื่อ" value="${myProfile?.id || ''}">
      `,
      showCancelButton: true,
      confirmButtonText: 'ยืนยันออกคิว',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#ef4444',
      preConfirm: () => {
        const val = (document.getElementById('soSearch') as HTMLInputElement).value.trim()
        if (!val) {
          Swal.showValidationMessage('กรุณาระบุชื่อหรือรหัส')
          return false
        }
        return { id: val }
      },
    }).then(async (r) => {
      if (!r.isConfirmed || !r.value) return
      setIsGlobalProcessing(true)
      try {
        const res = await fetch('/api/checkout', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(r.value),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          Toast.fire({ title: data?.message || 'ออกคิวไม่สำเร็จ' })
          return
        }
        localStorage.removeItem('myProfile')
        localStorage.removeItem('myProfileSkill')
        setMyProfile(null)
        setMyPlayHistory([])
        prevStatusRef.current = 'idle'
        await refresh(false, true)
        Toast.fire({ title: 'ออกจากคิวเรียบร้อย' })
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  const openAddMember = () => {
    Swal.fire({
      title: 'เพิ่มสมาชิกเข้าคิวทันที',
      html: `
        <div class="flex flex-col gap-3 text-left">
          <div><label class="text-[10px] font-bold text-slate-500 mb-1 block uppercase">Employee No.</label><input id="amID" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="12345 (เว้นว่างเพื่อออกรหัส Guest อัตโนมัติ)"></div>
          <div><label class="text-[10px] font-bold text-slate-500 mb-1 block uppercase">Display Name</label><input id="amName" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-emerald-500 outline-none" placeholder="ชื่อเล่น"></div>
          <div><label class="text-[10px] font-bold text-slate-500 mb-1 block uppercase">Skill Level</label>
            <select id="amSkill" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm focus:ring-2 focus:ring-emerald-500 outline-none">
              <option value="1">1 (มือใหม่แกะกล่อง)</option>
              <option value="1.5">1.5</option>
              <option value="2" selected>2 (มือใหม่เริ่มมีทรง)</option>
              <option value="2.5">2.5</option>
              <option value="3">3 (มือกลาง มีพื้นฐาน)</option>
              <option value="3.5">3.5</option>
              <option value="4">4 (มือตึง สายคุมเกมส์)</option>
              <option value="4.5">4.5</option>
              <option value="5">5 (มือปีศาจ)</option>
            </select>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'เพิ่มเข้าคิว',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#059669',
      preConfirm: () => {
        const id = (document.getElementById('amID') as HTMLInputElement).value.trim().replace(/^0+/, '')
        const name = (document.getElementById('amName') as HTMLInputElement).value.trim()
        if (!name) {
          Swal.showValidationMessage('กรุณากรอกชื่อเล่น')
          return false
        }
        return {
          id,
          name,
          skill: Number((document.getElementById('amSkill') as HTMLSelectElement).value),
          isGuest: !id,
          autoApprove: true,
        }
      },
    }).then(async (r) => {
      if (!r.isConfirmed || !r.value) return
      setIsGlobalProcessing(true)
      try {
        const res = await fetch('/api/checkin', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(r.value),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          Toast.fire({ title: data?.message || 'เพิ่มสมาชิกไม่สำเร็จ' })
          return
        }
        if (data?.status === 'pending' && data?.id) {
          await fetch('/api/approve', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id: data.id }),
          })
        }
        await refresh(false, true)
        Toast.fire({ title: 'เพิ่มสมาชิกและนำเข้าคิวเรียบร้อย' })
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  // Modal-based Admin Auth (HttpOnly signed cookie, works cleanly on mobile PWA)
  const auth = () => {
    setAdminPinInput('')
    setAdminPinError(null)
    setIsAdminModalOpen(true)
  }

  const submitAdminPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!adminPinInput.trim()) {
      setAdminPinError('กรุณากรอกรหัสผ่านแอดมิน')
      return
    }
    setIsSubmittingPin(true)
    setAdminPinError(null)
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'auth', pin: adminPinInput }),
      })
      const d = await res.json().catch(() => ({}))
      if (res.ok && d.ok) {
        setIsAdminModalOpen(false)
        setAdminPinInput('')
        setAdmin(true)
        await refresh(false, true)
        Toast.fire({ title: 'เข้าสู่ระบบแอดมินเรียบร้อย' })
      } else {
        setAdminPinError(d?.message || 'รหัสผ่านแอดมินไม่ถูกต้อง')
      }
    } catch {
      setAdminPinError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้')
    } finally {
      setIsSubmittingPin(false)
    }
  }

  const logout = async () => {
    setIsGlobalProcessing(true)
    try {
      await fetch('/api/config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      })
      setAdmin(false)
      setSelected([])
      setSelectedPending([])
      setSwapSource(null)
      await refresh(false, true)
      Toast.fire({ title: 'ออกจากโหมดแอดมินแล้ว' })
    } finally {
      setIsGlobalProcessing(false)
    }
  }

  const openAdminEditPlayer = (p: any) => {
    const cleanName = String(p.name || '').replace(/\s*\(พัก\)\s*/g, '').trim()
    Swal.fire({
      title: 'แก้ไขข้อมูลผู้เล่น',
      html: `
        <div class="flex flex-col gap-3 text-left">
          <div><label class="text-[10px] font-bold text-slate-500">Employee No.</label><input id="editId" value="${p.id}" class="w-full p-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500"></div>
          <div><label class="text-[10px] font-bold text-slate-500">Display Name</label><input id="editName" value="${cleanName}" class="w-full p-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500"></div>
          <div><label class="text-[10px] font-bold text-slate-500">Skill</label>
            <select id="editSkill" class="w-full p-2 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500">
              <option value="1" ${Number(p.skill) === 1 ? 'selected' : ''}>1</option>
              <option value="1.5" ${Number(p.skill) === 1.5 ? 'selected' : ''}>1.5</option>
              <option value="2" ${Number(p.skill) === 2 ? 'selected' : ''}>2</option>
              <option value="2.5" ${Number(p.skill) === 2.5 ? 'selected' : ''}>2.5</option>
              <option value="3" ${Number(p.skill) === 3 ? 'selected' : ''}>3</option>
              <option value="3.5" ${Number(p.skill) === 3.5 ? 'selected' : ''}>3.5</option>
              <option value="4" ${Number(p.skill) === 4 ? 'selected' : ''}>4</option>
              <option value="4.5" ${Number(p.skill) === 4.5 ? 'selected' : ''}>4.5</option>
              <option value="5" ${Number(p.skill) === 5 ? 'selected' : ''}>5</option>
            </select>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'บันทึก',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#059669',
      preConfirm: () => ({
        oldId: p.id,
        newId: (document.getElementById('editId') as HTMLInputElement).value.trim(),
        name: (document.getElementById('editName') as HTMLInputElement).value.trim(),
        skill: Number((document.getElementById('editSkill') as HTMLSelectElement).value),
      }),
    }).then(async (r) => {
      if (!r.isConfirmed || !r.value) return
      setIsGlobalProcessing(true)
      try {
        const res = await fetch('/api/update-player', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(r.value),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          Toast.fire({ title: data?.message || 'บันทึกการแก้ไขไม่สำเร็จ' })
          return
        }
        await refresh(false, true)
        Toast.fire({ title: 'บันทึกการแก้ไขแล้ว' })
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  const openBroadcastModal = () => {
    Swal.fire({
      title: 'ส่งแจ้งเตือนกลุ่ม (Broadcast)',
      html: `
        <div class="flex flex-col gap-3 text-left">
          <div><label class="text-[10px] font-bold text-slate-500 uppercase">กรองวันที่ลงทะเบียนแจ้งเตือน (เว้นว่าง = ส่งทุกอุปกรณ์)</label><input type="date" id="bcDate" value="" class="w-full p-2.5 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500"></div>
          <div><label class="text-[10px] font-bold text-slate-500 uppercase">หัวข้อการแจ้งเตือน</label><input type="text" id="bcTitle" placeholder="เช่น ประกาศจากก๊วนแบดมินตัน" class="w-full p-2.5 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500"></div>
          <div><label class="text-[10px] font-bold text-slate-500 uppercase">เนื้อหา</label><textarea id="bcMessage" rows="3" placeholder="พิมพ์ข้อความที่ต้องการส่ง..." class="w-full p-2.5 border border-slate-300 rounded-lg text-sm outline-none focus:ring-2 focus:ring-emerald-500"></textarea></div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'ส่งแจ้งเตือน',
      cancelButtonText: 'ยกเลิก',
      confirmButtonColor: '#059669',
      preConfirm: () => {
        const date = (document.getElementById('bcDate') as HTMLInputElement).value
        const title = (document.getElementById('bcTitle') as HTMLInputElement).value.trim()
        const message = (document.getElementById('bcMessage') as HTMLTextAreaElement).value.trim()
        if (!title) {
          Swal.showValidationMessage('กรุณาใส่หัวข้อ')
          return false
        }
        if (!message) {
          Swal.showValidationMessage('กรุณาใส่เนื้อหา')
          return false
        }
        return { date: date || undefined, title, message }
      },
    }).then(async (r) => {
      if (!r.isConfirmed || !r.value) return
      setIsGlobalProcessing(true)
      try {
        const res = await fetch('/api/webpush', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'broadcast',
            date: r.value.date,
            title: r.value.title,
            message: r.value.message,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          Swal.fire('ไม่สามารถส่งได้', data.error || data.message || 'ไม่พบอุปกรณ์ที่ลงทะเบียน', 'info')
        } else {
          Swal.fire(
            'ส่งแจ้งเตือนเรียบร้อย',
            `ส่งถึงอุปกรณ์ ${data.count ?? 0} จากทั้งหมด ${data.total ?? 0} เครื่อง`,
            'success'
          )
        }
      } catch (e: any) {
        Swal.fire('ผิดพลาด', e.message, 'error')
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  const showDailyReportMenu = () => {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 10)
    Swal.fire({
      title: 'Daily Report',
      html: `
        <div class="mb-4 text-left">
           <label class="text-xs font-bold text-slate-500 block mb-1">เลือกวันที่:</label>
           <input type="date" id="reportDate" value="${today}" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm outline-none focus:ring-2 focus:ring-emerald-500">
        </div>
        <div id="reportContent" class="text-center py-4 text-slate-400">กำลังโหลด...</div>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: async () => {
        const fetchReport = async (date: string) => {
          document.getElementById('reportContent')!.innerHTML =
            '<div class="py-5 text-emerald-600 font-bold animate-pulse">กำลังดึงข้อมูล...</div>'
          try {
            const res = await fetch(`/api/report?date=${encodeURIComponent(date)}`)
            if (!res.ok) throw new Error('API failed')
            const data = await res.json()
            if (data.error) throw new Error(data.error)

            const blob = new Blob(['\uFEFF' + (data.csv || '')], { type: 'text/csv;charset=utf-8;' })
            const url = URL.createObjectURL(blob)

            let tableHtml = `<div class="max-h-48 overflow-y-auto text-xs mt-4 border rounded-xl shadow-inner"><table class="w-full text-left"><thead class="bg-slate-100 sticky top-0 text-slate-600"><tr><th class="p-2.5">เวลา</th><th class="p-2.5">ชื่อ</th><th class="p-2.5">รายการ</th></tr></thead><tbody>`
            ;(data.tableData || []).slice(0, 200).forEach((row: any) => {
              tableHtml += `<tr class="border-t border-slate-100"><td class="p-2 text-slate-500">${row.time}</td><td class="p-2 font-bold text-slate-700">${row.name}</td><td class="p-2 text-emerald-700">${row.action}</td></tr>`
            })
            tableHtml += `</tbody></table></div>`

            document.getElementById('reportContent')!.innerHTML = `
              <div class="grid grid-cols-2 gap-4">
                  <div class="bg-emerald-50 p-4 rounded-xl border border-emerald-100"><div class="text-3xl font-black text-emerald-700">${data.totalMatches || 0}</div><div class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">Matches</div></div>
                  <div class="bg-sky-50 p-4 rounded-xl border border-sky-100"><div class="text-3xl font-black text-sky-700">${data.totalPlayers || 0}</div><div class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">Players</div></div>
              </div>
              ${tableHtml}
              <a href="${url}" download="badminton_report_${date}.csv" class="w-full mt-4 flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-white py-3 rounded-xl text-sm font-bold shadow-md transition">
                ดาวน์โหลด CSV
              </a>
            `
          } catch {
            document.getElementById('reportContent')!.innerHTML =
              '<div class="py-5 text-rose-500 font-bold">ไม่สามารถโหลดรายงานได้</div>'
          }
        }
        const dateInput = document.getElementById('reportDate') as HTMLInputElement
        dateInput.addEventListener('change', (e) => fetchReport((e.target as HTMLInputElement).value))
        await fetchReport(today)
      },
    })
  }

  const showAnalyticsMenu = () => window.open('/analytics', '_blank')

  const exportRegisteredToday = () => {
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 10)
    Swal.fire({
      title: 'ผู้ลงทะเบียนรายวัน',
      html: `
        <div class="mb-4 text-left">
           <label class="text-xs font-bold text-slate-500 block mb-1">เลือกวันที่:</label>
           <input type="date" id="regDate" value="${today}" class="w-full p-2.5 border border-slate-300 rounded-lg shadow-inner text-sm outline-none focus:ring-2 focus:ring-emerald-500">
        </div>
        <div id="regContent" class="text-center py-4 text-slate-400">กำลังโหลด...</div>
      `,
      showConfirmButton: false,
      showCloseButton: true,
      didOpen: async () => {
        const fetchRegReport = async (date: string) => {
          document.getElementById('regContent')!.innerHTML =
            '<div class="py-5 text-emerald-600 font-bold animate-pulse">กำลังดึงข้อมูล...</div>'
          try {
            const res = await fetch('/api/player', { cache: 'no-store' })
            if (!res.ok) throw new Error('API failed')
            const data = await res.json()
            const list = Array.isArray(data) ? data : data.list || data.data || []

            const targetList = list.filter((p: any) => {
              const pDate = p.last_seen || p.timestamp || p.created_at
              if (!pDate) return false
              const localDate = new Date(pDate)
                .toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' })
                .slice(0, 10)
              return localDate === date
            })

            const uniquePlayers = Array.from(
              new Map(targetList.map((p: any) => [String(p.id), p])).values()
            ) as any[]

            let csv = '\uFEFFEmployee ID,Name,Skill,Type,Time\n'
            let tableHtml = `<div class="max-h-48 overflow-y-auto text-xs mt-4 border rounded-xl shadow-inner"><table class="w-full text-left"><thead class="bg-slate-100 sticky top-0 text-slate-600"><tr><th class="p-2.5">ID</th><th class="p-2.5">ชื่อ</th><th class="p-2.5 text-center">Lv</th><th class="p-2.5">เวลา</th></tr></thead><tbody>`

            uniquePlayers.forEach((p: any) => {
              const pDate = p.last_seen || p.timestamp || p.created_at
              const timeStr = pDate ? new Date(pDate).toLocaleTimeString('th-TH') : '-'
              const skillVal = p.latest_skill ?? p.skill ?? 2
              csv += `"${p.id}","${p.name}","${skillVal}","${p.type || 'Emp'}","${timeStr}"\n`
              tableHtml += `<tr class="border-t border-slate-100"><td class="p-2 font-mono text-slate-500">${p.id}</td><td class="p-2 font-bold text-slate-700">${p.name}</td><td class="p-2 text-center"><span class="bg-slate-200 px-2 py-0.5 rounded-md font-bold">${skillVal}</span></td><td class="p-2 text-slate-500">${timeStr}</td></tr>`
            })
            tableHtml += `</tbody></table></div>`

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
            const url = URL.createObjectURL(blob)

            document.getElementById('regContent')!.innerHTML = `
              <div class="bg-emerald-50 p-4 rounded-2xl border border-emerald-100 mb-3 text-left flex justify-between items-center">
                 <div>
                   <div class="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Registered Players</div>
                   <div class="text-3xl font-black text-emerald-700 leading-none mt-1">${uniquePlayers.length} <span class="text-sm">คน</span></div>
                 </div>
              </div>
              ${tableHtml}
              <a href="${url}" download="registered_players_${date}.csv" class="w-full mt-4 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white py-3 rounded-xl text-sm font-bold shadow-md transition">
                ดาวน์โหลด CSV
              </a>
            `
          } catch {
            document.getElementById('regContent')!.innerHTML =
              '<div class="py-5 text-rose-500 font-bold">ไม่สามารถโหลดข้อมูลได้ (ตรวจสอบสิทธิ์แอดมิน)</div>'
          }
        }
        const dateInput = document.getElementById('regDate') as HTMLInputElement
        dateInput.addEventListener('change', (e) => fetchRegReport((e.target as HTMLInputElement).value))
        await fetchRegReport(today)
      },
    })
  }

  const resetDay = () => {
    Swal.fire({
      title: 'รีเซ็ตระบบรายวัน?',
      text: 'จะล้างสนามที่กำลังเล่น คิวรอ รายการรออนุมัติ และคิวล่วงหน้าทั้งหมด',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#ef4444',
      confirmButtonText: 'ยืนยันรีเซ็ต',
      cancelButtonText: 'ยกเลิก',
    }).then(async (r) => {
      if (!r.isConfirmed) return
      setIsGlobalProcessing(true)
      try {
        const res = await fetch('/api/reset-day', { method: 'POST' })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok === false) {
          Toast.fire({ title: data?.message || 'รีเซ็ตไม่สำเร็จ' })
          return
        }
        await refresh(false, true)
        Toast.fire({ title: 'รีเซ็ตระบบรายวันเรียบร้อย' })
      } finally {
        setIsGlobalProcessing(false)
      }
    })
  }

  const myStartLogs = myPlayHistory.filter(
    (h) => h.action?.toLowerCase().includes('start') || h.action?.includes('ลงสนาม')
  )
  const realPlayCount = myStartLogs.length
  const realPlayTime = realPlayCount * avgMatchDuration

  const tabProps = {
    state,
    setState,
    admin,
    selected,
    setSelected,
    fullscreen,
    setFullscreen,
    theme,
    setTheme,
    isLoading,
    loadingCourts,
    setLoadingCourts,
    myProfile,
    setMyProfile,
    searchPending,
    setSearchPending,
    searchQueue,
    setSearchQueue,
    selectedPending,
    setSelectedPending,
    matchMode,
    updateMatchMode,
    globalPreview,
    playStartTime,
    setPlayStartTime,
    playEndTime,
    setPlayEndTime,
    manualPreviews,
    autoMatches,
    previewQueue,
    activeTab,
    setActiveTab,
    queueSubTab,
    setQueueSubTab,
    notifyHistory,
    setNotifyHistory: (next: any) => persistNotifyHistory(() => (typeof next === 'function' ? next(notifyHistory) : next)),
    myPlayHistory,
    capsuleAlert,
    setCapsuleAlert,
    isAwake,
    notifyPerm,
    activeWaiting,
    myWaitIndex,
    myPending,
    myQueueData,
    myActiveCourt,
    amIPlaying,
    playDurationMs,
    courtsCount,
    avgMatchDuration,
    estWaitMins,
    getSkillColor,
    getMySkillLevel,
    getSkillName,
    swapSource,
    setSwapSource,
    executePlayerSwap,
    enableNotify,
    toggleEnableNotify,
    toggleAutoMatch,
    toggleAutoApprove,
    toggleEnforcePlayTime,
    toggleGlobalPreviewState,
    myStartLogs,
    realPlayCount,
    realPlayTime,
    playAlertSound,
    addNotification,
    requestNotify,
    triggerNotification,
    toggleWakeLock,
    fetchProfileHistory,
    refresh,
    handleTabClick,
    clearBrowserData,
    savePlayTime,
    openCourtManager,
    handleAddCourt,
    handleRemoveCourt,
    handleApproveProcess,
    handleBulkApprove,
    handleApproveAllPending,
    handleRejectPlayer,
    togglePause,
    handleReorderPlayer,
    handleAdminCheckout,
    executeAutoMatch,
    confirmSpecificMatch,
    toggleSelect,
    handleMatchSelected,
    openCheckIn,
    openSignOut,
    openAddMember,
    auth,
    logout,
    openAdminEditPlayer,
    openBroadcastModal,
    showDailyReportMenu,
    showAnalyticsMenu,
    exportRegisteredToday,
    resetDay,
    cancelManualMatch,
    lockQueue,
    triggerReshuffle,
    startGame,
    APP_VERSION,
    connectionError,
    toggleTheme,
    onlineCount,
  }

  if (isLoading && !state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f7f6] dark:bg-[#090e14] court-surface px-4">
        <div className="flex flex-col items-center gap-4 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 rounded-3xl px-8 py-7 shadow-soft">
          <div className="w-12 h-12 border-[3px] border-emerald-200 dark:border-emerald-950 border-t-emerald-600 dark:border-t-emerald-400 rounded-full animate-spin" />
          <div className="text-center">
            <div className="text-slate-800 dark:text-slate-100 font-extrabold text-sm tracking-tight">
              Badminton Club
            </div>
            <div className="text-slate-500 dark:text-slate-400 font-medium text-xs mt-0.5">
              กำลังโหลดข้อมูลสนามและคิว...
            </div>
          </div>
        </div>
      </div>
    )
  }

  const hasAnnouncement = !!(state?.announcement && enableNotify)
  const unreadNotifyCount = notifyHistory.filter((n) => !n.isRead).length

  const MainContent = fullscreen ? (
    <FocusMode {...tabProps} />
  ) : (
    <div
      className={`min-h-screen bg-[#f4f7f6] dark:bg-[#090e14] court-surface text-slate-800 dark:text-slate-100 font-sans pb-28 transition-colors duration-300 ${
        hasAnnouncement ? 'pt-[100px]' : 'pt-[64px]'
      }`}
    >
      {/* Capsule Notification Alert */}
      <div
        className={`fixed top-16 left-1/2 -translate-x-1/2 z-[9999] transition-all duration-300 cursor-pointer ${
          capsuleAlert.visible
            ? 'opacity-100 translate-y-0 scale-100'
            : 'opacity-0 -translate-y-8 scale-95 pointer-events-none'
        }`}
        onClick={() => {
          if (capsuleAlert.onClick) capsuleAlert.onClick()
          setCapsuleAlert((prev) => ({ ...prev, visible: false }))
        }}
      >
        <div className="bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-md border border-slate-700/80 shadow-2xl rounded-2xl px-4 py-3 flex items-center gap-3 w-max max-w-[92vw]">
          <div className="bg-emerald-500/20 text-emerald-400 p-2 rounded-xl shrink-0">
            <Bell className="w-4 h-4 animate-pulse" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-white text-xs font-extrabold tracking-tight leading-snug">
              {capsuleAlert.title}
            </span>
            <span className="text-slate-300 text-[11px] font-medium leading-snug truncate">
              {capsuleAlert.body}
            </span>
          </div>
        </div>
      </div>

      {/* Top Announcement Bar */}
      {hasAnnouncement && (
        <div className="fixed top-0 left-0 right-0 h-9 bg-emerald-700 dark:bg-emerald-900/95 text-white text-xs px-4 flex items-center z-[60] border-b border-emerald-600/40">
          <div className="max-w-3xl mx-auto w-full flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-emerald-200" />
            <div className="flex-1 font-semibold truncate">{state?.announcement}</div>
            {admin && (
              <button
                onClick={async () => {
                  const { value: txt } = await Swal.fire({
                    title: 'แก้ไขประกาศด้านบน',
                    input: 'text',
                    inputValue: state?.announcement || '',
                    showCancelButton: true,
                    confirmButtonText: 'บันทึก',
                    cancelButtonText: 'ยกเลิก',
                    confirmButtonColor: '#059669',
                  })
                  if (txt !== undefined) {
                    await saveConfigKey('Announcement', String(txt), 'อัปเดตประกาศแล้ว')
                  }
                }}
                aria-label="แก้ไขประกาศ"
                className="pl-2.5 border-l border-emerald-500/60 text-emerald-100 hover:text-white transition"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top Header */}
      <header
        className={`fixed ${
          hasAnnouncement ? 'top-9' : 'top-0'
        } left-0 right-0 h-14 bg-white/85 dark:bg-[#0d141d]/85 border-b border-slate-200/80 dark:border-slate-800/80 backdrop-blur-xl z-50 transition-colors`}
      >
        <div className="max-w-3xl mx-auto h-full px-4 flex justify-between items-center gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon.png"
              alt="Badminton Club"
              className="w-8 h-8 rounded-xl shadow-sm bg-white ring-1 ring-slate-200/80 dark:ring-slate-700 shrink-0"
            />
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-extrabold text-sm text-slate-900 dark:text-white tracking-tight truncate">
                  Badminton Club
                </h1>
                {admin && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    Admin
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none mt-0.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span>ออนไลน์ {onlineCount} คน</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setFullscreen(true)}
              aria-label="เปิดหน้าจอ Live Board"
              title="Live Board (เต็มจอสำหรับทีวี/แท็บเล็ต)"
              className="h-9 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition active:scale-95 flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <Monitor className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Live Board</span>
            </button>

            <button
              onClick={toggleWakeLock}
              aria-label={isAwake ? 'ปิดโหมดห้ามจอดับ' : 'เปิดโหมดห้ามจอดับ'}
              title={isAwake ? 'โหมดห้ามจอดับ: เปิดอยู่' : 'เปิดโหมดห้ามจอดับ'}
              className={`h-9 w-9 rounded-xl flex items-center justify-center transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                isAwake
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 ring-1 ring-amber-300/70 dark:ring-amber-500/40'
                  : 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Zap className={`w-4 h-4 ${isAwake ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
              title={theme === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}
              className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 w-full relative">
        {connectionError && (
          <div
            role="alert"
            className="mt-3 mb-2 rounded-2xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 flex items-center justify-between gap-3 shadow-soft"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">ยังเชื่อมต่อฐานข้อมูลไม่ได้</p>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-300/80 mt-0.5 leading-snug">
                  {connectionError}
                </p>
              </div>
            </div>
            <button
              onClick={() => refresh(false, true)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition active:scale-95"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              ลองใหม่
            </button>
          </div>
        )}

        <HomeTab {...tabProps} />
        <QueueTab {...tabProps} />
        <AlertsTab {...tabProps} />
        <ProfileTab {...tabProps} />
      </main>

      {/* Admin PIN Login Modal (replaces window.prompt for Mobile PWA) */}
      {isAdminModalOpen && (
        <div
          className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm z-[120] flex items-center justify-center p-4"
          onClick={() => setIsAdminModalOpen(false)}
        >
          <form
            onSubmit={submitAdminPin}
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50/80 dark:bg-slate-900">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> เข้าสู่ระบบแอดมิน
              </h3>
              <button
                type="button"
                onClick={() => setIsAdminModalOpen(false)}
                aria-label="ปิดหน้าต่างเข้าสู่ระบบแอดมิน"
                className="w-8 h-8 rounded-full bg-slate-200/80 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                  Admin PIN
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    autoFocus
                    value={adminPinInput}
                    onChange={(e) => setAdminPinInput(e.target.value)}
                    placeholder="กรอกรหัสผ่านแอดมิน..."
                    className="w-full pl-10 pr-3.5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                {adminPinError && (
                  <p className="text-xs font-semibold text-rose-600 dark:text-rose-400 mt-2">
                    {adminPinError}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdminModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPin}
                  className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition"
                >
                  {isSubmittingPin ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Court Manager Modal */}
      {isCourtManagerOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4"
          onClick={() => setIsCourtManagerOpen(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50/80 dark:bg-slate-900">
              <h3 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Settings className="w-5 h-5 text-emerald-600 dark:text-emerald-400" /> จัดการสนาม
              </h3>
              <button
                onClick={() => setIsCourtManagerOpen(false)}
                aria-label="ปิดหน้าต่างจัดการสนาม"
                className="w-8 h-8 rounded-full bg-slate-200/80 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-300/80 dark:hover:bg-slate-700 transition active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <div className="flex gap-2 mb-4">
                <input
                  type="text"
                  value={newCourtName}
                  onChange={(e) => setNewCourtName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddCourt()}
                  placeholder="ชื่อสนาม (เช่น Court 5)"
                  className="flex-1 px-3.5 py-2.5 border border-slate-300 dark:border-slate-700 rounded-xl text-sm outline-none focus:ring-2 focus:ring-emerald-500 bg-white dark:bg-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400"
                />
                <button
                  onClick={handleAddCourt}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 rounded-xl font-bold text-sm shadow-sm active:scale-95 transition flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" /> เพิ่ม
                </button>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {(state?.courtNames || []).length === 0 ? (
                  <div className="text-center text-xs text-slate-400 py-6">ยังไม่มีสนามในระบบ</div>
                ) : null}
                {(state?.courtNames || []).map((c) => (
                  <div
                    key={c}
                    className="flex justify-between items-center bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 rounded-xl border border-slate-200/70 dark:border-slate-700/70"
                  >
                    <span className="font-bold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> {c}
                    </span>
                    <button
                      onClick={() => handleRemoveCourt(c)}
                      aria-label={`ลบสนาม ${c}`}
                      className="bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 p-2 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-900/60 transition active:scale-95"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stale Session Modal */}
      {showStaleSessionModal && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in zoom-in-95 duration-200">
          <div className="w-full max-w-sm p-6 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 text-center relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-24 bg-gradient-to-b from-amber-500/15 to-transparent pointer-events-none" />
            <div className="relative z-10 flex flex-col items-center">
              <div className="w-14 h-14 bg-amber-100 dark:bg-amber-500/20 rounded-2xl flex items-center justify-center mb-4">
                <AlertCircle className="w-7 h-7 text-amber-600 dark:text-amber-400" />
              </div>
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mb-1.5 tracking-tight">
                ไม่พบชื่อในระบบคิว
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
                โปรไฟล์ <span className="font-bold text-slate-900 dark:text-white">"{myProfile?.name}"</span>{' '}
                ไม่อยู่ในคิวหรือในสนามแล้ว กรุณาออกจากระบบเพื่อ Check-in ใหม่
              </p>
              <button
                onClick={handleForceSignOut}
                className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold rounded-xl transition shadow-sm flex justify-center items-center gap-2 text-sm"
              >
                ออกจากระบบและ Check-in ใหม่
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom Navigation Dock */}
      <nav
        aria-label="เมนูหลัก"
        className="fixed bottom-0 left-0 right-0 z-50 px-3 pt-2 pb-safe pointer-events-none"
      >
        <div className="max-w-md mx-auto pointer-events-auto bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 rounded-2xl px-2 py-1.5 shadow-dock grid grid-cols-4 gap-1">
          {[
            { id: 'home' as const, label: 'สนาม', icon: HomeIcon, badge: 0, dot: false },
            { id: 'queue' as const, label: 'คิว', icon: Users, badge: (state?.pending || []).length, dot: false },
            { id: 'notifications' as const, label: 'แจ้งเตือน', icon: Bell, badge: 0, dot: unreadNotifyCount > 0 },
            { id: 'profile' as const, label: 'โปรไฟล์', icon: User, badge: 0, dot: false },
          ].map(({ id, label, icon: Icon, badge, dot }) => {
            const isActive = activeTab === id
            return (
              <button
                key={id}
                onClick={() => handleTabClick(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 py-2 rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isActive
                    ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 2} />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[10px] font-extrabold rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-900">
                      {badge}
                    </span>
                  )}
                  {dot && (
                    <span className="absolute -top-0.5 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full ring-2 ring-white dark:ring-slate-900" />
                  )}
                </div>
                <span className={`text-[11px] leading-tight ${isActive ? 'font-extrabold' : 'font-semibold'}`}>
                  {label}
                </span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )

  return (
    <>
      {/* Global Processing Overlay */}
      {isGlobalProcessing && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/35 backdrop-blur-[3px] transition-all duration-200">
          <div className="bg-white dark:bg-slate-900 px-7 py-6 rounded-3xl shadow-2xl flex flex-col items-center gap-3.5 border border-slate-200/80 dark:border-slate-800 animate-in zoom-in-95">
            <div className="w-11 h-11 border-[3.5px] border-emerald-100 dark:border-slate-800 border-t-emerald-600 dark:border-t-emerald-400 rounded-full animate-spin" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide">
              กำลังดำเนินการ...
            </span>
          </div>
        </div>
      )}

      {MainContent}
    </>
  )
}
