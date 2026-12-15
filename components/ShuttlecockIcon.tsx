import React from 'react';

export function ShuttlecockIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Cork base */}
      <path d="M9.5 18.2a2.8 2.8 0 0 0 5 0l.7-1.4H8.8l.7 1.4Z" fill="currentColor" fillOpacity="0.22" />
      <path d="M8.8 16.8h6.4" />
      {/* Feather skirt */}
      <path d="M8.8 16.8 5.2 5.8a.9.9 0 0 1 1.15-1.1L10 6.1" />
      <path d="M15.2 16.8 18.8 5.8a.9.9 0 0 0-1.15-1.1L14 6.1" />
      <path d="M12 16.8V3.8" />
      <path d="M10.2 16.8 8.3 4.8" />
      <path d="M13.8 16.8 15.7 4.8" />
      {/* Feather band */}
      <path d="M7.1 11.4c3.1 1 6.7 1 9.8 0" />
    </svg>
  );
}

/**
 * Lightweight Apple Blue & White ambient backdrop with subtle badminton court lines
 * and GPU-only soft radial orbs (no CSS filter:blur for 60fps mobile scrolling).
 */
export function BadmintonBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
    >
      {/* GPU-only soft radial gradient orbs (zero blur filter cost) */}
      <div className="ambient-orb ambient-orb-blue" />
      <div className="ambient-orb ambient-orb-sky" />
      <div className="ambient-orb ambient-orb-indigo" />

      {/* Architectural Badminton Court Lines Watermark */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-[0.05] dark:opacity-[0.07] text-blue-600 dark:text-sky-300"
      >
        <defs>
          <linearGradient id="courtLineFade" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.12" />
            <stop offset="50%" stopColor="currentColor" stopOpacity="0.85" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.1" />
          </linearGradient>
        </defs>
        <g stroke="url(#courtLineFade)" strokeWidth="1.5" fill="none">
          <rect x="180" y="70" width="1080" height="760" rx="16" />
          <line x1="255" y1="70" x2="255" y2="830" />
          <line x1="1185" y1="70" x2="1185" y2="830" />
          <line x1="180" y1="330" x2="1260" y2="330" />
          <line x1="180" y1="570" x2="1260" y2="570" />
          <line x1="720" y1="70" x2="720" y2="330" />
          <line x1="720" y1="570" x2="720" y2="830" />
          <line x1="180" y1="140" x2="1260" y2="140" />
          <line x1="180" y1="760" x2="1260" y2="760" />
          <line
            x1="150"
            y1="450"
            x2="1290"
            y2="450"
            strokeWidth="2.2"
            strokeDasharray="10 10"
          />
          <circle cx="150" cy="450" r="5" fill="currentColor" />
          <circle cx="1290" cy="450" r="5" fill="currentColor" />
        </g>
      </svg>

      {/* Ultra-subtle floating shuttlecock accents */}
      <div className="shuttle-float-1 absolute top-[14%] right-[8%] text-blue-500/[0.065] dark:text-sky-300/[0.08]">
        <ShuttlecockIcon className="w-24 h-24 rotate-[28deg]" />
      </div>
      <div className="shuttle-float-2 absolute bottom-[18%] left-[5%] text-sky-500/[0.06] dark:text-blue-300/[0.075]">
        <ShuttlecockIcon className="w-20 h-20 -rotate-[22deg]" />
      </div>
    </div>
  );
}
