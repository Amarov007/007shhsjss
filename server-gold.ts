import type { Express, Request, Response } from 'express';

interface RateLimitCheck {
  allowed: boolean;
  retryAfterSec: number;
}

export interface GoldCfdQuote {
  pair: 'XAUUSD';
  baseAsset: 'XAU';
  displayName: string;
  symbolLabel: string;
  tradingViewSymbol: string;
  isGold: true;
  exchanges: ['Forex CFD'];
  price: number;
  prevPrice: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number | null;
  decimals: 2;
  lastUpdated: number;
  provider: string;
  dataSource: string;
  isStale: boolean;
  staleReason?: string;
  bid?: number;
  ask?: number;
}

export interface GoldCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface GoldCandlesPayload {
  candles: GoldCandle[];
  dataSource: string;
  isFutures: boolean;
  lastUpdated: number;
  isStale: boolean;
  staleReason?: string;
}

const QUOTE_CACHE_TTL_MS = 2500;
const CANDLES_CACHE_TTL_MS = 15_000;

let cachedQuote: { data: GoldCfdQuote; expiresAt: number } | null = null;
let inflightQuote: Promise<GoldCfdQuote> | null = null;
const candleCache = new Map<
  string,
  {
    data: GoldCandle[];
    dataSource: string;
    isFutures: boolean;
    lastUpdated: number;
    expiresAt: number;
  }
