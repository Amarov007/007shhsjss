import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AssetPair,
  Candle,
  FearGreedData,
  MarketNewsItem,
  MarketTicker,
  SignalTier,
  TechnicalSnapshot,
  Timeframe,
  TradingSignal,
} from '../types/trading';
import {
  CORE_SIGNAL_PAIRS,
  fetchAllLiveTickers,
  fetchLiveCandles,
  fetchLiveFearGreed,
  fetchPriorityLiveTickers,
  loadCachedTickers,
  saveCachedTickers,
  StreamTickUpdate,
  subscribeUltraFastMarketStream,
} from '../services/marketDataService';
import {
  computeTechnicalSnapshot,
  evaluateSignalStatus,
  generateConfluenceSignal,
} from '../services/quantEngine';
import { fetchLiveMarketNews, loadCachedMarketNews } from '../services/marketNewsService';
import { playSupportResistanceAlertSound } from '../utils/soundEffects';
import { useAuth } from './AuthContext';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

interface MarketContextValue {
  tickers: Record<AssetPair, MarketTicker>;
  tickerList: MarketTicker[];
  candlesByPair: Record<AssetPair, Partial<Record<Timeframe, Candle[]>>>;
  signals: TradingSignal[];
  trackedClosedSignals: TradingSignal[];
  fearGreed: FearGreedData | null;
  fearGreedError: boolean;
  newsItems: MarketNewsItem[];
  isNewsLoading: boolean;
  newsError: boolean;
  refreshNews: () => Promise<void>;
  selectedChartPair: AssetPair;
  setSelectedChartPair: (pair: AssetPair) => void;
  selectedChartTimeframe: Timeframe;
  setSelectedChartTimeframe: (tf: Timeframe) => void;
  getSnapshot: (pair: AssetPair, tf?: Timeframe) => TechnicalSnapshot | null;
  analyzePairOnDemand: (pair: AssetPair, tf?: Timeframe) => Promise<TradingSignal | null>;
  isLoading: boolean;
  connectionStatus: ConnectionStatus;
  reconnect: () => void;
  refreshSignals: () => void;
}

const MarketContext = createContext<MarketContextValue | null>(null);
const TRACKED_STORAGE_KEY = 'alliance_tracked_signals_v1';

function loadTrackedSignals(): TradingSignal[] {
  try {
    const raw = localStorage.getItem(TRACKED_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TradingSignal[]) : [];
  } catch {
    return [];
  }
}

