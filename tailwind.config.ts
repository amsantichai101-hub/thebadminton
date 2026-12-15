import type { Config } from 'tailwindcss'
import animate from 'tailwindcss-animate'

export default {
  darkMode: ['class'],
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: '#10b981', foreground: '#ffffff' },
        secondary: { DEFAULT: '#0f172a', foreground: '#ffffff' },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'var(--font-noto-thai)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 8px 26px -10px rgba(15, 23, 42, 0.1), 0 2px 6px -2px rgba(15, 23, 42, 0.05)',
        dock: '0 18px 42px -12px rgba(15, 23, 42, 0.26), 0 4px 12px -4px rgba(15, 23, 42, 0.1)',
        glowEmerald: '0 0 28px -6px rgba(16, 185, 129, 0.55)',
        glowSky: '0 0 28px -6px rgba(56, 189, 248, 0.55)',
      },
    },
  },
  plugins: [animate],
} satisfies Config
