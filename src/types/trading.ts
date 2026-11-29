export type AssetPair = string;

export type Timeframe = '5m' | '15m' | '1h' | '4h' | '1d';
export type TradingStyle = 'SCALP' | 'SWING';
export type SignalDirection = 'BUY' | 'SELL';
export type SignalType = 'سكالبينج' | 'يومي' | 'سوينغ';
export type SignalStatus = 'ACTIVE' | 'TP1_HIT' | 'TP2_HIT' | 'TP3_HIT' | 'SL_HIT';
export type SignalTier = 'FREE' | 'VIP';
export type TradeReadiness = 'READY_ENTRY' | 'PENDING_ORDER' | 'EXPIRED';
export type TradeStrength = 'STRONG' | 'WEAK';

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface MarketTicker {
  pair: AssetPair;
  baseAsset: string;
  displayName: string;
  symbolLabel: string;
  tradingViewSymbol: string;
  isGold: boolean;
  exchanges: ('Binance' | 'BingX' | 'Forex CFD')[];
  price: number;
  prevPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number | null;
  decimals: number;
  lastUpdated: number;
  dataSource?: string;
  isStale?: boolean;
  staleReason?: string;
  bid?: number;
  ask?: number;
}

export interface TechnicalSnapshot {
  pair: AssetPair;
  timeframe: Timeframe;
  price: number;
  ema20: number;
  ema50: number;
  ema200: number;
  rsi14: number;
  stochRsiK: number;
  adx14: number;
  chopIndex?: number;
  obvBias?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  fvgDetected?: string;
  vwap: number;
  volumeRatio: number;
  supertrendBias: 'BULLISH' | 'BEARISH';
  supertrendLevel: number;
  fibZone: string;
  macdLine: number;
  macdSignal: number;
  macdHistogram: number;
  bbUpper: number;
  bbMiddle: number;
  bbLower: number;
  atr14: number;
  supportLevel: number;
  resistanceLevel: number;
  trendBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  liquidityNote: string;
  volatilityLabel: 'منخفضة' | 'متوسطة' | 'مرتفعة';
}

export interface TradingSignal {
  id: string;
  pair: AssetPair;
  displayName: string;
  symbolLabel: string;
  isGold: boolean;
  tier: SignalTier;
  tradingStyle: TradingStyle;
  direction: SignalDirection;
  signalType: SignalType;
  timeframe: Timeframe;
  entryMin: number;
  entryMax: number;
  entryMid: number;
  tp1: number;
  tp2: number;
  tp3: number;
  stopLoss: number;
  riskReward: string;
  riskRewardNumeric: number;
  confluenceScore: number;
  confluenceFactors?: string[];
  htfBias?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  adx?: number;
  chopIndex?: number;
  obvBias?: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  fvgDetected?: string;
  volumeRatio?: number;
  vwap?: number;
  stochRsiK?: number;
  supertrendBias?: 'BULLISH' | 'BEARISH';
  supertrendLevel?: number;
  fibZone?: string;
  rationale: string;
  indicators: {
    rsi: number;
    ema20: number;
    ema50: number;
    ema200: number;
    emaTrend: string;
    macdLine: number;
    macdSignal: number;
    macdHistogram: number;
    macdState: string;
    bbUpper: number;
    bbLower: number;
    atr: number;
    supportLevel: number;
    resistanceLevel: number;
  };
  status: SignalStatus;
  hasEntered?: boolean;
  enteredAt?: number;
  slAfterTp1?: boolean;
  highestTpReached?: 'TP1' | 'TP2';
  createdAt: number;
  closedAt?: number;
  resultPipsOrPct?: number;
  isCustomAdmin?: boolean;
  isPinned?: boolean;
}

export interface FearGreedHistoricalPoint {
  value: number;
  arabicLabel: string;
}

export interface FearGreedData {
  value: number;
  classification: string;
  arabicLabel: string;
  timestamp: number;
  yesterday?: FearGreedHistoricalPoint;
  lastWeek?: FearGreedHistoricalPoint;
  lastMonth?: FearGreedHistoricalPoint;
  history: {
    value: number;
    date: string;
    fullDate: string;
    arabicLabel: string;
  }[];
}

export type UserRole = 'free' | 'pro' | 'vip' | 'admin';
export type PlanId =
  | 'free'
  | 'pro_monthly'
  | 'pro_quarterly'
  | 'vip_monthly'
  | 'vip_quarterly'
  | 'vip_annual'
  | 'wallet_topup';
