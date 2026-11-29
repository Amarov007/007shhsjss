import {
  AssetPair,
  Candle,
  FearGreedData,
  MarketTicker,
  Timeframe,
} from '../types/trading';
import { getAssetMeta, roundToDecimals } from './quantEngine';

export const CORE_SIGNAL_PAIRS: AssetPair[] = [
  'XAUUSD',
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'SUIUSDT',
  'LINKUSDT',
  'AVAXUSDT',
  'TONUSDT',
  'ADAUSDT',
  'NEARUSDT',
  'TAOUSDT',
  'INJUSDT',
  'AAVEUSDT',
  'RENDERUSDT',
  'ONDOUSDT',
  'LTCUSDT',
  'APTUSDT',
  'ARBUSDT',
  'FETUSDT',
  'HBARUSDT',
  'BCHUSDT',
  'DOGEUSDT',
];

const STABLE_OR_LEVERAGED_EXCLUDES = new Set([
  'USDCUSDT',
  'FDUSDUSDT',
  'TUSDUSDT',
  'BUSDUSDT',
  'USDPUSDT',
  'DAIUSDT',
  'AEURUSDT',
  'EURUSDT',
  'EURIUSDT',
  'USDEUSDT',
  'XUSDUSDT',
  'USD1USDT',
]);

const BINGX_SUPPORTED_SET = new Set<string>([
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'SUIUSDT',
  'LINKUSDT',
  'AVAXUSDT',
  'TONUSDT',
  'ADAUSDT',
  'NEARUSDT',
  'TAOUSDT',
  'INJUSDT',
  'AAVEUSDT',
  'RENDERUSDT',
  'ONDOUSDT',
  'LTCUSDT',
  'APTUSDT',
  'ARBUSDT',
  'FETUSDT',
  'HBARUSDT',
  'BCHUSDT',
  'DOGEUSDT',
  'DOTUSDT',
  'TRXUSDT',
  'PEPEUSDT',
  'SHIBUSDT',
  'WIFUSDT',
  'TIAUSDT',
  'SEIUSDT',
  'JUPUSDT',
  'UNIUSDT',
  'OPUSDT',
  'ATOMUSDT',
  'FILUSDT',
  'ICPUSDT',
  'ETCUSDT',
]);

const TICKERS_CACHE_KEY = 'alliance_market_tickers_cache_v2';
const TICKERS_CACHE_MAX_AGE_MS = 10 * 60_000;

export function loadCachedTickers(): Record<AssetPair, MarketTicker> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TICKERS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as {
      savedAt: number;
      data: Record<AssetPair, MarketTicker>;
    };
    if (!parsed?.data || Date.now() - parsed.savedAt > TICKERS_CACHE_MAX_AGE_MS) {
      return {};
    }
    return parsed.data;
  } catch {
    return {};
  }
}

export function saveCachedTickers(data: Record<AssetPair, MarketTicker>): void {
  if (typeof window === 'undefined') return;
  try {
    const topEntries = Object.values(data)
      .sort((a, b) => {
        if (a.pair === 'XAUUSD') return -1;
        if (b.pair === 'XAUUSD') return 1;
        return (b.volume24h ?? -1) - (a.volume24h ?? -1);
      })
      .slice(0, 120);
    const trimmed: Record<AssetPair, MarketTicker> = {};
    topEntries.forEach((item) => {
      trimmed[item.pair] = item;
    });
    localStorage.setItem(
      TICKERS_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), data: trimmed })
    );
  } catch {
    // ignore storage quota errors
  }
}

interface BinanceTickerRow {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  quoteVolume: string;
}

