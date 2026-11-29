import {
  DepositIntentRecord,
  MemeSignalItem,
  MemeSignalStatus,
  MemeTokenItem,
  MemeTrackRecordStats,
  MemeWatchlistItem,
  PlanId,
  PlatformLiveStats,
  PropFirmConfigOverride,
  ServerPlanCatalogItem,
  SubscriptionStatus,
  UserAccount,
} from '../types/trading';

const TOKEN_STORAGE_KEY = 'alliance_session_token_v2';
type AuthInvalidationListener = () => void;
const invalidationListeners = new Set<AuthInvalidationListener>();

export function onServerAuthInvalidated(listener: AuthInvalidationListener): () => void {
  invalidationListeners.add(listener);
  return () => {
    invalidationListeners.delete(listener);
  };
}

export function getAuthToken(): string | null {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    return token && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (!token) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } else {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // ignore storage failures
  }
}

export function clearServerSession(): void {
  setAuthToken(null);
  invalidationListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers = new Headers(init.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(input, { ...init, headers });
  if (response.status === 401 && token) {
    clearServerSession();
  }
  return response;
}

export interface ServerAuthUserDto {
  id: string;
  uid: string;
  name: string;
  email: string;
  role: 'free' | 'pro' | 'vip' | 'admin';
  effectiveRole: 'free' | 'pro' | 'vip' | 'admin';
  hasProAccess: boolean;
  hasVipAccess: boolean;
  isAdmin: boolean;
  planId: PlanId;
  subscriptionStatus: SubscriptionStatus | 'expired';
  subscriptionExpiresAt: number | null;
  telegramHandle: string;
  telegramUserId: string | null;
  avatarUrl?: string;
  authProvider: 'email' | 'telegram';
  referralCode: string;
  referredByCode: string | null;
  walletBalanceUsd: number;
  pointsBalance: number;
  totalEarnedCommissionUsd: number;
  totalWithdrawnUsd: number;
  isSuspended: boolean;
  hasPassword: boolean;
  createdAt: number;
}

export function mapServerUserToAccount(dto: ServerAuthUserDto): UserAccount {
  return {
    id: dto.id,
    uid: dto.uid ?? '',
    name: dto.name,
    email: dto.email,
    hasPassword: dto.hasPassword,
    telegramHandle: dto.telegramHandle,
    telegramUserId: dto.telegramUserId ?? undefined,
    avatarUrl: dto.avatarUrl ?? '',
    authProvider: dto.authProvider,
    role: dto.role,
    planId: dto.planId,
    subscriptionStatus:
      dto.subscriptionStatus === 'expired' ? 'none' : dto.subscriptionStatus,
    subscriptionExpiresAt: dto.subscriptionExpiresAt,
    referralCode: dto.referralCode,
    referredByCode: dto.referredByCode ?? undefined,
    walletBalanceUsd: dto.walletBalanceUsd,
    pointsBalance: dto.pointsBalance,
    totalEarnedCommissionUsd: dto.totalEarnedCommissionUsd,
    totalWithdrawnUsd: dto.totalWithdrawnUsd,
    isSuspended: dto.isSuspended,
    isServerVerified: true,
    hasVipAccess: dto.hasVipAccess,
    hasProAccess: dto.hasProAccess,
    isAdmin: dto.isAdmin,
    createdAt: dto.createdAt,
  };
}

export async function loginWithServerApi(
  email: string,
  password: string
): Promise<{ success: boolean; user?: ServerAuthUserDto; error?: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      token?: string;
      user?: ServerAuthUserDto;
      error?: string;
    };
    if (!res.ok || !data.success || !data.token || !data.user) {
      return { success: false, error: data.error ?? 'تعذر تسجيل الدخول.' };
    }
    setAuthToken(data.token);
    return { success: true, user: data.user };
  } catch {
    return { success: false, error: 'تعذر الاتصال بخادم المصادقة.' };
  }
}

