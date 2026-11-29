import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RotateCcw,
  Search,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  applyPropFirmOverrides,
  PROP_FIRMS_LIST,
  PROP_PASSING_CHECKLIST,
  PropFirmFocus,
} from '../utils/propFirmData';
import { PropFirmConfigOverride } from '../types/trading';
import { fetchPropFirmConfigsApi } from '../services/serverAuth';
import { PropFirmLogo } from './PropFirmLogo';
import { CopyValueButton } from './CopyValueButton';
import { playLuggageLockClick } from '../utils/soundEffects';
import { SlidingTabRail } from './SlidingTabRail';

interface PropFirmsViewProps {
  onNotify: (msg: string) => void;
  onGoToSignals: () => void;
}

type SortMode = 'split' | 'fee' | 'scaling';

const CHECKLIST_STORAGE_KEY = 'alliance_prop_checklist_v1';
const ACCOUNT_SIZE_PRESETS = [5_000, 10_000, 25_000, 50_000, 100_000, 200_000] as const;

const formatUsd = (amount: number): string =>
  `$${amount.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;

export const PropFirmsView: React.FC<PropFirmsViewProps> = ({
  onNotify,
  onGoToSignals,
}) => {
  const [firmOverrides, setFirmOverrides] = useState<
    Record<string, PropFirmConfigOverride> | null
  >(null);
  const firmsList = useMemo(
    () => applyPropFirmOverrides(firmOverrides),
    [firmOverrides]
  );

  useEffect(() => {
    let active = true;
    void fetchPropFirmConfigsApi().then((data) => {
      if (active && data) setFirmOverrides(data);
    });
    return () => {
      active = false;
    };
  }, []);

  const [focusFilter, setFocusFilter] = useState<PropFirmFocus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('split');
  const [expandedFirmId, setExpandedFirmId] = useState<string | null>('fundingpips');
  const [selectedAccountSize, setSelectedAccountSize] = useState<number>(100_000);
  const [compareIds, setCompareIds] = useState<string[]>(
    PROP_FIRMS_LIST.map((f) => f.id)
  );

  // Persisted Pre-Challenge Passing Checklist
  const [checkedRuleIds, setCheckedRuleIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const toggleChecklistItem = (id: string) => {
    playLuggageLockClick(1.0);
    setCheckedRuleIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  // Filtered & Sorted Prop Firms
  const filteredFirms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = firmsList.filter((firm) => {
      if (focusFilter === 'forex_gold' && !firm.allowsGoldXau) return false;
      if (focusFilter === 'crypto' && firm.focusCategory !== 'crypto' && !firm.allowsCrypto) {
        return false;
      }
      if (focusFilter === 'instant' && !firm.hasInstantFunding) return false;
      if (q) {
        const hay = `${firm.name} ${firm.arabicTagline} ${firm.focusLabel} ${firm.referralCode} ${firm.platforms.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'fee') return a.startingFeeUsd - b.startingFeeUsd;
      if (sortMode === 'scaling') return b.scalingCapUsd - a.scalingCapUsd;
      return b.maxProfitSplitPct - a.maxProfitSplitPct;
    });
  }, [firmsList, focusFilter, searchQuery, sortMode]);

  const comparedFirms = useMemo(
    () => firmsList.filter((f) => compareIds.includes(f.id)),
    [firmsList, compareIds]
  );

  const toggleCompareFirm = (id: string) => {
    playLuggageLockClick(1.0);
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 2) {
          onNotify('يجب إبقاء شركتين على الأقل في جدول المقارنة.');
          return prev;
        }
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const checklistPct = Math.round(
    (checkedRuleIds.length / PROP_PASSING_CHECKLIST.length) * 100
  );

  return (
    <div className="space-y-8">
      {/* Header & Value Proposition */}
      <section className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-3xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0055FF]">
            <Building2 className="w-4 h-4 shrink-0" />
            <span>بوابة شركات التمويل الدولية · Prop Trading Partners</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] dark:text-white font-display leading-tight">
            مقارنة شركات التمويل الموصى بها
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] leading-relaxed">
            قارن شروط أبرز شركات التمويل للذهب والكريبتو، وبدّل حجم الحساب لمعاينة حدود التراجع وقواعد السحب مباشرة.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 shrink-0">
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-4 py-3">
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">شركات موثقة</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-[#0F172A] dark:text-white mt-0.5">
              {PROP_FIRMS_LIST.length} شركات
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-4 py-3">
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">حصة أرباح حتى</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-[#10B981] mt-0.5">
              100%
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-4 py-3">
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">أقل رسوم بداية</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-[#0055FF] mt-0.5">
              $32
            </div>
          </div>
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 px-4 py-3">
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">سقف التوسيع</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-[#F59E0B] mt-0.5">
              $3.2M
            </div>
          </div>
        </div>
      </section>

      {/* Filter, Search & Sort Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0 max-w-full">
          <SlidingTabRail
            items={[
              { id: 'all', label: 'الكل', badge: 4 },
              { id: 'forex_gold', label: 'الذهب والفوركس XAU/USD', tone: 'amber' },
              { id: 'crypto', label: 'عقود الكريبتو USDT' },
              { id: 'instant', label: 'تمويل فوري Instant', tone: 'emerald' },
            ]}
            value={focusFilter}
            onChange={setFocusFilter}
            ariaLabel="تصفية شركات التمويل"
            variant="subtle"
            size="sm"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم الشركة أو المنصة..."
              className="w-full pr-8 pl-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
            />
          </div>

          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="ترتيب شركات التمويل"
            className="px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white cursor-pointer"
          >
            <option value="split">الأعلى حصة أرباح</option>
            <option value="fee">الأقل رسوم بداية</option>
            <option value="scaling">الأكبر في سقف التوسيع</option>
          </select>
        </div>
      </div>

      {/* Prop Firms Cards Grid */}
      {filteredFirms.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
            لا توجد شركة تمويل مطابقة لخيارات البحث الحالية
          </p>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            أعد ضبط الفلتر لاستعراض جميع شركات التمويل الشريكة المتاحة.
          </p>
          <button
            type="button"
            onClick={() => {
              setFocusFilter('all');
              setSearchQuery('');
            }}
            className="px-4 py-2 rounded-xl bg-[#0055FF] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة ضبط الفلترة</span>
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredFirms.map((firm) => {
            const isExpanded = expandedFirmId === firm.id;
            const isCompared = compareIds.includes(firm.id);

            return (
              <article
                key={firm.id}
                className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-5"
              >
                {/* Top Identity Row */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PropFirmLogo firm={firm} size="lg" />
                      <div className="min-w-0">
                        <h3 className="text-lg font-extrabold text-[#0F172A] dark:text-white font-display truncate">
                          {firm.name}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                          <span>{firm.focusLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">منذ {firm.foundedYear}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCompareFirm(firm.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors cursor-pointer ${
                        isCompared
                          ? 'bg-[#0055FF]/10 border-[#0055FF]/40 text-[#0055FF]'
                          : 'bg-[#F8FAFC] dark:bg-[#09090B] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8]'
                      }`}
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>{isCompared ? 'بالمقارنة' : 'مقارنة'}</span>
                    </button>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] leading-relaxed">
                    {firm.arabicTagline}
                  </p>

                  {/* 4 Key Quantitative Specs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-2.5">
                      <div className="text-[10px] text-slate-500">أعلى حصة أرباح</div>
                      <div className="font-mono-num tabular-nums font-bold text-[#10B981] mt-0.5">
                        {firm.maxProfitSplitPct}%
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-2.5">
                      <div className="text-[10px] text-slate-500">بداية الرسوم</div>
                      <div className="font-mono-num tabular-nums font-bold text-[#0F172A] dark:text-white mt-0.5">
                        ${firm.startingFeeUsd}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-2.5">
                      <div className="text-[10px] text-slate-500">التمويل الأقصى</div>
                      <div className="font-mono-num tabular-nums font-bold text-[#0055FF] mt-0.5">
                        {formatUsd(firm.maxCapitalUsd)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-2.5">
                      <div className="text-[10px] text-slate-500">سقف التوسيع</div>
                      <div className="font-mono-num tabular-nums font-bold text-[#F59E0B] mt-0.5">
                        {formatUsd(firm.scalingCapUsd)}
                      </div>
                    </div>
                  </div>

                  {/* Unboxed Rules Summary */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-[#94A3B8] pt-1">
                    <span>
                      <strong className="text-[#0F172A] dark:text-white">المنصات:</strong>{' '}
                      {firm.platforms.join(' / ')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="text-[#0F172A] dark:text-white">السحب:</strong>{' '}
                      {firm.payoutCadence}
                    </span>
                  </div>
                </div>

                {/* Expandable Detailed Challenge Specs */}
                {isExpanded && (
                  <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-4 text-xs">
                    <div>
                      <div className="font-bold text-[#0F172A] dark:text-white mb-2">
                        برامج التحدي والقواعد المتاحة
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                        <table className="w-full text-right text-[11px]">
                          <thead className="bg-[#F8FAFC] dark:bg-[#09090B] text-slate-500 dark:text-[#94A3B8]">
                            <tr>
                              <th className="py-2 px-3 font-medium">الخطة</th>
                              <th className="py-2 px-2 font-medium">الهدف</th>
                              <th className="py-2 px-2 font-medium">يومي</th>
                              <th className="py-2 px-2 font-medium">كلي</th>
                              <th className="py-2 px-2 font-medium">الأرباح</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-white/10 font-mono-num tabular-nums">
                            {firm.challenges.map((ch) => (
                              <tr key={ch.id}>
                                <td className="py-2 px-3 font-sans font-semibold text-[#0F172A] dark:text-white">
                                  {ch.label}
                                </td>
                                <td className="py-2 px-2 text-[#10B981]">
                                  {ch.phases === 0
                                    ? 'فوري'
                                    : ch.phases === 1
                                    ? `${ch.phase1TargetPct}%`
                                    : `${ch.phase1TargetPct}% / ${ch.phase2TargetPct}%`}
                                </td>
                                <td className="py-2 px-2 text-[#EF4444]">-{ch.dailyDrawdownPct}%</td>
                                <td className="py-2 px-2 text-[#F59E0B]">-{ch.maxDrawdownPct}%</td>
                                <td className="py-2 px-2 font-bold text-[#0055FF]">
                                  {ch.profitSplitPct}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <ul className="space-y-1.5 text-slate-600 dark:text-[#94A3B8]">
                      {firm.highlights.map((h) => (
                        <li key={h} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      <span>الذهب XAU/USD: {firm.allowsGoldXau ? 'مدعوم' : 'غير مدرج'}</span>
                      <span aria-hidden="true">·</span>
                      <span>الأخبار: {firm.allowsNewsTrading ? 'مسموح' : 'مقيد'}</span>
                      <span aria-hidden="true">·</span>
                      <span>عطلة الأسبوع: {firm.allowsWeekendHolding ? 'مسموح' : 'يغلق'}</span>
                      <span aria-hidden="true">·</span>
                      <span>الإكسبرتات EA: {firm.allowsEA ? 'مسموح' : 'مقيد'}</span>
                    </div>

                    <p className="text-[11px] text-amber-700 dark:text-[#F59E0B]">
                      ملاحظة مهمة: {firm.cautionNote}
                    </p>
                  </div>
                )}

                {/* Card Footer: Referral Code + Actions */}
                <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500 dark:text-[#94A3B8]">كود الإحالة:</span>
                      <code
                        dir="ltr"
                        className="px-2 py-0.5 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num font-bold text-[#0F172A] dark:text-white"
                      >
                        {firm.referralCode}
                      </code>
                      <CopyValueButton
                        value={firm.referralCode}
                        label={`كود إحالة ${firm.name}`}
                        onCopied={onNotify}
                        size="xs"
                        showText
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCompareFirm(firm.id)}
                      className="text-[11px] font-semibold text-[#0055FF] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      {isCompared ? 'في جدول المقارنة ✓' : '+ أضف للمقارنة'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <a
                      href={firm.referralUrl}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="flex-1 px-4 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <span>التسجيل في {firm.name}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        playLuggageLockClick(1.0);
                        setExpandedFirmId(isExpanded ? null : firm.id);
                      }}
                      className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#0055FF]/50 text-xs font-semibold text-[#0F172A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <span>{isExpanded ? 'إخفاء القواعد' : 'عرض القواعد'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Interactive Side-by-Side Comparison Matrix */}
      <section className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
              جدول المقارنة المباشرة ({comparedFirms.length} شركات)
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              اختر حجم الحساب أدناه لمقارنة حدود التراجع اليومي والكلي بالقيمة الدولارية مباشرة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10">
            {ACCOUNT_SIZE_PRESETS.map((sz) => {
              const active = selectedAccountSize === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  onClick={() => {
                    playLuggageLockClick(1.0);
                    setSelectedAccountSize(sz);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-mono-num tabular-nums text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0055FF] text-white'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                  }`}
                >
                  {sz >= 1000 ? `$${sz / 1000}K` : `$${sz}`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-500 dark:text-[#94A3B8]">
                <th className="py-3 px-4 font-semibold whitespace-nowrap">المعيار</th>
                {comparedFirms.map((f) => (
                  <th
                    key={f.id}
                    className="py-3 px-4 font-bold text-[#0F172A] dark:text-white whitespace-nowrap"
                  >
                    <div className="inline-flex items-center gap-2">
                      <PropFirmLogo firm={f} size="sm" />
                      <span>{f.name}</span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  التخصص الأساسي
                </td>
                {comparedFirms.map((f) => (
                  <td key={f.id} className="py-3 px-4 whitespace-nowrap">
                    {f.focusLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  الذهب XAU/USD
                </td>
                {comparedFirms.map((f) => (
                  <td key={f.id} className="py-3 px-4 whitespace-nowrap font-semibold">
                    {f.allowsGoldXau ? (
                      <span className="text-[#10B981]">مدعوم</span>
                    ) : (
                      <span className="text-slate-400">كريبتو فقط</span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  تمويل فوري (Instant)
                </td>
                {comparedFirms.map((f) => (
                  <td key={f.id} className="py-3 px-4 whitespace-nowrap font-semibold">
                    {f.hasInstantFunding ? (
                      <span className="text-[#10B981]">متاح</span>
                    ) : (
                      <span className="text-slate-400">تحدي 1/2 مرحلة</span>
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  أقصى حصة أرباح
                </td>
                {comparedFirms.map((f) => (
                  <td
                    key={f.id}
                    className="py-3 px-4 font-mono-num tabular-nums font-bold text-[#10B981] whitespace-nowrap"
                  >
                    {f.maxProfitSplitPct}%
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  أقل رسوم بداية
                </td>
                {comparedFirms.map((f) => (
                  <td
                    key={f.id}
                    className="py-3 px-4 font-mono-num tabular-nums font-bold whitespace-nowrap"
                  >
                    ${f.startingFeeUsd}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  حد التراجع (حساب {formatUsd(selectedAccountSize)})
                </td>
                {comparedFirms.map((f) => {
                  const base = f.challenges[0];
                  const dailyUsd = Math.round((selectedAccountSize * base.dailyDrawdownPct) / 100);
                  const maxUsd = Math.round((selectedAccountSize * base.maxDrawdownPct) / 100);
                  const hasExactSize = f.accountSizesUsd.includes(selectedAccountSize);
                  return (
                    <td
                      key={f.id}
                      className="py-3 px-4 font-mono-num tabular-nums whitespace-nowrap"
                    >
                      <div className="font-bold text-[#0F172A] dark:text-white">
                        -{base.dailyDrawdownPct}% / -{base.maxDrawdownPct}%
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                        {hasExactSize
                          ? `-${formatUsd(dailyUsd)} يومي / -${formatUsd(maxUsd)} كلي`
                          : `حد أقصى متاح ${formatUsd(f.maxCapitalUsd)}`}
                      </div>
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  سقف التوسيع
                </td>
                {comparedFirms.map((f) => (
                  <td
                    key={f.id}
                    className="py-3 px-4 font-mono-num tabular-nums font-bold text-[#F59E0B] whitespace-nowrap"
                  >
                    {formatUsd(f.scalingCapUsd)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                  كود الإحالة والرابط
                </td>
                {comparedFirms.map((f) => (
                  <td key={f.id} className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <code dir="ltr" className="font-mono-num font-bold text-[#0055FF]">
                        {f.referralCode}
                      </code>
                      <a
                        href={f.referralUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="px-2.5 py-1 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <span>تسجيل</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Pre-Challenge Discipline Checklist & Integration CTA */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                خطة الانضباط واجتياز التحدي
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                التزم بهذه الضوابط لحماية التراجع اليومي.
              </p>
            </div>
            <span className="font-mono-num tabular-nums text-xs font-bold text-[#10B981]">
              جاهزية الخطة: {checkedRuleIds.length}/{PROP_PASSING_CHECKLIST.length} ({checklistPct}%)
            </span>
          </div>

          <div className="h-2 rounded-full bg-[#F8FAFC] dark:bg-[#09090B] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#10B981] transition-all duration-300"
              style={{ width: `${Math.max(4, checklistPct)}%` }}
            />
          </div>

          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {PROP_PASSING_CHECKLIST.map((item) => {
              const checked = checkedRuleIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleChecklistItem(item.id)}
                  className="w-full py-3 flex items-start gap-3 text-right cursor-pointer group"
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      checked
                        ? 'bg-[#10B981] border-[#10B981] text-white'
                        : 'border-slate-300 dark:border-white/20 group-hover:border-[#0055FF]'
                    }`}
                  >
                    {checked && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <div className="space-y-0.5">
                    <div
                      className={`text-xs font-bold ${
                        checked
                          ? 'text-[#10B981]'
                          : 'text-[#0F172A] dark:text-white'
                      }`}
                    >
                      {item.title}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0055FF]">
              <ShieldCheck className="w-4 h-4" />
              <span>دمج أدوات Alliance-strategy مع حساب التمويل</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-white font-display">
              تداول تحديات الذهب والكريبتو بدقة مؤسسية
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed">
              استفد من توصيات الذهب XAU/USD (CFD) وإشارات BTC و SOL المبنية على تقاطع الإطارات الزمنية لتحديد مناطق الدخول ووقف الخسارة بوضوح والالتزام بحدود التراجع اليومي.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onGoToSignals}
              className="w-full px-4 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <TrendingUp className="w-4 h-4" />
              <span>توصيات الذهب والعملات المباشرة</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8] pt-3 border-t border-slate-200 dark:border-white/10 leading-relaxed">
            إفصاح الشراكة: الروابط والأكواد أعلاه هي روابط إحالة رسمية (Partner Referral Links) وقد تحصل المنصة من خلالها على عمولة تسويقية دون أي رسوم إضافية عليك. التداول في حسابات التقييم ينطوي على مخاطر خسارة رسوم التحدي عند مخالفة قواعد التراجع.
          </p>
        </div>
      </section>
    </div>
  );
};
