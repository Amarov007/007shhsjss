import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  BroadcastAudience,
  BroadcastNotification,
  BroadcastPriority,
  DepositIntentRecord,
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
  SubscriptionStatus,
  TaskSubmission,
  TradingSignal,
  UserAccount,
  UserRole,
  WithdrawalRequest,
} from '../types/trading';
import {
  DEFAULT_PLATFORM_CONFIG,
  DEFAULT_REWARD_TASKS,
  DEFAULT_SUBSCRIPTION_PLANS,
  DiscountValidationResult,
  FreeAccessStatus,
  membershipService,
} from '../services/membershipService';
import { SecurityEventRecord } from '../services/integrityGuard';
import { formatPrice } from '../services/quantEngine';
import {
  adminFetchWithdrawalsServerApi,
  adminResetPasswordServerApi,
  adminResetSubscriptionPlansApi,
  adminReviewWithdrawalServerApi,
  adminSetSubscriptionServerApi,
  adminToggleUserSuspendServerApi,
  adminUpdateSubscriptionPlansApi,
  cancelDepositIntentApi,
  changePasswordServerApi,
  clearServerSession,
  createDepositIntentApi,
  fetchAdminUsersServerApi,
  fetchMeFromServerApi,
  fetchMyWithdrawalsServerApi,
  fetchOpenDepositIntentsApi,
  fetchSubscriptionPlansApi,
  getAuthToken,
  loginWithServerApi,
  loginWithTelegramServerApi,
  mapServerUserToAccount,
  onServerAuthInvalidated,
  purchaseSubscriptionWithWalletApi,
  registerWithServerApi,
  submitWithdrawalServerApi,
  updateProfileServerApi,
  verifyDepositServerApi,
} from '../services/serverAuth';
import {
  dispatchTelegramBroadcastApi,
  fetchTelegramBotConfig,
  fetchTelegramBotStatus,
  getTelegramInitDataRaw,
  initTelegramMiniApp,
  pushSignalToTelegramBotApi,
  ReferralAttribution,
  requestTelegramLinkToken,
  syncTelegramSessionWithBackend,
  TelegramBotGlobalConfig,
  TelegramBotStatusResponse,
  TelegramLinkTokenResponse,
  unlinkTelegramBotApi,
} from '../services/telegramBridge';

