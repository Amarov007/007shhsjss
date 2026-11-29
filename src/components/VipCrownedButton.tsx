import React from 'react';
import { Crown, Sparkles } from 'lucide-react';

interface VipCrownedButtonProps {
  onClick: () => void;
  variant?: 'header' | 'mobile' | 'cta';
  active?: boolean;
  label?: string;
  className?: string;
}

export const VipCrownedButton: React.FC<VipCrownedButtonProps> = ({
  onClick,
  variant = 'cta',
  active = false,
  label,
  className = '',
}) => {
  if (variant === 'mobile') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label="القسم المدفوع VIP"
        className={`btn-vip-crowned relative -mt-6 min-w-[70px] min-h-[54px] flex flex-col items-center justify-center gap-0.5 px-5 py-1.5 rounded-full border-2 ring-4 ring-white transition-all duration-200 active:scale-[0.95] cursor-pointer whitespace-nowrap shrink-0 shadow-lg ${
          active
            ? 'bg-gradient-to-tr from-[#1E40AF] via-[#2563EB] to-[#60A5FA] text-white border-white'
            : 'bg-gradient-to-tr from-[#172554] via-[#1D4ED8] to-[#3B82F6] text-white border-[#93C5FD]'
        } ${className}`}
      >
        <Crown className="w-4 h-4 text-white drop-shadow" />
        <span className="text-[11px] font-black tracking-wider leading-none">VIP</span>
      </button>
    );
  }

  if (variant === 'header') {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`btn-vip-crowned group relative inline-flex items-center justify-center gap-2 px-4 lg:px-5 py-2 rounded-2xl border-2 ring-1 ring-blue-400/40 transition-all duration-200 hover:-translate-y-0.5 hover:scale-[1.03] active:scale-[0.97] whitespace-nowrap shrink-0 cursor-pointer shadow-md ${
          active
            ? 'bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#3B82F6] text-white border-white'
            : 'bg-gradient-to-r from-[#172554] via-[#1E40AF] to-[#2563EB] text-white border-blue-300 hover:border-blue-200'
        } ${className}`}
      >
        <span className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6 bg-white/20 text-white shadow-sm">
          <Crown className="w-3.5 h-3.5 stroke-[2.5]" />
        </span>
        <span className="text-xs lg:text-sm font-black tracking-tight">
          {label ?? 'القسم VIP'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`btn-vip-crowned group relative inline-flex items-center justify-center gap-2.5 px-5 sm:px-6 py-3 rounded-2xl border-2 border-blue-300 hover:border-white ring-1 ring-blue-400/30 bg-gradient-to-r from-[#172554] via-[#1E40AF] to-[#2563EB] text-white text-xs sm:text-sm font-black hover:-translate-y-0.5 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer shadow-lg ${className}`}
    >
      <span className="w-6 h-6 rounded-lg bg-white/20 text-white flex items-center justify-center shrink-0 shadow-sm transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6">
        <Crown className="w-3.5 h-3.5 stroke-[2.5]" />
      </span>
      <span>{label ?? 'الانتقال إلى القسم المدفوع VIP'}</span>
      <Sparkles className="w-4 h-4 text-blue-200 shrink-0 transition-transform duration-200 group-hover:scale-110" />
    </button>
  );
};
