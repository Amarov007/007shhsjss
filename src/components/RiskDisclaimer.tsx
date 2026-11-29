import React, { useState } from 'react';
import { Languages, ShieldAlert } from 'lucide-react';

interface RiskDisclaimerProps {
  className?: string;
}

export const RiskDisclaimer: React.FC<RiskDisclaimerProps> = ({ className = '' }) => {
  const [showEnglish, setShowEnglish] = useState(false);

  const arText =
    'تحذير المخاطر: تداول الذهب والعملات الرقمية ينطوي على مخاطر عالية وقد يؤدي لخسارة رأس المال. التوصيات والقراءات المعروضة لأغراض تعليمية وتحليلية فقط ولا تُعد استشارة استثمارية.';

  const enText =
    'Risk Disclosure: Trading Gold and Cryptocurrencies carries high risk. Signals and market readings are for analytical and educational purposes only and do not constitute financial advice.';

  return (
    <aside
      aria-label="إفصاح المخاطر المالية"
      className={`rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${className}`}
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/25 text-[#D97706] dark:text-[#F59E0B] flex items-center justify-center shrink-0">
          <ShieldAlert className="w-4 h-4" />
        </div>
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-bold text-[#0F172A] dark:text-white tracking-tight">
            {showEnglish
              ? 'Institutional Risk Disclosure'
              : 'إفصاح وإخلاء مسؤولية المخاطر المالية'}
          </div>
          <p
            dir={showEnglish ? 'ltr' : 'rtl'}
            className="text-[11px] sm:text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed"
          >
            {showEnglish ? enText : arText}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setShowEnglish((prev) => !prev)}
        className="self-start sm:self-center px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-[11px] font-mono-num font-semibold text-slate-600 dark:text-[#94A3B8] hover:text-[#0055FF] hover:border-[#0055FF]/40 shrink-0 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
      >
        <Languages className="w-3.5 h-3.5" />
        <span>{showEnglish ? 'العربية' : 'EN'}</span>
      </button>
    </aside>
  );
};
