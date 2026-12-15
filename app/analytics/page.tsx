'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BarChart3,
  Users,
  Trophy,
  Swords,
  Calendar,
  Sun,
  Moon,
  RefreshCw,
} from 'lucide-react'

export default function AnalyticsDashboard() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [dateRange, setDateRange] = useState({
    start: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 10),
    end: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }).slice(0, 10),
  })

  useEffect(() => {
    const saved = (localStorage.getItem('theme') as 'light' | 'dark') || 'light'
    setTheme(saved)
    document.documentElement.classList.toggle('dark', saved === 'dark')
  }, [])

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      localStorage.setItem('theme', next)
      document.documentElement.classList.toggle('dark', next === 'dark')
      return next
    })
  }

  const fetchData = () => {
    setLoading(true)
    setError(null)
    fetch(`/api/analytics?startDate=${dateRange.start}&endDate=${dateRange.end}`)
      .then(async (res) => {
        const d = await res.json()
        if (!res.ok || d?.error) {
          throw new Error(
            d?.error && d.error !== 'Failed'
              ? d.error
              : 'ไม่สามารถดึงข้อมูลสถิติได้ในขณะนี้ (ตรวจสอบการเชื่อมต่อ Supabase)'
          )
        }
        setData(d)
      })
      .catch((err) => {
        setError(err?.message || 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ')
        setData(null)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchData()
  }, [dateRange])

  const topPlayers = data?.topPlayers || []
  const maxVisits = Math.max(1, ...topPlayers.map((p: any) => Number(p.total_visits) || 0))

  const getRankBadge = (idx: number) => {
    if (idx === 0) return 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border-amber-300/70 dark:border-amber-500/40'
    if (idx === 1) return 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
    if (idx === 2) return 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300 border-orange-300/70 dark:border-orange-500/40'
    return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700'
  }

  return (
    <div className="min-h-screen bg-[#f4f7f6] dark:bg-[#090e14] court-surface text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-white/85 dark:bg-[#0d141d]/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>กลับหน้าสนาม</span>
            </Link>
            <h1 className="font-extrabold text-sm sm:text-base truncate flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              สถิติและรายงาน
            </h1>
          </div>

          <button
            onClick={toggleTheme}
            aria-label="สลับโหมดสี"
            className="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {/* Filter Header */}
        <section className="bg-white dark:bg-slate-900 p-5 rounded-3xl shadow-soft border border-slate-200/80 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              ภาพรวมการลงสนาม
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              สรุปจำนวนแมตช์และอันดับผู้เล่นจากบันทึกจริง
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 mr-1">
              <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>ช่วงวันที่</span>
            </div>
            <input
              type="date"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold outline-none focus:ring-2 focus:ring-emerald-500"
              value={dateRange.start}
              onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
            />
            <span className="text-xs font-bold text-slate-400">ถึง</span>
            <input
              type="date"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold outline-none focus:ring-2 focus:ring-emerald-500"
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
            />
            <button
              onClick={fetchData}
              aria-label="โหลดข้อมูลใหม่"
              className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition active:scale-95"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 flex items-center justify-between gap-3"
          >
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">{error}</p>
            <button
              onClick={fetchData}
              className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
            >
              ลองใหม่
            </button>
          </div>
        )}

        {/* KPI Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-soft flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Swords className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">จำนวนแมตช์ทั้งหมด</span>
              {loading ? (
                <div className="h-8 w-16 bg-slate-200 dark:bg-slate-800 rounded-lg animate-pulse mt-1" />
              ) : (
                <div className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                  {data?.totalMatches ?? 0}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-soft flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ผู้เล่นที่มาเข้าร่วม</span>
              {loading ? (
                <div className="h-8 w-16 bg-slate-200 dark:bg-slate-800 rounded-lg animate-pulse mt-1" />
              ) : (
                <div className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                  {data?.uniquePlayers ?? 0}
                </div>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-soft flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ผู้เล่นขาประจำอันดับ 1</span>
              {loading ? (
                <div className="h-7 w-28 bg-slate-200 dark:bg-slate-800 rounded-lg animate-pulse mt-1.5" />
              ) : (
                <div className="text-xl font-black text-slate-900 dark:text-white truncate mt-0.5">
                  {topPlayers[0]?.name || 'ยังไม่มีข้อมูล'}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Leaderboard */}
        <section className="bg-white dark:bg-slate-900 rounded-3xl shadow-soft border border-slate-200/80 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" /> อันดับผู้เล่นตลอดกาล
            </h3>
            <span className="text-xs font-semibold text-slate-400">{topPlayers.length} คน</span>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-12 bg-slate-100 dark:bg-slate-800 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : topPlayers.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <Trophy className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ยังไม่มีข้อมูลอันดับผู้เล่น</p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                เมื่อมีการบันทึกแมตช์ในช่วงเวลาที่เลือก อันดับจะแสดงที่นี่
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {topPlayers.map((p: any, idx: number) => {
                const visits = Number(p.total_visits) || 0
                const pct = Math.max(6, Math.round((visits / maxVisits) * 100))
                return (
                  <div
                    key={p.id || idx}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span
                        className={`w-7 h-7 rounded-xl border text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums ${getRankBadge(
                          idx
                        )}`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-900 dark:text-white truncate">
                            {p.name}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                            Lv {p.latest_skill ?? '-'}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-base font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {visits}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-400 ml-1">ครั้ง</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
