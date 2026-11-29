import React from 'react';

export const SQUARE_007_LOGO_SRC = '/assets/aistudio/1795952003144_ea76191c.jpg';

export const Square007Logo: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ size = 'md', className = '' }) => {
  const sizeClasses = {
    xs: 'w-5 h-5 ring-1 ring-[#F0B90B]/55',
    sm: 'w-9 h-9 ring-1 ring-[#F0B90B]/60 shadow-[0_0_14px_rgba(240,185,11,0.18)]',
    md: 'w-12 h-12 sm:w-14 sm:h-14 ring-1 ring-[#F0B90B]/65 shadow-[0_0_20px_rgba(240,185,11,0.22)]',
    lg: 'w-16 h-16 ring-2 ring-[#F0B90B]/70 shadow-[0_0_24px_rgba(240,185,11,0.25)]',
  }[size];

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full overflow-hidden bg-[#14181F] shrink-0 select-none ${sizeClasses} ${className}`}
    >
      <img
        src={SQUARE_007_LOGO_SRC}
        alt="007 Square"
        loading="eager"
        decoding="async"
        className="w-full h-full object-cover scale-[1.46] pointer-events-none"
      />
    </span>
  );
};

interface LogoProps {
  className?: string;
  compact?: boolean;
}

export const AllianceLogo: React.FC<LogoProps> = ({ className = '', compact = false }) => (
  <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}>
    <svg
      width={compact ? 26 : 30}
      height={compact ? 26 : 30}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="10" fill="#0055FF" />
      <path
        d="M18 6.5L27.5 11.2V18.8C27.5 24.4 23.4 28.9 18 30.5C12.6 28.9 8.5 24.4 8.5 18.8V11.2L18 6.5Z"
        stroke="white"
        strokeWidth="1.75"
        strokeLinejoin="round"
        fill="rgba(255,255,255,0.08)"
      />
      <path
        d="M12.5 21.5L16.4 16.2L19.4 18.8L23.5 13.5"
        stroke="#F59E0B"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23.5" cy="13.5" r="1.7" fill="#10B981" />
    </svg>
    <span
      dir="ltr"
      className="text-base sm:text-lg font-bold tracking-tight text-[#0F172A] dark:text-white font-display"
    >
      Alliance<span className="text-[#0055FF]">-</span>strategy
    </span>
  </span>
);

export const GoldBarIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M6.5 9.5H17.5L20 17.5H4L6.5 9.5Z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M8.5 13.5H15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M12 4.5V6.5M6.5 5.8L7.8 7.2M17.5 5.8L16.2 7.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const CryptoPulseIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <rect x="3.5" y="4.5" width="17" height="15" rx="3.5" stroke="currentColor" strokeWidth="1.75" />
    <path
      d="M6.5 14L10 10.5L13 13L17.5 8.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const MemeRadarIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 2" />
    <path d="M12 12L17.5 6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" />
  </svg>
);

export const VipCrownSvgIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M4.5 17.5L3.5 8L8.5 12L12 6.5L15.5 12L20.5 8L19.5 17.5H4.5Z"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M5.5 20H18.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const TradingViewLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 28 20" fill="none" className={className} aria-hidden="true">
    <path d="M2 4H10.5V16H6.5V8H2V4Z" fill="currentColor" />
    <circle cx="13.5" cy="7.2" r="2.2" fill="#2962FF" />
    <path d="M15.2 16L20.4 4H25L19.8 16H15.2Z" fill="currentColor" />
  </svg>
);