interface AuthContextValue {
  user: UserAccount | null;
  isAuthLoading: boolean;
  allUsers: UserAccount[];
  payments: PaymentRecord[];
  depositIntents: DepositIntentRecord[];
  plans: PlanConfig[];
  serverPlanCatalog: ServerPlanCatalogItem[];
  platformConfig: PlatformConfig;
  commissions: ReferralCommissionRecord[];
  withdrawals: WithdrawalRequest[];
  customSignals: TradingSignal[];
  securityEvents: SecurityEventRecord[];
  tasks: RewardTask[];
  taskSubmissions: TaskSubmission[];
  pointsLedger: PointsLedgerEntry[];
  discountCodes: DiscountCode[];
  broadcasts: BroadcastNotification[];
  visibleBroadcasts: BroadcastNotification[];
  readBroadcastIds: string[];
  unreadBroadcastCount: number;
  freeAccessStatus: FreeAccessStatus;
  hasProAccess: boolean;
  hasVipAccess: boolean;
  isAdmin: boolean;
  isTelegramMiniApp: boolean;
  pendingReferral: ReferralAttribution | null;
  depositWalletAddress: string;
  telegramBotStatus: TelegramBotStatusResponse | null;
  telegramGlobalConfig: TelegramBotGlobalConfig | null;
  refreshTelegramBotStatus: () => Promise<void>;
  refreshDepositIntents: () => Promise<void>;
  generateTelegramLinkToken: () => Promise<TelegramLinkTokenResponse>;
  updateTelegramBotPrefs: (prefs: {
    alertsEnabled?: boolean;
    signalPushEnabled?: boolean;
  }) => Promise<{ success: boolean; error?: string }>;
  unlinkTelegramBot: () => Promise<{ success: boolean; error?: string }>;
  pushSignalToTelegramBot: (
    signal: TradingSignal,
    decimals: number
  ) => Promise<{
    success: boolean;
    deliveryStatus?: 'sent' | 'queued' | 'failed';
    message?: string;
    error?: string;
  }>;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    telegramHandle?: string;
    referralCodeInput?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  loginWithTelegram: (payload: {
    initData?: string;
    referralCodeInput?: string;
  }) => Promise<{ success: boolean; isNew?: boolean; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  updateProfile: (
    updates: Partial<Pick<UserAccount, 'name' | 'telegramHandle' | 'avatarUrl'>>
  ) => Promise<{ success: boolean; error?: string }>;
  createDepositIntent: (
    baseAmountUsd: number
  ) => Promise<{ success: boolean; intent?: DepositIntentRecord; error?: string }>;
  cancelDepositIntent: (intentId: string) => Promise<void>;
  verifyWalletDeposit: (txHash: string) => Promise<{
    success: boolean;
    amountUsd?: number;
    newBalanceUsd?: number;
    confirmations?: number;
    message?: string;
    error?: string;
  }>;
  purchaseSubscriptionFromWallet: (
    planId: PlanId
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  submitSubscriptionPayment: (payload: {
    planId: PlanId;
    planName: string;
    amountUsd?: number;
    method: PaymentMethod;
    txId: string;
    discountCode?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  reviewPaymentRequest: (
    paymentId: string,
    decision: 'approved' | 'rejected',
    rejectionReason?: string
  ) => void;
  updatePlan: (planId: PlanId, updates: Partial<PlanConfig>) => void;
  updateServerPlans: (
    updates: Array<{
      planId: Exclude<PlanId, 'free' | 'wallet_topup'>;
      priceUsd: number;
      name?: string;
      badge?: string;
      isActive?: boolean;
    }>
  ) => Promise<{ success: boolean; error?: string }>;
  resetPlans: () => Promise<{ success: boolean; error?: string }>;
  updatePlatformConfig: (config: PlatformConfig) => { success: boolean; error?: string };
  adminToggleUserSuspend: (
    userId: string,
    isSuspended: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  adminResetUserPassword: (
    userId: string,
    newPassword?: string
  ) => Promise<{ success: boolean; temporaryPassword?: string; error?: string }>;
  adminSetUserSubscription: (
    userId: string,
    payload: {
      role: UserRole;
      planId: PlanId;
      subscriptionStatus: SubscriptionStatus;
      durationDays?: number;
    }
  ) => Promise<{ success: boolean; error?: string }>;
  submitWithdrawal: (payload: {
    amountUsd: number;
    walletAddress: string;
  }) => Promise<{ success: boolean; error?: string }>;
  reviewWithdrawal: (
    withdrawalId: string,
    decision: 'approved' | 'rejected'
  ) => Promise<{ success: boolean; error?: string }>;
  publishCustomSignal: (signal: TradingSignal) => void;
  deleteCustomSignal: (signalId: string) => void;
  submitTaskCompletion: (
    taskId: string,
    proofNote?: string
  ) => { success: boolean; instantCredited?: boolean; error?: string };
  createRewardTask: (payload: {
    title: string;
    description: string;
    pointsReward: number;
    requiresApproval: boolean;
    completionCondition?: string;
    actionUrl?: string;
    isActive?: boolean;
  }) => { success: boolean; error?: string };
  updateRewardTask: (
    taskId: string,
    updates: Partial<Omit<RewardTask, 'id' | 'createdAt'>>
  ) => void;
  deleteRewardTask: (taskId: string) => void;
  reviewTaskSubmission: (submissionId: string, decision: 'approved' | 'rejected') => void;
  createDiscountCode: (payload: {
    code: string;
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    expiresAt?: number | null;
    maxUses?: number | null;
    isActive?: boolean;
  }) => { success: boolean; error?: string };
  updateDiscountCode: (
    id: string,
    updates: Partial<Omit<DiscountCode, 'id' | 'createdAt'>>
  ) => void;
  deleteDiscountCode: (id: string) => void;
  validateDiscountCode: (rawCode: string, baseAmountUsd: number) => DiscountValidationResult;
  sendBroadcast: (payload: {
    title: string;
    message: string;
    priority: BroadcastPriority;
    targetAudience: BroadcastAudience;
    includeTelegramBot: boolean;
    includeInApp: boolean;
  }) => { success: boolean; notification?: BroadcastNotification; error?: string };
  deleteBroadcast: (id: string) => void;
  markBroadcastRead: (id: string) => void;
  markAllBroadcastsRead: () => void;
  refreshState: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEFAULT_SERVER_PLAN_CATALOG: ServerPlanCatalogItem[] = [
  {
    planId: 'pro_monthly',
    name: 'باقة المحترف Pro (شهري)',
    priceUsd: 29,
    durationDays: 30,
    roleGranted: 'pro',
    badge: 'الأكثر اختياراً',
    isActive: true,
    updatedAt: null,
  },
  {
    planId: 'pro_quarterly',
    name: 'باقة المحترف Pro (ربع سنوي)',
    priceUsd: 69,
    durationDays: 90,
    roleGranted: 'pro',
    badge: 'الأكثر اختياراً',
    isActive: true,
    updatedAt: null,
  },
  {
    planId: 'vip_monthly',
    name: 'الباقة المؤسسية VIP (شهري)',
    priceUsd: 59,
    durationDays: 30,
    roleGranted: 'vip',
    badge: 'شامل عملات الميم VIP',
    isActive: true,
    updatedAt: null,
  },
  {
    planId: 'vip_quarterly',
    name: 'الباقة المؤسسية VIP (ربع سنوي)',
    priceUsd: 139,
    durationDays: 90,
    roleGranted: 'vip',
    badge: 'شامل عملات الميم VIP',
    isActive: true,
    updatedAt: null,
  },
  {
    planId: 'vip_annual',
    name: 'الباقة المؤسسية VIP (سنوي)',
    priceUsd: 449,
    durationDays: 365,
    roleGranted: 'vip',
    badge: 'توفير 36%',
    isActive: true,
    updatedAt: null,
  },
];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(Boolean(getAuthToken()));
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [depositIntents, setDepositIntents] = useState<DepositIntentRecord[]>([]);
  const [plans, setPlans] = useState<PlanConfig[]>(DEFAULT_SUBSCRIPTION_PLANS);
  const [serverPlanCatalog, setServerPlanCatalog] = useState<ServerPlanCatalogItem[]>(
    DEFAULT_SERVER_PLAN_CATALOG
  );
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [commissions, setCommissions] = useState<ReferralCommissionRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [customSignals, setCustomSignals] = useState<TradingSignal[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEventRecord[]>([]);
  const [tasks, setTasks] = useState<RewardTask[]>(DEFAULT_REWARD_TASKS);
  const [taskSubmissions, setTaskSubmissions] = useState<TaskSubmission[]>([]);
  const [pointsLedger, setPointsLedger] = useState<PointsLedgerEntry[]>([]);
  const [discountCodes, setDiscountCodes] = useState<DiscountCode[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastNotification[]>([]);
  const [readBroadcastIds, setReadBroadcastIds] = useState<string[]>([]);
  const [isTelegramMiniApp, setIsTelegramMiniApp] = useState(false);
  const [pendingReferral, setPendingReferral] = useState<ReferralAttribution | null>(null);
  const [depositWalletAddress, setDepositWalletAddress] = useState<string>(
    DEFAULT_PLATFORM_CONFIG.wallets.USDT_BEP20
  );
  const [telegramBotStatus, setTelegramBotStatus] = useState<TelegramBotStatusResponse | null>(
    null
  );
  const [telegramGlobalConfig, setTelegramGlobalConfig] =
    useState<TelegramBotGlobalConfig | null>(null);

  const syncLocalUiMetadata = useCallback(() => {
    setPlans(membershipService.getPlans());
    setPlatformConfig(membershipService.getPlatformConfig());
    setCommissions(membershipService.getCommissions());
    setWithdrawals(membershipService.getWithdrawals());
    setCustomSignals(membershipService.getCustomAdminSignals());
    setSecurityEvents(membershipService.getSecurityEvents());
    setTasks(membershipService.getTasks());
    setTaskSubmissions(membershipService.getTaskSubmissions());
    setPointsLedger(membershipService.getPointsLedger());
    setDiscountCodes(membershipService.getDiscountCodes());
    setBroadcasts(membershipService.getBroadcasts());
    setReadBroadcastIds(membershipService.getReadBroadcastIds());
  }, []);

  const refreshDepositIntents = useCallback(async () => {
    const intents = await fetchOpenDepositIntentsApi();
    setDepositIntents(intents);
  }, []);

  const refreshState = useCallback(async () => {
    syncLocalUiMetadata();
    const [me, serverPlans] = await Promise.all([
      fetchMeFromServerApi(),
      fetchSubscriptionPlansApi(),
    ]);
    if (serverPlans && serverPlans.length > 0) {
      setServerPlanCatalog(serverPlans);
      setPlans((prev) => membershipService.mergeServerPlansIntoUi(serverPlans, prev));
    }
    if (!me) {
      setUser(null);
      setAllUsers([]);
      setPayments(membershipService.getPayments());
      setDepositIntents([]);
      setIsAuthLoading(false);
      return;
    }

    const mappedUser = mapServerUserToAccount(me);
    setUser(mappedUser);
    setIsAuthLoading(false);

    const [depData, intents] = await Promise.all([
      membershipService.fetchUserBlockchainDeposits(mappedUser.id),
      fetchOpenDepositIntentsApi(),
    ]);

    if (depData) {
      setUser((prev) => (prev ? { ...prev, walletBalanceUsd: depData.balanceUsd } : prev));
      const localManual = membershipService
        .getPayments()
        .filter((p) => !depData.deposits.some((sd) => sd.txId === p.txId));
      setPayments([...depData.deposits, ...localManual]);
    } else {
      setPayments(membershipService.getPayments());
    }

    setDepositIntents(intents);

    if (mappedUser.isAdmin) {
      const [serverUsers, serverWithdrawals] = await Promise.all([
        fetchAdminUsersServerApi(),
        adminFetchWithdrawalsServerApi(),
      ]);
      setAllUsers(serverUsers.map(mapServerUserToAccount));
      if (serverWithdrawals) {
        setWithdrawals(serverWithdrawals);
      }
    } else {
      setAllUsers([]);
      const myWithdrawals = await fetchMyWithdrawalsServerApi();
      if (myWithdrawals) {
        setWithdrawals(myWithdrawals);
      }
    }
  }, [syncLocalUiMetadata]);

  const refreshTelegramBotStatus = useCallback(async () => {
    const cfg = await fetchTelegramBotConfig();
    if (cfg) setTelegramGlobalConfig(cfg);
    if (!user?.id || !getAuthToken()) {
      setTelegramBotStatus(null);
      return;
    }
    const status = await fetchTelegramBotStatus(user.id);
    if (status?.success) {
      setTelegramBotStatus(status);
    }
  }, [user?.id]);

  useEffect(() => {
    const unsub = onServerAuthInvalidated(() => {
      setUser(null);
      setAllUsers([]);
      setDepositIntents([]);
      setTelegramBotStatus(null);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const tgState = initTelegramMiniApp();
    setIsTelegramMiniApp(tgState.isMiniApp);
    setPendingReferral(tgState.attribution);
    void refreshState();

    membershipService.fetchDepositConfig().then((cfg) => {
      if (cfg?.depositAddress) {
        setDepositWalletAddress(cfg.depositAddress);
      }
    });

    fetchTelegramBotConfig().then((cfg) => {
      if (cfg) setTelegramGlobalConfig(cfg);
    });
  }, [refreshState]);

  useEffect(() => {
    if (!user?.id || !getAuthToken()) {
      setTelegramBotStatus(null);
      return;
    }
    let active = true;
    const rawInitData = getTelegramInitDataRaw();

    const runSync = async () => {
      if (rawInitData) {
        await syncTelegramSessionWithBackend({ initData: rawInitData });
      }
      if (active) {
        await refreshTelegramBotStatus();
      }
    };
    void runSync();

    return () => {
      active = false;
    };
  }, [user?.id, refreshTelegramBotStatus]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await loginWithServerApi(email, password);
      if (res.success && res.user) {
        setUser(mapServerUserToAccount(res.user));
        await refreshState();
        return { success: true };
      }
      return { success: false, error: res.error };
    },
    [refreshState]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      telegramHandle?: string;
      referralCodeInput?: string;
    }) => {
      const res = await registerWithServerApi(payload);
      if (res.success && res.user) {
        setPendingReferral(null);
        setUser(mapServerUserToAccount(res.user));
        await refreshState();
        return { success: true };
      }
      return { success: false, error: res.error };
    },
    [refreshState]
  );

  const loginWithTelegram = useCallback(
    async (payload: { initData?: string; referralCodeInput?: string }) => {
      const initData = payload.initData || getTelegramInitDataRaw();
      if (!initData) {
        return {
          success: false,
          error: 'يتطلب تسجيل الدخول عبر تيليغرام فتح المنصة مباشرة من داخل بوت تيليغرام.',
        };
      }
      const res = await loginWithTelegramServerApi({
        initData,
        referralCodeInput: payload.referralCodeInput,
      });
      if (res.success && res.user) {
        setPendingReferral(null);
        setUser(mapServerUserToAccount(res.user));
        await refreshState();
        return { success: true, isNew: res.isNew };
      }
      return { success: false, error: res.error };
    },
    [refreshState]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const res = await changePasswordServerApi(currentPassword, newPassword);
      if (res.success && res.user) {
        setUser(mapServerUserToAccount(res.user));
      }
      return { success: res.success, error: res.error };
    },
    [user]
  );

  const logout = useCallback(() => {
    clearServerSession();
    setUser(null);
    setAllUsers([]);
    setDepositIntents([]);
    setTelegramBotStatus(null);
  }, []);

  const updateProfile = useCallback(
    async (updates: Partial<Pick<UserAccount, 'name' | 'telegramHandle' | 'avatarUrl'>>) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const res = await updateProfileServerApi(updates);
      if (res.success && res.user) {
        setUser(mapServerUserToAccount(res.user));
      }
      return { success: res.success, error: res.error };
    },
    [user]
  );

  const generateTelegramLinkToken = useCallback(async () => {
    if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
    return requestTelegramLinkToken();
  }, [user]);

  const updateTelegramBotPrefs = useCallback(
    async (prefs: { alertsEnabled?: boolean; signalPushEnabled?: boolean }) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const res = await syncTelegramSessionWithBackend({
        alertsEnabled: prefs.alertsEnabled,
        signalPushEnabled: prefs.signalPushEnabled,
      });
      await refreshTelegramBotStatus();
      return { success: res.success, error: res.error };
    },
    [user, refreshTelegramBotStatus]
  );

  const unlinkTelegramBot = useCallback(async () => {
    if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
    const res = await unlinkTelegramBotApi();
    await refreshTelegramBotStatus();
    return res;
  }, [user, refreshTelegramBotStatus]);

  const pushSignalToTelegramBot = useCallback(
    async (signal: TradingSignal, decimals: number) => {
      if (!user) {
        return {
          success: false,
          error: 'يرجى تسجيل الدخول أولاً لإرسال التوصية إلى بوت تيليغرام.',
        };
      }
      const res = await pushSignalToTelegramBotApi({
        pair: signal.pair,
        displayName: `${signal.displayName} (${signal.symbolLabel})`,
        direction: signal.direction,
        timeframe: signal.timeframe,
        entryRange: `${formatPrice(signal.entryMin, decimals)} - ${formatPrice(
          signal.entryMax,
          decimals
        )}`,
        tp1: formatPrice(signal.tp1, decimals),
        tp2: formatPrice(signal.tp2, decimals),
        tp3: formatPrice(signal.tp3, decimals),
        stopLoss: formatPrice(signal.stopLoss, decimals),
        riskReward: signal.riskReward,
      });
      await refreshTelegramBotStatus();
      return res;
    },
    [user, refreshTelegramBotStatus]
  );

  const createDepositIntent = useCallback(
    async (baseAmountUsd: number) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const res = await createDepositIntentApi(baseAmountUsd);
      if (res.success) {
        await refreshDepositIntents();
      }
      return res;
    },
    [user, refreshDepositIntents]
  );

  const cancelDepositIntent = useCallback(
    async (intentId: string) => {
      await cancelDepositIntentApi(intentId);
      await refreshDepositIntents();
    },
    [refreshDepositIntents]
  );

  const verifyWalletDeposit = useCallback(
    async (txHash: string) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const res = await verifyDepositServerApi(txHash);
      if (res.success) {
        await refreshState();
      }
      return res;
    },
    [user, refreshState]
  );

  const purchaseSubscriptionFromWallet = useCallback(
    async (planId: PlanId) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const res = await purchaseSubscriptionWithWalletApi(planId);
      if (res.success && res.user) {
        setUser(mapServerUserToAccount(res.user));
        await refreshState();
      }
      return { success: res.success, message: res.message, error: res.error };
    },
    [user, refreshState]
  );

