import React from 'react';
import { ExternalLink, Headphones, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DEFAULT_BINGX_URL } from '../services/membershipService';
import { getSafeHttpUrl } from '../utils/safeUrl';

interface BingxCtaButtonProps {
  variant?: 'compact' | 'card' | 'button';
  className?: string;
}

export const BingxCtaButton: React.FC<BingxCtaButtonProps> = ({
  variant = 'button',
  className = '',
}) => {
  const { platformConfig } = useAuth();
  const href = getSafeHttpUrl(platformConfig.bingxReferralUrl) || DEFAULT_BINGX_URL;

  if (variant === 'compact') {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={`btn-bingx-shiny inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-l from-[#0055FF] via-[#1D7BFF] to-[#0044CC] text-white text-xs font-bold shadow-[0_6px_18px_-4px_rgba(0,85,255,0.55)] hover:shadow-[0_10px_24px_-4px_rgba(0,85,255,0.75)] transition-all active:scale-[0.98] whitespace-nowrap shrink-0 ${className}`}
      >
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        <span>سجّل في BingX</span>
      </a>
    );
  }

  if (variant === 'card') {
    return (
      <div
        className={`rounded-2xl bg-gradient-to-l from-[#003EC2] via-[#0055FF] to-[#0B6CFF] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_14px_34px_-12px_rgba(0,85,255,0.45)] ${className}`}
      >
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/90">
            <Sparkles className="w-3.5 h-3.5" />
            <span>منصة التنفيذ المعتمدة — شريك رسمي</span>
          </div>
          <h3 className="text-sm sm:text-base font-bold font-display">
            تداول توصيات الذهب والعملات الرقمية مباشرة على منصة BingX
          </h3>
          <p className="text-xs text-white/85">
            حساب تداول فوري وعقود آجلة برسوم مخفضة وسيولة عالية متوافقة مع توصيات المكتب.
          </p>
        </div>

        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-bingx-shiny px-5 py-2.5 rounded-xl bg-white text-[#0044CC] hover:bg-slate-50 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          <span>سجّل في منصة بينغ إكس الآن</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </a>
      </div>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn-bingx-shiny inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-l from-[#0055FF] via-[#227BFF] to-[#0044CC] text-white text-xs sm:text-sm font-bold shadow-[0_10px_26px_-6px_rgba(0,85,255,0.65)] hover:shadow-[0_14px_32px_-6px_rgba(0,85,255,0.8)] transition-all active:scale-[0.98] whitespace-nowrap ${className}`}
    >
      <Sparkles className="w-4 h-4 shrink-0" />
      <span>سجّل في بينغ إكس (BingX)</span>
      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
    </a>
  );
};

interface SupportButtonProps {
  variant?: 'icon-label' | 'full';
  className?: string;
}

export const SupportButton: React.FC<SupportButtonProps> = ({
  variant = 'icon-label',
  className = '',
}) => {
  const { platformConfig } = useAuth();
  const supportHref = getSafeHttpUrl(platformConfig.supportUrl) || 'https://t.me/AllianceStrategySupport';

  return (
    <a
      href={supportHref}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="الدعم الفني عبر تيليغرام"
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] text-slate-700 dark:text-[#94A3B8] hover:text-[#0055FF] hover:border-[#0055FF]/50 transition-colors active:scale-[0.98] whitespace-nowrap shrink-0 ${
        variant === 'full' ? 'px-4 py-2.5 text-xs font-semibold' : 'px-2.5 sm:px-3 py-2 text-xs font-semibold'
      } ${className}`}
    >
      <Headphones className="w-3.5 h-3.5 text-[#0055FF] shrink-0" />
      <span className={variant === 'icon-label' ? 'hidden sm:inline' : ''}>الدعم الفني</span>
    </a>
  );
};