>();

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function fetchSwissquoteXau(): Promise<{
  mid: number;
  bid: number;
  ask: number;
} | null> {
  try {
    const res = await fetch(
      'https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD',
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      spreadProfilePrices?: Array<{
        spreadProfile?: string;
        bid?: number;
        ask?: number;
      }>;
    }>;
    if (!Array.isArray(rows)) return null;
    for (const row of rows) {
      const profiles = Array.isArray(row?.spreadProfilePrices) ? row.spreadProfilePrices : [];
      const preferred =
        profiles.find((p) => p.spreadProfile === 'elite') ??
        profiles.find((p) => p.spreadProfile === 'prime') ??
        profiles.find((p) => p.spreadProfile === 'premium') ??
        profiles[0];
      if (
        preferred &&
        typeof preferred.bid === 'number' &&
        typeof preferred.ask === 'number' &&
        preferred.bid > 500 &&
        preferred.ask > 500
      ) {
        const mid = (preferred.bid + preferred.ask) / 2;
        return {
          mid: round2(mid),
          bid: round2(preferred.bid),
          ask: round2(preferred.ask),
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchTradingViewOandaXau(): Promise<{
  price: number;
  open: number;
  high: number;
  low: number;
  changePct: number;
  volume: number | null;
} | null> {
  try {
    const res = await fetch('https://scanner.tradingview.com/cfd/scan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
      body: JSON.stringify({
        symbols: {
          tickers: ['OANDA:XAUUSD', 'FOREXCOM:XAUUSD', 'TVC:GOLD'],
          query: { types: [] },
        },
        columns: ['name', 'close', 'open', 'high', 'low', 'change', 'volume'],
      }),
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      data?: Array<{ s?: string; d?: Array<number | string | null> }>;
    };
    const rows = Array.isArray(payload?.data) ? payload.data : [];
    const preferred =
      rows.find((r) => r.s === 'OANDA:XAUUSD') ??
      rows.find((r) => r.s === 'FOREXCOM:XAUUSD') ??
      rows[0];
    const d = preferred?.d;
    if (!Array.isArray(d)) return null;
    const close = Number(d[1]);
    if (!Number.isFinite(close) || close <= 500) return null;
    const open = Number(d[2]);
    const high = Number(d[3]);
    const low = Number(d[4]);
    const change = Number(d[5]);
    const volume = Number(d[6]);

    return {
      price: round2(close),
      open: Number.isFinite(open) && open > 500 ? round2(open) : round2(close),
      high: Number.isFinite(high) && high > 500 ? round2(high) : round2(close),
      low: Number.isFinite(low) && low > 500 ? round2(low) : round2(close),
      changePct: Number.isFinite(change) ? round2(change) : 0,
      volume: Number.isFinite(volume) && volume > 0 ? volume : null,
    };
  } catch {
    return null;
  }
}

async function fetchGoldApiSpotFallback(): Promise<number | null> {
  try {
    const res = await fetch('https://api.gold-api.com/price/XAU', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { price?: number };
    if (typeof data?.price === 'number' && data.price > 500) {
      return round2(data.price);
    }
    return null;
  } catch {
    return null;
  }
}

export async function getLiveGoldCfdQuote(): Promise<GoldCfdQuote> {
  const now = Date.now();
  if (cachedQuote && cachedQuote.expiresAt > now) {
    return cachedQuote.data;
  }
  if (inflightQuote) {
    return inflightQuote;
  }

  inflightQuote = (async () => {
    try {
      const [sq, tv] = await Promise.all([
        fetchSwissquoteXau(),
        fetchTradingViewOandaXau(),
      ]);

      let price = sq?.mid ?? tv?.price ?? null;
      if (price === null) {
        price = await fetchGoldApiSpotFallback();
      }
      if (price === null) {
        if (cachedQuote) {
          return {
            ...cachedQuote.data,
            isStale: true,
            staleReason: 'تعذر تحديث سعر الذهب المباشر — يتم عرض آخر سعر مخزن.',
          };
        }
        throw new Error('تعذر جلب سعر الذهب CFD الفوري من مزودي الفوركس حالياً.');
      }

      const openRef = tv?.open ?? price;
      const high24h = tv ? Math.max(tv.high, price) : price;
      const low24h = tv ? Math.min(tv.low, price) : price;
      const change24h =
        tv && openRef > 0
          ? round2(((price - openRef) / openRef) * 100)
          : tv?.changePct ?? 0;
      const updatedNow = Date.now();
      const dataSource = sq
        ? 'Swissquote BBO + TradingView OANDA:XAUUSD'
        : tv
        ? 'TradingView OANDA:XAUUSD CFD'
        : 'Gold-API Spot XAU Feed';

      const quote: GoldCfdQuote = {
        pair: 'XAUUSD',
        baseAsset: 'XAU',
        displayName: 'الذهب الفوري (CFD)',
        symbolLabel: 'XAU/USD',
        tradingViewSymbol: 'OANDA:XAUUSD',
        isGold: true,
        exchanges: ['Forex CFD'],
        price,
        prevPrice: cachedQuote?.data.price ?? price,
        change24h,
        high24h: round2(high24h),
        low24h: round2(low24h),
        volume24h: tv?.volume && tv.volume > 0 ? tv.volume : null,
        decimals: 2,
        lastUpdated: updatedNow,
        provider: sq
          ? 'Swissquote / OANDA Forex CFD'
          : tv
          ? 'OANDA Forex CFD'
          : 'Spot Gold Feed',
        dataSource,
        isStale: false,
        ...(sq ? { bid: sq.bid, ask: sq.ask } : {}),
      };

      cachedQuote = {
        data: quote,
        expiresAt: updatedNow + QUOTE_CACHE_TTL_MS,
      };
      return quote;
    } finally {
      inflightQuote = null;
    }
  })();

  return inflightQuote;
}

export function aggregateBars4h(hourly: GoldCandle[]): GoldCandle[] {
  const out: GoldCandle[] = [];
  for (let i = 0; i < hourly.length; i += 4) {
    const chunk = hourly.slice(i, i + 4);
    if (chunk.length === 0) continue;
    const open = chunk[0].open;
    const close = chunk[chunk.length - 1].close;
    let high = chunk[0].high;
    let low = chunk[0].low;
    let volumeSum = 0;
    let hasPositiveVolume = false;
    for (const c of chunk) {
      if (c.high > high) high = c.high;
      if (c.low < low) low = c.low;
      if (typeof c.volume === 'number' && Number.isFinite(c.volume) && c.volume > 0) {
        volumeSum += c.volume;
        hasPositiveVolume = true;
      }
    }
    out.push({
      time: chunk[0].time,
      open: round2(open),
      high: round2(high),
      low: round2(low),
      close: round2(close),
      volume: hasPositiveVolume ? round2(volumeSum) : null,
    });
  }
  return out;
}

export async function getLiveGoldCfdCandles(
  tf: string,
  limit = 150
): Promise<GoldCandlesPayload> {
  const cleanTf = ['5m', '15m', '1h', '4h', '1d'].includes(tf) ? tf : '1h';
  const cacheKey = `${cleanTf}_${limit}`;
  const now = Date.now();
  const hit = candleCache.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return {
      candles: hit.data,
      dataSource: hit.dataSource,
      isFutures: hit.isFutures,
      lastUpdated: hit.lastUpdated,
      isStale: false,
    };
  }

  let yahooInterval = '60m';
  let yahooRange = '1mo';
  if (cleanTf === '5m') {
    yahooInterval = '5m';
    yahooRange = '5d';
  } else if (cleanTf === '15m') {
    yahooInterval = '15m';
    yahooRange = '5d';
  } else if (cleanTf === '1h' || cleanTf === '4h') {
    yahooInterval = '60m';
    yahooRange = '1mo';
  } else if (cleanTf === '1d') {
    yahooInterval = '1d';
    yahooRange = '1y';
  }

  try {
    const [spotQuote, chartRes] = await Promise.all([
      getLiveGoldCfdQuote(),
      fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/GC%3DF?interval=${yahooInterval}&range=${yahooRange}`,
        {
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(6500),
        }
      ),
    ]);

    if (!chartRes.ok) {
      throw new Error(`Yahoo GC=F HTTP ${chartRes.status}`);
    }

    const chartJson = (await chartRes.json()) as {
      chart?: {
        result?: Array<{
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
      };
    };

    const result = chartJson?.chart?.result?.[0];
    const timestamps = result?.timestamp ?? [];
    const q = result?.indicators?.quote?.[0];
    if (!q || timestamps.length === 0) {
      throw new Error('Empty Gold CFD historical bars');
    }

    const rawBars: GoldCandle[] = [];
    for (let i = 0; i < timestamps.length; i += 1) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      const v = q.volume?.[i] ?? null;
      if (
        typeof o !== 'number' ||
        typeof h !== 'number' ||
        typeof l !== 'number' ||
        typeof c !== 'number' ||
        !Number.isFinite(o) ||
        !Number.isFinite(h) ||
        !Number.isFinite(l) ||
        !Number.isFinite(c) ||
        c <= 500
      ) {
        continue;
      }
      rawBars.push({
        time: timestamps[i] * 1000,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null,
      });
    }

    const normalizedBars = cleanTf === '4h' ? aggregateBars4h(rawBars) : rawBars;
    if (normalizedBars.length < 25) {
      throw new Error('Insufficient Gold CFD candle history');
    }

    // Rebase futures bars (GC=F) to spot CFD quote basis — explicitly flagged as futures via isFutures
    const latestFuturesClose = normalizedBars[normalizedBars.length - 1].close;
    const rawBasis = spotQuote.price - latestFuturesClose;
    const safeBasis =
      Math.abs(rawBasis) <= spotQuote.price * 0.08 ? rawBasis : 0;

    const rebased = normalizedBars.slice(-Math.max(50, Math.min(limit, 300))).map((bar) => ({
      time: bar.time,
      open: round2(bar.open + safeBasis),
      high: round2(bar.high + safeBasis),
      low: round2(bar.low + safeBasis),
      close: round2(bar.close + safeBasis),
      volume: bar.volume !== null ? round2(bar.volume) : null,
    }));

    const fetchedAt = Date.now();
    const dataSource = 'Yahoo Finance GC=F Futures (rebased to XAU/USD spot)';
    const isFutures = true;

    candleCache.set(cacheKey, {
      data: rebased,
      dataSource,
      isFutures,
      lastUpdated: fetchedAt,
      expiresAt: fetchedAt + CANDLES_CACHE_TTL_MS,
    });

    return {
      candles: rebased,
      dataSource,
      isFutures,
      lastUpdated: fetchedAt,
      isStale: spotQuote.isStale,
      ...(spotQuote.staleReason ? { staleReason: spotQuote.staleReason } : {}),
    };
  } catch (err) {
    if (hit && hit.data.length > 0) {
      return {
        candles: hit.data,
        dataSource: hit.dataSource,
        isFutures: hit.isFutures,
        lastUpdated: hit.lastUpdated,
        isStale: true,
        staleReason: 'تعذر تحديث شموع الذهب المباشرة — يتم عرض آخر بيانات مخزنة.',
      };
    }
    throw err;
  }
}

export function registerGoldCfdRoutes(
  app: Express,
  deps: {
    checkRateLimit: (key: string, maxRequests: number, windowMs: number) => RateLimitCheck;
  }
): void {
  app.get('/api/market/gold-cfd', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const limit = deps.checkRateLimit(`gold_cfd_${ip}`, 90, 60_000);
    if (!limit.allowed) {
      res.status(429).json({ success: false, error: 'Rate limit exceeded' });
      return;
    }
    try {
      const ticker = await getLiveGoldCfdQuote();
      res.json({
        success: true,
        dataSource: ticker.dataSource,
        lastUpdated: ticker.lastUpdated,
        isStale: ticker.isStale,
        staleReason: ticker.staleReason,
        ticker,
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load XAU/USD CFD price',
      });
    }
  });

  app.get('/api/market/gold-cfd/candles', async (req: Request, res: Response) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const limitCheck = deps.checkRateLimit(`gold_cfd_candles_${ip}`, 60, 60_000);
    if (!limitCheck.allowed) {
      res.status(429).json({ success: false, error: 'Rate limit exceeded' });
      return;
    }
    const tf = typeof req.query.tf === 'string' ? req.query.tf : '1h';
    const limit = Number(req.query.limit) || 150;
    try {
      const payload = await getLiveGoldCfdCandles(tf, limit);
      res.json({
        success: true,
        pair: 'XAUUSD',
        timeframe: tf,
        dataSource: payload.dataSource,
        isFutures: payload.isFutures,
        lastUpdated: payload.lastUpdated,
        isStale: payload.isStale,
        staleReason: payload.staleReason,
        candles: payload.candles,
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'Failed to load XAU/USD CFD candles',
      });
    }
  });
}