export type SubscriptionStatus = 'active' | 'pending_verification' | 'none' | 'rejected';

export interface PlanFeature {
  label: string;
  value: string;
}

export interface PlanConfig {
  id: PlanId;
  name: string;
  targetAudience: string;
  priceMonthly: number;
  priceQuarterly: number;
  priceAnnual?: number;
  cadenceLabel: string;
  badge?: string;
  roleGranted: UserRole;
  features: PlanFeature[];
  highlighted?: boolean;
  isActive: boolean;
  affiliateCommissionPct: number;
}

export interface ServerPlanCatalogItem {
  planId: Exclude<PlanId, 'free' | 'wallet_topup'>;
  name: string;
  priceUsd: number;
  durationDays: number;
  roleGranted: 'pro' | 'vip';
  badge: string | null;
  isActive: boolean;
  updatedAt: number | null;
}

export interface ReferralRewardTiers {
  tier1MaxCount: number;
  tier1RewardUsd: number;
  tier2MaxCount: number;
  tier2RewardUsd: number;
  tier3RewardUsd: number;
}

export interface PlatformConfig {
  wallets: {
    USDT_BEP20: string;
  };
  defaultCommissionPct: number;
  referralRewards: ReferralRewardTiers;
  minWithdrawalUsd: number;
  telegramBotUsername: string;
  telegramVipChannelUrl: string;
  supportUrl: string;
  bingxReferralUrl: string;
  vipPointsPerDay: number;
}

export type PaymentMethod = 'USDT_BEP20' | 'WALLET_BALANCE';

export interface PaymentRecord {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  telegramHandle: string;
  planId: PlanId;
  planName: string;
  purpose?: 'subscription' | 'wallet_topup';
  originalAmountUsd?: number;
  discountCode?: string;
  discountUsd?: number;
  amountUsd: number;
  method: PaymentMethod;
  txId: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  referralCodeUsed?: string;
  sourceChannel?: 'web' | 'telegram';
  createdAt: number;
  reviewedAt?: number;
}

export interface ReferralCommissionRecord {
  id: string;
  referrerUserId: string;
  referredUserId: string;
  referredUserName: string;
  planName: string;
  paymentId: string;
  subscriptionAmountUsd: number;
  commissionPct: number;
  referralCountAtCredit?: number;
  rewardType?: 'fixed_per_referral';
  commissionUsd: number;
  source: 'web' | 'telegram';
  createdAt: number;
}

