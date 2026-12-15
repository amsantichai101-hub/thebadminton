import './globals.css'
import { Inter, Noto_Sans_Thai } from 'next/font/google'
import type { Metadata, Viewport } from 'next'
import InstallPWA from '@/components/InstallPWA'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const notoSansThai = Noto_Sans_Thai({
  subsets: ['thai'],
  variable: '--font-noto-thai',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Badminton Club · คิวและสนามแบดมินตัน',
  description: 'ระบบจัดคิวและจัดการสนามแบดมินตันแบบเรียลไทม์',
  manifest: '/manifest.json',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f7f6' },
    { media: '(prefers-color-scheme: dark)', color: '#090e14' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning className={`${inter.variable} ${notoSansThai.variable}`}>
      <body className="font-sans antialiased">
        {children}
        <InstallPWA />
      </body>
    </html>
  )
}
