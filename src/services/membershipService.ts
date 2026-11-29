import {
  BroadcastAudience,
  BroadcastNotification,
  BroadcastPriority,
  DiscountCode,
  PaymentMethod,
  PaymentRecord,
  PlanConfig,
  PlanId,
  PlatformConfig,
  PointsLedgerEntry,
  ReferralCommissionRecord,
  RewardTask,
  ServerPlanCatalogItem,
  TaskSubmission,
  TradingSignal,
  UserAccount,
  WithdrawalRequest,
} from '../types/trading';
import {
  checkRateLimit,
  generateSecureToken,
  getSecurityEvents,
  isValidUsdtTxId,
  isValidUsdtWalletAddress,
  readLocalStore,
  recordSecurityEvent,
  sanitizePlainText,
  SecurityEventRecord,
  writeLocalStore,
} from './integrityGuard';
import { authFetch } from './serverAuth';
import { DEFAULT_DEPOSIT_WALLET_ADDRESS } from '../../shared/walletConfig';

export type PlanDefinition = PlanConfig;

export const DEFAULT_SUBSCRIPTION_PLANS: PlanConfig[] = [
  {
    id: 'pro_monthly',
    name: 'باقة المتداول المحترف (Pro)',
    targetAudience: 'للمتداولين اليوميين في الذهب والعملات الرقمية',
    priceMonthly: 29,
    priceQuarterly: 69,
    cadenceLabel: 'شهري / ربع سنوي',
    badge: 'الأكثر اختياراً',
    roleGranted: 'pro',
    highlighted: false,
    isActive: true,
    affiliateCommissionPct: 0,
    features: [
      { label: 'توصيات الذهب XAU/USD والعملات', value: 'مفتوحة على مدار 24/7' },
      { label: 'تحديثات الأهداف ووقف الخسارة', value: 'تتبع لحظي حي' },
      { label: 'نسخ المستويات لـ MT5 وتيليغرام', value: 'بضغطة زر' },
      { label: 'تحليل المؤشرات والسيولة الكامل', value: 'CHOP / OBV / FVG / ATR' },
    ],
  },
  {
    id: 'vip_monthly',
    name: 'الباقة المؤسسية الشاملة (VIP + Meme)',
    targetAudience: 'للذهب + السكالبينج + توصيات عملات الميم اللحظية',
    priceMonthly: 59,
    priceQuarterly: 139,
    priceAnnual: 449,
    cadenceLabel: 'شهري / ربع سنوي',
    badge: 'شامل عملات الميم VIP',
    roleGranted: 'vip',
    highlighted: true,
    isActive: true,
    affiliateCommissionPct: 0,
    features: [
      { label: 'كل مزايا Pro للذهب والعملات', value: 'مشمولة بالكامل' },
      { label: 'توصيات عملات الميم الفورية', value: 'بدون تأخير 15 دقيقة' },
      { label: 'ماسح الإطلاق المبكر وقائمة المراقبة', value: 'مع تنبيهات بوت تيليغرام' },
      { label: 'غرفة المكتب الخاصة وإدارة المخاطر', value: 'أولوية قصوى' },
    ],
  },
];

export const PAYMENT_WALLETS = {
  USDT_BEP20: DEFAULT_DEPOSIT_WALLET_ADDRESS,
};

export const DEFAULT_BINGX_URL = 'https://bingxdao.com/invite/QMWBFQ';
export const DEFAULT_SUPPORT_URL = 'https://t.me/AMAROV007';

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  wallets: {
    USDT_BEP20: PAYMENT_WALLETS.USDT_BEP20,
  },
  defaultCommissionPct: 0,
  referralRewards: {
    tier1MaxCount: 4,
    tier1RewardUsd: 10,
    tier2MaxCount: 14,
    tier2RewardUsd: 15,
    tier3RewardUsd: 25,
  },
  minWithdrawalUsd: 20,
  telegramBotUsername: 'AllianceStrategyBot',
  telegramVipChannelUrl: 'https://t.me/AllianceStrategyVIP',
  supportUrl: DEFAULT_SUPPORT_URL,
  bingxReferralUrl: DEFAULT_BINGX_URL,
  vipPointsPerDay: 100,
};