function saveTrackedSignals(list: TradingSignal[]): void {
  try {
    localStorage.setItem(TRACKED_STORAGE_KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    // ignore quota errors
  }
}

interface SignalSpec {
  pair: AssetPair;
  tf: Timeframe;
  htf: Timeframe;
  tier: SignalTier;
}

const FREE_ELITE_PAIRS: AssetPair[] = [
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
];

const VIP_ELITE_PAIRS: AssetPair[] = [
  'XAUUSD',
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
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

const FREE_SIGNAL_SPECS: SignalSpec[] = [
  // Strong-Coin Fast Timeframe Setups (Auto-classified SCALP: 15m)
  ...FREE_ELITE_PAIRS.map((pair): SignalSpec => ({
    pair,
    tf: '15m',
    htf: '1h',
    tier: 'FREE',
  })),
  // Strong-Coin Structural Setups (Auto-classified SWING: 1h / 4h)
  ...FREE_ELITE_PAIRS.map((pair, idx): SignalSpec => ({
    pair,
    tf: idx % 2 === 0 ? '4h' : '1h',
    htf: idx % 2 === 0 ? '1d' : '4h',
    tier: 'FREE',
  })),
];

const VIP_SIGNAL_SPECS: SignalSpec[] = [
  // VIP Precision Scalp (5m / 15m)
  ...VIP_ELITE_PAIRS.map((pair, idx): SignalSpec => ({
    pair,
    tf: idx < 4 ? '5m' : '15m',
    htf: '1h',
    tier: 'VIP',
  })),
  // VIP Institutional Swing (1h / 4h)
  ...VIP_ELITE_PAIRS.map((pair, idx): SignalSpec => ({
    pair,
    tf: idx % 2 === 0 ? '1h' : '4h',
    htf: idx % 2 === 0 ? '4h' : '1d',
    tier: 'VIP',
  })),
];

export const MarketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { customSignals } = useAuth();
  const [tickers, setTickers] = useState<Record<AssetPair, MarketTicker>>(() => loadCachedTickers());
  const [candlesByPair, setCandlesByPair] = useState<
    Record<AssetPair, Partial<Record<Timeframe, Candle[]>>>
  >({});
  const [engineSignals, setEngineSignals] = useState<TradingSignal[]>([]);
  const [trackedClosedSignals, setTrackedClosedSignals] =
    useState<TradingSignal[]>(loadTrackedSignals);
  const [fearGreed, setFearGreed] = useState<FearGreedData | null>(null);
  const [fearGreedError, setFearGreedError] = useState(false);
  const [newsItems, setNewsItems] = useState<MarketNewsItem[]>(() => loadCachedMarketNews());
  const [isNewsLoading, setIsNewsLoading] = useState(true);
  const [newsError, setNewsError] = useState(false);

  const [selectedChartPair, setSelectedChartPair] = useState<AssetPair>('XAUUSD');
  const [selectedChartTimeframe, setSelectedChartTimeframe] = useState<Timeframe>('1h');

  const [isLoading, setIsLoading] = useState(() => Object.keys(loadCachedTickers()).length === 0);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connecting');

  const candlesRef = useRef(candlesByPair);
  candlesRef.current = candlesByPair;

  const tickersRef = useRef(tickers);
  tickersRef.current = tickers;

  const dynamicSpecsRef = useRef<SignalSpec[]>([]);
  const srAlertCooldownRef = useRef<Map<string, number>>(new Map());

  const buildSignalsFromCandles = useCallback(
    (candleMap: Record<AssetPair, Partial<Record<Timeframe, Candle[]>>>) => {
      const generated: TradingSignal[] = [];
      const combinedSpecs = [
        ...FREE_SIGNAL_SPECS,
        ...VIP_SIGNAL_SPECS,
        ...dynamicSpecsRef.current,
      ];

      combinedSpecs.forEach((spec) => {
        const candles = candleMap[spec.pair]?.[spec.tf];
        const htfCandles = candleMap[spec.pair]?.[spec.htf];
        if (candles && candles.length >= 25) {
          const sig = generateConfluenceSignal(spec.pair, spec.tf, candles, {
            tier: spec.tier,
            htfCandles,
          });
          if (sig) generated.push(sig);
        }
      });

      generated.sort((a, b) => b.confluenceScore - a.confluenceScore);
      setEngineSignals(generated);
    },
    []
  );

  const loadGenRef = useRef(0);

  const loadMarketData = useCallback(async () => {
    const gen = ++loadGenRef.current;
    if (Object.keys(tickersRef.current).length === 0) {
      setIsLoading(true);
    }
    setConnectionStatus('connecting');

    // Non-blocking Fear & Greed fetch
    fetchLiveFearGreed()
      .then((fng) => {
        if (loadGenRef.current !== gen) return;
        setFearGreed(fng);
        setFearGreedError(false);
      })
      .catch(() => {
        if (loadGenRef.current !== gen) return;
        setFearGreed(null);
        setFearGreedError(true);
      });

    try {
      // Stage 1: Tiny 6KB priority tickers + top 4 core pairs for sub-second initial render
      const STAGE1_PAIRS: AssetPair[] = ['XAUUSD', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
      const stage1Jobs: { pair: AssetPair; tf: Timeframe }[] = STAGE1_PAIRS.flatMap((pair) => [
        { pair, tf: '15m' as Timeframe },
        { pair, tf: '1h' as Timeframe },
        { pair, tf: '4h' as Timeframe },
      ]);

      const nextCandles: Record<AssetPair, Partial<Record<Timeframe, Candle[]>>> = {};

      const [priorityTickers] = await Promise.all([
        fetchPriorityLiveTickers(),
        Promise.all(
          stage1Jobs.map(async ({ pair, tf }) => {
            try {
              const candles = await fetchLiveCandles(pair, tf, 150);
              if (!nextCandles[pair]) nextCandles[pair] = {};
              nextCandles[pair][tf] = candles;
            } catch {
              // ignore individual pair failure
            }
          })
        ),
      ]);

      if (loadGenRef.current !== gen) return;

      setTickers((prev) => {
        const merged = { ...prev, ...priorityTickers };
        saveCachedTickers(merged);
        return merged;
      });
      setCandlesByPair((prev) => ({ ...prev, ...nextCandles }));
      buildSignalsFromCandles(nextCandles);
      setConnectionStatus('connected');
      setIsLoading(false);

      // Stage 2: Background full 24h markets hydration + remaining signal candles
      let fullTickers = priorityTickers;
      try {
        fullTickers = await fetchAllLiveTickers();
        if (loadGenRef.current !== gen) return;
        setTickers((prev) => {
          const merged = { ...prev, ...fullTickers };
          saveCachedTickers(merged);
          return merged;
        });
      } catch {
        // priorityTickers already live, continue cleanly
      }

      const coveredPairs = new Set<AssetPair>([...FREE_ELITE_PAIRS, ...VIP_ELITE_PAIRS]);
      const dynamicStrongPairs = Object.values(fullTickers)
        .filter(
          (t) =>
            !coveredPairs.has(t.pair) &&
            (t.volume24h ?? 0) >= 40_000_000 &&
            Math.abs(t.change24h) >= 2.0
        )
        .sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1))
        .slice(0, 6)
        .map((t) => t.pair);

      const dynamicSpecs: SignalSpec[] = dynamicStrongPairs.flatMap((pair) => [
        { pair, tf: '15m' as Timeframe, htf: '1h' as Timeframe, tier: 'FREE' as SignalTier },
        { pair, tf: '1h' as Timeframe, htf: '4h' as Timeframe, tier: 'VIP' as SignalTier },
      ]);
      dynamicSpecsRef.current = dynamicSpecs;

      const stage1Keys = new Set(stage1Jobs.map((j) => `${j.pair}_${j.tf}`));
      const allSpecs = [...FREE_SIGNAL_SPECS, ...VIP_SIGNAL_SPECS, ...dynamicSpecs];
      const remainingJobs = new Map<string, { pair: AssetPair; tf: Timeframe }>();

      allSpecs.forEach((s) => {
        const k1 = `${s.pair}_${s.tf}`;
        const k2 = `${s.pair}_${s.htf}`;
        if (!stage1Keys.has(k1)) remainingJobs.set(k1, { pair: s.pair, tf: s.tf });
        if (!stage1Keys.has(k2)) remainingJobs.set(k2, { pair: s.pair, tf: s.htf });
      });

      CORE_SIGNAL_PAIRS.slice(0, 8).forEach((p) => {
        (['5m', '15m', '1h', '4h'] as Timeframe[]).forEach((tf) => {
          const key = `${p}_${tf}`;
          if (!stage1Keys.has(key)) remainingJobs.set(key, { pair: p, tf });
        });
      });

      const jobList = Array.from(remainingJobs.values());
      const BATCH_SIZE = 10;
      for (let i = 0; i < jobList.length; i += BATCH_SIZE) {
        if (loadGenRef.current !== gen) return;
        const chunk = jobList.slice(i, i + BATCH_SIZE);
        const batchResults: { pair: AssetPair; tf: Timeframe; candles: Candle[] }[] = [];

        await Promise.all(
          chunk.map(async ({ pair, tf }) => {
            try {
              const candles = await fetchLiveCandles(pair, tf, 150);
              batchResults.push({ pair, tf, candles });
            } catch {
              // skip individual missing pair if delisted
            }
          })
        );

        if (loadGenRef.current !== gen) return;

        if (batchResults.length > 0) {
          let mergedSnapshot: Record<AssetPair, Partial<Record<Timeframe, Candle[]>>> = {};
          setCandlesByPair((prev) => {
            const next = { ...prev };
            for (const { pair, tf, candles } of batchResults) {
              next[pair] = {
                ...next[pair],
                [tf]: candles,
              };
            }
            mergedSnapshot = next;
            return next;
          });
          buildSignalsFromCandles(mergedSnapshot);
        }
      }
    } catch {
      if (loadGenRef.current !== gen) return;
      if (Object.keys(tickersRef.current).length === 0) {
        setConnectionStatus('disconnected');
      }
      setIsLoading(false);
    }
  }, [buildSignalsFromCandles]);

  const [wsGeneration, setWsGeneration] = useState(0);

  const refreshNews = useCallback(async (forceRefresh = false) => {
    setIsNewsLoading(true);
    try {
      const items = await fetchLiveMarketNews(forceRefresh);
      setNewsItems(items);
      setNewsError(false);
    } catch {
      setNewsError(true);
    } finally {
      setIsNewsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarketData();
  }, [loadMarketData]);

  useEffect(() => {
    refreshNews(false);
    const interval = setInterval(() => {
      refreshNews(true);
    }, 120_000);
    return () => clearInterval(interval);
  }, [refreshNews]);

  useEffect(() => {
    const existing = candlesRef.current[selectedChartPair]?.[selectedChartTimeframe];
    if (existing && existing.length >= 25) return;

    fetchLiveCandles(selectedChartPair, selectedChartTimeframe, 150)
      .then((candles) => {
        setCandlesByPair((prev) => ({
          ...prev,
          [selectedChartPair]: {
            ...prev[selectedChartPair],
            [selectedChartTimeframe]: candles,
          },
        }));
      })
      .catch(() => {});
  }, [selectedChartPair, selectedChartTimeframe]);

  useEffect(() => {
    const BATCH_INTERVAL_MS = 500;
    const pendingTicks = new Map<string, StreamTickUpdate>();
    let lastFlushPerfTime = 0;
    let rafId: number | null = null;
    let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const nowMs = () =>
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();

    const flushBatchedState = (flushTimestamp: number) => {
      if (disposed || pendingTicks.size === 0) return;

      lastFlushPerfTime = flushTimestamp;
      const batch = Array.from(pendingTicks.values());
      pendingTicks.clear();

      const prevTickers = tickersRef.current;
      const changedPrices = new Map<string, number>();
      const validUpdates: {
        pair: string;
        lockedPrice: number;
        priceChanged: boolean;
        upd: StreamTickUpdate;
      }[] = [];

      for (const upd of batch) {
        const existing = prevTickers[upd.pair];
        if (!existing) continue;

        const scale = Math.pow(10, existing.decimals);
        const lockedPrice = Math.round(upd.price * scale) / scale;
        const priceChanged = existing.price !== lockedPrice;
        const changeChanged =
          upd.change24h !== undefined && existing.change24h !== upd.change24h;

        if (!priceChanged && !changeChanged) continue;
        if (priceChanged) changedPrices.set(upd.pair, lockedPrice);
        validUpdates.push({ pair: upd.pair, lockedPrice, priceChanged, upd });
      }

      if (validUpdates.length === 0) return;

      const wallNow = Date.now();
      setTickers((prev) => {
        let mutated = false;
        const next = { ...prev };
        for (const { pair, lockedPrice, priceChanged, upd } of validUpdates) {
          const existing = prev[pair];
          if (!existing) continue;
          mutated = true;
          next[pair] = {
            ...existing,
            prevPrice: priceChanged ? existing.price : existing.prevPrice,
            price: lockedPrice,
            change24h: upd.change24h ?? existing.change24h,
            high24h: upd.high24h ?? Math.max(existing.high24h, lockedPrice),
            low24h: upd.low24h ?? Math.min(existing.low24h, lockedPrice),
            volume24h: upd.volume24h !== undefined ? upd.volume24h : existing.volume24h,
            dataSource: upd.dataSource ?? existing.dataSource,
            isStale: upd.isStale ?? existing.isStale,
            staleReason: upd.isStale ? upd.staleReason : undefined,
            lastUpdated: upd.lastUpdated ?? wallNow,
          };
        }
        if (mutated) {
          tickersRef.current = next;
          return next;
        }
        return prev;
      });

      if (changedPrices.size === 0) return;

      setCandlesByPair((prev) => {
        let anyPairChanged = false;
        const next = { ...prev };

        for (const [pair, livePrice] of changedPrices.entries()) {
          const pairFrames = prev[pair];
          if (!pairFrames) continue;

          let pairMutated = false;
          const updatedFrames = { ...pairFrames };
          (['5m', '15m', '1h', '4h', '1d'] as Timeframe[]).forEach((tf) => {
            const arr = pairFrames[tf];
            if (arr && arr.length > 0) {
              const last = arr[arr.length - 1];
              if (last.close !== livePrice) {
                pairMutated = true;
                anyPairChanged = true;
                updatedFrames[tf] = [
                  ...arr.slice(0, -1),
                  {
                    ...last,
                    close: livePrice,
                    high: Math.max(last.high, livePrice),
                    low: Math.min(last.low, livePrice),
                  },
                ];
              }
            }
          });

          if (pairMutated) next[pair] = updatedFrames;
        }

        return anyPairChanged ? next : prev;
      });

      setEngineSignals((prev) => {
        let changed = false;
        const newlyClosed: TradingSignal[] = [];
        const alertNow = Date.now();
        let shouldChimeSr = false;

        const next = prev.map((sig) => {
          const livePrice = changedPrices.get(sig.pair);
          if (!livePrice) return sig;

          // Proximity audio alert check against active S/R levels (debounced 5m per pair+level)
          if (sig.status === 'ACTIVE') {
            const sup = sig.indicators?.supportLevel;
            const resLvl = sig.indicators?.resistanceLevel;
            if (sup && sup > 0 && Math.abs(livePrice - sup) / sup <= 0.0012) {
              const key = `${sig.pair}_SUP`;
              const lastAlert = srAlertCooldownRef.current.get(key) ?? 0;
              if (alertNow - lastAlert > 300_000) {
                srAlertCooldownRef.current.set(key, alertNow);
                shouldChimeSr = true;
              }
            } else if (resLvl && resLvl > 0 && Math.abs(livePrice - resLvl) / resLvl <= 0.0012) {
              const key = `${sig.pair}_RES`;
              const lastAlert = srAlertCooldownRef.current.get(key) ?? 0;
              if (alertNow - lastAlert > 300_000) {
                srAlertCooldownRef.current.set(key, alertNow);
                shouldChimeSr = true;
              }
            }
          }

          const evaluated = evaluateSignalStatus(sig, livePrice);
          if (
            evaluated.status !== sig.status ||
            evaluated.hasEntered !== sig.hasEntered ||
            evaluated.slAfterTp1 !== sig.slAfterTp1
          ) {
            changed = true;
            if (evaluated.status !== 'ACTIVE' && evaluated.status !== sig.status) {
              newlyClosed.push(evaluated);
            }
          }
          return evaluated;
        });

        if (shouldChimeSr) {
          playSupportResistanceAlertSound();
        }

        if (newlyClosed.length > 0) {
          setTrackedClosedSignals((prevTracked) => {
            const ids = new Set(newlyClosed.map((c) => c.id));
            const filtered = prevTracked.filter((t) => !ids.has(t.id));
            const updatedTracked = [...newlyClosed, ...filtered];
            saveTrackedSignals(updatedTracked);
            return updatedTracked;
          });
        }

        return changed ? next : prev;
      });
    };

    const runAnimationFrameBatch = (frameNow: number) => {
      rafId = null;
      if (disposed || pendingTicks.size === 0) return;

      const elapsed = lastFlushPerfTime === 0 ? BATCH_INTERVAL_MS : frameNow - lastFlushPerfTime;
      if (elapsed >= BATCH_INTERVAL_MS) {
        flushBatchedState(frameNow);
        if (pendingTicks.size > 0 && !disposed) {
          scheduleBatchFlush();
        }
        return;
      }

      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        rafId = window.requestAnimationFrame(runAnimationFrameBatch);
      }
    };

    const scheduleBatchFlush = () => {
      if (disposed || pendingTicks.size === 0) return;

      const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const hasRaf =
        typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function';

      if (!isHidden && hasRaf) {
        if (hiddenTimer) {
          clearTimeout(hiddenTimer);
          hiddenTimer = null;
        }
        if (rafId === null) {
          rafId = window.requestAnimationFrame(runAnimationFrameBatch);
        }
        return;
      }

      if (!hiddenTimer) {
        const elapsed = lastFlushPerfTime === 0 ? BATCH_INTERVAL_MS : nowMs() - lastFlushPerfTime;
        const delay = Math.max(0, BATCH_INTERVAL_MS - elapsed);
        hiddenTimer = setTimeout(() => {
          hiddenTimer = null;
          flushBatchedState(nowMs());
          if (pendingTicks.size > 0 && !disposed) {
            scheduleBatchFlush();
          }
        }, delay);
      }
    };

    const handleVisibilityChange = () => {
      if (disposed || pendingTicks.size === 0) return;
      if (document.visibilityState === 'visible') {
        if (hiddenTimer) {
          clearTimeout(hiddenTimer);
          hiddenTimer = null;
        }
        scheduleBatchFlush();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    const unsubscribe = subscribeUltraFastMarketStream(
      (batch) => {
        setConnectionStatus((prev) => (prev === 'connected' ? prev : 'connected'));
        for (const upd of batch) {
          pendingTicks.set(upd.pair, upd);
        }
        scheduleBatchFlush();
      },
      (status) => {
        if (status === 'disconnected') {
          setConnectionStatus((prev) => (prev === 'connected' ? 'disconnected' : prev));
        }
      }
    );

    return () => {
      disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (hiddenTimer) clearTimeout(hiddenTimer);
      if (
        rafId !== null &&
        typeof window !== 'undefined' &&
        typeof window.cancelAnimationFrame === 'function'
      ) {
        window.cancelAnimationFrame(rafId);
      }
      unsubscribe();
    };
  }, [wsGeneration]);

  const reconnect = useCallback(() => {
    setWsGeneration((g) => g + 1);
    loadMarketData();
    refreshNews(true);
  }, [loadMarketData, refreshNews]);

  const tickerList = useMemo(() => {
    return Object.values(tickers).sort((a, b) => {
      if (a.pair === 'XAUUSD') return -1;
      if (b.pair === 'XAUUSD') return 1;
      return (b.volume24h ?? -1) - (a.volume24h ?? -1);
    });
  }, [tickers]);

  const signals = useMemo(() => {
    const evaluatedCustom = customSignals.map((sig) => {
      const livePrice = tickers[sig.pair]?.price;
      return livePrice ? evaluateSignalStatus(sig, livePrice) : sig;
    });
    return [...evaluatedCustom, ...engineSignals];
  }, [customSignals, engineSignals, tickers]);

  const getSnapshot = useCallback(
    (pair: AssetPair, tf: Timeframe = selectedChartTimeframe): TechnicalSnapshot | null => {
      const candles = candlesRef.current[pair]?.[tf];
      if (!candles || candles.length < 25) return null;
      return computeTechnicalSnapshot(pair, tf, candles);
    },
    [selectedChartTimeframe]
  );

  const analyzePairOnDemand = useCallback(
    async (pair: AssetPair, tf: Timeframe = '1h'): Promise<TradingSignal | null> => {
      try {
        const htf: Timeframe = tf === '5m' || tf === '15m' ? '1h' : tf === '1h' ? '4h' : '1d';
        let candles = candlesRef.current[pair]?.[tf];
        let htfCandles = candlesRef.current[pair]?.[htf];

        if (!candles || candles.length < 25) {
          candles = await fetchLiveCandles(pair, tf, 150);
        }
        if (!htfCandles || htfCandles.length < 25) {
          htfCandles = await fetchLiveCandles(pair, htf, 120).catch(() => undefined);
        }

        setCandlesByPair((prev) => ({
          ...prev,
          [pair]: {
            ...prev[pair],
            [tf]: candles,
            ...(htfCandles ? { [htf]: htfCandles } : {}),
          },
        }));

        return generateConfluenceSignal(pair, tf, candles, {
          tier: 'FREE',
          htfCandles,
          allowOnDemandFallback: true,
        });
      } catch {
        return null;
      }
    },
    []
  );

  const refreshSignals = useCallback(() => {
    buildSignalsFromCandles(candlesRef.current);
  }, [buildSignalsFromCandles]);

  const forceRefreshNews = useCallback(() => refreshNews(true), [refreshNews]);

  const contextValue = useMemo<MarketContextValue>(
    () => ({
      tickers,
      tickerList,
      candlesByPair,
      signals,
      trackedClosedSignals,
      fearGreed,
      fearGreedError,
      newsItems,
      isNewsLoading,
      newsError,
      refreshNews: forceRefreshNews,
      selectedChartPair,
      setSelectedChartPair,
      selectedChartTimeframe,
      setSelectedChartTimeframe,
      getSnapshot,
      analyzePairOnDemand,
      isLoading,
      connectionStatus,
      reconnect,
      refreshSignals,
    }),
    [
      tickers,
      tickerList,
      candlesByPair,
      signals,
      trackedClosedSignals,
      fearGreed,
      fearGreedError,
      newsItems,
      isNewsLoading,
      newsError,
      forceRefreshNews,
      selectedChartPair,
      selectedChartTimeframe,
      getSnapshot,
      analyzePairOnDemand,
      isLoading,
      connectionStatus,
      reconnect,
      refreshSignals,
    ]
  );

  return (
    <MarketContext.Provider value={contextValue}>
      {children}
    </MarketContext.Provider>
  );
};

export function useMarket(): MarketContextValue {
  const ctx = useContext(MarketContext);
  if (!ctx) throw new Error('useMarket must be used inside MarketProvider');
  return ctx;
}