export interface WithdrawalRequest {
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

export interface RewardTask {
  id: string;
  title: string;
  description: string;
  pointsReward: number;
  requiresApproval: boolean;
  completionCondition?: string;
  actionUrl?: string;
  isActive: boolean;
  createdAt: number;
}

export interface TaskSubmission {
  id: string;
  taskId: string;
  taskTitle: string;
  userId: string;
  userName: string;
  userEmail: string;
  proofNote?: string;
  pointsReward: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
  reviewedAt?: number;
}

export interface PointsLedgerEntry {
  id: string;
  userId: string;
  userName: string;
  type: 'task_reward' | 'admin_adjust' | 'vip_redeem';
  pointsDelta: number;
  description: string;
  vipDaysGranted?: number;
  createdAt: number;
}

export interface DiscountCode {
  id: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  expiresAt: number | null;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
  createdAt: number;
}

export interface PasswordResetToken {
  id: string;
  email: string;
  tokenHash: string;
  expiresAt: number;
  used: boolean;
  createdAt: number;
}

export interface UserAccount {
  id: string;
  uid: string;
  name: string;
  email: string;
  password?: string;
  hasPassword?: boolean;
  telegramHandle: string;
  telegramUserId?: string;
  avatarUrl?: string;
  authProvider?: 'email' | 'telegram';
  role: UserRole;
  planId: PlanId;
  subscriptionStatus: SubscriptionStatus;
  subscriptionExpiresAt: number | null;
  freeTrialExpiresAt?: number | null;
  freeTrialRenewedCount?: number;
  freeRenewalRequestedAt?: number | null;
  referralCode: string;
  referredByCode?: string;
  referredByUserId?: string;
  referralSource?: 'web' | 'telegram';
  referralVerified?: boolean;
  deviceId?: string;
  walletBalanceUsd: number;
  pointsBalance: number;
  totalEarnedCommissionUsd: number;
  totalWithdrawnUsd: number;
  isSuspended?: boolean;
  isServerVerified?: boolean;
  hasVipAccess?: boolean;
  hasProAccess?: boolean;
  isAdmin?: boolean;
  createdAt: number;
}

export interface DepositIntentRecord {
  id: string;
  baseAmountUsd: number;
  exactAmountUsd: number;
  status: string;
  expiresAt: number;
  createdAt?: number;
  depositAddress: string;
  minConfirmations?: number;
}

export type MemeRiskBadge = 'Low' | 'Medium' | 'High' | 'Extreme';
export type MemeSignalStatus =
  | 'ACTIVE'
  | 'TP1_HIT'
  | 'TP2_HIT'
  | 'TP3_HIT'
  | 'SL_HIT'
  | 'EXPIRED'
  | 'CANCELLED';

export interface MemeRiskFactor {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  detail: string;
}

export interface MemeTokenItem {
  tokenAddress: string;
  pairAddress: string;
  chainId: 'solana';
  symbol: string;
  name: string;
  logoUrl: string | null;
  dexId: string;
  priceUsd: number;
  change5m: number;
  change1h: number;
  change6h: number;
  change24h: number;
  volume24hUsd: number;
  volume1hUsd: number;
  liquidityUsd: number;
  marketCapUsd: number;
  fdvUsd: number;
  ageHours: number;
  buys24h: number;
  sells24h: number;
  buySellRatio: number;
  sparkline: number[];
  riskScore: number;
  riskBadge: MemeRiskBadge;
  riskFactors: MemeRiskFactor[];
  isEarlyLaunch: boolean;
  dexUrl: string;
  boostAmount: number;
}

export interface MemeSignalItem {
  id: string;
  tokenAddress: string;
  pairAddress: string;
  symbol: string;
  name: string;
  logoUrl: string | null;
  priceUsd: number;
  entryMin: number | null;
  entryMax: number | null;
  tp1: number | null;
  tp2: number | null;
  tp3: number | null;
  stopLoss: number | null;
  riskReward: string;
  suggestedSizePct: number | null;
  riskScore: number;
  riskBadge: MemeRiskBadge;
  status: MemeSignalStatus;
  rationale: string;
  isEarlyLaunch: boolean;
  source: 'auto' | 'admin';
  createdAt: number;
  expiresAt: number;
  closedAt: number | null;
  pnlPct: number | null;
  lockedForFree?: boolean;
}

export interface MemeTrackRecordStats {
  totalSignals: number;
  activeCount: number;
  winsCount: number;
  lossesCount: number;
  slLossesCount?: number;
  expiredCount?: number;
  decidedCount: number;
  winRatePct: number | null;
  avgPnlPct: number | null;
}

export interface MemeWatchlistItem {
  id: string;
  tokenAddress: string;
  pairAddress: string;
  symbol: string;
  name: string;
  targetPriceUsd: number | null;
  alertDirection: 'above' | 'below';
  triggeredAt: number | null;
  createdAt: number;
}

export interface PlatformLiveStats {
  registeredUsers: number;
  activeVipSubscribers: number;
  linkedTelegramUsers: number;
  verifiedDepositsCount: number;
}

export interface PropFirmConfigOverride {
  firmId: 'fundingpips' | 'finotive' | 'propw' | 'wemastertrade';
  referralCode: string;
  referralUrl: string;
  updatedAt: number;
}

export type PrimarySection =
  | 'home'
  | 'free_zone'
  | 'square'
  | 'memes'
  | 'prop_firms'
  | 'paid_zone'
  | 'profile'
  | 'admin';
export type FreeSubTab =
  | 'signals'
  | 'scalp'
  | 'swing'
  | 'markets'
  | 'news'
  | 'charts'
  | 'pulse'
  | 'performance';

export type BroadcastPriority = 'urgent' | 'signal' | 'normal' | 'vip';
export type BroadcastAudience = 'all' | 'vip_only' | 'free_only' | 'telegram_users';

export interface BroadcastNotification {
  id: string;
  title: string;
  message: string;
  priority: BroadcastPriority;
  targetAudience: BroadcastAudience;
  includeTelegramBot: boolean;
  includeInApp: boolean;
  targetedAppCount: number;
  targetedBotCount: number;
  createdAt: number;
  createdBy: string;
}

export type NewsImpactLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type NewsSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';

export interface MarketNewsItem {
  id: string;
  title: string;
  arabicTitle: string;
  arabicSummary: string;
  source: string;
  url: string;
  publishedAt: number;
  impact: NewsImpactLevel;
  sentiment: NewsSentiment;
  categoryLabel: string;
  relatedPairs: AssetPair[];
}