export const DEFAULT_REWARD_TASKS: RewardTask[] = [
  {
    id: 'task-tg-follow',
    title: 'ربط حسابك ببوت Alliance-strategy الرسمي',
    description: 'اربط حسابك عبر صفحة "حسابي والبوت" لاستلام تنبيهات الأسعار والتوصيات على تيليغرام.',
    pointsReward: 150,
    requiresApproval: false,
    completionCondition: 'أضف معرف @تيليغرام واحفظ بياناتك',
    actionUrl: DEFAULT_SUPPORT_URL,
    isActive: true,
    createdAt: 1730000000000,
  },
  {
    id: 'task-bingx-signup',
    title: 'فتح حساب وتوثيقه عبر رابط الشراكة في BingX',
    description: 'سجّل في منصة BingX عبر رابط الشراكة الرسمي وأرسل رقم الحساب (UID) لاعتماد مكافأتك.',
    pointsReward: 350,
    requiresApproval: true,
    completionCondition: 'أدخل رقم BingX UID الخاص بك',
    actionUrl: DEFAULT_BINGX_URL,
    isActive: true,
    createdAt: 1730000001000,
  },
];

const STORAGE_KEYS = {
  PAYMENTS: 'alliance_payments_v2',
  CUSTOM_SIGNALS: 'alliance_custom_signals_v2',
  PLANS: 'alliance_plans_v2',
  PLATFORM_CONFIG: 'alliance_platform_config_v2',
  COMMISSIONS: 'alliance_commissions_v2',
  WITHDRAWALS: 'alliance_withdrawals_v2',
  GUEST_TRIAL: 'alliance_guest_trial_v2',
  TASKS: 'alliance_reward_tasks_v2',
  TASK_SUBMISSIONS: 'alliance_task_submissions_v2',
  POINTS_LEDGER: 'alliance_points_ledger_v2',
  DISCOUNT_CODES: 'alliance_discount_codes_v2',
  BROADCASTS: 'alliance_broadcasts_v2',
};

