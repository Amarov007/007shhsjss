import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  Coins,
  Crown,
  Flame,
  Loader2,
  Lock,
  PlusCircle,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { DepositIntentRecord, PlanId, TradingSignal } from '../types/trading';
import { PlanDefinition } from '../services/membershipService';
import { isValidUsdtTxId } from '../services/integrityGuard';
import { useAuth } from '../context/AuthContext';
import { SignalsDeskView } from './SignalsDeskView';
import { CopyValueButton } from './CopyValueButton';
import { SupportButton } from './BingxCtaButton';
import { SlidingTabRail } from './SlidingTabRail';

interface PaidVipSectionViewProps {
  onOpenAuth: () => void;
  onGoToProfile?: () => void;
  onGoToMemes?: () => void;
  onNotify: (msg: string) => void;
  onSelectSignal: (signal: TradingSignal) => void;
}

type BillingCycle = 'monthly' | 'quarterly' | 'annual';

const VIP_ANNUAL_PLAN: PlanDefinition = {
  id: 'vip_annual',
  name: 'الباقة السنوية المؤسسية VIP',
  targetAudience: 'للمتداولين طويلي المدى ومضاربي عملات الميم بأقصى توفير سنوي',
  priceMonthly: 59,
  priceQuarterly: 139,
  cadenceLabel: 'سنوياً (365 يوماً)',
  badge: 'توفير 36%',
  roleGranted: 'vip',
  affiliateCommissionPct: 0,
  highlighted: true,
  isActive: true,
  features: [
    { label: 'توصيات الذهب والعملات VIP', value: 'لحظية 24/7' },
    { label: 'عملات الميم (Solana)', value: 'كامل الإشارات + المبكرة' },
    { label: 'ماسح الإطلاقات المبكرة (<24h)', value: 'مفعل' },
    { label: 'قائمة المراقبة وتنبيهات البوت', value: 'تنبيهات لحظية' },
  ],
};

const COMPARISON_ROWS = [
  {
    feature: 'توقيت إشارات عملات الميم (Solana)',
    free: 'متأخرة 15 دقيقة',
    vip: 'لحظية فور الصدور',
  },
  {
    feature: 'تفاصيل الدخول والأهداف TP1–TP3 و SL',
    free: 'مقيدة لعملات VIP',
    vip: 'كاملة + حجم الصفقة المقترح',
  },
  {
    feature: 'ماسح الإطلاقات المبكرة (أقل من 24 ساعة)',
    free: 'غير متاح',
    vip: 'مفتوح بالكامل',
  },
  {
    feature: 'الفلاتر المتقدمة (السيولة / المخاطر / العمر)',
    free: 'بحث وفرز أساسي',
    vip: 'فلاتر سيولة ومخاطر مخصصة',
  },
  {
    feature: 'قائمة مراقبة الميم وتنبيهات بوت تيليغرام',
    free: 'غير متاح',
    vip: 'مفعلة بالربط المباشر',
  },
  {
    feature: 'مكتب الذهب XAU/USD وصفقات السكالبينج',
    free: 'محدود بالقسم العام',
    vip: 'وصول كامل لقسم VIP',
  },
] as const;

const VIP_FAQ_ITEMS = [
  {
    q: 'كيف يتم التحقق من الدفع عبر USDT (BEP20)؟',
    a: 'احجز مبلغ إيداع فريد، حوّل المبلغ الدقيق على شبكة BSC، ثم أرسل TxHash ليتم التفعيل بعد تأكيدات الشبكة.',
  },
  {
    q: 'هل يمكن الترقية من رصيد الحساب؟',
    a: 'نعم، من تبويب "رصيد الحساب USDT" لتفعيل أي باقة فوراً.',
  },
  {
    q: 'ماذا يشمل قسم VIP لعملات الميم؟',
    a: 'نقاط الدخول، TP1–TP3، وقف الخسارة، الإطلاقات المبكرة، فلاتر السيولة المتقدمة، وتنبيهات تيليغرام.',
  },
  {
    q: 'هل توجد عوائد مضمونة؟',
    a: 'لا. التداول ينطوي على مخاطر عالية، وتقدم المنصة تحليلات وإشارات منظمة دون ضمان أرباح.',
  },
] as const;

