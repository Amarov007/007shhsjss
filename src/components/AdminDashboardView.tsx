import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BellRing,
  Building2,
  Check,
  Coins,
  CreditCard,
  DollarSign,
  Edit3,
  ExternalLink,
  Flame,
  Gift,
  KeyRound,
  Loader2,
  Megaphone,
  Pin,
  PlusCircle,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AssetPair,
  BroadcastAudience,
  BroadcastPriority,
  DiscountCode,
  MemeSignalItem,
  MemeSignalStatus,
  PlanConfig,
  PlanId,
  PlatformConfig,
  RewardTask,
  ServerPlanCatalogItem,
  SignalDirection,
  SignalTier,
  SubscriptionStatus,
  Timeframe,
  TradingSignal,
  UserRole,
} from '../types/trading';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import { CORE_SIGNAL_PAIRS } from '../services/marketDataService';
import { getAssetMeta, roundToDecimals } from '../services/quantEngine';
import { isValidUsdtWalletAddress } from '../services/integrityGuard';
import {
  adminCreateMemeSignalApi,
  adminDeleteMemeSignalApi,
  adminFetchMemeSignalsApi,
  adminResetPropFirmConfigsApi,
  adminUpdateMemeSignalStatusApi,
  adminUpdatePropFirmConfigsApi,
  fetchPropFirmConfigsApi,
} from '../services/serverAuth';
import { applyPropFirmOverrides, PROP_FIRMS_LIST } from '../utils/propFirmData';
import { getSafeHttpUrl } from '../utils/safeUrl';
import { PropFirmLogo } from './PropFirmLogo';
import {
  buildTelegramBotUrl,
  buildTelegramShareUrl,
  triggerTelegramLink,
} from '../services/telegramBridge';
import { NumericInput } from './NumericInput';
import { CopyValueButton } from './CopyValueButton';
import { SlidingTabRail } from './SlidingTabRail';

interface AdminDashboardViewProps {
  onNotify: (msg: string) => void;
}

type AdminTab =
  | 'payments'
  | 'users'
  | 'meme_signals'
  | 'prop_firms'
  | 'plans'
  | 'rewards'
  | 'discounts'
  | 'broadcast'
  | 'signals';