function mapBinanceRowsToTickers(list: BinanceTickerRow[]): Record<AssetPair, MarketTicker> {
  const result: Record<AssetPair, MarketTicker> = {};
  const now = Date.now();

  for (const item of list) {
    if (!item.symbol || !item.symbol.endsWith('USDT')) continue;
    if (STABLE_OR_LEVERAGED_EXCLUDES.has(item.symbol)) continue;
    if (
      item.symbol.includes('UPUSDT') ||
      item.symbol.includes('DOWNUSDT') ||
      item.symbol.includes('BULLUSDT') ||
      item.symbol.includes('BEARUSDT')
    ) {
      continue;
    }

    const rawPrice = parseFloat(item.lastPrice);
    const quoteVol = parseFloat(item.quoteVolume);
    if (!rawPrice || rawPrice <= 0 || !Number.isFinite(quoteVol) || quoteVol <= 0) continue;

    const meta = getAssetMeta(item.symbol, rawPrice);
    const price = roundToDecimals(rawPrice, meta.decimals);
    const exchanges: ('Binance' | 'BingX' | 'Forex CFD')[] = ['Binance'];
    if (BINGX_SUPPORTED_SET.has(item.symbol) || quoteVol >= 3_000_000) {
      exchanges.push('BingX');
    }

    result[item.symbol] = {
      pair: item.symbol,
      baseAsset: meta.baseAsset,
      displayName: meta.displayName,
      symbolLabel: meta.symbolLabel,
      tradingViewSymbol: meta.tradingViewSymbol,
      isGold: meta.isGold,
      exchanges,
      price,
      prevPrice: price,
      change24h: roundToDecimals(parseFloat(item.priceChangePercent) || 0, 2),
      high24h: roundToDecimals(parseFloat(item.highPrice) || rawPrice, meta.decimals),
      low24h: roundToDecimals(parseFloat(item.lowPrice) || rawPrice, meta.decimals),
      volume24h: quoteVol,
      decimals: meta.decimals,
      lastUpdated: now,
    };
  }

  return result;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

export interface GoldCandlesWithMeta {
  candles: Candle[];
  dataSource: string;
  isFutures: boolean;
  lastUpdated: number;
  isStale: boolean;
  staleReason?: string;
}

export async function fetchGoldCfdTicker(): Promise<MarketTicker | null> {
  try {
    const payload = await fetchJsonWithTimeout<{
      success?: boolean;
      dataSource?: string;
      lastUpdated?: number;
      isStale?: boolean;
      staleReason?: string;
      ticker?: MarketTicker;
    }>('/api/market/gold-cfd', 5500);
    if (payload?.success && payload.ticker && payload.ticker.price > 0) {
      return {
        ...payload.ticker,
        pair: 'XAUUSD',
        isGold: true,
        exchanges: ['Forex CFD'],
        tradingViewSymbol: 'OANDA:XAUUSD',
        dataSource: payload.ticker.dataSource ?? payload.dataSource,
        lastUpdated: payload.ticker.lastUpdated ?? payload.lastUpdated ?? Date.now(),
        isStale: Boolean(payload.ticker.isStale ?? payload.isStale),
        staleReason: payload.ticker.staleReason ?? payload.staleReason,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchGoldCfdCandlesWithMeta(
  timeframe: Timeframe,
  limit = 150
): Promise<GoldCandlesWithMeta> {
  const payload = await fetchJsonWithTimeout<{
    success?: boolean;
    candles?: Candle[];
    dataSource?: string;
    isFutures?: boolean;
    lastUpdated?: number;
    isStale?: boolean;
    staleReason?: string;
  }>(`/api/market/gold-cfd/candles?tf=${encodeURIComponent(timeframe)}&limit=${limit}`, 7500);

  if (!payload?.success || !Array.isArray(payload.candles) || payload.candles.length < 25) {
    throw new Error('Incomplete Forex Gold CFD candles');
  }
  return {
    candles: payload.candles,
    dataSource: payload.dataSource ?? 'Yahoo Finance GC=F Futures (rebased to XAU/USD spot)',
    isFutures: payload.isFutures ?? true,
    lastUpdated: payload.lastUpdated ?? Date.now(),
    isStale: Boolean(payload.isStale),
    staleReason: payload.staleReason,
  };
}

export async function fetchGoldCfdCandles(
  timeframe: Timeframe,
  limit = 150
): Promise<Candle[]> {
  const res = await fetchGoldCfdCandlesWithMeta(timeframe, limit);
  return res.candles;
}

function mapOkxTimeframe(tf: Timeframe): string {
  if (tf === '5m') return '5m';
  if (tf === '15m') return '15m';
  if (tf === '1h') return '1H';
  if (tf === '4h') return '4H';
  return '1D';
}

export async function fetchLiveCandles(
  pair: AssetPair,
  timeframe: Timeframe,
  limit = 150
): Promise<Candle[]> {
  const upper = pair.toUpperCase();
  if (upper === 'XAUUSD' || upper === 'XAU/USD') {
    return fetchGoldCfdCandles(timeframe, limit);
  }

  const endpoints = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${pair}&interval=${timeframe}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${timeframe}&limit=${limit}`,
  ];

  for (const url of endpoints) {
    try {
      const data = await fetchJsonWithTimeout<unknown[][]>(url, 6500);
      if (Array.isArray(data) && data.length >= 25) {
        const firstClose = parseFloat(String(data[data.length - 1][4]));
        const meta = getAssetMeta(pair, firstClose);
        return data.map((row) => ({
          time: Number(row[0]),
          open: roundToDecimals(parseFloat(String(row[1])), meta.decimals),
          high: roundToDecimals(parseFloat(String(row[2])), meta.decimals),
          low: roundToDecimals(parseFloat(String(row[3])), meta.decimals),
          close: roundToDecimals(parseFloat(String(row[4])), meta.decimals),
          volume: roundToDecimals(parseFloat(String(row[5])), 2),
        }));
      }
    } catch {
      // try next mirror
    }
  }

  // Fallback: OKX Spot Candles (CORS-enabled global fallback)
  const instId = `${pair.replace(/USDT$/, '')}-USDT`;
  const okxUrl = `https://www.okx.com/api/v5/market/candles?instId=${instId}&bar=${mapOkxTimeframe(
    timeframe
  )}&limit=${Math.min(limit, 150)}`;
  const okxJson = await fetchJsonWithTimeout<{ data?: string[][] }>(okxUrl, 6500);
  const okxRows = okxJson?.data;
  if (!Array.isArray(okxRows) || okxRows.length < 25) {
    throw new Error('Incomplete klines payload');
  }
  const ordered = okxRows.slice().reverse();
  const lastClose = parseFloat(ordered[ordered.length - 1][4]);
  const meta = getAssetMeta(pair, lastClose);
  return ordered.map((row) => ({
    time: Number(row[0]),
    open: roundToDecimals(parseFloat(row[1]), meta.decimals),
    high: roundToDecimals(parseFloat(row[2]), meta.decimals),
    low: roundToDecimals(parseFloat(row[3]), meta.decimals),
    close: roundToDecimals(parseFloat(row[4]), meta.decimals),
    volume: roundToDecimals(parseFloat(row[5]) || 0, 2),
  }));
}

/**
 * Ultra-fast (~6KB) priority fetch for core crypto pairs + real Forex CFD Gold (XAUUSD).
 */
export async function fetchPriorityLiveTickers(): Promise<Record<AssetPair, MarketTicker>> {
  const cryptoPairs = CORE_SIGNAL_PAIRS.filter((p) => p !== 'XAUUSD');
  const symbolsParam = encodeURIComponent(JSON.stringify(cryptoPairs));
  const endpoints = [
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${symbolsParam}`,
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${symbolsParam}`,
  ];

  const goldPromise = fetchGoldCfdTicker();
  let cryptoMap: Record<AssetPair, MarketTicker> | null = null;

  for (const url of endpoints) {
    try {
      const list = await fetchJsonWithTimeout<BinanceTickerRow[]>(url, 5500);
      const mapped = mapBinanceRowsToTickers(list);
      if (Object.keys(mapped).length > 0) {
        cryptoMap = mapped;
        break;
      }
    } catch {
      // fall through to next mirror
    }
  }

  if (!cryptoMap) {
    cryptoMap = await fetchOkxLiveTickers();
  }

  const goldCfd = await goldPromise;
  if (goldCfd) {
    cryptoMap.XAUUSD = goldCfd;
  }
  return cryptoMap;
}

async function fetchOkxLiveTickers(): Promise<Record<AssetPair, MarketTicker>> {
  const json = await fetchJsonWithTimeout<{
    data?: {
      instId: string;
      last: string;
      open24h: string;
      high24h: string;
      low24h: string;
      volCcy24h: string;
    }[];
  }>('https://www.okx.com/api/v5/market/tickers?instType=SPOT', 7500);

  const rows = json?.data ?? [];
  const result: Record<AssetPair, MarketTicker> = {};
  const now = Date.now();

  for (const item of rows) {
    if (!item.instId.endsWith('-USDT')) continue;
    const pair = item.instId.replace('-USDT', 'USDT');
    if (STABLE_OR_LEVERAGED_EXCLUDES.has(pair)) continue;

    const rawPrice = parseFloat(item.last);
    const open24h = parseFloat(item.open24h);
    const quoteVol = parseFloat(item.volCcy24h);
    if (!rawPrice || rawPrice <= 0 || !Number.isFinite(quoteVol) || quoteVol <= 0) continue;

    const meta = getAssetMeta(pair, rawPrice);
    const price = roundToDecimals(rawPrice, meta.decimals);
    const change24h =
      open24h > 0 ? roundToDecimals(((rawPrice - open24h) / open24h) * 100, 2) : 0;

    result[pair] = {
      pair,
      baseAsset: meta.baseAsset,
      displayName: meta.displayName,
      symbolLabel: meta.symbolLabel,
      tradingViewSymbol: meta.tradingViewSymbol,
      isGold: meta.isGold,
      exchanges:
        BINGX_SUPPORTED_SET.has(pair) || quoteVol >= 3_000_000
          ? ['Binance', 'BingX']
          : ['Binance'],
      price,
      prevPrice: price,
      change24h,
      high24h: roundToDecimals(parseFloat(item.high24h) || rawPrice, meta.decimals),
      low24h: roundToDecimals(parseFloat(item.low24h) || rawPrice, meta.decimals),
      volume24h: quoteVol,
      decimals: meta.decimals,
      lastUpdated: now,
    };
  }

  if (Object.keys(result).length === 0) {
    throw new Error('Empty OKX ticker payload');
  }
  return result;
}

export async function fetchAllLiveTickers(): Promise<Record<AssetPair, MarketTicker>> {
  const endpoints = [
    'https://data-api.binance.vision/api/v3/ticker/24hr',
    'https://api.binance.com/api/v3/ticker/24hr',
  ];

  const goldPromise = fetchGoldCfdTicker();
  let cryptoMap: Record<AssetPair, MarketTicker> | null = null;

  for (const url of endpoints) {
    try {
      const list = await fetchJsonWithTimeout<BinanceTickerRow[]>(url, 9000);
      const mapped = mapBinanceRowsToTickers(list);
      if (Object.keys(mapped).length > 0) {
        cryptoMap = mapped;
        break;
      }
    } catch {
      // try next provider
    }
  }

  if (!cryptoMap) {
    cryptoMap = await fetchOkxLiveTickers();
  }

  const goldCfd = await goldPromise;
  if (goldCfd) {
    cryptoMap.XAUUSD = goldCfd;
  }
  return cryptoMap;
}

export function getArabicFearGreedLabel(val: number): string {
  if (val >= 75) return 'طمع شديد';
  if (val >= 55) return 'طمع';
  if (val >= 45) return 'حياد';
  if (val >= 25) return 'خوف';
  return 'خوف شديد';
}

export async function fetchLiveFearGreed(): Promise<FearGreedData> {
  const json = await fetchJsonWithTimeout<{
    data: { value: string; value_classification: string; timestamp: string }[];
  }>('https://api.alternative.me/fng/?limit=31', 7000);

  if (!json.data || json.data.length === 0) throw new Error('Empty FNG payload');

  const parsePoint = (idx: number) => {
    const item = json.data[idx];
    if (!item) return undefined;
    const v = parseInt(item.value, 10);
    if (!Number.isFinite(v)) return undefined;
    return {
      value: v,
      arabicLabel: getArabicFearGreedLabel(v),
    };
  };

  const latest = json.data[0];
  const value = parseInt(latest.value, 10);
  const history = json.data
    .slice(0, 30)
    .reverse()
    .map((d) => {
      const v = parseInt(d.value, 10);
      const dt = new Date(parseInt(d.timestamp, 10) * 1000);
      return {
        value: v,
        date: dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        fullDate: dt.toLocaleDateString('ar-EG', {
          month: 'short',
          day: 'numeric',
        }),
        arabicLabel: getArabicFearGreedLabel(v),
      };
    });

  return {
    value,
    classification: latest.value_classification,
    arabicLabel: getArabicFearGreedLabel(value),
    timestamp: parseInt(latest.timestamp, 10) * 1000,
    yesterday: parsePoint(1),
    lastWeek: parsePoint(7),
    lastMonth: parsePoint(Math.min(30, json.data.length - 1)),
    history,
  };
}

export interface StreamTickUpdate {
  pair: AssetPair;
  price: number;
  change24h?: number;
  high24h?: number;
  low24h?: number;
  volume24h?: number | null;
  dataSource?: string;
  isStale?: boolean;
  staleReason?: string;
  lastUpdated?: number;
}

/**
 * WebSocketBatchManager
 * Coalesces incoming WebSocket pulses into 500ms frame-aligned batches,
 * streams real Forex CFD Gold (XAUUSD) every 4s alongside Binance WebSockets,
 * and falls back to REST polling when WebSockets are blocked.
 */
export class WebSocketBatchManager {
  private wsAll: WebSocket | null = null;
  private wsFast: WebSocket | null = null;
  private disposed = false;
  private pendingDeltas = new Map<string, StreamTickUpdate>();
  private lastCommittedPrices = new Map<string, number>();
  private lastCommittedChanges = new Map<string, number>();
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private restPollTimer: ReturnType<typeof setInterval> | null = null;
  private goldPollTimer: ReturnType<typeof setInterval> | null = null;
  private rafId: number | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private wsConnected = false;

  private readonly onBatchTicks: (updates: StreamTickUpdate[]) => void;
  private readonly onStatusChange: (status: 'connected' | 'disconnected') => void;
  private readonly batchWindowMs: number;

  constructor(
    onBatchTicks: (updates: StreamTickUpdate[]) => void,
    onStatusChange: (status: 'connected' | 'disconnected') => void,
    batchWindowMs = 500
  ) {
    this.onBatchTicks = onBatchTicks;
    this.onStatusChange = onStatusChange;
    this.batchWindowMs = batchWindowMs;
    this.start();
  }

  private scheduleFlush = () => {
    if (this.disposed || this.pendingDeltas.size === 0) return;

    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    if (this.rafId !== null) return;

    const commit = () => {
      this.rafId = null;
      if (this.disposed || this.pendingDeltas.size === 0) return;

      const batch: StreamTickUpdate[] = [];
      for (const upd of this.pendingDeltas.values()) {
        const lastPrice = this.lastCommittedPrices.get(upd.pair);
        const lastChange = this.lastCommittedChanges.get(upd.pair);
        const priceChanged = lastPrice !== upd.price;
        const changeChanged =
          upd.change24h !== undefined && lastChange !== upd.change24h;

        if (priceChanged || changeChanged) {
          this.lastCommittedPrices.set(upd.pair, upd.price);
          if (upd.change24h !== undefined) {
            this.lastCommittedChanges.set(upd.pair, upd.change24h);
          }
          batch.push(upd);
        }
      }
      this.pendingDeltas.clear();

      if (batch.length > 0) {
        this.onBatchTicks(batch);
      }
    };

    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      this.rafId = window.requestAnimationFrame(commit);
    } else {
      commit();
    }
  };

  private handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.scheduleFlush();
    }
  };

  private connectSockets() {
    if (this.disposed) return;

    try {
      this.wsAll = new WebSocket('wss://stream.binance.com:9443/ws/!miniTicker@arr');
      this.wsAll.onopen = () => {
        if (this.disposed) return;
        this.wsConnected = true;
        this.reconnectAttempts = 0;
        this.onStatusChange('connected');
      };

      this.wsAll.onmessage = (event) => {
        try {
          const arr = JSON.parse(event.data) as {
            s: string;
            c: string;
            o: string;
            h: string;
            l: string;
            q: string;
          }[];
          if (!Array.isArray(arr)) return;
          for (const item of arr) {
            if (!item.s.endsWith('USDT')) continue;
            const rawPrice = parseFloat(item.c);
            if (!rawPrice) continue;
            const openPrice = parseFloat(item.o);
            const change24h =
              openPrice > 0
                ? roundToDecimals(((rawPrice - openPrice) / openPrice) * 100, 2)
                : undefined;
            const meta = getAssetMeta(item.s, rawPrice);
            const roundedPrice = roundToDecimals(rawPrice, meta.decimals);
            const existing = this.pendingDeltas.get(item.s);
            const resolvedPrice = existing ? existing.price : roundedPrice;
            const lastPrice = this.lastCommittedPrices.get(item.s);
            const lastChange = this.lastCommittedChanges.get(item.s);

            if (
              lastPrice === resolvedPrice &&
              (change24h === undefined || lastChange === change24h)
            ) {
              continue;
            }

            this.pendingDeltas.set(item.s, {
              pair: item.s,
              price: resolvedPrice,
              change24h,
              high24h: roundToDecimals(parseFloat(item.h), meta.decimals),
              low24h: roundToDecimals(parseFloat(item.l), meta.decimals),
              volume24h: parseFloat(item.q),
            });
          }
        } catch {
          // ignore malformed frame
        }
      };

      this.wsAll.onerror = () => {
        this.wsConnected = false;
      };

      this.wsAll.onclose = () => {
        if (this.disposed) return;
        this.wsConnected = false;
        this.scheduleReconnect();
      };

      const fastStreams = CORE_SIGNAL_PAIRS.filter((p) => p !== 'XAUUSD')
        .slice(0, 15)
        .map((p) => `${p.toLowerCase()}@aggTrade`)
        .join('/');
      this.wsFast = new WebSocket(`wss://stream.binance.com:9443/stream?streams=${fastStreams}`);
      this.wsFast.onopen = () => {
        if (!this.disposed) {
          this.wsConnected = true;
          this.onStatusChange('connected');
        }
      };
      this.wsFast.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as {
            data?: { s: string; p: string };
          };
          if (parsed.data?.s && parsed.data?.p) {
            const rawPrice = parseFloat(parsed.data.p);
            if (!rawPrice) return;
            const meta = getAssetMeta(parsed.data.s, rawPrice);
            const prev = this.pendingDeltas.get(parsed.data.s);
            this.pendingDeltas.set(parsed.data.s, {
              ...prev,
              pair: parsed.data.s,
              price: roundToDecimals(rawPrice, meta.decimals),
            });
          }
        } catch {
          // ignore
        }
      };
    } catch {
      this.wsConnected = false;
      this.scheduleReconnect();
    }
  }

  private runGoldCfdPoll = async () => {
    if (this.disposed) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const gold = await fetchGoldCfdTicker();
    if (this.disposed || !gold) return;
    this.pendingDeltas.set('XAUUSD', {
      pair: 'XAUUSD',
      price: gold.price,
      change24h: gold.change24h,
      high24h: gold.high24h,
      low24h: gold.low24h,
      volume24h: gold.volume24h,
      dataSource: gold.dataSource,
      isStale: gold.isStale,
      staleReason: gold.staleReason,
      lastUpdated: gold.lastUpdated,
    });
  };

  private runFallbackRestPoll = async () => {
    if (this.disposed || this.wsConnected) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    try {
      const fresh = await fetchPriorityLiveTickers();
      if (this.disposed) return;
      const updates: StreamTickUpdate[] = Object.values(fresh).map((t) => ({
        pair: t.pair,
        price: t.price,
        change24h: t.change24h,
        high24h: t.high24h,
        low24h: t.low24h,
        volume24h: t.volume24h,
      }));
      if (updates.length > 0) {
        this.onStatusChange('connected');
        this.onBatchTicks(updates);
      }
    } catch {
      if (!this.wsConnected) {
        this.onStatusChange('disconnected');
      }
    }
  };

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer !== null) return;
    const delay = Math.min(12000, 1500 * Math.pow(1.6, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.disposed) {
        this.closeSocketsOnly();
        this.connectSockets();
      }
    }, delay);
  }

  private closeSocketsOnly() {
    if (
      this.wsAll &&
      (this.wsAll.readyState === WebSocket.OPEN ||
        this.wsAll.readyState === WebSocket.CONNECTING)
    ) {
      this.wsAll.close();
    }
    if (
      this.wsFast &&
      (this.wsFast.readyState === WebSocket.OPEN ||
        this.wsFast.readyState === WebSocket.CONNECTING)
    ) {
      this.wsFast.close();
    }
    this.wsAll = null;
    this.wsFast = null;
  }

  private start() {
    this.flushTimer = setInterval(this.scheduleFlush, this.batchWindowMs);
    this.restPollTimer = setInterval(this.runFallbackRestPoll, 8000);
    this.goldPollTimer = setInterval(this.runGoldCfdPoll, 4000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.connectSockets();
  }

  public dispose() {
    this.disposed = true;
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.restPollTimer) clearInterval(this.restPollTimer);
    if (this.goldPollTimer) clearInterval(this.goldPollTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    this.pendingDeltas.clear();
    this.closeSocketsOnly();
  }
}

export function subscribeUltraFastMarketStream(
  onBatchTicks: (updates: StreamTickUpdate[]) => void,
  onStatusChange: (status: 'connected' | 'disconnected') => void
): () => void {
  const manager = new WebSocketBatchManager(onBatchTicks, onStatusChange, 500);
  return () => manager.dispose();
}
