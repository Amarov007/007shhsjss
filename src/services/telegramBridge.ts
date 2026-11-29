import { authFetch } from './serverAuth';

export interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TelegramWebAppInstance {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: TelegramWebAppUser;
  };
  platform?: string;
  colorScheme?: 'light' | 'dark';
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged?: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebAppInstance;
    };
  }
}

export interface ReferralAttribution {
  code: string;
  source: 'web' | 'telegram';
  capturedAt: number;
}

const REFERRAL_ATTRIBUTION_KEY = 'alliance_pending_referral_v1';

function normalizeReferralCode(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/^ref[_-]/i, '').toUpperCase();
  if (!/^[A-Z0-9_-]{4,24}$/.test(cleaned)) return '';
  return cleaned;
}

export function getTelegramWebApp(): TelegramWebAppInstance | null {
  if (typeof window === 'undefined') return null;
  return window.Telegram?.WebApp ?? null;
}

export function isRunningInTelegramMiniApp(): boolean {
  const tg = getTelegramWebApp();
  if (!tg) return false;
  return Boolean(tg.initData && tg.initData.length > 0) || (Boolean(tg.platform) && tg.platform !== 'unknown');
}

export function getTelegramUserProfile(): TelegramWebAppUser | null {
  return getTelegramWebApp()?.initDataUnsafe?.user ?? null;
}

export function syncTelegramTheme(isDark: boolean): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  const bg = isDark ? '#09090B' : '#F8FAFC';
  const header = isDark ? '#09090B' : '#FFFFFF';
  try {
    tg.setHeaderColor?.(header);
    tg.setBackgroundColor?.(bg);
  } catch {
    // ignore outside Telegram client
  }
}

export function triggerTelegramHaptic(
  type: 'light' | 'medium' | 'success' | 'warning' = 'light'
): void {
  const tg = getTelegramWebApp();
  if (!tg?.HapticFeedback) return;
  try {
    if (type === 'success' || type === 'warning') {
      tg.HapticFeedback.notificationOccurred?.(type);
    } else {
      tg.HapticFeedback.impactOccurred?.(type);
    }
  } catch {
    // ignore outside Telegram
  }
}

export function initTelegramMiniApp(): {
  isMiniApp: boolean;
  attribution: ReferralAttribution | null;
} {
  const tg = getTelegramWebApp();
  const isMiniApp = isRunningInTelegramMiniApp();

  if (tg) {
    try {
      tg.ready?.();
      tg.expand?.();
    } catch {
      // ignore outside Telegram client
    }
  }

  const attribution = capturePendingReferralAttribution();
  return { isMiniApp, attribution };
}

export function capturePendingReferralAttribution(): ReferralAttribution | null {
  if (typeof window === 'undefined') return null;

  const tg = getTelegramWebApp();
  const tgStartParam = tg?.initDataUnsafe?.start_param;
  if (tgStartParam) {
    const code = normalizeReferralCode(tgStartParam);
    if (code) {
      const record: ReferralAttribution = {
        code,
        source: 'telegram',
        capturedAt: Date.now(),
      };
      try {
        localStorage.setItem(REFERRAL_ATTRIBUTION_KEY, JSON.stringify(record));
      } catch {
        // ignore storage quota
      }
      return record;
    }
  }

  try {
    const url = new URL(window.location.href);
    const startAppParam =
      url.searchParams.get('startapp') || url.searchParams.get('tgWebAppStartParam');
    const webRefParam = url.searchParams.get('ref');
    const startParam = url.searchParams.get('start');

    const candidate = startAppParam || startParam || webRefParam;
    if (candidate) {
      const code = normalizeReferralCode(candidate);
      if (code) {
        const record: ReferralAttribution = {
          code,
          source: startAppParam || startParam || isRunningInTelegramMiniApp() ? 'telegram' : 'web',
          capturedAt: Date.now(),
        };
        localStorage.setItem(REFERRAL_ATTRIBUTION_KEY, JSON.stringify(record));
        return record;
      }
    }
  } catch {
    // ignore URL parsing issues
  }

  return getPendingReferralAttribution();
}

export function getPendingReferralAttribution(): ReferralAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(REFERRAL_ATTRIBUTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReferralAttribution;
    if (!parsed?.code) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingReferralAttribution(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(REFERRAL_ATTRIBUTION_KEY);
  } catch {
    // ignore
  }
}

export function buildWebReferralLink(referralCode: string): string {
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://alliance-strategy.app';
  return `${origin}/?ref=${encodeURIComponent(referralCode)}`;
}

export function buildTelegramBotUrl(botUsername: string, startParam?: string): string {
  const cleanBot = botUsername.replace(/^@/, '').trim() || 'AllianceStrategyBot';
  return startParam
    ? `https://t.me/${cleanBot}?start=${encodeURIComponent(startParam)}`
    : `https://t.me/${cleanBot}`;
}

export function buildTelegramMiniAppReferralLink(
  botUsername: string,
  referralCode: string
): string {
  const cleanBot = botUsername.replace(/^@/, '').trim() || 'AllianceStrategyBot';
  return `https://t.me/${cleanBot}?startapp=ref_${encodeURIComponent(referralCode)}`;
}