const READ_BROADCASTS_KEY = 'alliance_read_broadcasts_v1';
export const FREE_TRIAL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function roundUsd(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function computeFixedReferralRewardUsd(
  referralCount: number,
  config: PlatformConfig
): { rewardUsd: number; tierLabel: string } {
  const rewards = config.referralRewards ?? DEFAULT_PLATFORM_CONFIG.referralRewards;
  if (referralCount > rewards.tier2MaxCount) {
    return { rewardUsd: rewards.tier3RewardUsd, tierLabel: 'شريك نخبة (15+ إحالة)' };
  }
  if (referralCount > rewards.tier1MaxCount) {
    return {
      rewardUsd: rewards.tier2RewardUsd,
      tierLabel: `شريك ذهبي (${rewards.tier1MaxCount + 1}–${rewards.tier2MaxCount} إحالة)`,
    };
  }
  return {
    rewardUsd: rewards.tier1RewardUsd,
    tierLabel: `شريك فضي (1–${rewards.tier1MaxCount} إحالات)`,
  };
}

export interface FreeAccessStatus {
  hasFreeAccess: boolean;
  isFreeExpired: boolean;
  daysRemaining: number;
  expiresAt: number;
}

export interface DiscountValidationResult {
  valid: boolean;
  error?: string;
  discount?: DiscountCode;
  originalAmountUsd: number;
  discountUsd: number;
  finalAmountUsd: number;
}

export const membershipService = {
  getSecurityEvents(): SecurityEventRecord[] {
    return getSecurityEvents();
  },

  getGuestTrialExpiresAt(): number {
    const res = readLocalStore<{ expiresAt: number } | null>(
      STORAGE_KEYS.GUEST_TRIAL,
      null,
      (v) => typeof v === 'object' && v !== null && typeof (v as { expiresAt?: unknown }).expiresAt === 'number'
    );
    if (res.data?.expiresAt) return res.data.expiresAt;
    const initial = Date.now() + FREE_TRIAL_DAYS * DAY_MS;
    writeLocalStore(STORAGE_KEYS.GUEST_TRIAL, { expiresAt: initial });
    return initial;
  },

  getFreeAccessStatus(user: UserAccount | null): FreeAccessStatus {
    if (user?.isServerVerified) {
      if (user.isAdmin && user.role === 'admin') {
        return {
          hasFreeAccess: true,
          isFreeExpired: false,
          daysRemaining: 365,
          expiresAt: Date.now() + 365 * DAY_MS,
        };
      }
      if ((user.hasVipAccess || user.hasProAccess) && user.subscriptionStatus === 'active') {
        const exp = user.subscriptionExpiresAt ?? Date.now() + 30 * DAY_MS;
        return {
          hasFreeAccess: true,
          isFreeExpired: false,
          daysRemaining: Math.max(0, Math.ceil((exp - Date.now()) / DAY_MS)),
          expiresAt: exp,
        };
      }
      const expiresAt = user.subscriptionExpiresAt ?? user.createdAt + FREE_TRIAL_DAYS * DAY_MS;
      const remainingMs = expiresAt - Date.now();
      const isFreeExpired = remainingMs <= 0;
      return {
        hasFreeAccess: !isFreeExpired,
        isFreeExpired,
        daysRemaining: isFreeExpired ? 0 : Math.max(1, Math.ceil(remainingMs / DAY_MS)),
        expiresAt,
      };
    }

    const guestExp = this.getGuestTrialExpiresAt();
    const remainingMs = guestExp - Date.now();
    const isFreeExpired = remainingMs <= 0;
    return {
      hasFreeAccess: !isFreeExpired,
      isFreeExpired,
      daysRemaining: isFreeExpired ? 0 : Math.max(1, Math.ceil(remainingMs / DAY_MS)),
      expiresAt: guestExp,
    };
  },

  getPlans(): PlanConfig[] {
    const res = readLocalStore<PlanConfig[]>(
      STORAGE_KEYS.PLANS,
      DEFAULT_SUBSCRIPTION_PLANS,
      (v) => Array.isArray(v) && v.length > 0
    );
    return res.data;
  },

  savePlans(plans: PlanConfig[]): void {
    writeLocalStore(STORAGE_KEYS.PLANS, plans);
  },

  updatePlan(planId: PlanId, updates: Partial<PlanConfig>): PlanConfig[] {
    const next = this.getPlans().map((p) => (p.id === planId ? { ...p, ...updates } : p));
    this.savePlans(next);
    return next;
  },

  resetDefaultPlans(): PlanConfig[] {
    this.savePlans(DEFAULT_SUBSCRIPTION_PLANS);
    return DEFAULT_SUBSCRIPTION_PLANS;
  },

  mergeServerPlansIntoUi(
    serverPlans: ServerPlanCatalogItem[],
    basePlans: PlanConfig[] = DEFAULT_SUBSCRIPTION_PLANS
  ): PlanConfig[] {
    const byId = new Map(serverPlans.map((item) => [item.planId, item]));
    const next = basePlans.map((plan) => {
      if (plan.roleGranted === 'pro') {
        const monthly = byId.get('pro_monthly');
        const quarterly = byId.get('pro_quarterly');
        return {
          ...plan,
          name: monthly?.name || plan.name,
          priceMonthly: monthly?.priceUsd ?? plan.priceMonthly,
          priceQuarterly: quarterly?.priceUsd ?? plan.priceQuarterly,
          badge: monthly ? monthly.badge ?? undefined : plan.badge,
          isActive: (monthly?.isActive ?? true) || (quarterly?.isActive ?? true),
        };
      }
      if (plan.roleGranted === 'vip') {
        const monthly = byId.get('vip_monthly');
        const quarterly = byId.get('vip_quarterly');
        const annual = byId.get('vip_annual');
        return {
          ...plan,
          name: monthly?.name || plan.name,
          priceMonthly: monthly?.priceUsd ?? plan.priceMonthly,
          priceQuarterly: quarterly?.priceUsd ?? plan.priceQuarterly,
          priceAnnual: annual?.priceUsd ?? plan.priceAnnual ?? 449,
          badge: monthly ? monthly.badge ?? undefined : plan.badge,
          isActive: (monthly?.isActive ?? true) || (quarterly?.isActive ?? true),
        };
      }
      return plan;
    });
    this.savePlans(next);
    return next;
  },

  getPlatformConfig(): PlatformConfig {
    const res = readLocalStore<Partial<PlatformConfig>>(
      STORAGE_KEYS.PLATFORM_CONFIG,
      DEFAULT_PLATFORM_CONFIG,
      (v) => typeof v === 'object' && v !== null
    );
    const parsed = res.data;
    const rawBep20 = parsed.wallets?.USDT_BEP20;
    const safeBep20 =
      typeof rawBep20 === 'string' && isValidUsdtWalletAddress(rawBep20)
        ? rawBep20.trim()
        : DEFAULT_PLATFORM_CONFIG.wallets.USDT_BEP20;

    return {
      ...DEFAULT_PLATFORM_CONFIG,
      ...parsed,
      wallets: { USDT_BEP20: safeBep20 },
      referralRewards: {
        ...DEFAULT_PLATFORM_CONFIG.referralRewards,
        ...(parsed.referralRewards ?? {}),
      },
      supportUrl:
        typeof parsed.supportUrl === 'string' && parsed.supportUrl.trim().length > 0
          ? parsed.supportUrl.trim()
          : DEFAULT_SUPPORT_URL,
      bingxReferralUrl: DEFAULT_BINGX_URL,
      vipPointsPerDay:
        typeof parsed.vipPointsPerDay === 'number' && parsed.vipPointsPerDay >= 10
          ? Math.floor(parsed.vipPointsPerDay)
          : DEFAULT_PLATFORM_CONFIG.vipPointsPerDay,
    };
  },

  savePlatformConfig(config: PlatformConfig): { config?: PlatformConfig; error?: string } {
    const candidateWallet = sanitizePlainText(config.wallets?.USDT_BEP20 ?? '', 64).trim();
    if (!isValidUsdtWalletAddress(candidateWallet)) {
      return {
        error: 'عنوان محفظة USDT (BEP20) غير صالح — يجب أن يبدأ بـ 0x ويتكون من 42 رمزاً سداسياً.',
      };
    }

    const supportCandidate = sanitizePlainText(config.supportUrl ?? '', 200).trim();
    const safeSupportUrl = /^https?:\/\//i.test(supportCandidate)
      ? supportCandidate
      : DEFAULT_SUPPORT_URL;

    const rewards = config.referralRewards ?? DEFAULT_PLATFORM_CONFIG.referralRewards;
    const next: PlatformConfig = {
      wallets: { USDT_BEP20: candidateWallet },
      defaultCommissionPct: 0,
      referralRewards: {
        tier1MaxCount: Math.max(1, Math.floor(Number(rewards.tier1MaxCount) || 4)),
        tier1RewardUsd: Math.max(1, roundUsd(Number(rewards.tier1RewardUsd) || 10)),
        tier2MaxCount: Math.max(
          Math.max(2, Math.floor(Number(rewards.tier1MaxCount) || 4) + 1),
          Math.floor(Number(rewards.tier2MaxCount) || 14)
        ),
        tier2RewardUsd: Math.max(1, roundUsd(Number(rewards.tier2RewardUsd) || 15)),
        tier3RewardUsd: Math.max(1, roundUsd(Number(rewards.tier3RewardUsd) || 25)),
      },
      minWithdrawalUsd: Math.max(5, roundUsd(Number(config.minWithdrawalUsd) || 20)),
      telegramBotUsername:
        sanitizePlainText(config.telegramBotUsername, 64).replace(/^@/, '') ||
        'AllianceStrategyBot',
      telegramVipChannelUrl:
        sanitizePlainText(config.telegramVipChannelUrl, 180) ||
        DEFAULT_PLATFORM_CONFIG.telegramVipChannelUrl,
      supportUrl: safeSupportUrl,
      bingxReferralUrl: DEFAULT_BINGX_URL,
      vipPointsPerDay: Math.max(10, Math.floor(Number(config.vipPointsPerDay) || 100)),
    };
    writeLocalStore(STORAGE_KEYS.PLATFORM_CONFIG, next);
    return { config: next };
  },

  async fetchDepositConfig(): Promise<{ depositAddress: string; minConfirmations?: number } | null> {
    try {
      const response = await fetch('/api/deposit-config', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return null;
      const data = (await response.json()) as {
        depositAddress?: string;
        minConfirmations?: number;
      };
      if (data.depositAddress && isValidUsdtWalletAddress(data.depositAddress, 'USDT_BEP20')) {
        return {
          depositAddress: data.depositAddress,
          minConfirmations: data.minConfirmations,
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  async fetchUserBlockchainDeposits(userId: string): Promise<{
    balanceUsd: number;
    deposits: PaymentRecord[];
  } | null> {
    try {
      const response = await authFetch(`/api/deposits/${encodeURIComponent(userId)}`);
      if (!response.ok) return null;
      const data = (await response.json()) as {
        success?: boolean;
        balanceUsd?: number;
        deposits?: Array<{
          id: string;
          userId: string;
          txHash: string;
          amountUsd: number;
          status: string;
          createdAt: number;
        }>;
      };
      if (!data.success) return null;
      const deposits: PaymentRecord[] = (data.deposits ?? []).map((d) => ({
        id: d.id,
        userId: d.userId,
        userName: '',
        userEmail: '',
        telegramHandle: '',
        planId: 'wallet_topup',
        planName: 'شحن رصيد BEP20 مؤكد',
        purpose: 'wallet_topup',
        amountUsd: d.amountUsd,
        method: 'USDT_BEP20',
        txId: d.txHash,
        status: 'approved',
        createdAt: d.createdAt,
      }));
      return {
        balanceUsd: typeof data.balanceUsd === 'number' ? data.balanceUsd : 0,
        deposits,
      };
    } catch {
      return null;
    }
  },

  getPayments(): PaymentRecord[] {
    return readLocalStore<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, [], (v) => Array.isArray(v)).data;
  },

  savePayments(payments: PaymentRecord[]): void {
    writeLocalStore(STORAGE_KEYS.PAYMENTS, payments);
  },

  getCommissions(): ReferralCommissionRecord[] {
    return readLocalStore<ReferralCommissionRecord[]>(
      STORAGE_KEYS.COMMISSIONS,
      [],
      (v) => Array.isArray(v)
    ).data;
  },

  getWithdrawals(): WithdrawalRequest[] {
    return readLocalStore<WithdrawalRequest[]>(
      STORAGE_KEYS.WITHDRAWALS,
      [],
      (v) => Array.isArray(v)
    ).data;
  },

  saveWithdrawals(list: WithdrawalRequest[]): void {
    writeLocalStore(STORAGE_KEYS.WITHDRAWALS, list);
  },

  submitWithdrawalRequest(payload: {
    user: UserAccount;
    amountUsd: number;
    walletAddress: string;
  }): { success: boolean; error?: string } {
    const limit = checkRateLimit(`wd_${payload.user.id}`, 3, 60_000);
    if (!limit.allowed) {
      return {
        success: false,
        error: `يرجى الانتظار ${limit.retryAfterSec} ثانية قبل إرسال طلب سحب آخر.`,
      };
    }
    const config = this.getPlatformConfig();
    const amount = roundUsd(payload.amountUsd);
    if (!Number.isFinite(amount) || amount < config.minWithdrawalUsd) {
      return {
        success: false,
        error: `الحد الأدنى لطلب السحب هو $${config.minWithdrawalUsd}.`,
      };
    }
    if (payload.user.walletBalanceUsd < amount) {
      return { success: false, error: 'الرصيد المتاح لا يكفي هذا الطلب.' };
    }
    const cleanAddress = sanitizePlainText(payload.walletAddress, 64).trim();
    if (!isValidUsdtWalletAddress(cleanAddress, 'USDT_BEP20')) {
      return {
        success: false,
        error: 'يرجى إدخال عنوان محفظة BEP20 صحيح يبدأ بـ 0x (42 رمزاً سداسياً).',
      };
    }

    const request: WithdrawalRequest = {
      id: `wd-${Date.now()}`,
      userId: payload.user.id,
      userName: payload.user.name,
      userEmail: payload.user.email,
      telegramHandle: payload.user.telegramHandle || 'غير محدد',
      amountUsd: amount,
      network: 'USDT_BEP20',
      walletAddress: cleanAddress,
      status: 'pending',
      createdAt: Date.now(),
    };

    this.saveWithdrawals([request, ...this.getWithdrawals()]);
    return { success: true };
  },

  reviewWithdrawalRequest(withdrawalId: string, decision: 'approved' | 'rejected'): void {
    const nextList = this.getWithdrawals().map((w) =>
      w.id === withdrawalId && w.status === 'pending'
        ? { ...w, status: decision, processedAt: Date.now() }
        : w
    );
    this.saveWithdrawals(nextList);
  },

  getDiscountCodes(): DiscountCode[] {
    return readLocalStore<DiscountCode[]>(
      STORAGE_KEYS.DISCOUNT_CODES,
      [],
      (v) => Array.isArray(v)
    ).data;
  },

  saveDiscountCodes(codes: DiscountCode[]): void {
    writeLocalStore(STORAGE_KEYS.DISCOUNT_CODES, codes);
  },

  createDiscountCode(payload: {
    code: string;
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    expiresAt?: number | null;
    maxUses?: number | null;
    isActive?: boolean;
  }): { code?: DiscountCode; error?: string } {
    const cleanCode = sanitizePlainText(payload.code, 28)
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .toUpperCase();
    if (cleanCode.length < 3) {
      return { error: 'يجب أن يتكون كود الخصم من 3 أحرف أو أرقام إنجليزية على الأقل.' };
    }
    const existing = this.getDiscountCodes();
    if (existing.some((c) => c.code.toUpperCase() === cleanCode)) {
      return { error: 'هذا الكود مسجل مسبقاً.' };
    }
    const val = roundUsd(Number(payload.discountValue));
    if (!Number.isFinite(val) || val <= 0) {
      return { error: 'قيمة الخصم يجب أن تكون أكبر من صفر.' };
    }
    const newCode: DiscountCode = {
      id: `dsc-${Date.now()}`,
      code: cleanCode,
      discountType: payload.discountType,
      discountValue: val,
      expiresAt: payload.expiresAt ?? null,
      maxUses: payload.maxUses && payload.maxUses > 0 ? Math.floor(payload.maxUses) : null,
      usedCount: 0,
      isActive: payload.isActive ?? true,
      createdAt: Date.now(),
    };
    this.saveDiscountCodes([newCode, ...existing]);
    return { code: newCode };
  },

  updateDiscountCode(
    id: string,
    updates: Partial<Omit<DiscountCode, 'id' | 'createdAt'>>
  ): DiscountCode[] {
    const next = this.getDiscountCodes().map((c) => (c.id === id ? { ...c, ...updates } : c));
    this.saveDiscountCodes(next);
    return next;
  },

  deleteDiscountCode(id: string): DiscountCode[] {
    const next = this.getDiscountCodes().filter((c) => c.id !== id);
    this.saveDiscountCodes(next);
    return next;
  },

  validateDiscountCode(rawCode: string, baseAmountUsd: number): DiscountValidationResult {
    const cleanCode = sanitizePlainText(rawCode, 28).trim().toUpperCase();
    const found = this.getDiscountCodes().find((c) => c.code.toUpperCase() === cleanCode);
    if (!found || !found.isActive || (found.expiresAt && found.expiresAt < Date.now())) {
      return {
        valid: false,
        error: 'كود الخصم غير صالح أو منتهي الصلاحية.',
        originalAmountUsd: baseAmountUsd,
        discountUsd: 0,
        finalAmountUsd: baseAmountUsd,
      };
    }
    const rawDiscount =
      found.discountType === 'percentage'
        ? (baseAmountUsd * found.discountValue) / 100
        : found.discountValue;
    const finalAmountUsd = Math.max(1, roundUsd(baseAmountUsd - rawDiscount));
    return {
      valid: true,
      discount: found,
      originalAmountUsd: baseAmountUsd,
      discountUsd: roundUsd(baseAmountUsd - finalAmountUsd),
      finalAmountUsd,
    };
  },

  getTasks(): RewardTask[] {
    const res = readLocalStore<RewardTask[]>(
      STORAGE_KEYS.TASKS,
      DEFAULT_REWARD_TASKS,
      (v) => Array.isArray(v)
    );
    return res.data;
  },

  saveTasks(tasks: RewardTask[]): void {
    writeLocalStore(STORAGE_KEYS.TASKS, tasks);
  },

  createTask(payload: {
    title: string;
    description: string;
    pointsReward: number;
    requiresApproval: boolean;
    completionCondition?: string;
    actionUrl?: string;
    isActive?: boolean;
  }): { task?: RewardTask; error?: string } {
    const title = sanitizePlainText(payload.title, 120).trim();
    const description = sanitizePlainText(payload.description, 280).trim();
    const pts = Math.floor(Number(payload.pointsReward));
    if (title.length < 3 || description.length < 5) {
      return { error: 'يرجى إدخال عنوان ووصف واضحين للمهمة.' };
    }
    const task: RewardTask = {
      id: `task-${Date.now()}`,
      title,
      description,
      pointsReward: Math.max(5, Math.min(50_000, pts || 50)),
      requiresApproval: Boolean(payload.requiresApproval),
      completionCondition: payload.completionCondition
        ? sanitizePlainText(payload.completionCondition, 140)
        : undefined,
      actionUrl:
        payload.actionUrl && /^https?:\/\//i.test(payload.actionUrl.trim())
          ? payload.actionUrl.trim()
          : undefined,
      isActive: payload.isActive ?? true,
      createdAt: Date.now(),
    };
    this.saveTasks([task, ...this.getTasks()]);
    return { task };
  },

  updateTask(
    taskId: string,
    updates: Partial<Omit<RewardTask, 'id' | 'createdAt'>>
  ): RewardTask[] {
    const next = this.getTasks().map((t) => (t.id === taskId ? { ...t, ...updates } : t));
    this.saveTasks(next);
    return next;
  },

  deleteTask(taskId: string): RewardTask[] {
    const next = this.getTasks().filter((t) => t.id !== taskId);
    this.saveTasks(next);
    return next;
  },

  getTaskSubmissions(): TaskSubmission[] {
    return readLocalStore<TaskSubmission[]>(
      STORAGE_KEYS.TASK_SUBMISSIONS,
      [],
      (v) => Array.isArray(v)
    ).data;
  },

  saveTaskSubmissions(subs: TaskSubmission[]): void {
    writeLocalStore(STORAGE_KEYS.TASK_SUBMISSIONS, subs);
  },

  getPointsLedger(): PointsLedgerEntry[] {
    return readLocalStore<PointsLedgerEntry[]>(
      STORAGE_KEYS.POINTS_LEDGER,
      [],
      (v) => Array.isArray(v)
    ).data;
  },

  savePointsLedger(entries: PointsLedgerEntry[]): void {
    writeLocalStore(STORAGE_KEYS.POINTS_LEDGER, entries);
  },

  submitTaskCompletion(
    user: UserAccount,
    taskId: string,
    proofNote?: string
  ): { success: boolean; instantCredited?: boolean; error?: string } {
    const task = this.getTasks().find((t) => t.id === taskId && t.isActive);
    if (!task) return { success: false, error: 'هذه المهمة غير متاحة حالياً.' };
    const cleanProof = proofNote ? sanitizePlainText(proofNote, 180) : undefined;
    if (task.requiresApproval && (!cleanProof || cleanProof.length < 2)) {
      return { success: false, error: 'يرجى إدخال بيانات الإثبات المطلوبة.' };
    }
    const now = Date.now();
    const submission: TaskSubmission = {
      id: `sub-${now}`,
      taskId: task.id,
      taskTitle: task.title,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      proofNote: cleanProof,
      pointsReward: task.pointsReward,
      status: task.requiresApproval ? 'pending' : 'approved',
      createdAt: now,
    };
    this.saveTaskSubmissions([submission, ...this.getTaskSubmissions()]);
    return { success: true, instantCredited: !task.requiresApproval };
  },

  reviewTaskSubmission(submissionId: string, decision: 'approved' | 'rejected'): void {
    const next = this.getTaskSubmissions().map((s) =>
      s.id === submissionId && s.status === 'pending'
        ? { ...s, status: decision, reviewedAt: Date.now() }
        : s
    );
    this.saveTaskSubmissions(next);
  },

  getCustomAdminSignals(): TradingSignal[] {
    return readLocalStore<TradingSignal[]>(
      STORAGE_KEYS.CUSTOM_SIGNALS,
      [],
      (v) => Array.isArray(v)
    ).data;
  },

  addCustomAdminSignal(signal: TradingSignal): TradingSignal[] {
    const next = [signal, ...this.getCustomAdminSignals()];
    writeLocalStore(STORAGE_KEYS.CUSTOM_SIGNALS, next);
    return next;
  },

  removeCustomAdminSignal(signalId: string): TradingSignal[] {
    const next = this.getCustomAdminSignals().filter((s) => s.id !== signalId);
    writeLocalStore(STORAGE_KEYS.CUSTOM_SIGNALS, next);
    return next;
  },

  getBroadcasts(): BroadcastNotification[] {
    return readLocalStore<BroadcastNotification[]>(
      STORAGE_KEYS.BROADCASTS,
      [],
      (v) => Array.isArray(v)
    ).data;
  },

  saveBroadcasts(list: BroadcastNotification[]): void {
    writeLocalStore(STORAGE_KEYS.BROADCASTS, list.slice(0, 80));
  },

  sendBroadcastNotification(payload: {
    title: string;
    message: string;
    priority: BroadcastPriority;
    targetAudience: BroadcastAudience;
    includeTelegramBot: boolean;
    includeInApp: boolean;
    createdBy: string;
  }): { notification?: BroadcastNotification; error?: string } {
    const title = sanitizePlainText(payload.title, 120).trim();
    const message = sanitizePlainText(payload.message, 600).trim();
    if (title.length < 3 || message.length < 5) {
      return { error: 'يرجى كتابة عنوان ونص واضحين للإشعار.' };
    }
    const notification: BroadcastNotification = {
      id: `bcast-${Date.now()}`,
      title,
      message,
      priority: payload.priority,
      targetAudience: payload.targetAudience,
      includeTelegramBot: Boolean(payload.includeTelegramBot),
      includeInApp: Boolean(payload.includeInApp),
      targetedAppCount: 0,
      targetedBotCount: 0,
      createdAt: Date.now(),
      createdBy: sanitizePlainText(payload.createdBy, 80) || 'Admin',
    };
    this.saveBroadcasts([notification, ...this.getBroadcasts()]);
    return { notification };
  },

  deleteBroadcastNotification(id: string): BroadcastNotification[] {
    const next = this.getBroadcasts().filter((b) => b.id !== id);
    this.saveBroadcasts(next);
    return next;
  },

  getReadBroadcastIds(): string[] {
    try {
      const raw = localStorage.getItem(READ_BROADCASTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  },

  markBroadcastRead(id: string): string[] {
    const existing = this.getReadBroadcastIds();
    if (existing.includes(id)) return existing;
    const next = [id, ...existing].slice(0, 120);
    try {
      localStorage.setItem(READ_BROADCASTS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  },

  markAllBroadcastsRead(ids: string[]): string[] {
    const merged = Array.from(new Set([...ids, ...this.getReadBroadcastIds()])).slice(0, 150);
    try {
      localStorage.setItem(READ_BROADCASTS_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
    return merged;
  },

  submitManualPaymentRecord(payload: {
    user: UserAccount;
    planId: PlanId;
    planName: string;
    amountUsd: number;
    method: PaymentMethod;
    txId: string;
    discountCode?: string;
  }): { payment?: PaymentRecord; error?: string } {
    const cleanTx = sanitizePlainText(payload.txId, 96).trim();
    if (payload.method === 'USDT_BEP20' && !isValidUsdtTxId(cleanTx, 'USDT_BEP20')) {
      return { error: 'صيغة TxHash غير صالحة.' };
    }
    const payment: PaymentRecord = {
      id: `pay-${Date.now()}-${generateSecureToken(4)}`,
      userId: payload.user.id,
      userName: payload.user.name,
      userEmail: payload.user.email,
      telegramHandle: payload.user.telegramHandle || 'غير محدد',
      planId: payload.planId,
      planName: payload.planName,
      purpose: 'subscription',
      amountUsd: payload.amountUsd,
      method: payload.method,
      txId: cleanTx,
      status: 'pending',
      discountCode: payload.discountCode,
      createdAt: Date.now(),
    };
    this.savePayments([payment, ...this.getPayments()]);
    return { payment };
  },

  recordSecurityWarning(detail: string): void {
    recordSecurityEvent('payment_tamper', detail);
  },
};