  const submitSubscriptionPayment = useCallback(
    async (payload: {
      planId: PlanId;
      planName: string;
      amountUsd?: number;
      method: PaymentMethod;
      txId: string;
      discountCode?: string;
    }) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      if (payload.method === 'WALLET_BALANCE') {
        const res = await purchaseSubscriptionFromWallet(payload.planId);
        return { success: res.success, error: res.error };
      }

      // If BEP20 TxHash submitted for checkout: verify directly on-chain against user's open deposit intent first
      const depVerify = await verifyDepositServerApi(payload.txId);
      if (!depVerify.success) {
        return { success: false, error: depVerify.error };
      }
      const subRes = await purchaseSubscriptionWithWalletApi(payload.planId);
      await refreshState();
      return { success: subRes.success, error: subRes.error };
    },
    [user, purchaseSubscriptionFromWallet, refreshState]
  );

  // Admin role strictly confirmed by server
  const isAdmin = Boolean(user && user.isServerVerified && user.isAdmin && user.role === 'admin');
  const hasVipAccess = Boolean(
    user && user.isServerVerified && (user.hasVipAccess || isAdmin)
  );
  const hasProAccess = Boolean(
    user && user.isServerVerified && (user.hasProAccess || user.hasVipAccess || isAdmin)
  );

  const reviewPaymentRequest = useCallback(
    (paymentId: string, decision: 'approved' | 'rejected', rejectionReason?: string) => {
      if (!isAdmin) return;
      const next = membershipService.getPayments().map((p) =>
        p.id === paymentId && p.status === 'pending'
          ? { ...p, status: decision, rejectionReason, reviewedAt: Date.now() }
          : p
      );
      membershipService.savePayments(next);
      setPayments(next);
    },
    [isAdmin]
  );

  const updatePlan = useCallback(
    (planId: PlanId, updates: Partial<PlanConfig>) => {
      if (!isAdmin) return;
      setPlans(membershipService.updatePlan(planId, updates));
    },
    [isAdmin]
  );

  const updateServerPlans = useCallback(
    async (
      updates: Array<{
        planId: Exclude<PlanId, 'free' | 'wallet_topup'>;
        priceUsd: number;
        name?: string;
        badge?: string;
        isActive?: boolean;
      }>
    ): Promise<{ success: boolean; error?: string }> => {
      if (!isAdmin) return { success: false, error: 'غير مصرح بهذا الإجراء.' };
      const res = await adminUpdateSubscriptionPlansApi(updates);
      if (!res.success || !res.plans) {
        return { success: false, error: res.error ?? 'تعذر تحديث أسعار الباقات.' };
      }
      setServerPlanCatalog(res.plans);
      setPlans((prev) => membershipService.mergeServerPlansIntoUi(res.plans!, prev));
      return { success: true };
    },
    [isAdmin]
  );

  const resetPlans = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    if (!isAdmin) return { success: false, error: 'غير مصرح بهذا الإجراء.' };
    const res = await adminResetSubscriptionPlansApi();
    if (!res.success || !res.plans) {
      return { success: false, error: res.error ?? 'تعذر استعادة الأسعار الافتراضية.' };
    }
    setServerPlanCatalog(res.plans);
    setPlans(membershipService.mergeServerPlansIntoUi(res.plans, DEFAULT_SUBSCRIPTION_PLANS));
    return { success: true };
  }, [isAdmin]);

  const updatePlatformConfig = useCallback(
    (config: PlatformConfig) => {
      if (!isAdmin) return { success: false, error: 'غير مصرح بهذا الإجراء.' };
      const res = membershipService.savePlatformConfig(config);
      if (res.config) setPlatformConfig(res.config);
      if (res.error) return { success: false, error: res.error };
      return { success: true };
    },
    [isAdmin]
  );

  const adminToggleUserSuspend = useCallback(
    async (userId: string, isSuspended: boolean) => {
      if (!isAdmin) return { success: false, error: 'غير مصرح.' };
      const res = await adminToggleUserSuspendServerApi(userId, isSuspended);
      if (res.success) await refreshState();
      return { success: res.success, error: res.error };
    },
    [isAdmin, refreshState]
  );

  const adminResetUserPassword = useCallback(
    async (userId: string, newPassword?: string) => {
      if (!isAdmin) return { success: false, error: 'غير مصرح.' };
      return adminResetPasswordServerApi(userId, newPassword);
    },
    [isAdmin]
  );

  const adminSetUserSubscription = useCallback(
    async (
      userId: string,
      payload: {
        role: UserRole;
        planId: PlanId;
        subscriptionStatus: SubscriptionStatus;
        durationDays?: number;
      }
    ) => {
      if (!isAdmin) return { success: false, error: 'غير مصرح.' };
      const res = await adminSetSubscriptionServerApi({
        userId,
        plan: payload.planId,
        status: payload.subscriptionStatus,
        durationDays: payload.durationDays,
      });
      if (res.success) await refreshState();
      return { success: res.success, error: res.error };
    },
    [isAdmin, refreshState]
  );

  const submitWithdrawal = useCallback(
    async (payload: { amountUsd: number; walletAddress: string }) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      if (user.isServerVerified && getAuthToken()) {
        const res = await submitWithdrawalServerApi(payload);
        if (res.success) {
          await refreshState();
        }
        return { success: res.success, error: res.error };
      }
      const res = membershipService.submitWithdrawalRequest({ user, ...payload });
      setWithdrawals(membershipService.getWithdrawals());
      return res;
    },
    [user, refreshState]
  );

  const reviewWithdrawal = useCallback(
    async (withdrawalId: string, decision: 'approved' | 'rejected') => {
      if (!isAdmin) return { success: false, error: 'غير مصرح بهذا الإجراء.' };
      if (getAuthToken()) {
        const res = await adminReviewWithdrawalServerApi(withdrawalId, decision);
        if (res.success) {
          await refreshState();
        }
        return { success: res.success, error: res.error };
      }
      membershipService.reviewWithdrawalRequest(withdrawalId, decision);
      setWithdrawals(membershipService.getWithdrawals());
      return { success: true };
    },
    [isAdmin, refreshState]
  );

  const publishCustomSignal = useCallback(
    (signal: TradingSignal) => {
      if (!isAdmin) return;
      setCustomSignals(membershipService.addCustomAdminSignal(signal));
    },
    [isAdmin]
  );

  const deleteCustomSignal = useCallback(
    (signalId: string) => {
      if (!isAdmin) return;
      setCustomSignals(membershipService.removeCustomAdminSignal(signalId));
    },
    [isAdmin]
  );

  const submitTaskCompletion = useCallback(
    (taskId: string, proofNote?: string) => {
      if (!user) return { success: false, error: 'يرجى تسجيل الدخول أولاً.' };
      const res = membershipService.submitTaskCompletion(user, taskId, proofNote);
      setTaskSubmissions(membershipService.getTaskSubmissions());
      return res;
    },
    [user]
  );

  const createRewardTask = useCallback(
    (payload: {
      title: string;
      description: string;
      pointsReward: number;
      requiresApproval: boolean;
      completionCondition?: string;
      actionUrl?: string;
      isActive?: boolean;
    }) => {
      if (!isAdmin) return { success: false, error: 'غير مصرح بهذا الإجراء.' };
      const res = membershipService.createTask(payload);
      setTasks(membershipService.getTasks());
      if (res.error) return { success: false, error: res.error };
      return { success: true };
    },
    [isAdmin]
  );

  const updateRewardTask = useCallback(
    (taskId: string, updates: Partial<Omit<RewardTask, 'id' | 'createdAt'>>) => {
      if (!isAdmin) return;
      setTasks(membershipService.updateTask(taskId, updates));
    },
    [isAdmin]
  );

  const deleteRewardTask = useCallback(
    (taskId: string) => {
      if (!isAdmin) return;
      setTasks(membershipService.deleteTask(taskId));
    },
    [isAdmin]
  );

  const reviewTaskSubmission = useCallback(
    (submissionId: string, decision: 'approved' | 'rejected') => {
      if (!isAdmin) return;
      membershipService.reviewTaskSubmission(submissionId, decision);
      setTaskSubmissions(membershipService.getTaskSubmissions());
    },
    [isAdmin]
  );

  const createDiscountCode = useCallback(
    (payload: {
      code: string;
      discountType: 'percentage' | 'fixed';
      discountValue: number;
      expiresAt?: number | null;
      maxUses?: number | null;
      isActive?: boolean;
    }) => {
      if (!isAdmin) return { success: false, error: 'غير مصرح بهذا الإجراء.' };
      const res = membershipService.createDiscountCode(payload);
      setDiscountCodes(membershipService.getDiscountCodes());
      if (res.error) return { success: false, error: res.error };
      return { success: true };
    },
    [isAdmin]
  );

  const updateDiscountCode = useCallback(
    (id: string, updates: Partial<Omit<DiscountCode, 'id' | 'createdAt'>>) => {
      if (!isAdmin) return;
      setDiscountCodes(membershipService.updateDiscountCode(id, updates));
    },
    [isAdmin]
  );

  const deleteDiscountCode = useCallback(
    (id: string) => {
      if (!isAdmin) return;
      setDiscountCodes(membershipService.deleteDiscountCode(id));
    },
    [isAdmin]
  );

  const validateDiscountCode = useCallback(
    (rawCode: string, baseAmountUsd: number) =>
      membershipService.validateDiscountCode(rawCode, baseAmountUsd),
    []
  );

  const freeAccessStatus = useMemo(() => membershipService.getFreeAccessStatus(user), [user]);

  const visibleBroadcasts = useMemo(() => {
    if (isAdmin) return broadcasts;
    return broadcasts.filter((b) => {
      if (!b.includeInApp && !isTelegramMiniApp) return false;
      if (b.targetAudience === 'all') return true;
      if (b.targetAudience === 'vip_only') return hasProAccess;
      if (b.targetAudience === 'free_only') return !hasProAccess;
      if (b.targetAudience === 'telegram_users') {
        return Boolean(isTelegramMiniApp || user?.telegramHandle || user?.telegramUserId);
      }
      return true;
    });
  }, [broadcasts, isAdmin, hasProAccess, isTelegramMiniApp, user]);

  const unreadBroadcastCount = useMemo(() => {
    const readSet = new Set(readBroadcastIds);
    return visibleBroadcasts.filter((b) => !readSet.has(b.id)).length;
  }, [visibleBroadcasts, readBroadcastIds]);

  const sendBroadcast = useCallback(
    (payload: {
      title: string;
      message: string;
      priority: BroadcastPriority;
      targetAudience: BroadcastAudience;
      includeTelegramBot: boolean;
      includeInApp: boolean;
    }) => {
      if (!isAdmin || !user) return { success: false, error: 'غير مصرح بهذا الإجراء.' };
      const res = membershipService.sendBroadcastNotification({
        ...payload,
        createdBy: user.email,
      });
      setBroadcasts(membershipService.getBroadcasts());
      if (res.error) return { success: false, error: res.error };

      if (payload.includeTelegramBot) {
        const matchingIds = allUsers
          .filter((u) => {
            if (u.isSuspended) return false;
            if (payload.targetAudience === 'vip_only') {
              return (u.hasProAccess || u.hasVipAccess || u.isAdmin) && u.subscriptionStatus === 'active';
            }
            if (payload.targetAudience === 'free_only') {
              return u.role === 'free' || u.subscriptionStatus !== 'active';
            }
            if (payload.targetAudience === 'telegram_users') {
              return Boolean(u.telegramHandle || u.telegramUserId || u.authProvider === 'telegram');
            }
            return true;
          })
          .map((u) => u.id);

        void dispatchTelegramBroadcastApi({
          title: payload.title,
          message: payload.message,
          priority: payload.priority,
          targetAudience: payload.targetAudience,
          userIds: payload.targetAudience === 'all' ? undefined : matchingIds,
        }).then(() => refreshTelegramBotStatus());
      }

      return { success: true, notification: res.notification };
    },
    [isAdmin, user, allUsers, refreshTelegramBotStatus]
  );

  const deleteBroadcast = useCallback(
    (id: string) => {
      if (!isAdmin) return;
      setBroadcasts(membershipService.deleteBroadcastNotification(id));
    },
    [isAdmin]
  );

  const markBroadcastRead = useCallback((id: string) => {
    setReadBroadcastIds(membershipService.markBroadcastRead(id));
  }, []);

  const markAllBroadcastsRead = useCallback(() => {
    const ids = visibleBroadcasts.map((b) => b.id);
    setReadBroadcastIds(membershipService.markAllBroadcastsRead(ids));
  }, [visibleBroadcasts]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthLoading,
        allUsers,
        payments,
        depositIntents,
        plans,
        serverPlanCatalog,
        platformConfig,
        commissions,
        withdrawals,
        customSignals,
        securityEvents,
        tasks,
        taskSubmissions,
        pointsLedger,
        discountCodes,
        broadcasts,
        visibleBroadcasts,
        readBroadcastIds,
        unreadBroadcastCount,
        freeAccessStatus,
        hasProAccess,
        hasVipAccess,
        isAdmin,
        isTelegramMiniApp,
        pendingReferral,
        depositWalletAddress,
        telegramBotStatus,
        telegramGlobalConfig,
        refreshTelegramBotStatus,
        refreshDepositIntents,
        generateTelegramLinkToken,
        updateTelegramBotPrefs,
        unlinkTelegramBot,
        pushSignalToTelegramBot,
        login,
        register,
        loginWithTelegram,
        changePassword,
        logout,
        updateProfile,
        createDepositIntent,
        cancelDepositIntent,
        verifyWalletDeposit,
        purchaseSubscriptionFromWallet,
        submitSubscriptionPayment,
        reviewPaymentRequest,
        updatePlan,
        updateServerPlans,
        resetPlans,
        updatePlatformConfig,
        adminToggleUserSuspend,
        adminResetUserPassword,
        adminSetUserSubscription,
        submitWithdrawal,
        reviewWithdrawal,
        publishCustomSignal,
        deleteCustomSignal,
        submitTaskCompletion,
        createRewardTask,
        updateRewardTask,
        deleteRewardTask,
        reviewTaskSubmission,
        createDiscountCode,
        updateDiscountCode,
        deleteDiscountCode,
        validateDiscountCode,
        sendBroadcast,
        deleteBroadcast,
        markBroadcastRead,
        markAllBroadcastsRead,
        refreshState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