export function buildTelegramShareUrl(targetLink: string, message: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(targetLink)}&text=${encodeURIComponent(
    message
  )}`;
}

export function triggerTelegramLink(url: string): boolean {
  const tg = getTelegramWebApp();
  if (tg?.openTelegramLink) {
    try {
      tg.openTelegramLink(url);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function getTelegramInitDataRaw(): string {
  return getTelegramWebApp()?.initData?.trim() ?? '';
}

export interface TelegramLinkDetails {
  userId: string;
  telegramUserId: string | null;
  telegramChatId: string | null;
  telegramUsername: string | null;
  alertsEnabled: boolean;
  signalPushEnabled: boolean;
  linkedVia: string;
  linkedAt: number;
  updatedAt: number;
}

export interface TelegramBotOutboxItem {
  id: string;
  messageType: 'signal' | 'broadcast' | 'system' | 'welcome';
  title: string;
  body: string;
  deliveryStatus: 'sent' | 'queued' | 'failed';
  telegramMessageId: number | null;
  errorDetail: string | null;
  createdAt: number;
}

export interface TelegramBotStatusResponse {
  success: boolean;
  botUsername: string;
  botApiConfigured: boolean;
  linked: boolean;
  link: TelegramLinkDetails | null;
  outbox: TelegramBotOutboxItem[];
  error?: string;
}

export interface TelegramLinkTokenResponse {
  success: boolean;
  token?: string;
  botUsername?: string;
  startCommand?: string;
  deepLinkUrl?: string;
  expiresAt?: number;
  error?: string;
}

export interface TelegramBotGlobalConfig {
  botUsername: string;
  botApiConfigured: boolean;
  linkedUsersCount: number;
}

export async function fetchTelegramBotConfig(): Promise<TelegramBotGlobalConfig | null> {
  try {
    const res = await fetch('/api/telegram/config');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      success?: boolean;
      botUsername?: string;
      botApiConfigured?: boolean;
      linkedUsersCount?: number;
    };
    if (!data.success) return null;
    return {
      botUsername: data.botUsername || 'AllianceStrategyBot',
      botApiConfigured: Boolean(data.botApiConfigured),
      linkedUsersCount: typeof data.linkedUsersCount === 'number' ? data.linkedUsersCount : 0,
    };
  } catch {
    return null;
  }
}

export async function fetchTelegramBotStatus(
  userId: string
): Promise<TelegramBotStatusResponse | null> {
  try {
    const res = await authFetch(`/api/telegram/status/${encodeURIComponent(userId)}`);
    if (!res.ok) return null;
    return (await res.json()) as TelegramBotStatusResponse;
  } catch {
    return null;
  }
}

export async function requestTelegramLinkToken(): Promise<TelegramLinkTokenResponse> {
  try {
    const res = await authFetch('/api/telegram/link-token', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return (await res.json()) as TelegramLinkTokenResponse;
  } catch {
    return { success: false, error: 'تعذر الاتصال بالخادم لتوليد رمز الربط.' };
  }
}

export async function syncTelegramSessionWithBackend(payload: {
  initData?: string;
  alertsEnabled?: boolean;
  signalPushEnabled?: boolean;
}): Promise<{ success: boolean; linked?: boolean; link?: TelegramLinkDetails | null; error?: string }> {
  try {
    const res = await authFetch('/api/telegram/sync-session', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      success: boolean;
      linked?: boolean;
      link?: TelegramLinkDetails | null;
      error?: string;
    };
  } catch {
    return { success: false, error: 'تعذر مزامنة بيانات البوت مع الخادم.' };
  }
}

export async function unlinkTelegramBotApi(): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await authFetch('/api/telegram/unlink', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return (await res.json()) as { success: boolean; error?: string };
  } catch {
    return { success: false, error: 'تعذر فصل ربط البوت حالياً.' };
  }
}

export async function pushSignalToTelegramBotApi(payload: {
  pair: string;
  displayName: string;
  direction: 'BUY' | 'SELL';
  timeframe: string;
  entryRange: string;
  tp1: string;
  tp2: string;
  tp3: string;
  stopLoss: string;
  riskReward: string;
}): Promise<{
  success: boolean;
  deliveryStatus?: 'sent' | 'queued' | 'failed';
  message?: string;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/telegram/push-signal', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      success: boolean;
      deliveryStatus?: 'sent' | 'queued' | 'failed';
      message?: string;
      error?: string;
    };
  } catch {
    return { success: false, error: 'تعذر إرسال التوصية إلى خادم البوت.' };
  }
}

export async function dispatchTelegramBroadcastApi(payload: {
  title: string;
  message: string;
  priority: string;
  targetAudience: string;
  userIds?: string[];
}): Promise<{
  success: boolean;
  totalLinked?: number;
  sentCount?: number;
  queuedCount?: number;
  failedCount?: number;
  botApiConfigured?: boolean;
  error?: string;
}> {
  try {
    const res = await authFetch('/api/telegram/broadcast', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return (await res.json()) as {
      success: boolean;
      totalLinked?: number;
      sentCount?: number;
      queuedCount?: number;
      failedCount?: number;
      botApiConfigured?: boolean;
      error?: string;
    };
  } catch {
    return { success: false, error: 'تعذر الاتصال بخادم البوت للبث.' };
  }
}