export const PaidVipSectionView: React.FC<PaidVipSectionViewProps> = ({
  onOpenAuth,
  onGoToProfile,
  onGoToMemes,
  onNotify,
  onSelectSignal,
}) => {
  const {
    user,
    plans,
    serverPlanCatalog,
    platformConfig,
    depositWalletAddress,
    depositIntents,
    hasProAccess,
    hasVipAccess,
    createDepositIntent,
    submitSubscriptionPayment,
    purchaseSubscriptionFromWallet,
  } = useAuth();

  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [checkoutPlan, setCheckoutPlan] = useState<PlanDefinition | null>(null);
  const [paymentTab, setPaymentTab] = useState<'usdt' | 'wallet'>('usdt');
  const [activeIntent, setActiveIntent] = useState<DepositIntentRecord | null>(null);
  const [txId, setTxId] = useState('');
  const [error, setError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isCreatingIntent, setIsCreatingIntent] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const checkoutPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!checkoutPlan || !checkoutPanelRef.current) return;
    const rafId = window.requestAnimationFrame(() => {
      checkoutPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [checkoutPlan]);

  const serverCatalogById = useMemo(
    () => new Map(serverPlanCatalog.map((item) => [item.planId, item])),
    [serverPlanCatalog]
  );

  const annualVipPlan = useMemo<PlanDefinition>(() => {
    const annualItem = serverCatalogById.get('vip_annual');
    const monthlyItem = serverCatalogById.get('vip_monthly');
    return {
      ...VIP_ANNUAL_PLAN,
      name: annualItem?.name || VIP_ANNUAL_PLAN.name,
      priceMonthly: monthlyItem?.priceUsd ?? VIP_ANNUAL_PLAN.priceMonthly,
      priceAnnual: annualItem?.priceUsd ?? 449,
      badge: annualItem ? annualItem.badge ?? undefined : VIP_ANNUAL_PLAN.badge,
      isActive: annualItem ? annualItem.isActive : true,
    };
  }, [serverCatalogById]);

  const getEffectivePlanId = (plan: PlanDefinition): PlanId => {
    if (billingCycle === 'annual' || plan.id === 'vip_annual') return 'vip_annual';
    if (plan.roleGranted === 'pro') {
      return billingCycle === 'quarterly' ? 'pro_quarterly' : 'pro_monthly';
    }
    return billingCycle === 'quarterly' ? 'vip_quarterly' : 'vip_monthly';
  };

  const visiblePlans = useMemo(() => {
    if (billingCycle === 'annual') {
      return annualVipPlan.isActive ? [annualVipPlan] : [];
    }
    return plans.filter((p) => {
      const targetId =
        p.roleGranted === 'pro'
          ? billingCycle === 'quarterly'
            ? 'pro_quarterly'
            : 'pro_monthly'
          : billingCycle === 'quarterly'
          ? 'vip_quarterly'
          : 'vip_monthly';
      const entry = serverCatalogById.get(targetId);
      return entry ? entry.isActive : p.isActive;
    });
  }, [plans, billingCycle, annualVipPlan, serverCatalogById]);

  const getCanonicalPlanAmount = (plan: PlanDefinition) => {
    const effectiveId = getEffectivePlanId(plan);
    const serverItem =
      effectiveId !== 'free' && effectiveId !== 'wallet_topup'
        ? serverCatalogById.get(effectiveId)
        : undefined;
    if (serverItem) return serverItem.priceUsd;
    if (billingCycle === 'annual' || plan.id === 'vip_annual') return plan.priceAnnual ?? 449;
    if (billingCycle === 'quarterly') return plan.priceQuarterly;
    return plan.priceMonthly;
  };

  const checkoutBaseAmount = checkoutPlan ? getCanonicalPlanAmount(checkoutPlan) : 0;
  const walletAddress = depositWalletAddress || platformConfig.wallets.USDT_BEP20;

  const handleSelectPlan = (plan: PlanDefinition) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setError('');
    setTxId('');
    setActiveIntent(null);
    setPaymentTab(user.walletBalanceUsd >= getCanonicalPlanAmount(plan) ? 'wallet' : 'usdt');
    setCheckoutPlan(plan);
  };

  const handleGenerateExactDeposit = async () => {
    if (!checkoutPlan || isCreatingIntent) return;
    setError('');
    setIsCreatingIntent(true);
    try {
      const res = await createDepositIntent(checkoutBaseAmount);
      if (!res.success || !res.intent) {
        setError(res.error ?? 'تعذر توليد مبلغ الإيداع الفريد.');
        return;
      }
      setActiveIntent(res.intent);
      onNotify(`تم حجز المبلغ الفريد $${res.intent.exactAmountUsd.toFixed(4)} USDT لمدة ساعتين.`);
    } finally {
      setIsCreatingIntent(false);
    }
  };

  const handleConfirmUsdt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutPlan || isProcessing) return;
    setError('');
    const cleanTx = txId.trim();
    if (!isValidUsdtTxId(cleanTx, 'USDT_BEP20')) {
      setError(
        'صيغة رقم المعاملة (BEP20 TxHash) غير صالحة — يجب أن تبدأ بـ 0x وتحتوي 64 رمزاً سداسياً.'
      );
      return;
    }

    setIsProcessing(true);
    try {
      const res = await submitSubscriptionPayment({
        planId: getEffectivePlanId(checkoutPlan),
        planName: checkoutPlan.name,
        method: 'USDT_BEP20',
        txId: cleanTx,
      });
      if (!res.success) {
        setError(res.error ?? 'تعذر التحقق من المعاملة على شبكة BSC.');
        return;
      }
      onNotify(`تم التحقق من البلوكشين وتفعيل باقة "${checkoutPlan.name}" بنجاح.`);
      setCheckoutPlan(null);
      setActiveIntent(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleWalletBalanceCheckout = async () => {
    if (!checkoutPlan || !user || isProcessing) return;
    setError('');
    setIsProcessing(true);
    try {
      const res = await purchaseSubscriptionFromWallet(getEffectivePlanId(checkoutPlan));
      if (!res.success) {
        setError(res.error ?? 'تعذر التفعيل عبر رصيد الحساب الحالي.');
        return;
      }
      onNotify(res.message || `تم تفعيل باقة "${checkoutPlan.name}" فوراً.`);
      setCheckoutPlan(null);
    } finally {
      setIsProcessing(false);
    }
  };

  // Subscribed Paid Members View
  if (hasProAccess) {
    return (
      <section className="space-y-6">
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-[#0055FF]/30 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0055FF]/10 text-[#0055FF] flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#0F172A] dark:text-white flex items-center gap-2">
                <span>عضوية القسم المدفوع مفعّلة وموثقة</span>
                {hasVipAccess && (
                  <span className="px-2 py-0.5 rounded-md bg-[#F59E0B]/15 text-[#F59E0B] text-[11px] font-bold">
                    VIP
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
                وصول كامل لتوصيات الذهب XAU/USD وصفقات السكالبينج الحية
                {hasVipAccess ? ' + جميع مزايا VIP لعملات الميم' : ''}.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onGoToMemes && (
              <button
                type="button"
                onClick={onGoToMemes}
                className="px-3.5 py-2 rounded-xl border border-[#F59E0B]/40 text-[#F59E0B] hover:bg-[#F59E0B]/10 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                فتح قسم عملات الميم VIP
              </button>
            )}
            <span className="font-mono-num text-xs font-semibold text-[#10B981]">
              {user?.role === 'admin'
                ? 'صلاحية مدير'
                : user?.role === 'vip'
                ? 'VIP المؤسسية'
                : 'Pro الاحترافية'}
            </span>
          </div>
        </div>

        <SignalsDeskView
          tierScope="VIP"
          title="مكتب التوصيات VIP"
          subtitle="توصيات الذهب XAU/USD وصفقات السكالبينج الحية."
          onSelectSignal={onSelectSignal}
          onCopySuccess={onNotify}
        />
      </section>
    );
  }

  return (
    <section className="space-y-8">
      {/* Header Banner */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0055FF]">
            <Lock className="w-4 h-4" />
            <span>باقات Alliance-strategy VIP</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
            وصول لحظي لإشارات عملات الميم والذهب VIP
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#94A3B8] leading-relaxed">
            افتح مناطق الدخول وأهداف TP1–TP3 وماسح الإطلاقات المبكرة وتنبيهات تيليغرام عبر USDT (BEP20).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {user && (
            <div className="px-4 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 flex items-center gap-2.5">
              <Coins className="w-4 h-4 text-[#10B981] shrink-0" />
              <div>
                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">رصيد USDT المتاح</div>
                <div className="font-mono-num tabular-nums text-sm font-bold text-[#10B981]">
                  ${user.walletBalanceUsd.toFixed(2)}
                </div>
              </div>
              {onGoToProfile && (
                <button
                  type="button"
                  onClick={onGoToProfile}
                  className="mr-2 px-2.5 py-1 rounded-lg bg-[#0055FF]/10 text-[#0055FF] hover:bg-[#0055FF] hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  شحن USDT
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* VIP Meme Coins Highlights */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            icon: Flame,
            title: 'إطلاقات مبكرة <24h',
            desc: 'متابعة أزواج Solana الجديدة التي تتجاوز معايير السيولة والمخاطر فور صدورها دون تأخير 15 دقيقة.',
          },
          {
            icon: ShieldCheck,
            title: 'خطة صفقة كاملة',
            desc: 'كشف منطقة الدخول، 3 أهداف جني أرباح، وقف الخسارة، وحجم المركز المقترح (1–2% من رأس المال).',
          },
          {
            icon: SlidersHorizontal,
            title: 'فلاتر سيولة ومخاطر',
            desc: 'تصفية السوق حسب الحد الأدنى للسيولة، درجة المخاطر 0–100، وعمر الزوج لتجنب السيولة الهشة.',
          },
          {
            icon: Bell,
            title: 'تنبيهات بوت تيليغرام',
            desc: 'أضف عملات الميم لقائمة مراقبتك الخاصة واستلم تنبيهاً فورياً عند اختراق السعر المستهدف.',
          },
        ].map((perk) => {
          const Icon = perk.icon;
          return (
            <div
              key={perk.title}
              className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-2"
            >
              <div className="w-9 h-9 rounded-xl bg-[#0055FF]/10 text-[#0055FF] flex items-center justify-center">
                <Icon className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">{perk.title}</h2>
              <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed">
                {perk.desc}
              </p>
            </div>
          );
        })}
      </div>

      {/* Plan Picker or Checkout */}
      {!checkoutPlan ? (
        <div className="space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-lg font-bold text-[#0F172A] dark:text-white font-display">
              اختر خطة الاشتراك المناسبة
            </h2>

            <SlidingTabRail
              items={[
                { id: 'monthly', label: 'شهري' },
                { id: 'quarterly', label: 'ربع سنوي' },
                { id: 'annual', label: 'سنوي (VIP)', tone: 'amber' },
              ]}
              value={billingCycle}
              onChange={setBillingCycle}
              ariaLabel="دورة الاشتراك"
              variant="panel"
              size="sm"
            />
          </div>

          <div
            className={`grid grid-cols-1 ${
              visiblePlans.length === 1 ? 'max-w-xl mx-auto' : 'md:grid-cols-2'
            } gap-6`}
          >
            {visiblePlans.map((plan) => {
              const effectiveId = getEffectivePlanId(plan);
              const serverItem =
                effectiveId !== 'free' && effectiveId !== 'wallet_topup'
                  ? serverCatalogById.get(effectiveId)
                  : undefined;
              const activePrice = getCanonicalPlanAmount(plan);
              const displayName = serverItem?.name || plan.name;
              const displayBadge = serverItem ? serverItem.badge ?? undefined : plan.badge;
              const monthsCount = billingCycle === 'annual' ? 12 : billingCycle === 'quarterly' ? 3 : 1;
              const monthlyRefPrice =
                plan.roleGranted === 'pro'
                  ? serverCatalogById.get('pro_monthly')?.priceUsd ?? plan.priceMonthly
                  : serverCatalogById.get('vip_monthly')?.priceUsd ?? plan.priceMonthly;
              const fullPrice = monthlyRefPrice * monthsCount;
              const savingsPct =
                monthsCount > 1 && fullPrice > activePrice
                  ? Math.round(((fullPrice - activePrice) / fullPrice) * 100)
                  : 0;
              const perMonthEquivalent = (activePrice / monthsCount).toFixed(1);

              return (
                <div
                  key={plan.id}
                  className={`rounded-2xl p-6 sm:p-7 bg-white dark:bg-[#121216] border flex flex-col justify-between gap-6 transition-all duration-200 ${
                    plan.highlighted
                      ? 'border-[#F59E0B]/60'
                      : 'border-slate-200 dark:border-white/10 hover:border-[#0055FF]/45'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-[#0F172A] dark:text-white">
                        {displayName}
                      </h3>
                      {displayBadge && (
                        <span className="text-xs font-bold text-[#F59E0B]">{displayBadge}</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
                      {plan.targetAudience}
                    </p>

                    <div className="mt-5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 space-y-2">
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <div className="flex items-baseline gap-1.5" dir="ltr">
                          <span className="font-mono-num tabular-nums text-3xl sm:text-4xl font-extrabold text-[#0F172A] dark:text-white">
                            ${activePrice}
                          </span>
                          <span className="font-mono-num text-xs font-bold text-[#10B981]">
                            USDT
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-slate-500 dark:text-[#94A3B8]">
                          {billingCycle === 'annual'
                            ? 'سنوياً (365 يوماً)'
                            : billingCycle === 'quarterly'
                            ? 'ربع سنوي (90 يوماً)'
                            : 'شهرياً (30 يوماً)'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-200/70 dark:border-white/[0.06]">
                        <span className="text-slate-500 dark:text-[#94A3B8]">
                          التكلفة الشهرية:{' '}
                          <strong dir="ltr" className="font-mono-num tabular-nums text-[#0F172A] dark:text-white">
                            ${perMonthEquivalent}/شهر
                          </strong>
                        </span>
                        {savingsPct > 0 ? (
                          <span className="font-mono-num tabular-nums font-bold text-[#10B981]">
                            <span className="line-through text-slate-400 ml-1.5">
                              ${fullPrice}
                            </span>
                            وفّر {savingsPct}%
                          </span>
                        ) : (
                          <span className="font-mono-num text-[#0055FF] font-semibold">
                            تحقق BSC فوري
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-6 space-y-3 border-t border-slate-200 dark:border-white/10 pt-5 text-xs">
                      {plan.features.map((feat) => (
                        <div
                          key={feat.label}
                          className="flex items-center justify-between gap-2 min-w-0"
                        >
                          <span className="text-slate-600 dark:text-[#94A3B8] truncate">
                            {feat.label}
                          </span>
                          <span className="font-semibold text-[#0F172A] dark:text-white shrink-0">
                            {feat.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectPlan(plan)}
                    className={`w-full py-3 px-4 rounded-xl text-xs font-bold transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer ${
                      plan.highlighted
                        ? 'bg-gradient-to-l from-[#D97706] via-[#F59E0B] to-[#B45309] text-[#09090B] font-extrabold'
                        : 'bg-[#0055FF] hover:bg-[#0044CC] text-white'
                    }`}
                  >
                    <span>{user ? 'اختيار الخطة والدفع' : 'سجّل الدخول للاشتراك'}</span>
                    <span dir="ltr" className="font-mono-num tabular-nums">
                      (${activePrice} USDT)
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          {visiblePlans.length === 0 && (
            <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-8 text-center text-xs text-slate-600 dark:text-[#94A3B8]">
              لا توجد باقات متاحة حالياً في دورة الفوترة المختارة. يمكنك اختيار دورة أخرى أعلاه.
            </div>
          )}
        </div>
      ) : (
        /* Checkout Panel with 2-Step Exact BEP20 Intent + Atomic Wallet Purchase */
        <div
          ref={checkoutPanelRef}
          className="scroll-mt-24 max-w-2xl mx-auto rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-white font-display">
                تأكيد الاشتراك —{' '}
                {(() => {
                  const eff = getEffectivePlanId(checkoutPlan);
                  return (
                    (eff !== 'free' && eff !== 'wallet_topup'
                      ? serverCatalogById.get(eff)?.name
                      : undefined) || checkoutPlan.name
                  );
                })()}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
                <span>السعر الرسمي:</span>
                <strong dir="ltr" className="font-mono-num tabular-nums text-sm text-[#10B981]">
                  ${checkoutBaseAmount.toFixed(2)} USDT
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCheckoutPlan(null)}
              className="text-xs font-semibold text-[#0055FF] hover:underline cursor-pointer"
            >
              تغيير الباقة
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setPaymentTab('usdt');
                setError('');
              }}
              className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                paymentTab === 'usdt'
                  ? 'bg-[#0055FF] text-white'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              <Wallet className="w-4 h-4 shrink-0" />
              <span>تحويل USDT (BEP20)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPaymentTab('wallet');
                setError('');
              }}
              className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                paymentTab === 'wallet'
                  ? 'bg-[#0055FF] text-white'
                  : 'text-slate-600 dark:text-[#94A3B8]'
              }`}
            >
              <Coins className="w-4 h-4 shrink-0" />
              <span>رصيد الحساب (${(user?.walletBalanceUsd ?? 0).toFixed(2)})</span>
            </button>
          </div>

          {paymentTab === 'usdt' ? (
            <form onSubmit={handleConfirmUsdt} className="space-y-5">
              {/* Step 1: Reserve Exact Unique Amount */}
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                    الخطوة 1: حجز مبلغ الإيداع الفريد
                  </span>
                  <button
                    type="button"
                    disabled={isCreatingIntent}
                    onClick={handleGenerateExactDeposit}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isCreatingIntent ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <PlusCircle className="w-3.5 h-3.5" />
                    )}
                    <span>إنشاء مبلغ إيداع فريد</span>
                  </button>
                </div>

                {(activeIntent || depositIntents.length > 0) && (
                  <div className="rounded-lg bg-white dark:bg-[#121216] border border-[#0055FF]/35 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs">
                      <span className="text-slate-500 dark:text-[#94A3B8]">
                        حوّل هذا المبلغ الدقيق بالضبط:{' '}
                      </span>
                      <strong
                        dir="ltr"
                        className="font-mono-num tabular-nums text-sm text-[#10B981]"
                      >
                        {(activeIntent ?? depositIntents[0]).exactAmountUsd.toFixed(4)} USDT
                      </strong>
                    </div>
                    <CopyValueButton
                      value={(activeIntent ?? depositIntents[0]).exactAmountUsd.toFixed(4)}
                      label="المبلغ الدقيق"
                      onCopied={onNotify}
                      size="sm"
                      showText
                    />
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-5 flex flex-col sm:flex-row items-center gap-5">
                <div className="p-3 rounded-xl bg-white shrink-0 border border-slate-200">
                  <QRCodeSVG value={walletAddress} size={110} />
                </div>
                <div className="flex-1 min-w-0 space-y-2.5 w-full">
                  <div className="text-xs text-slate-500 dark:text-[#94A3B8] leading-relaxed">
                    عنوان الاستلام الرسمي على شبكة{' '}
                    <strong className="font-mono-num text-[#0055FF]">BEP20 (BSC)</strong>:
                  </div>
                  <div className="flex items-center gap-2">
                    <code
                      dir="ltr"
                      className="flex-1 truncate px-3 py-2 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white"
                    >
                      {walletAddress}
                    </code>
                    <CopyValueButton
                      value={walletAddress}
                      label="عنوان محفظة USDT BEP20"
                      onCopied={onNotify}
                      size="sm"
                      showText
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-[#F59E0B]">
                      يتطلب 12 تأكيداً على شبكة BSC ومطابقة المبلغ الدقيق المحجوز لحسابك.
                    </p>
                    <SupportButton variant="full" className="!py-1.5 !px-3" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1.5">
                  الخطوة 2: رقم معاملة البلوكشين (BEP20 TxHash)
                </label>
                <input
                  type="text"
                  required
                  value={txId}
                  onChange={(e) => setTxId(e.target.value)}
                  placeholder="0x... (يبدأ بـ 0x ويتكون من 66 خانة)"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                />
                {error && <p className="text-xs text-[#EF4444] mt-1.5">{error}</p>}
              </div>

              <button
                type="submit"
                disabled={isProcessing}
                className="w-full py-3 px-4 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-sm font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isProcessing && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>التحقق على البلوكتشين وتفعيل الباقة</span>
              </button>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-[#94A3B8]">المبلغ المطلوب من الرصيد:</span>
                  <span dir="ltr" className="font-mono-num tabular-nums text-base font-bold text-[#0055FF]">
                    ${checkoutBaseAmount.toFixed(2)} USDT
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 dark:text-[#94A3B8]">رصيد حسابك المتاح (USDT):</span>
                  <span className="font-mono-num tabular-nums text-lg font-bold text-[#10B981]">
                    ${(user?.walletBalanceUsd ?? 0).toFixed(2)}
                  </span>
                </div>

                {onGoToProfile && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={onGoToProfile}
                      className="text-xs font-semibold text-[#0055FF] hover:underline cursor-pointer"
                    >
                      شحن الرصيد بـ USDT (BEP20) من الملف الشخصي
                    </button>
                  </div>
                )}
              </div>

              {error && <p className="text-xs text-[#EF4444]">{error}</p>}

              <button
                type="button"
                disabled={isProcessing || (user?.walletBalanceUsd ?? 0) < checkoutBaseAmount}
                onClick={handleWalletBalanceCheckout}
                className="w-full py-3 px-4 rounded-xl bg-[#10B981] hover:bg-[#0ea572] disabled:opacity-50 text-white text-sm font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isProcessing && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  تفعيل باقة {checkoutPlan.name} بخصم ${checkoutBaseAmount.toFixed(2)} USDT من الرصيد
                </span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Free vs VIP Comparison Table */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
            مقارنة الخطة المجانية مقابل باقة VIP
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-500 dark:text-[#94A3B8]">
                <th className="py-3 px-4 font-medium">الميزة</th>
                <th className="py-3 px-4 font-medium">المجاني (Free)</th>
                <th className="py-3 px-4 font-medium text-[#0055FF]">المؤسسي (VIP)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature}>
                  <td className="py-3 px-4 font-semibold text-[#0F172A] dark:text-white">
                    {row.feature}
                  </td>
                  <td className="py-3 px-4 text-slate-500 dark:text-[#94A3B8]">{row.free}</td>
                  <td className="py-3 px-4 font-semibold text-[#10B981]">{row.vip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* FAQ Accordion */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
          الأسئلة الشائعة حول اشتراكات VIP
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {VIP_FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div key={item.q} className="py-3 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between gap-3 text-right text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-white cursor-pointer py-1"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#0055FF]' : 'text-slate-400'
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed pt-2">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