export async function registerWithServerApi(payload: {
  name: string;
  email: string;
  password: string;
  telegramHandle?: string;
  referralCodeInput?: string;
}): Promise<{ success: boolean; user?: ServerAuthUserDto; error?: string }> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      success?: boolean;
      token?: string;
      user?: ServerAuthUserDto;
      error?: string;
    };
    if (!res.ok || !data.success || !data.token || !data.user) {
      return { success: false, error: data.error ?? 'تعذر إنشاء الحساب.' };
    }
    setAuthToken(data.token);
    return { success: true, user: data.user };
  } catch {
    return { success: false, error: 'تعذر الاتصال بخادم التسجيل.' };
  }
}

export async function loginWithTelegramServerApi(payload: {
  initData: string;
  referralCodeInput?: string;
}): Promise<{ success: boolean; isNew?: boolean; user?: ServerAuthUserDto; error?: string }> {
  try {
    const res = await fetch('/api/auth/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      success?: boolean;
      isNew?: boolean;
      token?: string;
      user?: ServerAuthUserDto;
      error?: string;
    };
    if (!res.ok || !data.success || !data.token || !data.user) {
      return { success: false, error: data.error ?? 'تعذر التحقق من جلسة تيليغرام.' };
    }
    setAuthToken(data.token);
    return { success: true, isNew: data.isNew, user: data.user };
  } catch {
    return { success: false, error: 'تعذر الاتصال بخادم المصادقة.' };
  }
}

export async function fetchMeFromServerApi(): Promise<ServerAuthUserDto | null> {
  if (!getAuthToken()) return null;
  try {
    const res = await authFetch('/api/auth/me');
    if (!res.ok) return null;
    const data = (await res.json()) as { success?: boolean; user?: ServerAuthUserDto };
    return data.success && data.user ? data.user : null;
  } catch {
    return null;
  }
}

