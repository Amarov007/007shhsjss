import React, { useEffect, useState, useMemo } from 'react';
import { ArrowLeft, Building2, CheckCircle2, ChevronDown, ExternalLink, ShieldCheck, X } from 'lucide-react';
import {
  FreeSubTab,
  MemeTrackRecordStats,
  PlatformLiveStats,
  PrimarySection,
  PropFirmConfigOverride,
} from '../types/trading';
import { PUMP_FUN_REFERRAL_DISCLOSURE_AR, PUMP_FUN_REFERRAL_URL } from '../config/constants';
import { applyPropFirmOverrides } from '../utils/propFirmData';
import { getSafeHttpUrl } from '../utils/safeUrl';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import {
  fetchMemeStatsApi,
  fetchPlatformStatsApi,
  fetchPropFirmConfigsApi,
} from '../services/serverAuth';
import { PropFirmLogo } from './PropFirmLogo';
import { getFearGreedTone } from './FearGreedGauge';
import {
  CryptoPulseIcon,
  GoldBarIcon,
  MemeRadarIcon,
  TradingViewLogo,
  VipCrownSvgIcon,
} from './BrandIcons';

interface HomeLandingViewProps {
  onNavigate: (section: PrimarySection, freeSubTab?: FreeSubTab) => void;
  onOpenAuth: () => void;
  onOpenChartPair?: (pair: string) => void;
}

const HOME_FAQS = [
  {
    q: 'ما الذي توفره المنصة؟',
    a: 'توصيات الذهب XAU/USD والعملات الرقمية، مع لوحة متابعة عملات ميم Solana وتقييم المخاطر.',
  },
  {
    q: 'كيف يتم التحقق من الإيداع والحساب؟',
    a: 'يتم تأمين الحسابات على الخادم بالكامل، ويتطلب الإيداع عبر USDT (BEP20) حجز مبلغ فريد والتحقق على شبكة BSC.',
  },
  {
    q: 'ما مزايا اشتراك VIP؟',
    a: 'إشارات لحظية دون تأخير، ماسح الإطلاقات المبكرة، فلاتر السيولة المتقدمة، وتنبيهات بوت تيليغرام.',
  },
] as const;

type LegalModalType = 'terms' | 'privacy' | 'risk' | null;

