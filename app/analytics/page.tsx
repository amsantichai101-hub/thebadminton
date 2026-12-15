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
  Clock,
  Download,
  MapPin,
  FileSpreadsheet,
} from 'lucide-react'
import { formatSkillValue } from '@/lib/skillTheme'

export default function AnalyticsDashboard() {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [exportStatus, setExportStatus] = useState<string | null>(null)
  const [exporting, setExporting] = useState<'logs' | 'players' | null>(null)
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

  const triggerCsvDownload = (csvContent: string, filename: string) => {
    const clean = csvContent.startsWith('\uFEFF') ? csvContent : `\uFEFF${csvContent}`
    const blob = new Blob([clean], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  const handleExport = async (kind: 'logs' | 'players') => {
    setExporting(kind)
    setExportStatus(null)
    try {
      const res = await fetch(
        `/api/report?startDate=${encodeURIComponent(dateRange.start)}&endDate=${encodeURIComponent(dateRange.end)}`,
        { cache: 'no-store' }
      )
      const report = await res.json().catch(() => ({}))
      if (res.status === 401) {
        setExportStatus('กรุณาเข้าสู่ระบบแอดมินที่หน้าหลักก่อนดาวน์โหลดรายงาน CSV')
        return
      }
      if (!res.ok || report?.error) {
        setExportStatus(report?.error || 'ดาวน์โหลดรายงานไม่สำเร็จ')
        return
      }
      const suffix =
        dateRange.start === dateRange.end ? dateRange.start : `${dateRange.start}_to_${dateRange.end}`

      if (kind === 'logs') {
        triggerCsvDownload(report.csv || '', `badminton_match_logs_${suffix}.csv`)
        setExportStatus(`ส่งออก Match Logs เรียบร้อย (${(report.tableData || []).length} แถว)`)
      } else {
        const regCsv = report.registeredCsv || ''
        if (!regCsv) {
          setExportStatus('ยังไม่มีข้อมูลผู้ลงทะเบียนในช่วงวันที่เลือก')
          return
        }
        triggerCsvDownload(regCsv, `badminton_players_${suffix}.csv`)
        setExportStatus(
          `ส่งออกรายชื่อผู้เข้าร่วมเรียบร้อย (${(report.registeredPlayers || []).length} คน)`
        )
      }
    } catch {
      setExportStatus('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อส่งออกรายงานได้')
    } finally {
      setExporting(null)
    }
  }

  const topPlayers = data?.topPlayers || []
  const courtUsage = data?.courtUsage || []
  const recentLogs = data?.recentLogs || []
  const maxVisits = Math.max(1, ...topPlayers.map((p: any) => Number(p.total_visits) || 0))
  const maxCourtMatches = Math.max(1, ...courtUsage.map((c: any) => Number(c.matches) || 0))

  const getRankBadge = (idx: number) => {
    if (idx === 0) return 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300 border-amber-300/70 dark:border-amber-500/40'
    if (idx === 1) return 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-sky-200 border-blue-200 dark:border-blue-400/40'
    if (idx === 2) return 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300 border-orange-300/70 dark:border-orange-500/40'
    return 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400 border-slate-200 dark:border-slate-700'
  }

  return (
    <div className="min-h-screen court-surface text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-white/88 dark:bg-[#081226]/88 backdrop-blur-xl border-b border-blue-100 dark:border-blue-400/15">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-blue-800 dark:text-slate-200 border border-blue-200/70 dark:border-slate-700 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>กลับหน้าสนาม</span>
            </Link>
            <img src="/icon.png" alt="Badminton Club" className="w-7 h-7 rounded-lg bg-white shadow-sm shrink-0" />
            <h1 className="font-extrabold text-sm sm:text-base truncate flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
              สถิติและรายงานประจำวัน
            </h1>
          </div>

          <button
            onClick={toggleTheme}
            aria-label="สลับโหมดสี"
            className="h-9 w-9 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-blue-700 dark:text-slate-300 flex items-center justify-center transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {/* Filter & Daily Export Header */}
        <section className="apple-glass p-5 rounded-3xl space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                ภาพรวมการลงสนามและ Export รายวัน
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                สรุปจำนวนแมตช์ รายชื่อผู้เข้าร่วมจริงจาก Log และส่งออก CSV สำหรับแอดมิน
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 mr-1">
                <Calendar className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                <span>ช่วงวันที่</span>
              </div>
              <input
                type="date"
                className="px-3 py-2 rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                value={dateRange.start}
                onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
              />
              <span className="text-xs font-bold text-slate-400">ถึง</span>
              <input
                type="date"
                className="px-3 py-2 rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                value={dateRange.end}
                onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              />
              <button
                onClick={fetchData}
                aria-label="โหลดข้อมูลใหม่"
                className="p-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition active:scale-95"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Admin Export Bar */}
          <div className="pt-3 border-t border-blue-100/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleExport('players')}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold shadow-sm transition active:scale-95"
              >
                <Download className="w-3.5 h-3.5" />
                {exporting === 'players' ? 'กำลังสร้างไฟล์...' : 'Export รายชื่อผู้เข้าร่วม (CSV)'}
              </button>
              <button
                onClick={() => handleExport('logs')}
                disabled={exporting !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-blue-800 dark:text-sky-200 border border-blue-200 dark:border-blue-400/30 text-xs font-extrabold transition active:scale-95"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {exporting === 'logs' ? 'กำลังสร้างไฟล์...' : 'Export Match Logs ทั้งหมด (CSV)'}
              </button>
            </div>
            {exportStatus && (
              <span className="text-xs font-bold text-blue-700 dark:text-sky-300">{exportStatus}</span>
            )}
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
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="apple-glass p-5 rounded-3xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Swords className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">จำนวนแมตช์</span>
              {loading ? (
                <div className="h-8 w-16 bg-blue-100 dark:bg-slate-800 rounded-lg animate-pulse mt-1" />
              ) : (
                <div className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                  {data?.totalMatches ?? 0}
                </div>
              )}
            </div>
          </div>

          <div className="apple-glass p-5 rounded-3xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ผู้เล่นที่เข้าร่วม</span>
              {loading ? (
                <div className="h-8 w-16 bg-blue-100 dark:bg-slate-800 rounded-lg animate-pulse mt-1" />
              ) : (
                <div className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                  {data?.uniquePlayers ?? 0}
                </div>
              )}
            </div>
          </div>

          <div className="apple-glass p-5 rounded-3xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">เวลาเฉลี่ยต่อเกม</span>
              {loading ? (
                <div className="h-8 w-16 bg-blue-100 dark:bg-slate-800 rounded-lg animate-pulse mt-1" />
              ) : (
                <div className="text-3xl font-black text-slate-900 dark:text-white tabular-nums">
                  {data?.avgDuration ?? 0}
                  <span className="text-xs font-bold text-slate-400 ml-1">นาที</span>
                </div>
              )}
            </div>
          </div>

          <div className="apple-glass p-5 rounded-3xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Trophy className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400">ขาประจำอันดับ 1</span>
              {loading ? (
                <div className="h-7 w-28 bg-blue-100 dark:bg-slate-800 rounded-lg animate-pulse mt-1.5" />
              ) : (
                <div className="text-xl font-black text-slate-900 dark:text-white truncate mt-0.5">
                  {topPlayers[0]?.name || 'ยังไม่มีข้อมูล'}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Court Usage Breakdown */}
        {courtUsage.length > 0 && (
          <section className="apple-glass rounded-3xl p-5 space-y-3">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600 dark:text-sky-400" /> สถิติการใช้งานแต่ละสนาม
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {courtUsage.map((c: any) => {
                const pct = Math.max(8, Math.round(((Number(c.matches) || 0) / maxCourtMatches) * 100))
                return (
                  <div
                    key={c.court}
                    className="p-3.5 rounded-2xl bg-blue-50/55 dark:bg-white/[0.04] border border-blue-100 dark:border-white/[0.08]"
                  >
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="font-extrabold text-sm text-blue-950 dark:text-white">{c.court}</span>
                      <span className="text-xs font-bold text-blue-700 dark:text-sky-300 tabular-nums">
                        {c.matches} เกม · ~{c.avgDuration} นาที
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-sky-400" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* Leaderboard */}
        <section className="apple-glass rounded-3xl overflow-hidden">
          <div className="px-5 py-4 border-b border-blue-100/80 dark:border-white/[0.08] flex items-center justify-between">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" /> อันดับผู้เล่นตลอดกาล
            </h3>
            <span className="text-xs font-semibold text-slate-400">{topPlayers.length} คน</span>
          </div>

          {loading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-12 bg-blue-50 dark:bg-slate-800 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : topPlayers.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <Trophy className="w-9 h-9 text-blue-200 dark:text-slate-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">ยังไม่มีข้อมูลอันดับผู้เล่น</p>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                เมื่อมีการบันทึกแมตช์ในช่วงเวลาที่เลือก อันดับจะแสดงที่นี่
              </p>
            </div>
          ) : (
            <div className="divide-y divide-blue-100/70 dark:divide-white/[0.06]">
              {topPlayers.map((p: any, idx: number) => {
                const visits = Number(p.total_visits) || 0
                const pct = Math.max(6, Math.round((visits / maxVisits) * 100))
                return (
                  <div
                    key={p.id || idx}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-blue-50/50 dark:hover:bg-white/[0.03] transition"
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
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-blue-800 dark:text-sky-200 shrink-0">
                            Lv {formatSkillValue(p.latest_skill)}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full max-w-xs rounded-full bg-blue-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-blue-600 to-sky-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-base font-black text-blue-700 dark:text-sky-300 tabular-nums">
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

        {/* Recent Activity Logs Preview */}
        {recentLogs.length > 0 && (
          <section className="apple-glass rounded-3xl overflow-hidden">
            <div className="px-5 py-4 border-b border-blue-100/80 dark:border-white/[0.08] flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                บันทึกล่าสุดในช่วงวันที่เลือก (50 รายการ)
              </h3>
              <span className="text-xs font-semibold text-slate-400">{recentLogs.length} รายการ</span>
            </div>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-blue-50/80 dark:bg-slate-900/80 sticky top-0 text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5">เวลา</th>
                    <th className="px-4 py-2.5">ชื่อ</th>
                    <th className="px-4 py-2.5">รายการ</th>
                    <th className="px-4 py-2.5">สนาม</th>
                    <th className="px-4 py-2.5 text-right">นาที</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-100/60 dark:divide-white/[0.06]">
                  {recentLogs.map((l: any, idx: number) => (
                    <tr key={l.id || idx} className="hover:bg-blue-50/40 dark:hover:bg-white/[0.02]">
                      <td className="px-4 py-2 text-slate-500 tabular-nums">
                        {l.ts
                          ? new Date(l.ts).toLocaleTimeString('th-TH', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </td>
                      <td className="px-4 py-2 font-bold text-slate-800 dark:text-slate-100">
                        {l.player_name || l.player_id || '-'}
                      </td>
                      <td className="px-4 py-2 text-blue-700 dark:text-sky-300 font-semibold">{l.action}</td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-300">{l.court || '-'}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-slate-500">
                        {l.duration ? l.duration : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