export async function updateProfileServerApi(payload: {
  name?: string;
  telegramHandle?: string;
  avatarUrl?: string | null;
}): Promise<{ success: boolean; user?: ServerAuthUserDto; error?: string }> {
  try {
    const res = await authFetch('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { success?: boolean; user?: ServerAuthUserDto; error?: string };
    if (!res.ok || !data.success || !data.user) {
      return { success: false, error: data.error ?? 'تعذر حفظ البيانات.' };
    }
    return { success: true, user: data.user };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

export async function changePasswordServerApi(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; user?: ServerAuthUserDto; error?: string }> {
  try {
    const res = await authFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      token?: string;
      user?: ServerAuthUserDto;
      error?: string;
    };
    if (!res.ok || !data.success || !data.token || !data.user) {
      return { success: false, error: data.error ?? 'تعذر تغيير كلمة المرور.' };
    }
    setAuthToken(data.token);
    return { success: true, user: data.user };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

// Deposit Intents & Subscriptions
export async function fetchOpenDepositIntentsApi(): Promise<DepositIntentRecord[]> {
  if (!getAuthToken()) return [];
  try {
    const res = await authFetch('/api/deposit-intents/me');
    if (!res.ok) return [];
    const data = (await res.json()) as { success?: boolean; intents?: DepositIntentRecord[] };
    return data.success && Array.isArray(data.intents) ? data.intents : [];
  } catch {
    return [];
  }
}

export async function createDepositIntentApi(baseAmountUsd: number): Promise<{
  success: boolean;
  intent?: DepositIntentRecord;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/deposit-intent', {
      method: 'POST',
      body: JSON.stringify({ baseAmountUsd }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      intent?: DepositIntentRecord;
      error?: string;
    };
    if (!res.ok || !data.success || !data.intent) {
      return { success: false, error: data.error ?? 'تعذر إنشاء مبلغ الإيداع الفريد.' };
    }
    return { success: true, intent: data.intent };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

export async function cancelDepositIntentApi(intentId: string): Promise<boolean> {
  try {
    const res = await authFetch(`/api/deposit-intents/${encodeURIComponent(intentId)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function verifyDepositServerApi(txHash: string): Promise<{
  success: boolean;
  amountUsd?: number;
  newBalanceUsd?: number;
  confirmations?: number;
  message?: string;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/verify-deposit', {
      method: 'POST',
      body: JSON.stringify({ txHash }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      amountUsd?: number;
      newBalanceUsd?: number;
      confirmations?: number;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error ?? 'تعذر التحقق من المعاملة.' };
    }
    return {
      success: true,
      amountUsd: data.amountUsd,
      newBalanceUsd: data.newBalanceUsd,
      confirmations: data.confirmations,
      message: data.message,
    };
  } catch {
    return { success: false, error: 'تعذر الاتصال بخادم التحقق.' };
  }
}

export async function purchaseSubscriptionWithWalletApi(planId: PlanId): Promise<{
  success: boolean;
  user?: ServerAuthUserDto;
  message?: string;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/subscriptions/purchase', {
      method: 'POST',
      body: JSON.stringify({ planId }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      user?: ServerAuthUserDto;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.success || !data.user) {
      return { success: false, error: data.error ?? 'تعذر تفعيل الاشتراك.' };
    }
    return { success: true, user: data.user, message: data.message };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

// Admin APIs
export async function fetchAdminUsersServerApi(): Promise<ServerAuthUserDto[]> {
  try {
    const res = await authFetch('/api/admin/users');
    if (!res.ok) return [];
    const data = (await res.json()) as { success?: boolean; users?: ServerAuthUserDto[] };
    return data.success && Array.isArray(data.users) ? data.users : [];
  } catch {
    return [];
  }
}

export async function adminToggleUserSuspendServerApi(
  userId: string,
  isSuspended: boolean
): Promise<{ success: boolean; user?: ServerAuthUserDto; error?: string }> {
  try {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ isSuspended }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      user?: ServerAuthUserDto;
      error?: string;
    };
    return { success: Boolean(res.ok && data.success), user: data.user, error: data.error };
  } catch {
    return { success: false, error: 'تعذر تحديث حالة الحساب.' };
  }
}

export async function adminResetPasswordServerApi(
  userId: string,
  newPassword?: string
): Promise<{ success: boolean; temporaryPassword?: string; message?: string; error?: string }> {
  try {
    const res = await authFetch(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
    return (await res.json()) as {
      success: boolean;
      temporaryPassword?: string;
      message?: string;
      error?: string;
    };
  } catch {
    return { success: false, error: 'تعذر إعادة تعيين كلمة المرور.' };
  }
}

export async function adminSetSubscriptionServerApi(payload: {
  userId: string;
  plan: PlanId;
  status: SubscriptionStatus | 'expired';
  durationDays?: number;
}): Promise<{ success: boolean; user?: ServerAuthUserDto; error?: string }> {
  try {
    const res = await authFetch('/api/admin/subscriptions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      success?: boolean;
      user?: ServerAuthUserDto;
      error?: string;
    };
    return { success: Boolean(res.ok && data.success), user: data.user, error: data.error };
  } catch {
    return { success: false, error: 'تعذر تحديث الاشتراك.' };
  }
}

// Public Platform Stats + Meme Coins APIs
export async function fetchPlatformStatsApi(): Promise<PlatformLiveStats | null> {
  try {
    const res = await fetch('/api/platform/stats');
    if (!res.ok) return null;
    const data = (await res.json()) as { success?: boolean; stats?: PlatformLiveStats };
    return data.success && data.stats ? data.stats : null;
  } catch {
    return null;
  }
}

export async function fetchTrendingMemesApi(): Promise<{
  success: boolean;
  tokens: MemeTokenItem[];
  fetchedAt?: number;
  source?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/memes/trending');
    const data = (await res.json()) as {
      success?: boolean;
      tokens?: MemeTokenItem[];
      fetchedAt?: number;
      source?: string;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, tokens: [], error: data.error ?? 'تعذر جلب عملات الميم.' };
    }
    return {
      success: true,
      tokens: Array.isArray(data.tokens) ? data.tokens : [],
      fetchedAt: data.fetchedAt,
      source: data.source,
    };
  } catch {
    return { success: false, tokens: [], error: 'تعذر الاتصال بخادم عملات الميم.' };
  }
}

export async function fetchMemeSignalsApi(): Promise<{
  success: boolean;
  tier: 'FREE' | 'VIP';
  signals: MemeSignalItem[];
}> {
  try {
    const res = await authFetch('/api/memes/signals');
    if (!res.ok) return { success: false, tier: 'FREE', signals: [] };
    const data = (await res.json()) as {
      success?: boolean;
      tier?: 'FREE' | 'VIP';
      signals?: MemeSignalItem[];
    };
    return {
      success: Boolean(data.success),
      tier: data.tier === 'VIP' ? 'VIP' : 'FREE',
      signals: Array.isArray(data.signals) ? data.signals : [],
    };
  } catch {
    return { success: false, tier: 'FREE', signals: [] };
  }
}

export async function fetchMemeStatsApi(): Promise<MemeTrackRecordStats | null> {
  try {
    const res = await fetch('/api/memes/stats');
    if (!res.ok) return null;
    const data = (await res.json()) as { success?: boolean; stats?: MemeTrackRecordStats };
    return data.success && data.stats ? data.stats : null;
  } catch {
    return null;
  }
}

export async function fetchMemeWatchlistApi(): Promise<MemeWatchlistItem[]> {
  if (!getAuthToken()) return [];
  try {
    const res = await authFetch('/api/memes/watchlist');
    if (!res.ok) return [];
    const data = (await res.json()) as { success?: boolean; items?: MemeWatchlistItem[] };
    return data.success && Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}

export async function upsertMemeWatchlistApi(payload: {
  tokenAddress: string;
  pairAddress: string;
  symbol: string;
  name: string;
  targetPriceUsd: number | null;
  alertDirection: 'above' | 'below';
}): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await authFetch('/api/memes/watchlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return (await res.json()) as { success: boolean; error?: string };
  } catch {
    return { success: false, error: 'تعذر حفظ التنبيه.' };
  }
}

export async function deleteMemeWatchlistApi(id: string): Promise<boolean> {
  try {
    const res = await authFetch(`/api/memes/watchlist/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Admin Meme Signals Manager
export async function adminFetchMemeSignalsApi(): Promise<MemeSignalItem[]> {
  try {
    const res = await authFetch('/api/admin/meme-signals');
    if (!res.ok) return [];
    const data = (await res.json()) as { success?: boolean; signals?: MemeSignalItem[] };
    return data.success && Array.isArray(data.signals) ? data.signals : [];
  } catch {
    return [];
  }
}

export async function adminCreateMemeSignalApi(payload: {
  symbol: string;
  name: string;
  tokenAddress: string;
  pairAddress: string;
  priceUsd: number;
  entryMin: number;
  entryMax: number;
  tp1: number;
  tp2: number;
  tp3: number;
  stopLoss: number;
  suggestedSizePct: number;
  riskScore: number;
  rationale: string;
  isEarlyLaunch?: boolean;
}): Promise<{ success: boolean; id?: string; error?: string }> {
  try {
    const res = await authFetch('/api/admin/meme-signals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return (await res.json()) as { success: boolean; id?: string; error?: string };
  } catch {
    return { success: false, error: 'تعذر نشر توصية الميم.' };
  }
}

export async function adminUpdateMemeSignalStatusApi(
  id: string,
  status: MemeSignalStatus,
  pnlPct?: number
): Promise<boolean> {
  try {
    const res = await authFetch(`/api/admin/meme-signals/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, pnlPct }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function adminDeleteMemeSignalApi(id: string): Promise<boolean> {
  try {
    const res = await authFetch(`/api/admin/meme-signals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Prop Firms Referral Codes & URLs Config APIs
export async function fetchPropFirmConfigsApi(): Promise<
  Record<string, PropFirmConfigOverride> | null
> {
  try {
    const res = await fetch('/api/prop-firms/config');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      success?: boolean;
      overrides?: Record<string, PropFirmConfigOverride>;
    };
    return data.success && data.overrides ? data.overrides : null;
  } catch {
    return null;
  }
}

export async function adminUpdatePropFirmConfigsApi(
  firms: Array<{ firmId: string; referralCode: string; referralUrl: string }>
): Promise<{
  success: boolean;
  overrides?: Record<string, PropFirmConfigOverride>;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/admin/prop-firms', {
      method: 'PUT',
      body: JSON.stringify({ firms }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      overrides?: Record<string, PropFirmConfigOverride>;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error ?? 'تعذر حفظ روابط شركات التمويل.' };
    }
    return { success: true, overrides: data.overrides ?? {} };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

export async function adminResetPropFirmConfigsApi(): Promise<{
  success: boolean;
  overrides?: Record<string, PropFirmConfigOverride>;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/admin/prop-firms/reset', {
      method: 'POST',
    });
    const data = (await res.json()) as {
      success?: boolean;
      overrides?: Record<string, PropFirmConfigOverride>;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error ?? 'تعذر استعادة الإعدادات الافتراضية.' };
    }
    return { success: true, overrides: data.overrides ?? {} };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

// Subscription Plans Pricing & Catalog APIs
export async function fetchSubscriptionPlansApi(): Promise<ServerPlanCatalogItem[] | null> {
  try {
    const res = await fetch('/api/plans');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      success?: boolean;
      plans?: ServerPlanCatalogItem[];
    };
    return data.success && Array.isArray(data.plans) ? data.plans : null;
  } catch {
    return null;
  }
}

export async function adminUpdateSubscriptionPlansApi(
  plans: Array<{
    planId: Exclude<PlanId, 'free' | 'wallet_topup'>;
    priceUsd: number;
    name?: string;
    badge?: string;
    isActive?: boolean;
  }>
): Promise<{
  success: boolean;
  plans?: ServerPlanCatalogItem[];
  error?: string;
}> {
  try {
    const res = await authFetch('/api/admin/plans', {
      method: 'PUT',
      body: JSON.stringify({ plans }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      plans?: ServerPlanCatalogItem[];
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error ?? 'تعذر حفظ أسعار الباقات.' };
    }
    return { success: true, plans: data.plans ?? [] };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

export async function adminResetSubscriptionPlansApi(): Promise<{
  success: boolean;
  plans?: ServerPlanCatalogItem[];
  error?: string;
}> {
  try {
    const res = await authFetch('/api/admin/plans/reset', {
      method: 'POST',
    });
    const data = (await res.json()) as {
      success?: boolean;
      plans?: ServerPlanCatalogItem[];
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error ?? 'تعذر استعادة الأسعار الافتراضية.' };
    }
    return { success: true, plans: data.plans ?? [] };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم.' };
  }
}

// Server-Backed Withdrawals APIs (with atomic SQLite balance hold & refund on reject)
export interface ServerWithdrawalDto {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  telegramHandle: string;
  amountUsd: number;
  network: 'USDT_BEP20';
  walletAddress: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  processedAt?: number;
  reviewedBy?: string;
}

export async function fetchMyWithdrawalsServerApi(): Promise<ServerWithdrawalDto[] | null> {
  if (!getAuthToken()) return null;
  try {
    const res = await authFetch('/api/withdrawals/me');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      success?: boolean;
      withdrawals?: ServerWithdrawalDto[];
    };
    return data.success && Array.isArray(data.withdrawals) ? data.withdrawals : null;
  } catch {
    return null;
  }
}

export async function submitWithdrawalServerApi(payload: {
  amountUsd: number;
  walletAddress: string;
}): Promise<{
  success: boolean;
  balanceUsd?: number;
  withdrawal?: ServerWithdrawalDto;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/withdrawals', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      success?: boolean;
      balanceUsd?: number;
      withdrawal?: ServerWithdrawalDto;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error ?? 'تعذر إرسال طلب السحب.' };
    }
    return {
      success: true,
      balanceUsd: data.balanceUsd,
      withdrawal: data.withdrawal,
    };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم لإرسال طلب السحب.' };
  }
}

export async function adminFetchWithdrawalsServerApi(): Promise<ServerWithdrawalDto[] | null> {
  if (!getAuthToken()) return null;
  try {
    const res = await authFetch('/api/admin/withdrawals');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      success?: boolean;
      withdrawals?: ServerWithdrawalDto[];
    };
    return data.success && Array.isArray(data.withdrawals) ? data.withdrawals : null;
  } catch {
    return null;
  }
}

export async function adminReviewWithdrawalServerApi(
  withdrawalId: string,
  decision: 'approved' | 'rejected'
): Promise<{
  success: boolean;
  withdrawal?: ServerWithdrawalDto;
  error?: string;
}> {
  try {
    const res = await authFetch(`/api/admin/withdrawals/${encodeURIComponent(withdrawalId)}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      withdrawal?: ServerWithdrawalDto;
      error?: string;
    };
    if (!res.ok || !data.success) {
      return { success: false, error: data.error ?? 'تعذر مراجعة طلب السحب.' };
    }
    return { success: true, withdrawal: data.withdrawal };
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم أثناء مراجعة طلب السحب.' };
  }
}

