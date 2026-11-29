import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import type { AuthenticatedRequest, AuthService } from './server-auth.ts';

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

export interface MemeSignalRow {
  id: string;
  token_address: string;
  pair_address: string;
  symbol: string;
  name: string;
  logo_url: string | null;
  price_usd: number;
  entry_min: number;
  entry_max: number;
  tp1: number;
  tp2: number;
  tp3: number;
  stop_loss: number;
  risk_reward: string;
  suggested_size_pct: number;
  risk_score: number;
  risk_badge: MemeRiskBadge;
  status: MemeSignalStatus;
  rationale: string;
  is_early_launch: number;
  source: 'auto' | 'admin';
  created_at: number;
  expires_at: number;
  closed_at: number | null;
  pnl_pct: number | null;
}

interface DexScreenerPair {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  txns?: {
    m5?: { buys?: number; sells?: number };
    h1?: { buys?: number; sells?: number };
    h24?: { buys?: number; sells?: number };
  };
  volume?: { m5?: number; h1?: number; h6?: number; h24?: number };
  priceChange?: { m5?: number; h1?: number; h6?: number; h24?: number };
  liquidity?: { usd?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  info?: {
    imageUrl?: string;
    websites?: Array<{ url?: string }>;
    socials?: Array<{ type?: string; url?: string }>;
  };
  boosts?: { active?: number };
}

interface MemeBoardCache {
  tokens: MemeTokenItem[];
  fetchedAt: number;
  source: 'dexscreener' | 'stale-cache';
}

const MEME_CACHE_TTL_MS = 45_000;
const FREE_DELAY_MS = 15 * 60 * 1000;
const SIGNAL_LIFETIME_MS = 12 * 60 * 60 * 1000;
const AUTO_SIGNAL_COOLDOWN_MS = 45 * 60 * 1000;

function roundMemePrice(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (val >= 1) return Number(val.toFixed(4));
  if (val >= 0.01) return Number(val.toFixed(5));
  if (val >= 0.0001) return Number(val.toFixed(7));
  return Number(val.toPrecision(4));
}

function buildSparklinePoints(pair: DexScreenerPair, currentPrice: number): number[] {
  const c24 = Number(pair.priceChange?.h24 ?? 0);
  const c6 = Number(pair.priceChange?.h6 ?? 0);
  const c1 = Number(pair.priceChange?.h1 ?? 0);
  const c5m = Number(pair.priceChange?.m5 ?? 0);

  const p24 = currentPrice / Math.max(0.1, 1 + c24 / 100);
  const p6 = currentPrice / Math.max(0.1, 1 + c6 / 100);
  const p1 = currentPrice / Math.max(0.1, 1 + c1 / 100);
  const p5m = currentPrice / Math.max(0.1, 1 + c5m / 100);

  const raw = [
    p24,
    p24 * 0.65 + p6 * 0.35,
    p24 * 0.3 + p6 * 0.7,
    p6,
    p6 * 0.55 + p1 * 0.45,
    p1,
    p1 * 0.5 + p5m * 0.5,
    p5m,
    currentPrice,
  ];
  return raw.map((v) => roundMemePrice(v));
}

function computeTransparentRiskScore(pair: DexScreenerPair): {
  riskScore: number;
  riskBadge: MemeRiskBadge;
  riskFactors: MemeRiskFactor[];
  ageHours: number;
  buys24h: number;
  sells24h: number;
  buySellRatio: number;
  liquidityUsd: number;
  marketCapUsd: number;
  volume24hUsd: number;
} {
  const liquidityUsd = Math.max(0, Number(pair.liquidity?.usd ?? 0));
  const marketCapUsd = Math.max(0, Number(pair.marketCap ?? pair.fdv ?? 0));
  const volume24hUsd = Math.max(0, Number(pair.volume?.h24 ?? 0));
  const now = Date.now();
  const createdAt = Number(pair.pairCreatedAt ?? 0);
  const ageHours = createdAt > 0 ? Math.max(0.1, (now - createdAt) / (60 * 60 * 1000)) : 240;

  const buys24h = Math.max(0, Number(pair.txns?.h24?.buys ?? 0));
  const sells24h = Math.max(0, Number(pair.txns?.h24?.sells ?? 0));
  const totalTx = buys24h + sells24h;
  const buySellRatio = sells24h > 0 ? Number((buys24h / sells24h).toFixed(2)) : buys24h > 0 ? 3 : 1;

  // 1. Liquidity depth (max 25)
  let liqScore = 3;
  let liqDetail = 'سيولة عميقة نسبياً تقلل خطر الانزلاق السعري.';
  if (liquidityUsd < 15_000) {
    liqScore = 25;
    liqDetail = 'سيولة منخفضة جداً (< $15K) — خطر انزلاق حاد أو صعوبة الخروج.';
  } else if (liquidityUsd < 50_000) {
    liqScore = 17;
    liqDetail = 'سيولة متواضعة ($15K–$50K) تتطلب حجم مركز صغير.';
  } else if (liquidityUsd < 150_000) {
    liqScore = 9;
    liqDetail = 'سيولة متوسطة مقبولة للمضاربة السريعة.';
  }

  // 2. Liquidity / Market-Cap ratio (max 20)
  const liqMcapRatio = marketCapUsd > 0 ? liquidityUsd / marketCapUsd : 0;
  let ratioScore = 3;
  let ratioDetail = `نسبة السيولة للقيمة السوقية ${(liqMcapRatio * 100).toFixed(1)}% متوازنة.`;
  if (marketCapUsd === 0 || liqMcapRatio < 0.03) {
    ratioScore = 19;
    ratioDetail = 'السيولة أقل من 3% من القيمة السوقية — تضخم سعري محتمل.';
  } else if (liqMcapRatio < 0.08) {
    ratioScore = 11;
    ratioDetail = 'نسبة السيولة إلى القيمة السوقية محدودة (< 8%).';
  } else if (liqMcapRatio > 1.5) {
    ratioScore = 12;
    ratioDetail = 'نسبة سيولة مرتفعة بشكل غير معتاد لزوج ناشئ.';
  }

  // 3. Token Age (max 20)
  let ageScore = 2;
  let ageDetail = `عمر المجمع يتجاوز ${Math.round(ageHours / 24)} يوم.`;
  if (ageHours < 6) {
    ageScore = 20;
    ageDetail = 'عملة حديثة الإطلاق جداً (< 6 ساعات) — أعلى درجات التقلب.';
  } else if (ageHours < 24) {
    ageScore = 14;
    ageDetail = 'إطلاق حديث (< 24 ساعة) مع حساسية عالية للسيولة.';
  } else if (ageHours < 168) {
    ageScore = 7;
    ageDetail = 'أقل من أسبوع في التداول المفتوح.';
  }

  // 4. Buy/Sell imbalance (max 15)
  const sellShare = totalTx > 0 ? sells24h / totalTx : 0.5;
  let imbalanceScore = 3;
  let imbalanceDetail = 'توازن مقبول بين أوامر الشراء والبيع.';
  if (totalTx < 30) {
    imbalanceScore = 14;
    imbalanceDetail = 'عدد صفقات منخفض (< 30 صفقة/24س).';
  } else if (sellShare > 0.62) {
    imbalanceScore = 14;
    imbalanceDetail = 'ضغط بيعي مرتفع مقارنة بحجم الشراء.';
  } else if (buySellRatio > 3.2) {
    imbalanceScore = 10;
    imbalanceDetail = 'تكدس شرائي أحادي الاتجاه قد يسبق جني أرباح حاد.';
  }

  // 5. Volume Spikes (max 10)
  const volToLiq = liquidityUsd > 0 ? volume24hUsd / liquidityUsd : 0;
  let volScore = 3;
  let volDetail = 'معدل دوران الحجم إلى السيولة طبيعي.';
  if (volToLiq > 25) {
    volScore = 10;
    volDetail = 'طفرة تداول عنيفة (حجم 24س يتجاوز 25× السيولة) — تذبذب حاد.';
  } else if (volToLiq < 0.25) {
    volScore = 8;
    volDetail = 'نشاط حجم ضعيف مقارنة بالسيولة المتاحة.';
  }

  // 6. Available contract/metadata flags (max 10)
  const hasSocials =
    Array.isArray(pair.info?.socials) && pair.info!.socials!.length > 0;
  const hasWebsite =
    Array.isArray(pair.info?.websites) && pair.info!.websites!.length > 0;
  const hasLogo = Boolean(pair.info?.imageUrl);
  let flagScore = 2;
  let flagDetail = 'بيانات التعريف والروابط الرسمية متوفرة في DexScreener.';
  if (!hasSocials && !hasWebsite) {
    flagScore = 9;
    flagDetail = 'تفتقر لروابط مجتمع أو موقع موثق في فهرس الزوج.';
  } else if (!hasLogo || !hasSocials) {
    flagScore = 5;
    flagDetail = 'بيانات المشروع التعريفية جزئية.';
  }

  const totalScore = Math.max(
    0,
    Math.min(100, liqScore + ratioScore + ageScore + imbalanceScore + volScore + flagScore)
  );

  const riskBadge: MemeRiskBadge =
    totalScore < 28
      ? 'Low'
      : totalScore < 52
      ? 'Medium'
      : totalScore < 75
      ? 'High'
      : 'Extreme';

  return {
    riskScore: totalScore,
    riskBadge,
    riskFactors: [
      { key: 'liquidity', label: 'عمق السيولة', score: liqScore, maxScore: 25, detail: liqDetail },
      { key: 'liqMcap', label: 'السيولة / القيمة السوقية', score: ratioScore, maxScore: 20, detail: ratioDetail },
      { key: 'age', label: 'عمر العملة', score: ageScore, maxScore: 20, detail: ageDetail },
      { key: 'imbalance', label: 'توازن الشراء/البيع', score: imbalanceScore, maxScore: 15, detail: imbalanceDetail },
      { key: 'volume', label: 'طفرات الحجم', score: volScore, maxScore: 10, detail: volDetail },
      { key: 'metadata', label: 'بيانات التعريف والروابط (Metadata فقط)', score: flagScore, maxScore: 10, detail: flagDetail },
    ],
    ageHours: Number(ageHours.toFixed(1)),
    buys24h,
    sells24h,
    buySellRatio,
    liquidityUsd,
    marketCapUsd,
    volume24hUsd,
  };
}

export function registerMemeRoutes(
  app: Express,
  db: DatabaseSync,
  authService: AuthService,
  deps: {
    checkRateLimit: (key: string, max: number, windowMs: number) => { allowed: boolean; retryAfterSec: number };
    dispatchBotMessage: (params: {
      userId: string | null;
      chatId: string | null;
      messageType: 'signal' | 'broadcast' | 'system' | 'welcome';
      title: string;
      body: string;
    }) => Promise<unknown>;
  }
): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meme_signals (
      id TEXT PRIMARY KEY,
      token_address TEXT NOT NULL,
      pair_address TEXT NOT NULL,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL,
      logo_url TEXT,
      price_usd REAL NOT NULL,
      entry_min REAL NOT NULL,
      entry_max REAL NOT NULL,
      tp1 REAL NOT NULL,
      tp2 REAL NOT NULL,
      tp3 REAL NOT NULL,
      stop_loss REAL NOT NULL,
      risk_reward TEXT NOT NULL,
      suggested_size_pct REAL NOT NULL,
      risk_score INTEGER NOT NULL,
      risk_badge TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'TP1_HIT', 'TP2_HIT', 'TP3_HIT', 'SL_HIT', 'EXPIRED', 'CANCELLED')),
      rationale TEXT NOT NULL,
      is_early_launch INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'admin')),
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      closed_at INTEGER,
      pnl_pct REAL
    );

    CREATE INDEX IF NOT EXISTS idx_meme_signals_created ON meme_signals(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_meme_signals_status ON meme_signals(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS meme_watchlist (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_address TEXT NOT NULL,
      pair_address TEXT NOT NULL,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL,
      target_price_usd REAL,
      alert_direction TEXT NOT NULL DEFAULT 'above' CHECK (alert_direction IN ('above', 'below')),
      triggered_at INTEGER,
      created_at INTEGER NOT NULL,
      UNIQUE(user_id, token_address)
    );

    CREATE INDEX IF NOT EXISTS idx_meme_watchlist_user ON meme_watchlist(user_id, created_at DESC);
  `);

  const stmtListSignals = db.prepare(`
    SELECT * FROM meme_signals ORDER BY created_at DESC LIMIT 80
  `);
  const stmtFindRecentTokenSignal = db.prepare(`
    SELECT id FROM meme_signals WHERE token_address = ? AND created_at > ? LIMIT 1
  `);
  const stmtCountActiveAutoSignals = db.prepare(`
    SELECT COUNT(*) AS cnt FROM meme_signals WHERE status = 'ACTIVE' AND source = 'auto'
  `);
  const stmtInsertSignal = db.prepare(`
    INSERT INTO meme_signals (
      id, token_address, pair_address, symbol, name, logo_url, price_usd,
      entry_min, entry_max, tp1, tp2, tp3, stop_loss, risk_reward,
      suggested_size_pct, risk_score, risk_badge, status, rationale,
      is_early_launch, source, created_at, expires_at, closed_at, pnl_pct
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)
  `);
  const stmtUpdateSignalOutcome = db.prepare(`
    UPDATE meme_signals
    SET status = ?, closed_at = ?, pnl_pct = ?, price_usd = ?
    WHERE id = ?
  `);
  const stmtDeleteSignal = db.prepare(`DELETE FROM meme_signals WHERE id = ?`);
  const stmtGetWatchlistByUser = db.prepare(`
    SELECT * FROM meme_watchlist WHERE user_id = ? ORDER BY created_at DESC LIMIT 40
  `);
  const stmtGetPendingAlerts = db.prepare(`
    SELECT w.*, tl.telegram_chat_id, tl.alerts_enabled
    FROM meme_watchlist w
    LEFT JOIN telegram_links tl ON tl.user_id = w.user_id
    WHERE w.target_price_usd IS NOT NULL AND w.triggered_at IS NULL
  `);
  const stmtMarkWatchlistTriggered = db.prepare(`
    UPDATE meme_watchlist SET triggered_at = ? WHERE id = ?
  `);
  const stmtUpsertWatchlist = db.prepare(`
    INSERT INTO meme_watchlist (
      id, user_id, token_address, pair_address, symbol, name, target_price_usd, alert_direction, triggered_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    ON CONFLICT(user_id, token_address) DO UPDATE SET
      pair_address = excluded.pair_address,
      symbol = excluded.symbol,
      name = excluded.name,
      target_price_usd = excluded.target_price_usd,
      alert_direction = excluded.alert_direction,
      triggered_at = NULL
  `);
  const stmtDeleteWatchlist = db.prepare(`
    DELETE FROM meme_watchlist WHERE id = ? AND user_id = ?
  `);

  let boardCache: MemeBoardCache | null = null;
  let inflightFetch: Promise<MemeBoardCache> | null = null;

  async function evaluateLiveMemeSignalsAndAlerts(tokens: MemeTokenItem[]): Promise<void> {
    if (tokens.length === 0) return;
    const priceMap = new Map<string, MemeTokenItem>();
    for (const t of tokens) {
      priceMap.set(t.tokenAddress, t);
    }

    const now = Date.now();
    const activeRows = stmtListSignals.all() as unknown as MemeSignalRow[];

    for (const sig of activeRows) {
      if (sig.status !== 'ACTIVE') continue;
      const live = priceMap.get(sig.token_address);
      if (sig.expires_at < now && !live) {
        stmtUpdateSignalOutcome.run('EXPIRED', now, 0, sig.price_usd, sig.id);
        continue;
      }
      if (!live) continue;

      const cur = live.priceUsd;
      const midEntry = (sig.entry_min + sig.entry_max) / 2;
      const pnlPct = midEntry > 0 ? Number((((cur - midEntry) / midEntry) * 100).toFixed(2)) : 0;

      if (cur <= sig.stop_loss) {
        stmtUpdateSignalOutcome.run('SL_HIT', now, pnlPct, cur, sig.id);
      } else if (cur >= sig.tp3) {
        stmtUpdateSignalOutcome.run('TP3_HIT', now, pnlPct, cur, sig.id);
      } else if (cur >= sig.tp2) {
        stmtUpdateSignalOutcome.run('TP2_HIT', now, pnlPct, cur, sig.id);
      } else if (cur >= sig.tp1) {
        stmtUpdateSignalOutcome.run('TP1_HIT', now, pnlPct, cur, sig.id);
      } else if (sig.expires_at < now) {
        stmtUpdateSignalOutcome.run('EXPIRED', now, pnlPct, cur, sig.id);
      }
    }

    // Rule-based auto signal generation (conservative filters: liquidity >= $30K, buys >= sells, momentum > 0)
    const activeAutoCountRow = stmtCountActiveAutoSignals.get() as { cnt?: number } | undefined;
    const currentAutoCount = activeAutoCountRow?.cnt ?? 0;

    if (currentAutoCount < 6) {
      const candidates = tokens
        .filter(
          (t) =>
            t.liquidityUsd >= 30_000 &&
            t.volume24hUsd >= 80_000 &&
            t.riskScore <= 74 &&
            t.change1h >= 2.5 &&
            t.change5m > -4 &&
            t.buySellRatio >= 1.05 &&
            t.priceUsd > 0
        )
        .slice(0, 6 - currentAutoCount);

      for (const token of candidates) {
        const recent = stmtFindRecentTokenSignal.get(
          token.tokenAddress,
          now - AUTO_SIGNAL_COOLDOWN_MS
        );
        if (recent) continue;

        const price = token.priceUsd;
        const entryMin = roundMemePrice(price * 0.975);
        const entryMax = roundMemePrice(price * 1.01);
        const stopLoss = roundMemePrice(price * 0.89);
        const tp1 = roundMemePrice(price * 1.12);
        const tp2 = roundMemePrice(price * 1.25);
        const tp3 = roundMemePrice(price * 1.45);
        const entryMid = (entryMin + entryMax) / 2;
        const riskSpan = Math.max(1e-12, entryMid - stopLoss);
        const rewardSpan = Math.max(0, tp2 - entryMid);
        const computedRr = `1:${Number((rewardSpan / riskSpan).toFixed(2))}`;
        const suggestedSizePct = token.riskScore >= 55 ? 1.0 : token.riskScore >= 35 ? 1.5 : 2.0;

        const rationale = [
          `زخم سيولة سولانا (${token.change1h >= 0 ? '+' : ''}${token.change1h.toFixed(1)}% خلال ساعة)`,
          `مع نسبة شراء/بيع ${token.buySellRatio}x وسيولة $${Math.round(token.liquidityUsd).toLocaleString('en-US')}.`,
          `درجة المخاطر: ${token.riskScore}/100 (${token.riskBadge}).`,
        ].join(' ');

        stmtInsertSignal.run(
          `msig_${crypto.randomUUID().slice(0, 12)}`,
          token.tokenAddress,
          token.pairAddress,
          token.symbol,
          token.name,
          token.logoUrl,
          price,
          entryMin,
          entryMax,
          tp1,
          tp2,
          tp3,
          stopLoss,
          computedRr,
          suggestedSizePct,
          token.riskScore,
          token.riskBadge,
          'ACTIVE',
          rationale,
          token.isEarlyLaunch ? 1 : 0,
          'auto',
          now,
          now + SIGNAL_LIFETIME_MS
        );
      }
    }

    // Evaluate Watchlist Price Alerts for VIP subscribers
    const pendingAlerts = stmtGetPendingAlerts.all() as Array<{
      id: string;
      user_id: string;
      token_address: string;
      symbol: string;
      name: string;
      target_price_usd: number;
      alert_direction: 'above' | 'below';
      telegram_chat_id: string | null;
      alerts_enabled: number | null;
    }>;

    for (const alert of pendingAlerts) {
      const live = priceMap.get(alert.token_address);
      if (!live) continue;
      const hit =
        (alert.alert_direction === 'above' && live.priceUsd >= alert.target_price_usd) ||
        (alert.alert_direction === 'below' && live.priceUsd <= alert.target_price_usd);
      if (!hit) continue;

      stmtMarkWatchlistTriggered.run(now, alert.id);
      if (alert.telegram_chat_id && alert.alerts_enabled !== 0) {
        const dirText = alert.alert_direction === 'above' ? 'تجاوز السعر صعوداً' : 'هبط السعر دون';
        void deps.dispatchBotMessage({
          userId: alert.user_id,
          chatId: alert.telegram_chat_id,
          messageType: 'signal',
          title: `تنبيه مراقبة VIP — ${alert.symbol}`,
          body: [
            `Alliance-strategy VIP Watchlist Alert`,
            `${alert.name} (${alert.symbol}) ${dirText} المستوى المحدد $${alert.target_price_usd}`,
            `السعر الحالي: $${live.priceUsd}`,
          ].join('\n'),
        });
      }
    }
  }

  async function fetchSolanaMemeBoard(): Promise<MemeBoardCache> {
    const now = Date.now();
    if (boardCache && now - boardCache.fetchedAt < MEME_CACHE_TTL_MS) {
      return boardCache;
    }
    if (inflightFetch) {
      return inflightFetch;
    }

    inflightFetch = (async () => {
      try {
        const tokenAddressSet = new Set<string>();

        const [latestRes, topRes] = await Promise.allSettled([
          fetch('https://api.dexscreener.com/token-boosts/latest/v1', {
            signal: AbortSignal.timeout(6000),
          }),
          fetch('https://api.dexscreener.com/token-boosts/top/v1', {
            signal: AbortSignal.timeout(6000),
          }),
        ]);

        const boostScores = new Map<string, number>();

        const consumeBoostList = async (settled: PromiseSettledResult<globalThis.Response>) => {
          if (settled.status !== 'fulfilled' || !settled.value.ok) return;
          const json = (await settled.value.json()) as Array<{
            chainId?: string;
            tokenAddress?: string;
            totalAmount?: number;
          }>;
          if (!Array.isArray(json)) return;
          for (const item of json) {
            if (item?.chainId === 'solana' && typeof item.tokenAddress === 'string') {
              tokenAddressSet.add(item.tokenAddress);
              boostScores.set(
                item.tokenAddress,
                Math.max(boostScores.get(item.tokenAddress) ?? 0, Number(item.totalAmount ?? 0))
              );
            }
          }
        };

        await Promise.all([consumeBoostList(latestRes), consumeBoostList(topRes)]);

        let pairs: DexScreenerPair[] = [];
        const addresses = Array.from(tokenAddressSet).slice(0, 30);

        if (addresses.length > 0) {
          const pairsRes = await fetch(
            `https://api.dexscreener.com/tokens/v1/solana/${addresses.join(',')}`,
            { signal: AbortSignal.timeout(7000) }
          );
          if (pairsRes.ok) {
            const pairsJson = (await pairsRes.json()) as DexScreenerPair[];
            if (Array.isArray(pairsJson)) {
              pairs = pairsJson;
            }
          }
        }

        if (pairs.length < 10) {
          const searchRes = await fetch(
            'https://api.dexscreener.com/latest/dex/search?q=solana%20pump',
            { signal: AbortSignal.timeout(7000) }
          );
          if (searchRes.ok) {
            const searchJson = (await searchRes.json()) as { pairs?: DexScreenerPair[] };
            if (Array.isArray(searchJson?.pairs)) {
              pairs = pairs.concat(
                searchJson.pairs.filter((p) => p.chainId === 'solana')
              );
            }
          }
        }

        // Deduplicate by baseToken.address selecting highest liquidity pool on Solana
        const bestPairByToken = new Map<string, DexScreenerPair>();
        for (const p of pairs) {
          if (p.chainId !== 'solana' || !p.baseToken?.address || !p.pairAddress) continue;
          const price = Number(p.priceUsd ?? 0);
          if (!Number.isFinite(price) || price <= 0) continue;

          const addr = p.baseToken.address;
          const prev = bestPairByToken.get(addr);
          const prevLiq = Number(prev?.liquidity?.usd ?? 0);
          const curLiq = Number(p.liquidity?.usd ?? 0);
          if (!prev || curLiq > prevLiq) {
            bestPairByToken.set(addr, p);
          }
        }

        const normalized: MemeTokenItem[] = Array.from(bestPairByToken.values())
          .map((p) => {
            const priceUsd = Number(p.priceUsd ?? 0);
            const tokenAddress = p.baseToken!.address!;
            const risk = computeTransparentRiskScore(p);

            return {
              tokenAddress,
              pairAddress: p.pairAddress!,
              chainId: 'solana' as const,
              symbol: (p.baseToken?.symbol || 'MEME').slice(0, 20),
              name: (p.baseToken?.name || p.baseToken?.symbol || 'Solana Token').slice(0, 60),
              logoUrl: p.info?.imageUrl || null,
              dexId: p.dexId || 'raydium',
              priceUsd,
              change5m: Number(p.priceChange?.m5 ?? 0),
              change1h: Number(p.priceChange?.h1 ?? 0),
              change6h: Number(p.priceChange?.h6 ?? 0),
              change24h: Number(p.priceChange?.h24 ?? 0),
              volume24hUsd: risk.volume24hUsd,
              volume1hUsd: Math.max(0, Number(p.volume?.h1 ?? 0)),
              liquidityUsd: risk.liquidityUsd,
              marketCapUsd: risk.marketCapUsd,
              fdvUsd: Math.max(0, Number(p.fdv ?? 0)),
              ageHours: risk.ageHours,
              buys24h: risk.buys24h,
              sells24h: risk.sells24h,
              buySellRatio: risk.buySellRatio,
              sparkline: buildSparklinePoints(p, priceUsd),
              riskScore: risk.riskScore,
              riskBadge: risk.riskBadge,
              riskFactors: risk.riskFactors,
              isEarlyLaunch: risk.ageHours <= 24,
              dexUrl: p.url || `https://dexscreener.com/solana/${p.pairAddress}`,
              boostAmount: boostScores.get(tokenAddress) ?? Number(p.boosts?.active ?? 0),
            };
          })
          .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
          .slice(0, 36);

        if (normalized.length > 0) {
          boardCache = {
            tokens: normalized,
            fetchedAt: Date.now(),
            source: 'dexscreener',
          };
          await evaluateLiveMemeSignalsAndAlerts(normalized);
          return boardCache;
        }

        if (boardCache) {
          return { ...boardCache, source: 'stale-cache' };
        }
        return { tokens: [], fetchedAt: Date.now(), source: 'dexscreener' };
      } catch {
        if (boardCache) {
          return { ...boardCache, source: 'stale-cache' };
        }
        throw new Error('تعذر جلب بيانات عملات الميم من DexScreener حالياً.');
      } finally {
        inflightFetch = null;
      }
    })();

    return inflightFetch;
  }

  // Public Cached Proxy: Trending Solana Meme Coins
  app.get('/api/memes/trending', async (req: Request, res: Response) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const limit = deps.checkRateLimit(`memes_board_${clientIp}`, 30, 60_000);
    if (!limit.allowed) {
      res.status(429).json({
        success: false,
        error: `تم تجاوز حد الطلبات. يرجى الانتظار ${limit.retryAfterSec} ثانية.`,
      });
      return;
    }

    try {
      const data = await fetchSolanaMemeBoard();
      res.json({
        success: true,
        tokens: data.tokens,
        fetchedAt: data.fetchedAt,
        source: data.source,
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        tokens: [],
        error: err instanceof Error ? err.message : 'تعذر الاتصال بمزود DexScreener حالياً.',
      });
    }
  });

  // Server-enforced Free vs VIP Meme Signals
  app.get(
    '/api/memes/signals',
    authService.optionalAuthenticate,
    async (req: Request, res: Response) => {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const limit = deps.checkRateLimit(`memes_sig_${clientIp}`, 40, 60_000);
      if (!limit.allowed) {
        res.status(429).json({
          success: false,
          error: `يرجى الانتظار ${limit.retryAfterSec} ثانية.`,
        });
        return;
      }

      // Ensure fresh board / signal evaluation at least occasionally
      try {
        await fetchSolanaMemeBoard();
      } catch {
        // Non-fatal: still serve DB signals if DexScreener temporarily fails
      }

      const authUser = (req as AuthenticatedRequest).authUser;
      const isVipUser = Boolean(authUser && (authUser.hasVipAccess || authUser.isAdmin));
      const now = Date.now();
      const rows = stmtListSignals.all() as unknown as MemeSignalRow[];

      const visibleRows = isVipUser
        ? rows
        : rows.filter((r) => r.is_early_launch === 0 && r.status !== 'CANCELLED');

      const signals = visibleRows.map((row) => {
        const isDelayedReady = row.created_at <= now - FREE_DELAY_MS;
        const canSeeFullLevels = isVipUser;

        if (!canSeeFullLevels) {
          return {
            id: row.id,
            tokenAddress: row.token_address,
            pairAddress: row.pair_address,
            symbol: row.symbol,
            name: row.name,
            logoUrl: row.logo_url,
            priceUsd: row.price_usd,
            entryMin: null,
            entryMax: null,
            tp1: null,
            tp2: null,
            tp3: null,
            stopLoss: null,
            riskReward: row.risk_reward,
            suggestedSizePct: null,
            riskScore: row.risk_score,
            riskBadge: row.risk_badge,
            status: row.status,
            rationale: isDelayedReady
              ? row.rationale
              : 'محتوى VIP فوري — يتاح الملخص العام بعد 15 دقيقة من الصدور.',
            isEarlyLaunch: row.is_early_launch === 1,
            source: row.source,
            createdAt: row.created_at,
            expiresAt: row.expires_at,
            closedAt: row.closed_at,
            pnlPct: row.pnl_pct,
            lockedForFree: true,
          };
        }

        return {
          id: row.id,
          tokenAddress: row.token_address,
          pairAddress: row.pair_address,
          symbol: row.symbol,
          name: row.name,
          logoUrl: row.logo_url,
          priceUsd: row.price_usd,
          entryMin: row.entry_min,
          entryMax: row.entry_max,
          tp1: row.tp1,
          tp2: row.tp2,
          tp3: row.tp3,
          stopLoss: row.stop_loss,
          riskReward: row.risk_reward,
          suggestedSizePct: row.suggested_size_pct,
          riskScore: row.risk_score,
          riskBadge: row.risk_badge,
          status: row.status,
          rationale: row.rationale,
          isEarlyLaunch: row.is_early_launch === 1,
          source: row.source,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          closedAt: row.closed_at,
          pnlPct: row.pnl_pct,
          lockedForFree: false,
        };
      });

      res.json({
        success: true,
        tier: isVipUser ? 'VIP' : 'FREE',
        signals,
      });
    }
  );

  // Real DB-derived Meme Track Record Stats (EXPIRED counted as losses + broken out separately)
  app.get('/api/memes/stats', (_req: Request, res: Response) => {
    const rows = stmtListSignals.all() as unknown as MemeSignalRow[];
    const nonCancelled = rows.filter((r) => r.status !== 'CANCELLED');
    const activeCount = nonCancelled.filter((r) => r.status === 'ACTIVE').length;
    const wins = nonCancelled.filter(
      (r) => r.status === 'TP1_HIT' || r.status === 'TP2_HIT' || r.status === 'TP3_HIT'
    ).length;
    const slLosses = nonCancelled.filter((r) => r.status === 'SL_HIT').length;
    const expiredLosses = nonCancelled.filter((r) => r.status === 'EXPIRED').length;
    const losses = slLosses + expiredLosses;
    const decided = wins + losses;
    const winRatePct = decided > 0 ? Number(((wins / decided) * 100).toFixed(1)) : null;

    const pnlValues = nonCancelled
      .map((r) => r.pnl_pct)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const avgPnlPct =
      pnlValues.length > 0
        ? Number((pnlValues.reduce((a, b) => a + b, 0) / pnlValues.length).toFixed(2))
        : null;

    res.json({
      success: true,
      stats: {
        totalSignals: nonCancelled.length,
        activeCount,
        winsCount: wins,
        lossesCount: losses,
        slLossesCount: slLosses,
        expiredCount: expiredLosses,
        decidedCount: decided,
        winRatePct,
        avgPnlPct,
      },
    });
  });

  // VIP Watchlist & Telegram Price Alerts
  app.get(
    '/api/memes/watchlist',
    authService.authenticate,
    authService.requireVipOrAdmin,
    (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const rows = stmtGetWatchlistByUser.all(authUser.id) as Array<{
        id: string;
        token_address: string;
        pair_address: string;
        symbol: string;
        name: string;
        target_price_usd: number | null;
        alert_direction: 'above' | 'below';
        triggered_at: number | null;
        created_at: number;
      }>;
      res.json({
        success: true,
        items: rows.map((r) => ({
          id: r.id,
          tokenAddress: r.token_address,
          pairAddress: r.pair_address,
          symbol: r.symbol,
          name: r.name,
          targetPriceUsd: r.target_price_usd,
          alertDirection: r.alert_direction,
          triggeredAt: r.triggered_at,
          createdAt: r.created_at,
        })),
      });
    }
  );

  app.post(
    '/api/memes/watchlist',
    authService.authenticate,
    authService.requireVipOrAdmin,
    (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const body = (req.body ?? {}) as {
        tokenAddress?: unknown;
        pairAddress?: unknown;
        symbol?: unknown;
        name?: unknown;
        targetPriceUsd?: unknown;
        alertDirection?: unknown;
      };

      const tokenAddress = typeof body.tokenAddress === 'string' ? body.tokenAddress.trim().slice(0, 64) : '';
      const pairAddress = typeof body.pairAddress === 'string' ? body.pairAddress.trim().slice(0, 64) : '';
      const symbol = typeof body.symbol === 'string' ? body.symbol.trim().slice(0, 20) : '';
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';

      if (!tokenAddress || !pairAddress || !symbol) {
        res.status(400).json({ success: false, error: 'بيانات العملة غير مكتملة.' });
        return;
      }

      const rawTarget = Number(body.targetPriceUsd);
      const targetPriceUsd = Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : null;
      const alertDirection = body.alertDirection === 'below' ? 'below' : 'above';
      const now = Date.now();

      stmtUpsertWatchlist.run(
        `mwl_${crypto.randomUUID().slice(0, 12)}`,
        authUser.id,
        tokenAddress,
        pairAddress,
        symbol,
        name || symbol,
        targetPriceUsd,
        alertDirection,
        now
      );

      res.json({ success: true });
    }
  );

  app.delete(
    '/api/memes/watchlist/:id',
    authService.authenticate,
    authService.requireVipOrAdmin,
    (req: Request, res: Response) => {
      const authUser = (req as AuthenticatedRequest).authUser!;
      const id = String(req.params.id ?? '').trim();
      stmtDeleteWatchlist.run(id, authUser.id);
      res.json({ success: true });
    }
  );

  // Admin Meme Signals Manager
  app.get(
    '/api/admin/meme-signals',
    authService.authenticate,
    authService.requireAdmin,
    (_req: Request, res: Response) => {
      const rows = stmtListSignals.all() as unknown as MemeSignalRow[];
      res.json({
        success: true,
        signals: rows.map((row) => ({
          id: row.id,
          tokenAddress: row.token_address,
          pairAddress: row.pair_address,
          symbol: row.symbol,
          name: row.name,
          logoUrl: row.logo_url,
          priceUsd: row.price_usd,
          entryMin: row.entry_min,
          entryMax: row.entry_max,
          tp1: row.tp1,
          tp2: row.tp2,
          tp3: row.tp3,
          stopLoss: row.stop_loss,
          riskReward: row.risk_reward,
          suggestedSizePct: row.suggested_size_pct,
          riskScore: row.risk_score,
          riskBadge: row.risk_badge,
          status: row.status,
          rationale: row.rationale,
          isEarlyLaunch: row.is_early_launch === 1,
          source: row.source,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          closedAt: row.closed_at,
          pnlPct: row.pnl_pct,
        })),
      });
    }
  );

  app.post(
    '/api/admin/meme-signals',
    authService.authenticate,
    authService.requireAdmin,
    (req: Request, res: Response) => {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const symbol = String(body.symbol ?? '').trim().toUpperCase().slice(0, 20);
      const name = String(body.name ?? symbol).trim().slice(0, 60);
      const tokenAddress = String(body.tokenAddress ?? symbol).trim().slice(0, 64);
      const pairAddress = String(body.pairAddress ?? tokenAddress).trim().slice(0, 64);
      const priceUsd = Number(body.priceUsd);
      const entryMin = Number(body.entryMin);
      const entryMax = Number(body.entryMax);
      const tp1 = Number(body.tp1);
      const tp2 = Number(body.tp2);
      const tp3 = Number(body.tp3);
      const stopLoss = Number(body.stopLoss);
      const suggestedSizePct = Math.min(2, Math.max(0.25, Number(body.suggestedSizePct) || 1));
      const riskScore = Math.min(100, Math.max(0, Math.round(Number(body.riskScore) || 55)));
      const riskBadge: MemeRiskBadge =
        riskScore < 28 ? 'Low' : riskScore < 52 ? 'Medium' : riskScore < 75 ? 'High' : 'Extreme';
      const rationale = String(body.rationale ?? '').trim().slice(0, 320);

      if (
        !symbol ||
        !Number.isFinite(priceUsd) ||
        priceUsd <= 0 ||
        !Number.isFinite(entryMin) ||
        !Number.isFinite(tp1) ||
        !Number.isFinite(stopLoss) ||
        rationale.length < 5
      ) {
        res.status(400).json({ success: false, error: 'بيانات توصية عملة الميم غير مكتملة.' });
        return;
      }

      const risk = Math.max(1e-12, entryMin - stopLoss);
      const reward = Math.max(0, tp2 - entryMin);
      const rrNum = Math.max(1.1, Number((reward / risk).toFixed(1)));
      const now = Date.now();
      const id = `msig_${crypto.randomUUID().slice(0, 12)}`;

      stmtInsertSignal.run(
        id,
        tokenAddress,
        pairAddress,
        symbol,
        name,
        typeof body.logoUrl === 'string' ? body.logoUrl.slice(0, 300) : null,
        priceUsd,
        entryMin,
        Number.isFinite(entryMax) && entryMax > 0 ? entryMax : entryMin * 1.02,
        tp1,
        Number.isFinite(tp2) && tp2 > 0 ? tp2 : tp1 * 1.15,
        Number.isFinite(tp3) && tp3 > 0 ? tp3 : tp1 * 1.3,
        stopLoss,
        `1:${rrNum}`,
        suggestedSizePct,
        riskScore,
        riskBadge,
        'ACTIVE',
        rationale,
        body.isEarlyLaunch ? 1 : 0,
        'admin',
        now,
        now + SIGNAL_LIFETIME_MS
      );

      res.status(201).json({ success: true, id });
    }
  );

  app.patch(
    '/api/admin/meme-signals/:id',
    authService.authenticate,
    authService.requireAdmin,
    (req: Request, res: Response) => {
      const id = String(req.params.id ?? '').trim();
      const body = (req.body ?? {}) as { status?: unknown; pnlPct?: unknown; priceUsd?: unknown };
      const allowed: MemeSignalStatus[] = [
        'ACTIVE',
        'TP1_HIT',
        'TP2_HIT',
        'TP3_HIT',
        'SL_HIT',
        'EXPIRED',
        'CANCELLED',
      ];
      if (!allowed.includes(body.status as MemeSignalStatus)) {
        res.status(400).json({ success: false, error: 'حالة التوصية غير صالحة.' });
        return;
      }
      const status = body.status as MemeSignalStatus;
      const now = Date.now();
      const pnlPct =
        typeof body.pnlPct === 'number' && Number.isFinite(body.pnlPct) ? body.pnlPct : null;
      const priceUsd =
        typeof body.priceUsd === 'number' && Number.isFinite(body.priceUsd) ? body.priceUsd : 0;

      stmtUpdateSignalOutcome.run(status, status === 'ACTIVE' ? null : now, pnlPct, priceUsd, id);
      res.json({ success: true });
    }
  );

  app.delete(
    '/api/admin/meme-signals/:id',
    authService.authenticate,
    authService.requireAdmin,
    (req: Request, res: Response) => {
      const id = String(req.params.id ?? '').trim();
      stmtDeleteSignal.run(id);
      res.json({ success: true });
    }
  );
}