export const HomeLandingView: React.FC<HomeLandingViewProps> = ({
  onNavigate,
  onOpenAuth,
  onOpenChartPair,
}) => {
  const { serverPlanCatalog } = useAuth();
  const { tickers, fearGreed } = useMarket();
  const [platformStats, setPlatformStats] = useState<PlatformLiveStats | null>(null);
  const [memeStats, setMemeStats] = useState<MemeTrackRecordStats | null>(null);
  const [firmOverrides, setFirmOverrides] = useState<
    Record<string, PropFirmConfigOverride> | null
  >(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);

  const propFirms = useMemo(
    () => applyPropFirmOverrides(firmOverrides),
    [firmOverrides]
  );

  const summaryPlans = useMemo(() => {
    const proMonthly = serverPlanCatalog.find((p) => p.planId === 'pro_monthly');
    const vipMonthly = serverPlanCatalog.find((p) => p.planId === 'vip_monthly');
    const vipAnnual = serverPlanCatalog.find((p) => p.planId === 'vip_annual');
    return [
      {
        name: 'Pro شهري',
        price: `$${proMonthly?.priceUsd ?? 29}`,
        period: `${proMonthly?.durationDays ?? 30} يوماً`,
      },
      {
        name: 'VIP شهري',
        price: `$${vipMonthly?.priceUsd ?? 59}`,
        period: `${vipMonthly?.durationDays ?? 30} يوماً`,
      },
      {
        name: 'VIP سنوي',
        price: `$${vipAnnual?.priceUsd ?? 449}`,
        period: `${vipAnnual?.durationDays ?? 365} يوماً`,
      },
    ];
  }, [serverPlanCatalog]);

  useEffect(() => {
    void fetchPlatformStatsApi().then(setPlatformStats);
    void fetchMemeStatsApi().then(setMemeStats);
    void fetchPropFirmConfigsApi().then(setFirmOverrides);
  }, []);

  useEffect(() => {
    if (!legalModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLegalModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [legalModal]);

  const btc = tickers.BTCUSDT;
  const goldCfd = tickers.XAUUSD;
  const sol = tickers.SOLUSDT;
  const fgTone = fearGreed ? getFearGreedTone(fearGreed.value) : null;

  return (
    <div className="space-y-6">
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="space-y-3.5">
                <div className="text-xs font-semibold text-[#0055FF]">
                  Alliance-strategy · تيليغرام ميني أب
                </div>
                <h1 className="text-2xl sm:text-4xl font-extrabold text-[#0F172A] dark:text-white font-display leading-tight">
                  توصيات الذهب والكريبتو وعملات الميم في مكان واحد
                </h1>
                <p className="text-sm text-slate-600 dark:text-[#94A3B8] leading-relaxed max-w-xl">
                  أسعار مباشرة، نقاط دخول وأهداف واضحة، وتقييم مخاطر فوري مع تنبيهات تيليغرام.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('memes')}
                  className="px-5 py-3 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <span>استكشف عملات الميم والأسواق</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('paid_zone')}
                  className="px-5 py-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#0055FF] text-[#0F172A] dark:text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
                >
                  مقارنة باقات VIP
                </button>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-4 py-3 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#0055FF] text-slate-600 dark:text-[#94A3B8] hover:text-[#0055FF] text-xs font-semibold cursor-pointer transition-colors"
                >
                  الحساب والربط
                </button>
              </div>
            </div>

            {/* Live Market Snapshot — Interactive Chart Links */}
            <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
                <h2 className="text-sm font-bold text-[#0F172A] dark:text-white font-display">
                  نبض السوق المباشر
                </h2>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0F172A] dark:text-slate-300">
                  <TradingViewLogo className="w-3.5 h-3 shrink-0" />
                  <span>TradingView</span>
                </span>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-white/10">
                {[
                  { pair: 'XAUUSD', label: 'الذهب (XAU/USD CFD)', t: goldCfd },
                  { pair: 'BTCUSDT', label: 'بيتكوين (BTC / USDT)', t: btc },
                  { pair: 'SOLUSDT', label: 'سولانا (SOL / USDT)', t: sol },
                ].map((row) => (
                  <button
                    key={row.pair}
                    type="button"
                    onClick={() => {
                      if (onOpenChartPair) onOpenChartPair(row.pair);
                      else onNavigate('free_zone');
                    }}
                    className="w-full py-3 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-right hover:bg-[#F8FAFC] dark:hover:bg-white/[0.04] transition-colors cursor-pointer group"
                  >
                    <span className="text-xs font-semibold text-[#0F172A] dark:text-white group-hover:text-[#0055FF] transition-colors">
                      {row.label}
                    </span>
                    {row.t ? (
                      <div className="text-left font-mono-num tabular-nums min-w-[96px] shrink-0 [contain:layout_style]" dir="ltr">
                        <div className="text-sm leading-5 font-bold text-[#0F172A] dark:text-white whitespace-nowrap">
                          ${row.t.price.toFixed(row.t.decimals)}
                        </div>
                        <div
                          className={`text-[11px] leading-4 font-semibold whitespace-nowrap ${
                            row.t.change24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }`}
                        >
                          {row.t.change24h >= 0 ? '+' : ''}
                          {row.t.change24h.toFixed(2)}%
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 min-w-[96px] text-left">جاري الاتصال...</span>
                    )}
                  </button>
                ))}
              </div>

              {fearGreed && fgTone && (
                <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-[#94A3B8]">
                      مؤشر الخوف والطمع
                    </span>
                    <div className="flex items-center gap-1.5 font-mono-num tabular-nums">
                      <span className="font-bold" style={{ color: fgTone.color }}>
                        {fearGreed.value}/100
                      </span>
                      <span className={`font-semibold ${fgTone.textClass}`}>
                        · {fearGreed.arabicLabel}
                      </span>
                    </div>
                  </div>
                  <div
                    dir="ltr"
                    className="relative h-2 rounded-full overflow-hidden flex gap-0.5 bg-slate-100 dark:bg-white/5"
                  >
                    <div className="h-full w-1/4 bg-[#EF4444]" />
                    <div className="h-full w-1/5 bg-[#F97316]" />
                    <div className="h-full w-[10%] bg-[#EAB308]" />
                    <div className="h-full w-1/5 bg-[#84CC16]" />
                    <div className="h-full w-1/4 bg-[#10B981]" />
                    <span
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-white dark:bg-[#121216] border-2 shadow-sm"
                      style={{
                        left: `${Math.min(97, Math.max(3, fearGreed.value))}%`,
                        borderColor: fgTone.color,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-[#94A3B8]">
                  {PUMP_FUN_REFERRAL_DISCLOSURE_AR}
                </span>
                <a
                  href={PUMP_FUN_REFERRAL_URL}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="font-semibold text-[#0055FF] hover:underline inline-flex items-center gap-1"
                >
                  <span>Trade on Pump.fun</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
                <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                <span>إحصائيات المنصة الحقيقية من قاعدة بيانات الخادم</span>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">الحسابات المسجلة</div>
                <div className="font-mono-num tabular-nums text-2xl font-bold text-[#0F172A] dark:text-white mt-1">
                  {platformStats ? platformStats.registeredUsers : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">المشتركون النشطون</div>
                <div className="font-mono-num tabular-nums text-2xl font-bold text-[#0055FF] mt-1">
                  {platformStats ? platformStats.activeVipSubscribers : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">مستخدمو البوت المربوطون</div>
                <div className="font-mono-num tabular-nums text-2xl font-bold text-[#10B981] mt-1">
                  {platformStats ? platformStats.linkedTelegramUsers : '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">إشارات الميم المسجلة</div>
                <div className="font-mono-num tabular-nums text-2xl font-bold text-[#F59E0B] mt-1">
                  {memeStats ? memeStats.totalSignals : '—'}
                </div>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: GoldBarIcon,
                title: '01. الذهب XAU/USD',
                desc: 'صفقات سكالبينج وسوينغ محدثة لحظياً.',
                action: () => onNavigate('free_zone'),
                cta: 'عرض التوصيات',
              },
              {
                icon: CryptoPulseIcon,
                title: '02. أسواق الكريبتو',
                desc: 'أسعار Binance و OKX مع TradingView ومؤشرات السيولة.',
                action: () => onNavigate('free_zone', 'markets'),
                cta: 'فتح الأسواق',
              },
              {
                icon: MemeRadarIcon,
                title: '03. عملات الميم',
                desc: 'متابعة Solana وتقييم المخاطر من 0 إلى 100.',
                action: () => onNavigate('memes'),
                cta: 'دخول لوحة الميم',
              },
              {
                icon: VipCrownSvgIcon,
                title: '04. عضوية VIP',
                desc: 'إشارات فورية وتنبيهات مباشرة عبر تيليغرام.',
                action: () => onNavigate('paid_zone'),
                cta: 'عرض الباقات',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.title}
                  type="button"
                  onClick={card.action}
                  className="text-right rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 hover:border-[#0055FF]/50 p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
                >
                  <div className="space-y-2.5">
                    <div className="w-10 h-10 rounded-xl bg-[#0055FF]/10 text-[#0055FF] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h2 className="text-sm font-bold text-[#0F172A] dark:text-white group-hover:text-[#0055FF] transition-colors">
                      {card.title}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed">
                      {card.desc}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#0055FF] group-hover:underline">
                    {card.cta} ←
                  </span>
                </button>
              );
            })}
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#10B981]">
                  <Building2 className="w-4 h-4 shrink-0" />
                  <span>بوابة شركات التمويل الموصى بها</span>
                </div>
                <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-white font-display">
                  تداول برأس مال ممول حتى $200K على الذهب والكريبتو
                </h2>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('prop_firms')}
                className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>فتح مقارنة شركات التمويل</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {propFirms.map((firm) => (
                <div
                  key={firm.id}
                  className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <PropFirmLogo firm={firm} size="md" />
                        <span className="text-sm font-bold text-[#0F172A] dark:text-white font-display truncate">
                          {firm.name}
                        </span>
                      </div>
                      <span className="font-mono-num tabular-nums text-xs font-bold text-[#10B981] shrink-0">
                        حتى {firm.maxProfitSplitPct}%
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      {firm.focusLabel}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10 text-[11px]">
                    <code dir="ltr" className="font-mono-num font-bold text-[#0055FF]">
                      {firm.referralCode}
                    </code>
                    {getSafeHttpUrl(firm.referralUrl) && (
                      <a
                        href={getSafeHttpUrl(firm.referralUrl)!}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="font-semibold text-[#0F172A] dark:text-white hover:text-[#0055FF] inline-flex items-center gap-1"
                      >
                        <span>تسجيل</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 space-y-4">
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                آلية العمل في ثلاث خطوات
              </h2>
              <div className="space-y-3 text-xs">
                {[
                  {
                    step: '01. التسجيل',
                    text: 'أنشئ حسابك بالبريد الإلكتروني أو عبر تطبيق تيليغرام.',
                  },
                  {
                    step: '02. المتابعة',
                    text: 'راجع التوصيات المجانية ومؤشر المخاطر قبل اتخاذ قرارك.',
                  },
                  {
                    step: '03. الترقية والتنبيهات',
                    text: 'فعّل باقة VIP عبر USDT واستلم التنبيهات الفورية في البوت.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3.5 space-y-1"
                  >
                    <div className="font-bold text-[#0055FF]">{item.step}</div>
                    <p className="text-slate-600 dark:text-[#94A3B8] leading-relaxed">{item.text}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  ملخص خطط الاشتراك
                </h2>
                <p className="text-xs text-slate-600 dark:text-[#94A3B8]">
                  تسعير شفاف بالـ USDT (BEP20) مع تفعيل فوري عبر الخادم.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {summaryPlans.map((p) => (
                  <div
                    key={p.name}
                    className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3.5 space-y-1"
                  >
                    <div className="font-bold text-[#0F172A] dark:text-white">{p.name}</div>
                    <div dir="ltr" className="font-mono-num text-xl font-extrabold text-[#10B981]">
                      {p.price}
                    </div>
                    <div className="text-[11px] text-slate-500">{p.period}</div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
                <div className="flex items-center gap-2 text-xs text-[#10B981]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>دفع آمن بمطابقة مبلغ فريد على BSC</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('paid_zone')}
                  className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold cursor-pointer"
                >
                  عرض التفاصيل والاشتراك
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
              أسئلة متكررة والسياسات القانونية
            </h2>
            <div className="divide-y divide-slate-200 dark:divide-white/10">
              {HOME_FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q} className="py-3 first:pt-0">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="w-full flex items-center justify-between text-right text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-white cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                    </button>
                    {open && (
                      <p className="text-xs text-slate-600 dark:text-[#94A3B8] pt-2 leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0055FF]">
              <button type="button" onClick={() => setLegalModal('terms')} className="hover:underline cursor-pointer">
                الشروط والأحكام
              </button>
              <button type="button" onClick={() => setLegalModal('privacy')} className="hover:underline cursor-pointer">
                سياسة الخصوصية
              </button>
              <button type="button" onClick={() => setLegalModal('risk')} className="hover:underline cursor-pointer">
                إخلاء المسؤولية والمخاطر
              </button>
            </div>
          </section>

      {legalModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLegalModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                {legalModal === 'terms'
                  ? 'الشروط والأحكام'
                  : legalModal === 'privacy'
                  ? 'سياسة الخصوصية'
                  : 'إخلاء المسؤولية وتحذير المخاطر'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#EF4444] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed space-y-2">
              {legalModal === 'terms' && (
                <p>
                  توفر Alliance-strategy أدوات تحليل فني ومؤشرات مخاطر لأغراض تعليمية فقط. اشتراكات VIP غير قابلة للاسترجاع بعد التفعيل.
                </p>
              )}
              {legalModal === 'privacy' && (
                <p>
                  يحتفظ الخادم ببيانات المصادقة والمحفظة وربط البوت فقط مع تشفير كامل لكلمات المرور.
                </p>
              )}
              {legalModal === 'risk' && (
                <p>
                  تداول الذهب والعملات الرقمية وعملات الميم ينطوي على مخاطر عالية، ولا تُعد القراءات المعروضة استشارة استثمارية.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