const DAY_MS = 24 * 60 * 60 * 1000;

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({ onNotify }) => {
  const {
    user: currentAdmin,
    isAdmin,
    allUsers,
    payments,
    plans,
    serverPlanCatalog,
    platformConfig,
    commissions,
    withdrawals,
    securityEvents,
    tasks,
    taskSubmissions,
    discountCodes,
    broadcasts,
    telegramGlobalConfig,
    reviewPaymentRequest,
    updatePlan,
    updateServerPlans,
    resetPlans,
    updatePlatformConfig,
    adminToggleUserSuspend,
    adminResetUserPassword,
    adminSetUserSubscription,
    reviewWithdrawal,
    publishCustomSignal,
    createRewardTask,
    updateRewardTask,
    deleteRewardTask,
    reviewTaskSubmission,
    createDiscountCode,
    updateDiscountCode,
    deleteDiscountCode,
    sendBroadcast,
    deleteBroadcast,
  } = useAuth();
  const { tickers, tickerList } = useMarket();

  const [activeTab, setActiveTab] = useState<AdminTab>('users');

  // Payments filter
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'rejected'
  >('all');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [rejectingPaymentId, setRejectingPaymentId] = useState<string | null>(null);
  const [rejectionReasonDraft, setRejectionReasonDraft] = useState('');

  // Users search & subscription control
  const [userSearch, setUserSearch] = useState('');
  const [emailLookupQuery, setEmailLookupQuery] = useState('');
  const [selectedManagedUserId, setSelectedManagedUserId] = useState<string | null>(null);
  const [manualRole, setManualRole] = useState<UserRole>('vip');
  const [manualPlan, setManualPlan] = useState<PlanId>('vip_monthly');
  const [manualDays, setManualDays] = useState<number>(30);
  const [editingSubUserId, setEditingSubUserId] = useState<string | null>(null);
  const [subDraftRole, setSubDraftRole] = useState<UserRole>('vip');
  const [subDraftPlan, setSubDraftPlan] = useState<PlanId>('vip_monthly');
  const [subDraftStatus, setSubDraftStatus] = useState<SubscriptionStatus>('active');
  const [subDraftDays, setSubDraftDays] = useState<number>(30);
  const [resetResultInfo, setResetResultInfo] = useState<{
    email: string;
    temporaryPassword: string;
  } | null>(null);
  const [isUserActionBusy, setIsUserActionBusy] = useState(false);

  // Meme Signals Manager state
  const [memeSignals, setMemeSignals] = useState<MemeSignalItem[]>([]);
  const [isLoadingMemeSignals, setIsLoadingMemeSignals] = useState(false);
  const [msSymbol, setMsSymbol] = useState('');
  const [msName, setMsName] = useState('');
  const [msTokenAddr, setMsTokenAddr] = useState('');
  const [msPairAddr, setMsPairAddr] = useState('');
  const [msPrice, setMsPrice] = useState('');
  const [msEntryMin, setMsEntryMin] = useState('');
  const [msEntryMax, setMsEntryMax] = useState('');
  const [msTp1, setMsTp1] = useState('');
  const [msTp2, setMsTp2] = useState('');
  const [msTp3, setMsTp3] = useState('');
  const [msSl, setMsSl] = useState('');
  const [msSizePct, setMsSizePct] = useState(1.5);
  const [msRiskScore, setMsRiskScore] = useState(55);
  const [msRationale, setMsRationale] = useState(
    'اختراق زخم مدعوم بنسبة شراء مرتفعة وسيولة مستقرة على Solana.'
  );
  const [msEarlyLaunch, setMsEarlyLaunch] = useState(false);
  const [isPublishingMeme, setIsPublishingMeme] = useState(false);

  // Broadcast notifications state
  const [bcastTitle, setBcastTitle] = useState('');
  const [bcastMessage, setBcastMessage] = useState('');
  const [bcastPriority, setBcastPriority] = useState<BroadcastPriority>('signal');
  const [bcastAudience, setBcastAudience] = useState<BroadcastAudience>('all');
  const [bcastIncludeApp, setBcastIncludeApp] = useState(true);
  const [bcastIncludeBot, setBcastIncludeBot] = useState(true);
  const [bcastError, setBcastError] = useState('');

  // Plan editor drafts & Platform Config
  const [planDrafts, setPlanDrafts] = useState<Record<string, PlanConfig>>({});
  const [serverPlanDrafts, setServerPlanDrafts] = useState<
    Record<string, { priceUsd: string; name: string; badge: string; isActive: boolean }>
  >({});
  const [isSavingPlans, setIsSavingPlans] = useState(false);
  const [plansError, setPlansError] = useState('');
  const [configDraft, setConfigDraft] = useState<PlatformConfig>(platformConfig);
  const [configError, setConfigError] = useState('');
  const [confirmWalletChange, setConfirmWalletChange] = useState(false);

  // Rewards & Tasks management state
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPoints, setTaskPoints] = useState<number>(100);
  const [taskCondition, setTaskCondition] = useState('');
  const [taskActionUrl, setTaskActionUrl] = useState('');
  const [taskRequiresApproval, setTaskRequiresApproval] = useState(true);
  const [taskIsActive, setTaskIsActive] = useState(true);
  const [taskFormError, setTaskFormError] = useState('');

  // Discount codes management state
  const [discountCodeInput, setDiscountCodeInput] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [discountValue, setDiscountValue] = useState<number>(15);
  const [discountMaxUses, setDiscountMaxUses] = useState<number>(0);
  const [discountValidDays, setDiscountValidDays] = useState<number>(30);
  const [discountFormError, setDiscountFormError] = useState('');

  useEffect(() => {
    const map: Record<string, PlanConfig> = {};
    plans.forEach((p) => {
      map[p.id] = { ...p, features: p.features.map((f) => ({ ...f })) };
    });
    setPlanDrafts(map);
  }, [plans]);

  useEffect(() => {
    const map: Record<string, { priceUsd: string; name: string; badge: string; isActive: boolean }> = {};
    serverPlanCatalog.forEach((item) => {
      map[item.planId] = {
        priceUsd: String(item.priceUsd),
        name: item.name,
        badge: item.badge ?? '',
        isActive: item.isActive,
      };
    });
    setServerPlanDrafts(map);
    setPlansError('');
  }, [serverPlanCatalog]);

  useEffect(() => {
    setConfigDraft(platformConfig);
    setConfirmWalletChange(false);
    setConfigError('');
  }, [platformConfig]);

  const loadMemeSignals = async () => {
    setIsLoadingMemeSignals(true);
    try {
      const list = await adminFetchMemeSignalsApi();
      setMemeSignals(list);
    } finally {
      setIsLoadingMemeSignals(false);
    }
  };

  useEffect(() => {
    if (isAdmin && activeTab === 'meme_signals') {
      void loadMemeSignals();
    }
  }, [isAdmin, activeTab]);

  // Prop Firms Referral Codes & Registration Links Editor State
  const [propFirmDrafts, setPropFirmDrafts] = useState<
    Record<string, { referralCode: string; referralUrl: string }>
  >(() => {
    const init: Record<string, { referralCode: string; referralUrl: string }> = {};
    PROP_FIRMS_LIST.forEach((f) => {
      init[f.id] = { referralCode: f.referralCode, referralUrl: f.referralUrl };
    });
    return init;
  });
  const [isLoadingPropFirms, setIsLoadingPropFirms] = useState(false);
  const [isSavingPropFirms, setIsSavingPropFirms] = useState(false);
  const [propFirmsError, setPropFirmsError] = useState('');

  const loadPropFirmDrafts = async () => {
    setIsLoadingPropFirms(true);
    setPropFirmsError('');
    try {
      const overrides = await fetchPropFirmConfigsApi();
      const merged = applyPropFirmOverrides(overrides);
      const next: Record<string, { referralCode: string; referralUrl: string }> = {};
      merged.forEach((f) => {
        next[f.id] = { referralCode: f.referralCode, referralUrl: f.referralUrl };
      });
      setPropFirmDrafts(next);
    } finally {
      setIsLoadingPropFirms(false);
    }
  };

  useEffect(() => {
    if (isAdmin && activeTab === 'prop_firms') {
      void loadPropFirmDrafts();
    }
  }, [isAdmin, activeTab]);

  // Custom signal form state
  const [pair, setPair] = useState<AssetPair>('XAUUSD');
  const [tier, setTier] = useState<SignalTier>('VIP');
  const [direction, setDirection] = useState<SignalDirection>('BUY');
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const [entryPrice, setEntryPrice] = useState<string>(
    tickers.XAUUSD?.price ? String(tickers.XAUUSD.price) : ''
  );
  const [tp1, setTp1] = useState<string>('');
  const [tp2, setTp2] = useState<string>('');
  const [tp3, setTp3] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [rationale, setRationale] = useState<string>(
    'توصية مكتب خاصة: سيولة مؤسسية مع تأكيد كسر الهيكل السعري.'
  );
  const [isPinned, setIsPinned] = useState(true);

  const stats = useMemo(() => {
    const totalUsers = allUsers.length;
    const activeVip = allUsers.filter(
      (u) => (u.role === 'pro' || u.role === 'vip') && u.subscriptionStatus === 'active'
    ).length;
    const approvedRevenue = payments
      .filter((p) => p.status === 'approved')
      .reduce((acc, p) => acc + p.amountUsd, 0);
    const pendingPayments = payments.filter((p) => p.status === 'pending').length;
    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;
    const pendingTaskSubs = taskSubmissions.filter((s) => s.status === 'pending').length;
    const totalUserBalances = allUsers.reduce((acc, u) => acc + (u.walletBalanceUsd || 0), 0);
    const totalCommissionsGenerated = commissions.reduce((acc, c) => acc + c.commissionUsd, 0);
    const netTreasury = Math.max(0, approvedRevenue - totalCommissionsGenerated);

    return {
      totalUsers,
      activeVip,
      approvedRevenue,
      pendingPayments,
      pendingWithdrawals,
      pendingTaskSubs,
      totalUserBalances,
      totalCommissionsGenerated,
      netTreasury,
    };
  }, [allUsers, payments, withdrawals, commissions, taskSubmissions]);

  const filteredPayments = useMemo(() => {
    const q = paymentSearch.trim().toLowerCase();
    return payments.filter((p) => {
      if (paymentStatusFilter !== 'all' && p.status !== paymentStatusFilter) return false;
      if (
        q &&
        !p.userName.toLowerCase().includes(q) &&
        !p.userEmail.toLowerCase().includes(q) &&
        !p.txId.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [payments, paymentStatusFilter, paymentSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return allUsers.filter((u) => {
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.uid ?? '').toLowerCase().includes(q) ||
        u.telegramHandle.toLowerCase().includes(q) ||
        u.referralCode.toLowerCase().includes(q)
      );
    });
  }, [allUsers, userSearch]);

  const emailSearchMatches = useMemo(() => {
    const q = emailLookupQuery.trim().toLowerCase();
    const candidates = allUsers.filter((u) => !u.isAdmin);
    if (!q) return candidates.slice(0, 6);
    return candidates
      .filter(
        (u) =>
          u.email.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          (u.uid ?? '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allUsers, emailLookupQuery]);

  const selectedManagedUser = useMemo(() => {
    if (selectedManagedUserId) {
      const found = allUsers.find((u) => u.id === selectedManagedUserId);
      if (found) return found;
    }
    const q = emailLookupQuery.trim().toLowerCase();
    if (q) {
      const exact = allUsers.find(
        (u) => !u.isAdmin && (u.email.toLowerCase() === q || (u.uid ?? '').toLowerCase() === q)
      );
      if (exact) return exact;
    }
    return null;
  }, [allUsers, selectedManagedUserId, emailLookupQuery]);

  const referralsByUserId = useMemo(() => {
    const map: Record<string, number> = {};
    allUsers.forEach((u) => {
      if (u.referredByUserId) {
        map[u.referredByUserId] = (map[u.referredByUserId] ?? 0) + 1;
      }
    });
    return map;
  }, [allUsers]);

  const selectablePairs = useMemo(() => {
    if (tickerList.length > 0) return tickerList.slice(0, 100).map((t) => t.pair);
    return CORE_SIGNAL_PAIRS;
  }, [tickerList]);

  if (!isAdmin) {
    return (
      <section className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-10 text-center max-w-xl mx-auto">
        <h2 className="text-xl font-bold text-[#0F172A] dark:text-white font-display">
          الوصول مقيد بمدير المنصة
        </h2>
        <p className="text-sm text-slate-600 dark:text-[#94A3B8] mt-2">
          لوحة الإدارة متاحة حصرياً للحسابات الموثقة من الخادم بصلاحية مدير المنصة (Admin).
        </p>
      </section>
    );
  }

  const buildPlanUpdatePayload = (
    item: ServerPlanCatalogItem
  ):
    | { ok: false; error: string }
    | {
        ok: true;
        payload: {
          planId: Exclude<PlanId, 'free' | 'wallet_topup'>;
          priceUsd: number;
          name: string;
          badge: string;
          isActive: boolean;
        };
      } => {
    const draft = serverPlanDrafts[item.planId];
    const parsedPrice = Number(draft?.priceUsd ?? item.priceUsd);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 1 || parsedPrice > 50_000) {
      return {
        ok: false,
        error: `سعر "${item.name}" يجب أن يكون بين $1 و $50,000 USDT.`,
      };
    }
    return {
      ok: true,
      payload: {
        planId: item.planId,
        priceUsd: Math.round(parsedPrice * 100) / 100,
        name: (draft?.name ?? item.name).trim() || item.name,
        badge: (draft?.badge ?? item.badge ?? '').trim(),
        isActive: draft?.isActive ?? item.isActive,
      },
    };
  };

  const handleSaveSingleServerPlan = async (item: ServerPlanCatalogItem) => {
    setPlansError('');
    const built = buildPlanUpdatePayload(item);
    if (!built.ok) {
      setPlansError(built.error);
      return;
    }
    setIsSavingPlans(true);
    try {
      const res = await updateServerPlans([built.payload]);
      if (!res.success) {
        setPlansError(res.error ?? 'تعذر حفظ سعر الباقة.');
        return;
      }
      onNotify(`تم حفظ سعر "${built.payload.name}" ($${built.payload.priceUsd} USDT) على الخادم.`);
    } finally {
      setIsSavingPlans(false);
    }
  };

  const handleSaveAllServerPlans = async () => {
    setPlansError('');
    const updates: Array<{
      planId: Exclude<PlanId, 'free' | 'wallet_topup'>;
      priceUsd: number;
      name: string;
      badge: string;
      isActive: boolean;
    }> = [];

    for (const item of serverPlanCatalog) {
      const built = buildPlanUpdatePayload(item);
      if (!built.ok) {
        setPlansError(built.error);
        return;
      }
      updates.push(built.payload);
    }

    setIsSavingPlans(true);
    try {
      const res = await updateServerPlans(updates);
      if (!res.success) {
        setPlansError(res.error ?? 'تعذر حفظ تعديلات الباقات.');
        return;
      }
      // Keep UI targetAudience/features in sync if admin edited them locally
      Object.values(planDrafts).forEach((d) => {
        updatePlan(d.id, {
          targetAudience: d.targetAudience.trim(),
          features: d.features,
        });
      });
      onNotify('تم حفظ جميع أسعار وإعدادات الاشتراكات على الخادم وتحديثها لجميع المستخدمين.');
    } finally {
      setIsSavingPlans(false);
    }
  };

  const handleResetServerPlans = async () => {
    setPlansError('');
    setIsSavingPlans(true);
    try {
      const res = await resetPlans();
      if (!res.success) {
        setPlansError(res.error ?? 'تعذر استعادة الأسعار الافتراضية.');
        return;
      }
      onNotify('تمت استعادة الأسعار والإعدادات الافتراضية للباقات على الخادم.');
    } finally {
      setIsSavingPlans(false);
    }
  };

  const walletChanged =
    configDraft.wallets.USDT_BEP20.trim() !== platformConfig.wallets.USDT_BEP20.trim();

  const executePlatformConfigSave = () => {
    setConfigError('');
    const res = updatePlatformConfig(configDraft);
    if (!res.success) {
      setConfigError(res.error ?? 'تعذر حفظ إعدادات المنصة.');
      return;
    }
    setConfirmWalletChange(false);
    onNotify('تم حفظ إعدادات المنصة وروابط الدعم بنجاح.');
  };

  const handleSavePlatformConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError('');
    if (!isValidUsdtWalletAddress(configDraft.wallets.USDT_BEP20.trim(), 'USDT_BEP20')) {
      setConfigError(
        'عنوان محفظة USDT (BEP20) غير صالح — يجب أن يبدأ بـ 0x ويتكون من 42 رمزاً سداسياً.'
      );
      return;
    }
    if (walletChanged && !confirmWalletChange) {
      setConfirmWalletChange(true);
      return;
    }
    executePlatformConfigSave();
  };

  const resetTaskForm = () => {
    setEditingTaskId(null);
    setTaskTitle('');
    setTaskDesc('');
    setTaskPoints(100);
    setTaskCondition('');
    setTaskActionUrl('');
    setTaskRequiresApproval(true);
    setTaskIsActive(true);
    setTaskFormError('');
  };

  const handleEditTask = (task: RewardTask) => {
    setEditingTaskId(task.id);
    setTaskTitle(task.title);
    setTaskDesc(task.description);
    setTaskPoints(task.pointsReward);
    setTaskCondition(task.completionCondition ?? '');
    setTaskActionUrl(task.actionUrl ?? '');
    setTaskRequiresApproval(task.requiresApproval);
    setTaskIsActive(task.isActive);
    setTaskFormError('');
  };

  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTaskFormError('');
    if (editingTaskId) {
      updateRewardTask(editingTaskId, {
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        pointsReward: Math.max(5, Math.floor(taskPoints || 5)),
        completionCondition: taskCondition.trim() || undefined,
        actionUrl: taskActionUrl.trim() || undefined,
        requiresApproval: taskRequiresApproval,
        isActive: taskIsActive,
      });
      onNotify('تم تحديث بيانات المهمة بنجاح.');
      resetTaskForm();
      return;
    }

    const res = createRewardTask({
      title: taskTitle,
      description: taskDesc,
      pointsReward: taskPoints,
      requiresApproval: taskRequiresApproval,
      completionCondition: taskCondition.trim() || undefined,
      actionUrl: taskActionUrl.trim() || undefined,
      isActive: taskIsActive,
    });
    if (!res.success) {
      setTaskFormError(res.error ?? 'تعذر إنشاء المهمة.');
      return;
    }
    onNotify('تمت إضافة المهمة الجديدة في مركز المكافآت.');
    resetTaskForm();
  };

  const handleCreateDiscount = (e: React.FormEvent) => {
    e.preventDefault();
    setDiscountFormError('');
    const expiresAt =
      discountValidDays > 0 ? Date.now() + Math.floor(discountValidDays) * DAY_MS : null;
    const maxUses = discountMaxUses > 0 ? Math.floor(discountMaxUses) : null;

    const res = createDiscountCode({
      code: discountCodeInput,
      discountType,
      discountValue,
      expiresAt,
      maxUses,
      isActive: true,
    });
    if (!res.success) {
      setDiscountFormError(res.error ?? 'تعذر إنشاء كود الخصم.');
      return;
    }
    onNotify(`تم إنشاء كود الخصم (${discountCodeInput.toUpperCase()}) بنجاح.`);
    setDiscountCodeInput('');
  };

  const handleCreateMemeSignal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPublishingMeme) return;
    const priceUsd = parseFloat(msPrice);
    const entryMin = parseFloat(msEntryMin);
    const entryMax = parseFloat(msEntryMax);
    const t1 = parseFloat(msTp1);
    const t2 = parseFloat(msTp2);
    const t3 = parseFloat(msTp3);
    const sl = parseFloat(msSl);

    if (!msSymbol.trim() || !priceUsd || !entryMin || !entryMax || !t1 || !t2 || !t3 || !sl) {
      onNotify('يرجى تعبئة كافة أسعار الدخول والأهداف ووقف الخسارة لعملة الميم.');
      return;
    }

    setIsPublishingMeme(true);
    try {
      const res = await adminCreateMemeSignalApi({
        symbol: msSymbol.trim().toUpperCase(),
        name: msName.trim() || msSymbol.trim().toUpperCase(),
        tokenAddress: msTokenAddr.trim() || `SOL_${Date.now()}`,
        pairAddress: msPairAddr.trim() || `PAIR_${Date.now()}`,
        priceUsd,
        entryMin,
        entryMax,
        tp1: t1,
        tp2: t2,
        tp3: t3,
        stopLoss: sl,
        suggestedSizePct: Math.min(2, Math.max(0.25, msSizePct)),
        riskScore: Math.min(100, Math.max(0, msRiskScore)),
        rationale: msRationale.trim(),
        isEarlyLaunch: msEarlyLaunch,
      });
      if (!res.success) {
        onNotify(res.error ?? 'تعذر نشر توصية الميم.');
        return;
      }
      setMsSymbol('');
      setMsName('');
      setMsTokenAddr('');
      setMsPairAddr('');
      onNotify('تم نشر توصية عملة الميم وحفظها في قاعدة البيانات.');
      await loadMemeSignals();
    } finally {
      setIsPublishingMeme(false);
    }
  };

  const handleAutoFillFromLive = (targetPair: AssetPair, targetDir: SignalDirection) => {
    const p = tickers[targetPair]?.price;
    if (!p) return;
    const meta = getAssetMeta(targetPair, p);
    const step = p * 0.008;
    setEntryPrice(String(roundToDecimals(p, meta.decimals)));
    if (targetDir === 'BUY') {
      setTp1(String(roundToDecimals(p + step, meta.decimals)));
      setTp2(String(roundToDecimals(p + step * 2, meta.decimals)));
      setTp3(String(roundToDecimals(p + step * 3, meta.decimals)));
      setStopLoss(String(roundToDecimals(p - step * 1.1, meta.decimals)));
    } else {
      setTp1(String(roundToDecimals(p - step, meta.decimals)));
      setTp2(String(roundToDecimals(p - step * 2, meta.decimals)));
      setTp3(String(roundToDecimals(p - step * 3, meta.decimals)));
      setStopLoss(String(roundToDecimals(p + step * 1.1, meta.decimals)));
    }
  };

  const handlePublishSignal = (e: React.FormEvent) => {
    e.preventDefault();
    const entry = parseFloat(entryPrice);
    const sl = parseFloat(stopLoss);
    const t1 = parseFloat(tp1);
    const t2 = parseFloat(tp2);
    const t3 = parseFloat(tp3);

    if (!entry || !sl || !t1 || !t2 || !t3) {
      onNotify('يرجى إدخال جميع مستويات الدخول والأهداف ووقف الخسارة.');
      return;
    }

    const meta = getAssetMeta(pair, entry);
    const risk = Math.max(0.0001, Math.abs(entry - sl));
    const reward = Math.abs(t3 - entry);
    const rrNum = Math.max(1.2, Math.round((reward / risk) * 10) / 10);

    const newSignal: TradingSignal = {
      id: `admin-sig-${Date.now()}`,
      pair,
      displayName: meta.displayName,
      symbolLabel: meta.symbolLabel,
      isGold: meta.isGold,
      tier,
      tradingStyle: timeframe === '5m' || timeframe === '15m' ? 'SCALP' : 'SWING',
      direction,
      signalType:
        timeframe === '5m' || timeframe === '15m'
          ? 'سكالبينج'
          : timeframe === '1h'
          ? 'يومي'
          : 'سوينغ',
      timeframe,
      entryMin: roundToDecimals(entry * 0.9995, meta.decimals),
      entryMax: roundToDecimals(entry * 1.0005, meta.decimals),
      entryMid: roundToDecimals(entry, meta.decimals),
      tp1: roundToDecimals(t1, meta.decimals),
      tp2: roundToDecimals(t2, meta.decimals),
      tp3: roundToDecimals(t3, meta.decimals),
      stopLoss: roundToDecimals(sl, meta.decimals),
      riskReward: `1:${rrNum}`,
      riskRewardNumeric: rrNum,
      confluenceScore: 95,
      rationale,
      indicators: {
        rsi: direction === 'BUY' ? 44.0 : 62.5,
        ema20: roundToDecimals(entry, meta.decimals),
        ema50: roundToDecimals(entry * (direction === 'BUY' ? 0.996 : 1.004), meta.decimals),
        ema200: roundToDecimals(entry * (direction === 'BUY' ? 0.99 : 1.01), meta.decimals),
        emaTrend: direction === 'BUY' ? 'توافق مؤسسي صاعد' : 'ضغط بيعي مؤسسي',
        macdLine: 0,
        macdSignal: 0,
        macdHistogram: direction === 'BUY' ? 1 : -1,
        macdState: 'توصية مكتب مباشرة',
        bbUpper: roundToDecimals(t2, meta.decimals),
        bbLower: roundToDecimals(sl, meta.decimals),
        atr: roundToDecimals(risk * 0.75, meta.decimals),
        supportLevel: roundToDecimals(Math.min(entry, sl), meta.decimals),
        resistanceLevel: roundToDecimals(Math.max(entry, t2), meta.decimals),
      },
      status: 'ACTIVE',
      createdAt: Date.now(),
      isCustomAdmin: true,
      isPinned,
    };

    publishCustomSignal(newSignal);
    onNotify(
      `تم نشر توصية ${meta.symbolLabel} في القسم ${tier === 'VIP' ? 'المدفوع VIP' : 'المجاني'}.`
    );
  };

  const tabs: { id: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: 'users',
      label: 'المستخدمون والاشتراكات',
      icon: <Users className="w-4 h-4" />,
      badge: stats.totalUsers,
    },
    {
      id: 'meme_signals',
      label: 'إشارات الميم',
      icon: <Flame className="w-4 h-4" />,
      badge: memeSignals.length,
    },
    {
      id: 'prop_firms',
      label: 'شركات التمويل',
      icon: <Building2 className="w-4 h-4" />,
      badge: PROP_FIRMS_LIST.length,
    },
    {
      id: 'payments',
      label: 'المدفوعات BEP20',
      icon: <CreditCard className="w-4 h-4" />,
      badge: stats.pendingPayments + stats.pendingWithdrawals,
    },
    {
      id: 'plans',
      label: 'الخطط والمحفظة',
      icon: <Settings2 className="w-4 h-4" />,
    },
    {
      id: 'rewards',
      label: 'المهام والمكافآت',
      icon: <Gift className="w-4 h-4" />,
      badge: stats.pendingTaskSubs,
    },
    {
      id: 'discounts',
      label: 'أكواد الخصم',
      icon: <Tag className="w-4 h-4" />,
      badge: discountCodes.filter((d) => d.isActive).length,
    },
    {
      id: 'broadcast',
      label: 'الإشعارات والبوت',
      icon: <BellRing className="w-4 h-4" />,
      badge: broadcasts.length,
    },
    {
      id: 'signals',
      label: 'نشر التوصيات',
      icon: <PlusCircle className="w-4 h-4" />,
    },
  ];

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
          لوحة إدارة Alliance-strategy (الخادم)
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] mt-1">
          إدارة الحسابات والاشتراكات وإعادة تعيين كلمات المرور وإشارات عملات الميم مباشرة عبر SQLite والخادم.
        </p>
      </div>

      {/* Treasury & Platform KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 min-w-0">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">الحسابات / النشطة</div>
          <div className="font-mono-num tabular-nums text-lg sm:text-2xl font-bold text-[#0F172A] dark:text-white mt-1.5">
            {stats.totalUsers}{' '}
            <span className="text-xs text-[#0055FF]">({stats.activeVip} VIP/Pro)</span>
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 min-w-0">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">إجمالي الإيداعات</div>
          <div className="font-mono-num tabular-nums text-lg sm:text-2xl font-bold text-[#10B981] mt-1.5">
            ${stats.approvedRevenue.toFixed(2)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 min-w-0">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">أرصدة المستخدمين</div>
          <div className="font-mono-num tabular-nums text-lg sm:text-2xl font-bold text-[#F59E0B] mt-1.5">
            ${stats.totalUserBalances.toFixed(2)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 min-w-0">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">صافي الخزينة</div>
          <div className="font-mono-num tabular-nums text-lg sm:text-2xl font-bold text-[#0055FF] mt-1.5">
            ${stats.netTreasury.toFixed(2)}
          </div>
        </div>
        <div className="col-span-2 lg:col-span-1 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 min-w-0">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">طلبات بانتظار المراجعة</div>
          <div className="font-mono-num tabular-nums text-lg sm:text-2xl font-bold text-[#EF4444] mt-1.5">
            {stats.pendingPayments + stats.pendingWithdrawals + stats.pendingTaskSubs}
          </div>
        </div>
      </div>

      {/* Security Monitor */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 px-4 sm:px-5 py-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A] dark:text-white">
            {securityEvents.length > 0 ? (
              <ShieldAlert className="w-4 h-4 text-[#F59E0B]" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#10B981]" />
            )}
            <span>حالة التحقق الخادمي (Server-Authoritative RBAC)</span>
          </div>
          <span className="font-mono-num text-[11px] font-semibold text-[#10B981]">
            الصلاحيات والأرصدة والاشتراكات تتحقق من الخادم حصراً
          </span>
        </div>
      </div>

      {/* Admin Sub-Tabs */}
      <SlidingTabRail
        items={tabs}
        value={activeTab}
        onChange={setActiveTab}
        ariaLabel="أقسام لوحة الإدارة"
        variant="panel"
        size="md"
      />

      {/* TAB: USERS & SUBSCRIPTIONS (SERVER API) */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          {resetResultInfo && (
            <div className="rounded-2xl bg-[#10B981]/10 border border-[#10B981]/40 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 text-xs">
                <div className="font-bold text-[#0F172A] dark:text-white">
                  تم إصدار كلمة مرور مؤقتة لـ {resetResultInfo.email} (أُلغيت كافة الجلسات السابقة):
                </div>
                <div className="flex items-center gap-2">
                  <code
                    dir="ltr"
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-sm font-bold text-[#10B981]"
                  >
                    {resetResultInfo.temporaryPassword}
                  </code>
                  <CopyValueButton
                    value={resetResultInfo.temporaryPassword}
                    label="كلمة المرور المؤقتة"
                    onCopied={onNotify}
                    size="sm"
                    showText
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetResultInfo(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#EF4444] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Quick Email Lookup & Subscription Control */}
          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-[#0055FF]/25 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  التحكم بالصلاحيات والاشتراكات وإعادة تعيين كلمة المرور
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                  تُحفظ كافة التغييرات في جدول `subscriptions` و `users` على الخادم فوراً.
                </p>
              </div>

              <div className="relative w-full lg:w-96">
                <Search className="w-4 h-4 text-[#0055FF] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  dir="ltr"
                  value={emailLookupQuery}
                  onChange={(e) => {
                    setEmailLookupQuery(e.target.value);
                    setSelectedManagedUserId(null);
                  }}
                  placeholder="ابحث بالبريد الإلكتروني أو UID..."
                  className="w-full pr-10 pl-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF] text-left"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {emailSearchMatches.map((candidate) => {
                const isPicked = selectedManagedUser?.id === candidate.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => {
                      setSelectedManagedUserId(candidate.id);
                      setEmailLookupQuery(candidate.email);
                      setManualRole(candidate.role === 'free' ? 'vip' : (candidate.role as UserRole));
                      setManualPlan(
                        candidate.planId === 'free' || candidate.planId === 'wallet_topup'
                          ? 'vip_monthly'
                          : candidate.planId
                      );
                      setManualDays(30);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer flex items-center gap-2 ${
                      isPicked
                        ? 'bg-[#0055FF] border-[#0055FF] text-white font-semibold'
                        : 'bg-[#F8FAFC] dark:bg-[#09090B] border-slate-200 dark:border-white/10 text-[#0F172A] dark:text-white hover:border-[#0055FF]/50'
                    }`}
                  >
                    <span dir="ltr" className="font-mono-num text-[11px]">
                      {candidate.email}
                    </span>
                    {candidate.uid && (
                      <span dir="ltr" className="font-mono-num tabular-nums text-[10px] opacity-80">
                        UID:{candidate.uid}
                      </span>
                    )}
                    <span className="text-[10px] font-bold">{candidate.role.toUpperCase()}</span>
                  </button>
                );
              })}
            </div>

            {selectedManagedUser && (
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-white/10">
                  <div>
                    <div className="text-sm font-bold text-[#0F172A] dark:text-white flex flex-wrap items-center gap-2">
                      <span>{selectedManagedUser.name}</span>
                      <span dir="ltr" className="font-mono-num text-xs font-medium text-[#0055FF]">
                        {selectedManagedUser.email}
                      </span>
                      {selectedManagedUser.uid && (
                        <span
                          dir="ltr"
                          className="font-mono-num tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#94A3B8]"
                        >
                          UID: {selectedManagedUser.uid}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1">
                      الاشتراك الحالي: {selectedManagedUser.planId} ({selectedManagedUser.subscriptionStatus})
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isUserActionBusy}
                      onClick={async () => {
                        setIsUserActionBusy(true);
                        try {
                          const res = await adminResetUserPassword(selectedManagedUser.id);
                          if (!res.success || !res.temporaryPassword) {
                            onNotify(res.error ?? 'تعذر إعادة تعيين كلمة المرور.');
                            return;
                          }
                          setResetResultInfo({
                            email: selectedManagedUser.email,
                            temporaryPassword: res.temporaryPassword,
                          });
                          onNotify('تم إصدار كلمة مرور مؤقتة جديدة.');
                        } finally {
                          setIsUserActionBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[#F59E0B]/40 text-[#F59E0B] hover:bg-[#F59E0B]/10 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>إعادة تعيين كلمة المرور</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedManagedUserId(null)}
                      className="text-xs text-slate-400 hover:text-[#EF4444] cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                  <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">الرتبة</label>
                      <select
                        value={manualRole}
                        onChange={(e) => {
                          const r = e.target.value as UserRole;
                          setManualRole(r);
                          if (r === 'vip') setManualPlan('vip_monthly');
                          else if (r === 'pro') setManualPlan('pro_monthly');
                          else setManualPlan('free');
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white"
                      >
                        <option value="vip">عضوية VIP</option>
                        <option value="pro">عضوية Pro</option>
                        <option value="free">مجاني (Free)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">الباقة</label>
                      <select
                        value={manualPlan}
                        onChange={(e) => {
                          const p = e.target.value as PlanId;
                          setManualPlan(p);
                          if (p.startsWith('vip')) setManualRole('vip');
                          else if (p.startsWith('pro')) setManualRole('pro');
                          else setManualRole('free');
                          if (p.includes('annual')) setManualDays(365);
                          else if (p.includes('quarterly')) setManualDays(90);
                          else if (p !== 'free') setManualDays(30);
                        }}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white"
                      >
                        <option value="vip_monthly">VIP شهري</option>
                        <option value="vip_quarterly">VIP ربع سنوي</option>
                        <option value="vip_annual">VIP سنوي</option>
                        <option value="pro_monthly">Pro شهري</option>
                        <option value="pro_quarterly">Pro ربع سنوي</option>
                        <option value="free">مجاني (Free)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">المدة (أيام)</label>
                      <NumericInput
                        value={manualDays}
                        fallbackValue={30}
                        min={1}
                        max={3650}
                        integer
                        onValueChange={setManualDays}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 font-mono-num text-xs font-bold text-[#0055FF]"
                      />
                    </div>
                  </div>

                  <div className="lg:col-span-5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isUserActionBusy}
                      onClick={async () => {
                        setIsUserActionBusy(true);
                        try {
                          const targetRole = manualRole === 'free' ? 'vip' : manualRole;
                          const targetPlan =
                            manualPlan === 'free' || manualPlan === 'wallet_topup'
                              ? targetRole === 'vip'
                                ? 'vip_monthly'
                                : 'pro_monthly'
                              : manualPlan;
                          const res = await adminSetUserSubscription(selectedManagedUser.id, {
                            role: targetRole,
                            planId: targetPlan,
                            subscriptionStatus: 'active',
                            durationDays: manualDays,
                          });
                          if (!res.success) {
                            onNotify(res.error ?? 'تعذر تفعيل الاشتراك.');
                            return;
                          }
                          onNotify(`تم تفعيل ${selectedManagedUser.email} (${targetPlan}) لمدة ${manualDays} يوماً.`);
                        } finally {
                          setIsUserActionBusy(false);
                        }
                      }}
                      className="flex-1 px-3.5 py-2 rounded-xl bg-[#10B981] hover:bg-[#0ea572] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>تفعيل الاشتراك</span>
                    </button>

                    <button
                      type="button"
                      disabled={isUserActionBusy}
                      onClick={async () => {
                        setIsUserActionBusy(true);
                        try {
                          const res = await adminSetUserSubscription(selectedManagedUser.id, {
                            role: 'free',
                            planId: 'free',
                            subscriptionStatus: 'none',
                          });
                          if (res.success) {
                            onNotify(`تم إلغاء الاشتراك المدفوع لـ ${selectedManagedUser.email}.`);
                          }
                        } finally {
                          setIsUserActionBusy(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#EF4444]/12 hover:bg-[#EF4444] text-[#EF4444] hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>تعطيل</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* All Server Users Table */}
          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  قائمة الحسابات المسجلة على الخادم ({allUsers.length})
                </h2>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="بحث بالاسم أو البريد أو UID..."
                  className="w-full pr-8 pl-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#09090B]">
                    <th className="py-3 px-4 font-medium">المستخدم</th>
                    <th className="py-3 px-4 font-medium">الإحالات</th>
                    <th className="py-3 px-4 font-medium">الرتبة والاشتراك</th>
                    <th className="py-3 px-4 font-medium">الرصيد (خادم)</th>
                    <th className="py-3 px-4 font-medium">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                  {filteredUsers.map((u) => {
                    const isSelf = currentAdmin?.id === u.id;
                    const refCount = referralsByUserId[u.id] ?? 0;
                    const isEditingSub = editingSubUserId === u.id;
                    const subDaysLeft = u.subscriptionExpiresAt
                      ? Math.max(0, Math.ceil((u.subscriptionExpiresAt - Date.now()) / DAY_MS))
                      : 0;

                    return (
                      <React.Fragment key={u.id}>
                        <tr className="hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              {u.avatarUrl ? (
                                <img
                                  src={u.avatarUrl}
                                  alt={u.name}
                                  className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-[#0055FF]/12 text-[#0055FF] font-bold text-[11px] flex items-center justify-center shrink-0">
                                  {(u.name || u.email || 'U').trim().charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-semibold text-[#0F172A] dark:text-white flex items-center gap-1.5">
                                  <span>{u.name}</span>
                                  {u.uid && (
                                    <span
                                      dir="ltr"
                                      className="font-mono-num tabular-nums text-[10px] px-1.5 py-0.5 rounded bg-[#0055FF]/10 text-[#0055FF] dark:text-[#60A5FA]"
                                    >
                                      UID:{u.uid}
                                    </span>
                                  )}
                                  {u.isSuspended && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EF4444]/15 text-[#EF4444]">
                                      مجمد
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]" dir="ltr">
                                  {u.email}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-4 font-mono-num">
                            <div className="font-bold text-[#0055FF]">{u.referralCode}</div>
                            <div className="text-[11px] text-slate-500">دعوات: {refCount}</div>
                          </td>

                          <td className="py-3 px-4">
                            {u.isAdmin ? (
                              <span className="text-xs font-bold text-[#0055FF]">مدير المنصة</span>
                            ) : (
                              <div>
                                <div className="font-semibold text-[#0F172A] dark:text-white">
                                  {u.role.toUpperCase()} · {u.planId}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono-num">
                                  {u.subscriptionStatus === 'active'
                                    ? `نشط (${subDaysLeft} يوم متبقي)`
                                    : u.subscriptionStatus}
                                </div>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 font-mono-num tabular-nums font-bold text-[#10B981]">
                            ${u.walletBalanceUsd.toFixed(2)}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            {!u.isAdmin && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isEditingSub) {
                                      setEditingSubUserId(null);
                                      return;
                                    }
                                    setEditingSubUserId(u.id);
                                    setSubDraftRole(u.role === 'admin' ? 'vip' : u.role);
                                    setSubDraftPlan(u.planId === 'wallet_topup' ? 'free' : u.planId);
                                    setSubDraftStatus(u.subscriptionStatus);
                                    setSubDraftDays(subDaysLeft > 0 ? subDaysLeft : 30);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#0055FF]/12 text-[#0055FF] hover:bg-[#0055FF] hover:text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>الاشتراك</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await adminResetUserPassword(u.id);
                                    if (res.success && res.temporaryPassword) {
                                      setResetResultInfo({
                                        email: u.email,
                                        temporaryPassword: res.temporaryPassword,
                                      });
                                      onNotify(`تم إصدار كلمة مرور مؤقتة لـ ${u.email}.`);
                                    } else {
                                      onNotify(res.error ?? 'تعذر إعادة التعيين.');
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-[#F59E0B]/12 text-[#F59E0B] hover:bg-[#F59E0B] hover:text-white font-semibold cursor-pointer"
                                  title="إعادة تعيين كلمة المرور"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                </button>

                                {!isSelf && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const res = await adminToggleUserSuspend(u.id, !u.isSuspended);
                                      if (res.success) {
                                        onNotify(
                                          u.isSuspended
                                            ? `تم تفعيل حساب ${u.name}.`
                                            : `تم تجميد حساب ${u.name} وإبطال جلساته.`
                                        );
                                      }
                                    }}
                                    className={`p-1.5 rounded-lg cursor-pointer ${
                                      u.isSuspended
                                        ? 'bg-[#10B981]/15 text-[#10B981]'
                                        : 'bg-[#EF4444]/15 text-[#EF4444]'
                                    }`}
                                    title={u.isSuspended ? 'رفع التجميد' : 'تجميد الحساب'}
                                  >
                                    {u.isSuspended ? (
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                    ) : (
                                      <Ban className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>

                        {isEditingSub && !u.isAdmin && (
                          <tr className="bg-[#F8FAFC] dark:bg-[#09090B]">
                            <td colSpan={5} className="p-4">
                              <div className="rounded-xl bg-white dark:bg-[#121216] border border-[#0055FF]/35 p-4 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                  <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">
                                      الرتبة
                                    </label>
                                    <select
                                      value={subDraftRole}
                                      onChange={(e) => {
                                        const r = e.target.value as UserRole;
                                        setSubDraftRole(r);
                                        setSubDraftPlan(
                                          r === 'vip'
                                            ? 'vip_monthly'
                                            : r === 'pro'
                                            ? 'pro_monthly'
                                            : 'free'
                                        );
                                        setSubDraftStatus(r === 'free' ? 'none' : 'active');
                                      }}
                                      className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white"
                                    >
                                      <option value="free">مجاني (Free)</option>
                                      <option value="pro">Pro</option>
                                      <option value="vip">VIP</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">
                                      الباقة
                                    </label>
                                    <select
                                      value={subDraftPlan}
                                      onChange={(e) => setSubDraftPlan(e.target.value as PlanId)}
                                      className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white"
                                    >
                                      <option value="free">Free</option>
                                      <option value="pro_monthly">Pro شهري</option>
                                      <option value="pro_quarterly">Pro ربع سنوي</option>
                                      <option value="vip_monthly">VIP شهري</option>
                                      <option value="vip_quarterly">VIP ربع سنوي</option>
                                      <option value="vip_annual">VIP سنوي</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">
                                      الحالة
                                    </label>
                                    <select
                                      value={subDraftStatus}
                                      onChange={(e) =>
                                        setSubDraftStatus(e.target.value as SubscriptionStatus)
                                      }
                                      className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white"
                                    >
                                      <option value="active">نشط</option>
                                      <option value="none">مجاني</option>
                                      <option value="rejected">مرفوض</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] text-slate-500 mb-1">
                                      الأيام
                                    </label>
                                    <NumericInput
                                      value={subDraftDays}
                                      fallbackValue={30}
                                      min={1}
                                      max={3650}
                                      integer
                                      onValueChange={setSubDraftDays}
                                      className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs font-bold text-[#0055FF]"
                                    />
                                  </div>
                                </div>

                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setEditingSubUserId(null)}
                                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs cursor-pointer"
                                  >
                                    إغلاق
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const res = await adminSetUserSubscription(u.id, {
                                        role: subDraftRole,
                                        planId: subDraftPlan,
                                        subscriptionStatus: subDraftStatus,
                                        durationDays: subDraftDays,
                                      });
                                      if (res.success) {
                                        setEditingSubUserId(null);
                                        onNotify(`تم حفظ اشتراك ${u.name} في الخادم بنجاح.`);
                                      } else {
                                        onNotify(res.error ?? 'تعذر التحديث.');
                                      }
                                    }}
                                    className="px-4 py-2 rounded-xl bg-[#0055FF] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    حفظ الاشتراك
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: MEME COINS SIGNALS MANAGER (SQLite CRUD) */}
      {activeTab === 'meme_signals' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateMemeSignal}
            className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#F59E0B]" />
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  نشر إشارة عملة ميم جديدة (Solana)
                </h2>
              </div>
              <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
                تُحفظ في SQLite وتُظهر كاملة لأعضاء VIP ومتأخرة/مقيدة للمجاني
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">الرمز (Symbol)</label>
                <input
                  type="text"
                  required
                  value={msSymbol}
                  onChange={(e) => setMsSymbol(e.target.value.toUpperCase())}
                  placeholder="مثال: BONK"
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">اسم العملة</label>
                <input
                  type="text"
                  value={msName}
                  onChange={(e) => setMsName(e.target.value)}
                  placeholder="Bonk Inu"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">عنوان العقد (اختياري)</label>
                <input
                  type="text"
                  value={msTokenAddr}
                  onChange={(e) => setMsTokenAddr(e.target.value)}
                  placeholder="Solana Mint Address"
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">السعر الحالي ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={msPrice}
                  onChange={(e) => setMsPrice(e.target.value)}
                  placeholder="0.000024"
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">دخول من ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={msEntryMin}
                  onChange={(e) => setMsEntryMin(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">دخول إلى ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={msEntryMax}
                  onChange={(e) => setMsEntryMax(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">TP1 ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={msTp1}
                  onChange={(e) => setMsTp1(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#10B981]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">TP2 ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={msTp2}
                  onChange={(e) => setMsTp2(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#10B981]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-500 mb-1">TP3 ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={msTp3}
                  onChange={(e) => setMsTp3(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#10B981]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">وقف الخسارة SL ($)</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={msSl}
                  onChange={(e) => setMsSl(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#EF4444]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">حجم المركز المقترح (% — بحد أقصى 2%)</label>
                <NumericInput
                  value={msSizePct}
                  fallbackValue={1.5}
                  min={0.25}
                  max={2}
                  onValueChange={setMsSizePct}
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0055FF]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">درجة المخاطر (0–100)</label>
                <NumericInput
                  value={msRiskScore}
                  fallbackValue={55}
                  min={0}
                  max={100}
                  integer
                  onValueChange={setMsRiskScore}
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#F59E0B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-500 mb-1">المبرر التحليلي (2–3 أسطر)</label>
              <input
                type="text"
                required
                value={msRationale}
                onChange={(e) => setMsRationale(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#94A3B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={msEarlyLaunch}
                  onChange={(e) => setMsEarlyLaunch(e.target.checked)}
                  className="accent-[#0055FF]"
                />
                <span>إشارة إطلاق مبكر (&lt;24 ساعة — حصرية VIP)</span>
              </label>
              <button
                type="submit"
                disabled={isPublishingMeme}
                className="px-5 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {isPublishingMeme ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
                <span>نشر إشارة الميم</span>
              </button>
            </div>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                سجل إشارات عملات الميم في قاعدة البيانات ({memeSignals.length})
              </h3>
              <button
                type="button"
                onClick={loadMemeSignals}
                className="text-xs font-semibold text-[#0055FF] hover:underline cursor-pointer"
              >
                تحديث
              </button>
            </div>

            {isLoadingMemeSignals ? (
              <div className="p-8 text-center text-xs text-slate-500">جاري التحميل...</div>
            ) : memeSignals.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                لا توجد إشارات ميم مسجلة بعد.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-500">
                      <th className="py-3 px-4">العملة</th>
                      <th className="py-3 px-4">الدخول / TP1 / SL</th>
                      <th className="py-3 px-4">المخاطرة</th>
                      <th className="py-3 px-4">الحالة</th>
                      <th className="py-3 px-4">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {memeSignals.map((sig) => (
                      <tr key={sig.id}>
                        <td className="py-3 px-4 font-bold text-[#0F172A] dark:text-white">
                          <div>{sig.symbol}</div>
                          <div className="text-[11px] font-normal text-slate-500">{sig.name}</div>
                        </td>
                        <td className="py-3 px-4 font-mono-num text-[11px]" dir="ltr">
                          Entry: {sig.entryMin}–{sig.entryMax} | TP1: {sig.tp1} | SL: {sig.stopLoss}
                        </td>
                        <td className="py-3 px-4 font-mono-num">
                          {sig.riskScore}/100 ({sig.riskBadge})
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={sig.status}
                            onChange={async (e) => {
                              const nextStatus = e.target.value as MemeSignalStatus;
                              const ok = await adminUpdateMemeSignalStatusApi(sig.id, nextStatus);
                              if (ok) {
                                onNotify(`تم تحديث حالة ${sig.symbol} إلى ${nextStatus}.`);
                                await loadMemeSignals();
                              }
                            }}
                            className="px-2 py-1 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="TP1_HIT">TP1_HIT</option>
                            <option value="TP2_HIT">TP2_HIT</option>
                            <option value="TP3_HIT">TP3_HIT</option>
                            <option value="SL_HIT">SL_HIT</option>
                            <option value="EXPIRED">EXPIRED</option>
                            <option value="CANCELLED">CANCELLED</option>
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await adminDeleteMemeSignalApi(sig.id);
                              if (ok) {
                                onNotify(`تم حذف إشارة ${sig.symbol}.`);
                                await loadMemeSignals();
                              }
                            }}
                            className="p-1.5 rounded-lg text-[#EF4444] hover:bg-[#EF4444]/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PAYMENTS & WITHDRAWALS */}
      {activeTab === 'payments' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  سجل الإيداعات الموثقة (USDT BEP20)
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  الإيداعات التي تم التحقق منها عبر BSC وعدد تأكيدات الشبكة المطلوبة.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="بحث بالبريد أو TxHash..."
                  className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white"
                />
                <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10">
                  {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setPaymentStatusFilter(f)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                        paymentStatusFilter === f ? 'bg-[#0055FF] text-white' : 'text-slate-500'
                      }`}
                    >
                      {f === 'all' ? 'الكل' : f === 'pending' ? 'معلق' : f === 'approved' ? 'موثق' : 'مرفوض'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredPayments.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                لا توجد طلبات دفع مطابقة.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-500">
                      <th className="py-3 px-4">المستخدم</th>
                      <th className="py-3 px-4">العملية</th>
                      <th className="py-3 px-4">المبلغ</th>
                      <th className="py-3 px-4">TxHash</th>
                      <th className="py-3 px-4">الحالة</th>
                      <th className="py-3 px-4">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {filteredPayments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#0F172A] dark:text-white">{pay.userName}</div>
                          <div className="text-[11px] text-slate-500" dir="ltr">{pay.userEmail}</div>
                        </td>
                        <td className="py-3 px-4">{pay.planName}</td>
                        <td className="py-3 px-4 font-mono-num font-bold">${pay.amountUsd.toFixed(4)}</td>
                        <td className="py-3 px-4 font-mono-num truncate max-w-[140px]" dir="ltr">{pay.txId}</td>
                        <td className="py-3 px-4 font-semibold">
                          <span className={pay.status === 'approved' ? 'text-[#10B981]' : pay.status === 'pending' ? 'text-[#F59E0B]' : 'text-[#EF4444]'}>
                            {pay.status}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {pay.status === 'pending' ? (
                            rejectingPaymentId === pay.id ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={rejectionReasonDraft}
                                  onChange={(e) => setRejectionReasonDraft(e.target.value)}
                                  placeholder="سبب الرفض"
                                  className="w-28 px-2 py-1 rounded border text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    reviewPaymentRequest(pay.id, 'rejected', rejectionReasonDraft || undefined);
                                    setRejectingPaymentId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-[#EF4444] text-white text-[11px]"
                                >
                                  رفض
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => reviewPaymentRequest(pay.id, 'approved')}
                                  className="px-2.5 py-1 rounded bg-[#10B981] text-white text-[11px]"
                                >
                                  اعتماد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRejectingPaymentId(pay.id)}
                                  className="px-2.5 py-1 rounded bg-[#EF4444]/15 text-[#EF4444] text-[11px]"
                                >
                                  رفض
                                </button>
                              </div>
                            )
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#0055FF]" />
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  طلبات سحب الأرباح (USDT BEP20)
                </h2>
              </div>
              <span className="font-mono-num text-xs text-slate-500">{withdrawals.length} طلب</span>
            </div>
            {withdrawals.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">لا توجد طلبات سحب.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-500">
                      <th className="py-3 px-4">المستخدم</th>
                      <th className="py-3 px-4">المحفظة</th>
                      <th className="py-3 px-4">المبلغ</th>
                      <th className="py-3 px-4">الحالة</th>
                      <th className="py-3 px-4">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                    {withdrawals.map((wd) => (
                      <tr key={wd.id}>
                        <td className="py-3 px-4">{wd.userName}</td>
                        <td className="py-3 px-4 font-mono-num truncate max-w-[160px]" dir="ltr">{wd.walletAddress}</td>
                        <td className="py-3 px-4 font-mono-num font-bold text-[#10B981]">${wd.amountUsd.toFixed(2)}</td>
                        <td className="py-3 px-4">{wd.status}</td>
                        <td className="py-3 px-4">
                          {wd.status === 'pending' ? (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await reviewWithdrawal(wd.id, 'approved');
                                  onNotify(
                                    res?.success === false
                                      ? res.error ?? 'تعذر اعتماد السحب.'
                                      : 'تم اعتماد طلب السحب وتحديث الحالة.'
                                  );
                                }}
                                className="px-2.5 py-1 rounded bg-[#10B981] text-white cursor-pointer"
                              >
                                صرف
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await reviewWithdrawal(wd.id, 'rejected');
                                  onNotify(
                                    res?.success === false
                                      ? res.error ?? 'تعذر رفض السحب.'
                                      : 'تم رفض طلب السحب وإرجاع الرصيد للمستخدم.'
                                  );
                                }}
                                className="px-2.5 py-1 rounded bg-[#EF4444]/15 text-[#EF4444] cursor-pointer"
                              >
                                رفض
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">مكتمل</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PLANS & PLATFORM CONFIG */}
      {activeTab === 'plans' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                أسعار الاشتراكات وإعدادات المنصة
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                تُحفظ أسعار الباقات في قاعدة بيانات الخادم وتُطبق فوراً في صفحة VIP وعند الدفع من المحفظة.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSavingPlans}
                onClick={() => void handleResetServerPlans()}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>استعادة الافتراضي</span>
              </button>
              <button
                type="button"
                disabled={isSavingPlans}
                onClick={() => void handleSaveAllServerPlans()}
                className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingPlans ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>حفظ جميع الأسعار</span>
              </button>
            </div>
          </div>

          {plansError && (
            <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-2.5 text-xs text-[#EF4444] font-semibold">
              {plansError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {serverPlanCatalog.map((item) => {
              const draft = serverPlanDrafts[item.planId] ?? {
                priceUsd: String(item.priceUsd),
                name: item.name,
                badge: item.badge ?? '',
                isActive: item.isActive,
              };
              const isVipTier = item.roleGranted === 'vip';
              const cadenceText =
                item.durationDays === 365
                  ? 'سنوي (365 يوماً)'
                  : item.durationDays === 90
                  ? 'ربع سنوي (90 يوماً)'
                  : 'شهري (30 يوماً)';

              return (
                <div
                  key={item.planId}
                  className={`rounded-2xl bg-white dark:bg-[#121216] border p-5 space-y-4 ${
                    isVipTier
                      ? 'border-[#F59E0B]/35'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#0F172A] dark:text-white flex items-center gap-2 truncate">
                        <Coins
                          className={`w-4 h-4 shrink-0 ${
                            isVipTier ? 'text-[#F59E0B]' : 'text-[#0055FF]'
                          }`}
                        />
                        <span className="truncate">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        <span className="font-mono-num uppercase font-semibold">
                          {item.roleGranted}
                        </span>
                        <span>·</span>
                        <span>{cadenceText}</span>
                      </div>
                    </div>
                    <span
                      dir="ltr"
                      className="font-mono-num tabular-nums text-sm font-extrabold text-[#10B981] shrink-0"
                    >
                      ${item.priceUsd} USDT
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8] mb-1">
                        السعر (USDT)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={50000}
                        step="0.01"
                        dir="ltr"
                        value={draft.priceUsd}
                        onChange={(e) =>
                          setServerPlanDrafts((prev) => ({
                            ...prev,
                            [item.planId]: { ...draft, priceUsd: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs font-bold text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                        اسم العرض
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={draft.name}
                        onChange={(e) =>
                          setServerPlanDrafts((prev) => ({
                            ...prev,
                            [item.planId]: { ...draft, name: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 dark:text-[#94A3B8] mb-1">
                        الشارة
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={draft.badge}
                        onChange={(e) =>
                          setServerPlanDrafts((prev) => ({
                            ...prev,
                            [item.planId]: { ...draft, badge: e.target.value },
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.isActive}
                        onChange={(e) =>
                          setServerPlanDrafts((prev) => ({
                            ...prev,
                            [item.planId]: { ...draft, isActive: e.target.checked },
                          }))
                        }
                        className="rounded border-slate-300 text-[#0055FF] focus:ring-[#0055FF]"
                      />
                      <span>الباقة مفعّلة للشراء</span>
                    </label>

                    <button
                      type="button"
                      disabled={isSavingPlans}
                      onClick={() => void handleSaveSingleServerPlan(item)}
                      className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>حفظ السعر</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleSavePlatformConfig}
            className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
              <DollarSign className="w-4 h-4 text-[#0055FF]" />
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                محفظة BEP20 وروابط الدعم والتواصل
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold mb-1">عنوان محفظة USDT (BEP20)</label>
                <input
                  type="text"
                  required
                  value={configDraft.wallets.USDT_BEP20}
                  onChange={(e) => {
                    setConfirmWalletChange(false);
                    setConfigDraft((prev) => ({
                      ...prev,
                      wallets: { USDT_BEP20: e.target.value },
                    }));
                  }}
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">معرف بوت تيليغرام</label>
                <input
                  type="text"
                  value={configDraft.telegramBotUsername}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, telegramBotUsername: e.target.value }))
                  }
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">رابط الدعم الفني</label>
                <input
                  type="url"
                  value={configDraft.supportUrl}
                  onChange={(e) =>
                    setConfigDraft((prev) => ({ ...prev, supportUrl: e.target.value }))
                  }
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
            </div>
            {configError && <p className="text-xs text-[#EF4444]">{configError}</p>}
            {confirmWalletChange && walletChanged ? (
              <div className="rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/40 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs">
                  <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                  <span>هل أنت متأكد من تغيير عنوان المحفظة؟</span>
                </div>
                <button
                  type="button"
                  onClick={executePlatformConfigSave}
                  className="px-4 py-2 rounded-xl bg-[#10B981] text-white text-xs font-semibold cursor-pointer"
                >
                  تأكيد الحفظ
                </button>
              </div>
            ) : (
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#0055FF] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>حفظ الإعدادات</span>
              </button>
            )}
          </form>
        </div>
      )}

      {/* TAB: REWARDS & TASKS */}
      {activeTab === 'rewards' && (
        <div className="space-y-6">
          <form
            onSubmit={handleTaskSubmit}
            className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-[#F59E0B]" />
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                  {editingTaskId ? 'تعديل مهمة مكافآت' : 'إضافة مهمة جديدة'}
                </h2>
              </div>
              {editingTaskId && (
                <button type="button" onClick={resetTaskForm} className="text-xs text-[#EF4444]">
                  إلغاء
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="عنوان المهمة"
                className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
              />
              <NumericInput
                value={taskPoints}
                fallbackValue={100}
                min={5}
                integer
                onValueChange={setTaskPoints}
                className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
              />
              <input
                type="text"
                required
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="وصف المهمة"
                className="px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
              />
            </div>
            {taskFormError && <p className="text-xs text-[#EF4444]">{taskFormError}</p>}
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#0055FF] text-white text-xs font-semibold cursor-pointer"
            >
              {editingTaskId ? 'حفظ المهمة' : 'نشر المهمة'}
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold">المهام الحالية ({tasks.length})</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {tasks.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold">{t.title}</div>
                    <div className="text-[11px] text-[#F59E0B] font-mono-num">+{t.pointsReward} نقطة</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => handleEditTask(t)} className="p-1.5 text-[#0055FF]">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => deleteRewardTask(t.id)} className="p-1.5 text-[#EF4444]">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {taskSubmissions.some((s) => s.status === 'pending') && (
              <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2">
                <h4 className="text-xs font-bold">طلبات المهام المعلقة</h4>
                {taskSubmissions
                  .filter((s) => s.status === 'pending')
                  .map((sub) => (
                    <div key={sub.id} className="flex items-center justify-between text-xs p-2 rounded-lg border">
                      <span>{sub.userName} · {sub.taskTitle}</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => reviewTaskSubmission(sub.id, 'approved')}
                          className="px-2.5 py-1 rounded bg-[#10B981] text-white"
                        >
                          اعتماد
                        </button>
                        <button
                          type="button"
                          onClick={() => reviewTaskSubmission(sub.id, 'rejected')}
                          className="px-2.5 py-1 rounded bg-[#EF4444] text-white"
                        >
                          رفض
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: DISCOUNT CODES */}
      {activeTab === 'discounts' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateDiscount}
            className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-4"
          >
            <h2 className="text-base font-bold font-display">أكواد الخصم الترويجية</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">كود الخصم</label>
                <input
                  type="text"
                  required
                  value={discountCodeInput}
                  onChange={(e) => setDiscountCodeInput(e.target.value.toUpperCase())}
                  placeholder="مثال: VIP25"
                  dir="ltr"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">نوع الخصم</label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'percentage' | 'fixed')}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <option value="percentage">نسبة (%)</option>
                  <option value="fixed">مبلغ ($)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">القيمة</label>
                <NumericInput
                  value={discountValue}
                  fallbackValue={10}
                  min={1}
                  onValueChange={setDiscountValue}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">الصلاحية (أيام)</label>
                <NumericInput
                  value={discountValidDays}
                  fallbackValue={30}
                  min={0}
                  integer
                  onValueChange={setDiscountValidDays}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">حد الاستخدام (0 = مفتوح)</label>
                <NumericInput
                  value={discountMaxUses}
                  fallbackValue={0}
                  min={0}
                  integer
                  onValueChange={setDiscountMaxUses}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
            </div>
            {discountFormError && <p className="text-xs text-[#EF4444]">{discountFormError}</p>}
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#0055FF] text-white text-xs font-semibold cursor-pointer"
            >
              إنشاء الكود
            </button>
          </form>

          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5">
            {discountCodes.length === 0 ? (
              <p className="text-xs text-slate-500">لا توجد أكواد خصم.</p>
            ) : (
              <div className="space-y-2">
                {discountCodes.map((dc: DiscountCode) => (
                  <div
                    key={dc.id}
                    className="flex items-center justify-between text-xs p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10"
                  >
                    <div className="font-mono-num font-bold text-[#0055FF]">{dc.code}</div>
                    <div>
                      {dc.discountType === 'percentage' ? `${dc.discountValue}%` : `$${dc.discountValue}`}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateDiscountCode(dc.id, { isActive: !dc.isActive })}
                        className="px-2 py-1 rounded border text-[11px]"
                      >
                        {dc.isActive ? 'إيقاف' : 'تفعيل'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDiscountCode(dc.id)}
                        className="p-1 text-[#EF4444]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: BROADCAST NOTIFICATIONS & TELEGRAM BOT */}
      {activeTab === 'broadcast' && (
        <div className="space-y-6">
          {(() => {
            const activeUsers = allUsers.filter((u) => !u.isSuspended);
            const matchingAudience = activeUsers.filter((u) => {
              if (bcastAudience === 'vip_only') {
                return (
                  (u.role === 'pro' || u.role === 'vip' || u.isAdmin) &&
                  u.subscriptionStatus === 'active'
                );
              }
              if (bcastAudience === 'free_only') {
                return u.role === 'free' || u.subscriptionStatus !== 'active';
              }
              if (bcastAudience === 'telegram_users') {
                return Boolean(u.telegramHandle || u.telegramUserId || u.authProvider === 'telegram');
              }
              return true;
            });

            const botTargetLink = buildTelegramBotUrl(platformConfig.telegramBotUsername);
            const tgFormattedText = `[Alliance-strategy] ${bcastTitle || 'تنبيه من الإدارة'}\n\n${
              bcastMessage || 'نص الإشعار...'
            }`;
            const tgBroadcastShareUrl = buildTelegramShareUrl(botTargetLink, tgFormattedText);

            const handleSendBroadcast = (e: React.FormEvent) => {
              e.preventDefault();
              setBcastError('');
              const res = sendBroadcast({
                title: bcastTitle,
                message: bcastMessage,
                priority: bcastPriority,
                targetAudience: bcastAudience,
                includeTelegramBot: bcastIncludeBot,
                includeInApp: bcastIncludeApp,
              });
              if (!res.success) {
                setBcastError(res.error ?? 'تعذر إرسال الإشعار.');
                return;
              }
              setBcastTitle('');
              setBcastMessage('');
              onNotify(
                `تم بث الإشعار بنجاح (${matchingAudience.length} مستخدم · البوت متصل).`
              );
            };

            return (
              <>
                <form
                  onSubmit={handleSendBroadcast}
                  className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-[#0055FF]" />
                      <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                        بث الإشعارات الجماعية (المشرف فقط)
                      </h2>
                    </div>
                    <span className="text-xs font-mono-num text-[#10B981]">
                      {telegramGlobalConfig?.botApiConfigured ? 'Telegram Bot API متصل' : 'طابور الخادم'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-6">
                      <label className="block text-[11px] text-slate-500 mb-1">العنوان</label>
                      <input
                        type="text"
                        required
                        value={bcastTitle}
                        onChange={(e) => setBcastTitle(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[11px] text-slate-500 mb-1">النوع</label>
                      <select
                        value={bcastPriority}
                        onChange={(e) => setBcastPriority(e.target.value as BroadcastPriority)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                      >
                        <option value="signal">تنبيه توصية</option>
                        <option value="urgent">عاجل</option>
                        <option value="vip">VIP</option>
                        <option value="normal">إعلان عام</option>
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[11px] text-slate-500 mb-1">الجمهور</label>
                      <select
                        value={bcastAudience}
                        onChange={(e) => setBcastAudience(e.target.value as BroadcastAudience)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                      >
                        <option value="all">الجميع</option>
                        <option value="vip_only">Pro / VIP</option>
                        <option value="free_only">المجاني</option>
                        <option value="telegram_users">مستخدمو البوت</option>
                      </select>
                    </div>
                    <div className="md:col-span-12">
                      <textarea
                        required
                        rows={3}
                        value={bcastMessage}
                        onChange={(e) => setBcastMessage(e.target.value)}
                        placeholder="نص الإشعار..."
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-5">
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bcastIncludeApp}
                          onChange={(e) => setBcastIncludeApp(e.target.checked)}
                          className="accent-[#0055FF]"
                        />
                        <span>إشعار داخل الموقع</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bcastIncludeBot}
                          onChange={(e) => setBcastIncludeBot(e.target.checked)}
                          className="accent-[#0055FF]"
                        />
                        <span>بث عبر بوت تيليغرام</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={tgBroadcastShareUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          if (triggerTelegramLink(tgBroadcastShareUrl)) e.preventDefault();
                        }}
                        className="px-4 py-2.5 rounded-xl border border-[#0055FF] text-[#0055FF] text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>مشاركة تيليغرام</span>
                      </a>
                      <button
                        type="submit"
                        className="px-5 py-2.5 rounded-xl bg-[#0055FF] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        <span>إرسال البث الآن</span>
                      </button>
                    </div>
                  </div>
                  {bcastError && <p className="text-xs text-[#EF4444]">{bcastError}</p>}
                </form>

                {broadcasts.length > 0 && (
                  <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-2.5">
                    <h3 className="text-sm font-bold">سجل البث ({broadcasts.length})</h3>
                    {broadcasts.map((item) => (
                      <div key={item.id} className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border flex justify-between gap-3">
                        <div className="text-xs">
                          <div className="font-bold">{item.title}</div>
                          <div className="text-slate-500 mt-0.5">{item.message}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteBroadcast(item.id)}
                          className="text-[#EF4444] p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* TAB: PUBLISH CUSTOM SIGNAL (GOLD / CRYPTO) */}
      {activeTab === 'signals' && (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                نشر توصية الذهب / العملات الرقمية
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAutoFillFromLive(pair, direction)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-xs font-medium text-[#0055FF] cursor-pointer"
              >
                تعبئة من السعر الحي
              </button>
              <Pin className="w-4 h-4 text-[#0055FF]" />
            </div>
          </div>

          <form onSubmit={handlePublishSignal} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <select
                value={tier}
                onChange={(e) => setTier(e.target.value as SignalTier)}
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="VIP">القسم المدفوع VIP</option>
                <option value="FREE">القسم المجاني</option>
              </select>

              <select
                value={pair}
                onChange={(e) => {
                  const nextP = e.target.value as AssetPair;
                  setPair(nextP);
                  handleAutoFillFromLive(nextP, direction);
                }}
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                {selectablePairs.map((p) => {
                  const m = getAssetMeta(p);
                  return (
                    <option key={p} value={p}>
                      {m.displayName} ({m.symbolLabel})
                    </option>
                  );
                })}
              </select>

              <select
                value={direction}
                onChange={(e) => {
                  const nextD = e.target.value as SignalDirection;
                  setDirection(nextD);
                  handleAutoFillFromLive(pair, nextD);
                }}
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="BUY">شراء (BUY)</option>
                <option value="SELL">بيع (SELL)</option>
              </select>

              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as Timeframe)}
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-mono-num"
              >
                <option value="5m">5m</option>
                <option value="15m">15m</option>
                <option value="1h">1h</option>
                <option value="4h">4h</option>
                <option value="1d">1d</option>
              </select>

              <input
                type="text"
                inputMode="decimal"
                required
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                placeholder="الدخول"
                dir="ltr"
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
              />

              <input
                type="text"
                inputMode="decimal"
                required
                value={tp1}
                onChange={(e) => setTp1(e.target.value)}
                placeholder="TP1"
                dir="ltr"
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#10B981]"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                value={tp2}
                onChange={(e) => setTp2(e.target.value)}
                placeholder="TP2"
                dir="ltr"
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#10B981]"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                value={tp3}
                onChange={(e) => setTp3(e.target.value)}
                placeholder="TP3"
                dir="ltr"
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#10B981]"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder="Stop Loss"
                dir="ltr"
                className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#EF4444]"
              />
            </div>

            <input
              type="text"
              required
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
            />

            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPinned}
                  onChange={(e) => setIsPinned(e.target.checked)}
                  className="accent-[#0055FF]"
                />
                <span>تثبيت في أعلى اللوحة</span>
              </label>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#0055FF] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>نشر التوصية</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB: OFFICIAL PROP FIRMS REFERRAL CODES & URLS */}
      {activeTab === 'prop_firms' && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/10">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#0055FF]" />
                  <span>إدارة أكواد وروابط شركات التمويل الرسمية</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  عدّل كود الإحالة ورابط التسجيل لكل شركة تمويل رسمية؛ تُحفظ التعديلات في قاعدة بيانات الخادم وتُطبق فوراً في جميع أقسام المنصة.
                </p>
              </div>

              <button
                type="button"
                disabled={isSavingPropFirms || isLoadingPropFirms}
                onClick={async () => {
                  setIsSavingPropFirms(true);
                  setPropFirmsError('');
                  try {
                    const res = await adminResetPropFirmConfigsApi();
                    if (!res.success) {
                      setPropFirmsError(res.error ?? 'تعذر استعادة الإعدادات الافتراضية.');
                      return;
                    }
                    const resetMap: Record<string, { referralCode: string; referralUrl: string }> =
                      {};
                    PROP_FIRMS_LIST.forEach((f) => {
                      resetMap[f.id] = {
                        referralCode: f.referralCode,
                        referralUrl: f.referralUrl,
                      };
                    });
                    setPropFirmDrafts(resetMap);
                    onNotify('تمت استعادة جميع أكواد وروابط شركات التمويل الافتراضية.');
                  } finally {
                    setIsSavingPropFirms(false);
                  }
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[#F59E0B] text-xs font-semibold text-slate-600 dark:text-[#94A3B8] hover:text-[#F59E0B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>استعادة الافتراضي</span>
              </button>
            </div>

            {propFirmsError && (
              <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-4 py-2.5 text-xs text-[#EF4444]">
                {propFirmsError}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setPropFirmsError('');
                const payload = PROP_FIRMS_LIST.map((f) => ({
                  firmId: f.id,
                  referralCode: (propFirmDrafts[f.id]?.referralCode ?? f.referralCode).trim(),
                  referralUrl: (propFirmDrafts[f.id]?.referralUrl ?? f.referralUrl).trim(),
                }));

                for (const row of payload) {
                  if (!/^[A-Za-z0-9_-]{2,64}$/.test(row.referralCode)) {
                    setPropFirmsError(
                      `كود الإحالة لشركة ${row.firmId} غير صالح (استخدم 2–64 حرفاً أو رقماً).`
                    );
                    return;
                  }
                  try {
                    const parsed = new URL(row.referralUrl);
                    if (parsed.protocol !== 'https:') {
                      setPropFirmsError(`يجب أن يبدأ رابط ${row.firmId} بـ https://`);
                      return;
                    }
                  } catch {
                    setPropFirmsError(`رابط التسجيل لشركة ${row.firmId} غير صالح.`);
                    return;
                  }
                }

                setIsSavingPropFirms(true);
                try {
                  const res = await adminUpdatePropFirmConfigsApi(payload);
                  if (!res.success) {
                    setPropFirmsError(res.error ?? 'تعذر حفظ التعديلات.');
                    return;
                  }
                  const updated = applyPropFirmOverrides(res.overrides);
                  const nextDrafts: Record<string, { referralCode: string; referralUrl: string }> =
                    {};
                  updated.forEach((f) => {
                    nextDrafts[f.id] = {
                      referralCode: f.referralCode,
                      referralUrl: f.referralUrl,
                    };
                  });
                  setPropFirmDrafts(nextDrafts);
                  onNotify('تم حفظ أكواد وروابط شركات التمويل في الخادم وتحديثها للجميع.');
                } finally {
                  setIsSavingPropFirms(false);
                }
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {PROP_FIRMS_LIST.map((firm) => {
                  const draft = propFirmDrafts[firm.id] ?? {
                    referralCode: firm.referralCode,
                    referralUrl: firm.referralUrl,
                  };
                  return (
                    <div
                      key={firm.id}
                      className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <PropFirmLogo firm={firm} size="lg" />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[#0F172A] dark:text-white font-display truncate">
                              {firm.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                              {firm.focusLabel}
                            </div>
                          </div>
                        </div>

                        {getSafeHttpUrl(draft.referralUrl || firm.referralUrl) && (
                          <a
                            href={getSafeHttpUrl(draft.referralUrl || firm.referralUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-[#0055FF] hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <span>معاينة</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5">
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8] mb-1">
                            كود الإحالة (Referral Code)
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            required
                            value={draft.referralCode}
                            onChange={(e) =>
                              setPropFirmDrafts((prev) => ({
                                ...prev,
                                [firm.id]: {
                                  ...draft,
                                  referralCode: e.target.value,
                                },
                              }))
                            }
                            placeholder={firm.referralCode}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 font-mono-num text-xs font-bold text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                          />
                        </div>

                        <div className="sm:col-span-7">
                          <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8] mb-1">
                            رابط التسجيل الرسمي (HTTPS URL)
                          </label>
                          <input
                            type="url"
                            dir="ltr"
                            required
                            value={draft.referralUrl}
                            onChange={(e) =>
                              setPropFirmDrafts((prev) => ({
                                ...prev,
                                [firm.id]: {
                                  ...draft,
                                  referralUrl: e.target.value,
                                },
                              }))
                            }
                            placeholder={firm.referralUrl}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 font-mono-num text-xs text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {isLoadingPropFirms
                    ? 'جاري تحميل الإعدادات من الخادم...'
                    : 'يتم التحقق من صحة الروابط والكود على الخادم قبل الحفظ.'}
                </span>
                <button
                  type="submit"
                  disabled={isSavingPropFirms || isLoadingPropFirms}
                  className="px-5 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSavingPropFirms ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>حفظ جميع الأكواد والروابط</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
