import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AssetPair, Timeframe } from '../types/trading';
import {
  CORE_SIGNAL_PAIRS,
  fetchGoldCfdCandlesWithMeta,
  GoldCandlesWithMeta,
} from '../services/marketDataService';
import { formatPrice, getAssetMeta } from '../services/quantEngine';
import { useMarket } from '../context/MarketContext';
import { ConnectionLostBanner, LivePriceFlash } from './LivePriceFlash';
import { AssetLogo } from './AssetLogo';
import { TradingViewLogo } from './BrandIcons';
import { ConicalDialOption, ConicalDrumDial } from './ConicalDrumDial';

declare global {
  interface Window {
    TradingView?: {
      widget: new (config: Record<string, unknown>) => unknown;
    };
  }
}

interface LiveChartsViewProps {
  isDark: boolean;
}

const TV_SCRIPT_SRC = 'https://s3.tradingview.com/tv.js';
let tvScriptLoader: Promise<void> | null = null;

function loadTradingViewScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.TradingView?.widget) {
    return Promise.resolve();
  }
  if (tvScriptLoader) {
    return tvScriptLoader;
  }

  tvScriptLoader = new Promise<void>((resolve, reject) => {
    const stale = document.querySelector<HTMLScriptElement>(`script[src="${TV_SCRIPT_SRC}"]`);
    if (stale) {
      stale.remove();
    }

    const script = document.createElement('script');
    script.src = TV_SCRIPT_SRC;
    script.async = true;

    const timeout = window.setTimeout(() => {
      tvScriptLoader = null;
      script.remove();
      reject(new Error('TradingView load timeout'));
    }, 8000);

    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.TradingView?.widget) {
        resolve();
      } else {
        tvScriptLoader = null;
        reject(new Error('TradingView widget unavailable'));
      }
    };

    script.onerror = () => {
      window.clearTimeout(timeout);
      tvScriptLoader = null;
      script.remove();
      reject(new Error('TradingView script failed'));
    };

    document.head.appendChild(script);
  });

  return tvScriptLoader;
}

export const LiveChartsView: React.FC<LiveChartsViewProps> = ({ isDark }) => {
  const {
    tickers,
    tickerList,
    candlesByPair,
    selectedChartPair,
    setSelectedChartPair,
    selectedChartTimeframe,
    setSelectedChartTimeframe,
    getSnapshot,
    connectionStatus,
    isLoading,
    reconnect,
  } = useMarket();

  const containerId = useId().replace(/:/g, '_');
  const tvWrapperRef = useRef<HTMLDivElement | null>(null);
  const [tvStatus, setTvStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [tvReloadSeed, setTvReloadSeed] = useState(0);
  const [goldCandleMeta, setGoldCandleMeta] = useState<Omit<GoldCandlesWithMeta, 'candles'> | null>(null);

  const liveTicker = tickers[selectedChartPair];
  const meta = getAssetMeta(selectedChartPair, liveTicker?.price);
  const snapshot = useMemo(
    () => getSnapshot(selectedChartPair, selectedChartTimeframe),
    [getSnapshot, selectedChartPair, selectedChartTimeframe, tickers, candlesByPair]
  );

  useEffect(() => {
    if (selectedChartPair !== 'XAUUSD') {
      setGoldCandleMeta(null);
      return;
    }
    let active = true;
    void fetchGoldCfdCandlesWithMeta(selectedChartTimeframe, 150)
      .then(({ candles: _c, ...rest }) => {
        if (active) setGoldCandleMeta(rest);
      })
      .catch(() => {
        // leave null; ticker metadata still displays
      });
    return () => {
      active = false;
    };
  }, [selectedChartPair, selectedChartTimeframe]);

  const mountWidget = useCallback(() => {
    if (!tvWrapperRef.current || !window.TradingView?.widget) return false;
    tvWrapperRef.current.innerHTML = '';
    const targetDiv = document.createElement('div');
    targetDiv.id = `tv_chart_${containerId}`;
    targetDiv.style.width = '100%';
    targetDiv.style.height = '100%';
    tvWrapperRef.current.appendChild(targetDiv);

    const intervalMap: Record<Timeframe, string> = {
      '5m': '5',
      '15m': '15',
      '1h': '60',
      '4h': '240',
      '1d': 'D',
    };

    new window.TradingView.widget({
      autosize: true,
      width: '100%',
      height: '100%',
      symbol: meta.tradingViewSymbol,
      interval: intervalMap[selectedChartTimeframe],
      timezone: 'Asia/Riyadh',
      theme: isDark ? 'dark' : 'light',
      style: '1',
      locale: 'ar_AE',
      enable_publishing: false,
      allow_symbol_change: true,
      hide_side_toolbar: false,
      container_id: targetDiv.id,
      studies: ['MASimple@tv-basicstudies', 'RSI@tv-basicstudies'],
    });
    return true;
  }, [containerId, isDark, meta.tradingViewSymbol, selectedChartTimeframe]);

  useEffect(() => {
    let cancelled = false;
    setTvStatus(window.TradingView?.widget ? 'ready' : 'loading');

    const handleCspViolation = (event: SecurityPolicyViolationEvent) => {
      const blocked = `${event.blockedURI} ${event.violatedDirective}`.toLowerCase();
      if (blocked.includes('tradingview') && !cancelled) {
        setTvStatus('error');
      }
    };
    document.addEventListener('securitypolicyviolation', handleCspViolation);

    loadTradingViewScript()
      .then(() => {
        if (cancelled) return;
        const ok = mountWidget();
        setTvStatus(ok ? 'ready' : 'error');
      })
      .catch(() => {
        if (!cancelled) setTvStatus('error');
      });

    return () => {
      cancelled = true;
      document.removeEventListener('securitypolicyviolation', handleCspViolation);
    };
  }, [mountWidget, selectedChartPair, tvReloadSeed]);

  const rsiColor = !snapshot
    ? 'text-slate-400'
    : snapshot.rsi14 >= 70
    ? 'text-[#EF4444]'
    : snapshot.rsi14 <= 30
    ? 'text-[#10B981]'
    : 'text-[#0055FF]';

  const trendLabel = !snapshot
    ? '—'
    : snapshot.trendBias === 'BULLISH'
    ? 'اتجاه صاعد مؤسسي'
    : snapshot.trendBias === 'BEARISH'
    ? 'اتجاه هابط مسيطر'
    : 'تذبذب عرضي متوازن';

  const quickTabs = CORE_SIGNAL_PAIRS.slice(0, 7);

  const quickPairDialOptions = useMemo<ConicalDialOption<AssetPair>[]>(() => {
    const list: AssetPair[] = quickTabs.includes(selectedChartPair)
      ? quickTabs
      : [selectedChartPair, ...quickTabs];
    return list.map((pair) => {
      const pMeta = getAssetMeta(pair);
      return {
        value: pair,
        label: pMeta.symbolLabel,
        sublabel: pMeta.isGold ? 'Gold CFD' : pMeta.displayName,
        tone: pMeta.isGold ? 'amber' : 'blue',
      };
    });
  }, [quickTabs, selectedChartPair]);

  const chartTfDialOptions = useMemo<ConicalDialOption<Timeframe>[]>(
    () => [
      { value: '15m', label: '15M', sublabel: 'مضاربة سريعة', tone: 'blue' },
      { value: '1h', label: '1H', sublabel: 'إطار ساعة', tone: 'blue' },
      { value: '4h', label: '4H', sublabel: 'اتجاه متوسط', tone: 'emerald' },
    ],
    []
  );

  return (
    <section className="space-y-6">
      {connectionStatus === 'disconnected' && (
        <ConnectionLostBanner onReconnect={reconnect} isLoading={isLoading} />
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display flex items-center gap-2.5">
            <TradingViewLogo className="w-7 h-5 text-[#0F172A] dark:text-white shrink-0" />
            <span>TradingView</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] mt-1">
            الرسوم البيانية المتقدمة من TradingView متزامنة مع أزواج الذهب والعملات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tickerList.length > 0 && (
            <select
              value={selectedChartPair}
              onChange={(e) => setSelectedChartPair(e.target.value)}
              aria-label="اختيار أي عملة من Binance و BingX"
              className="px-3 py-2.5 rounded-xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0055FF] cursor-pointer max-w-full"
            >
              {tickerList.slice(0, 120).map((t) => (
                <option key={t.pair} value={t.pair} className="dark:bg-[#121216]">
                  {t.symbolLabel} ({t.displayName})
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Interactive Conical Drum Controls for Chart Pair & Timeframe */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-5 md:gap-0 md:divide-x md:divide-x-reverse md:divide-slate-200/80 dark:md:divide-white/10">
        <div className="md:pl-5">
          <ConicalDrumDial
            title="الزوج السريع"
            options={quickPairDialOptions}
            value={selectedChartPair}
            onChange={setSelectedChartPair}
            size="sm"
            dir="ltr"
            ariaLabel="اختيار الزوج السريع بالبكرة المخروطية"
          />
        </div>
        <div className="md:pr-5 pt-4 md:pt-0 border-t md:border-t-0 border-slate-200/80 dark:border-white/10">
          <ConicalDrumDial
            title="الإطار الزمني للشارت"
            options={chartTfDialOptions}
            value={
              selectedChartTimeframe === '15m' ||
              selectedChartTimeframe === '1h' ||
              selectedChartTimeframe === '4h'
                ? selectedChartTimeframe
                : '1h'
            }
            onChange={setSelectedChartTimeframe}
            size="sm"
            dir="ltr"
            ariaLabel="اختيار الإطار الزمني للشارت بالبكرة المخروطية"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden flex flex-col">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AssetLogo pair={selectedChartPair} isGold={meta.isGold} size="sm" />
              <span
                className={`text-sm font-bold truncate ${
                  meta.isGold ? 'text-[#F59E0B]' : 'text-[#0F172A] dark:text-white'
                }`}
              >
                {meta.displayName} ({meta.symbolLabel})
              </span>
              <span className="text-sm font-bold text-[#0F172A] dark:text-white shrink-0 min-w-[88px] text-left">
                <LivePriceFlash price={liveTicker?.price} decimals={meta.decimals} />
              </span>
              {liveTicker && (
                <span
                  dir="ltr"
                  className={`font-mono-num tabular-nums text-xs font-semibold shrink-0 min-w-[56px] text-left ${
                    liveTicker.change24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                  }`}
                >
                  {liveTicker.change24h >= 0 ? '+' : ''}
                  {liveTicker.change24h.toFixed(2)}%
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#2962FF]/10 text-[#2962FF] text-xs font-bold">
                <TradingViewLogo className="w-4 h-3.5 shrink-0" />
                <span>TradingView</span>
              </span>
              <span
                dir="ltr"
                className="font-mono-num px-2.5 py-1 rounded-lg bg-[#0055FF]/10 text-[#0055FF] text-xs font-bold"
              >
                {selectedChartTimeframe.toUpperCase()}
              </span>
            </div>
          </div>

          {meta.isGold && (
            <div
              className={`px-4 sm:px-5 py-2 border-b text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                goldCandleMeta?.isStale || liveTicker?.isStale
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-[#FBBF24]'
                  : 'bg-[#F8FAFC] dark:bg-[#09090B] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  {goldCandleMeta?.isStale || liveTicker?.isStale
                    ? 'تنبيه: بيانات الذهب غير محدثة لحظياً (Stale Cache)'
                    : 'القراءة الفنية للذهب من العقود الآجلة GC=F — وشارت TradingView يعرض OANDA:XAUUSD'}
                </span>
              </div>
              <span dir="ltr" className="font-mono-num tabular-nums">
                آخر تحديث:{' '}
                {new Date(
                  goldCandleMeta?.lastUpdated ?? liveTicker?.lastUpdated ?? Date.now()
                ).toLocaleTimeString('en-GB')}
              </span>
            </div>
          )}

          <div className="relative w-full h-[440px] sm:h-[540px] bg-white dark:bg-[#09090B]">
            <div ref={tvWrapperRef} className="w-full h-full" />

            {tvStatus === 'loading' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white/95 dark:bg-[#09090B]/95 p-6 text-center pointer-events-none">
                <TradingViewLogo className="w-10 h-8 text-[#0F172A] dark:text-white" />
                <p className="text-xs font-semibold text-slate-600 dark:text-[#94A3B8]">
                  جاري تحميل شارت TradingView لزوج {meta.symbolLabel}...
                </p>
              </div>
            )}

            {tvStatus === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-white dark:bg-[#09090B] p-6 text-center">
                <TradingViewLogo className="w-10 h-8 text-[#0F172A] dark:text-white" />
                <p className="text-xs text-slate-600 dark:text-[#94A3B8] max-w-sm">
                  تعذر تحميل أداة TradingView حالياً. تأكد من اتصالك بالإنترنت أو أعد المحاولة.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    tvScriptLoader = null;
                    setTvReloadSeed((s) => s + 1);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>إعادة تحميل TradingView</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <aside className="xl:col-span-4 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 sm:p-5 flex flex-col justify-between gap-5 overflow-hidden">
          {!snapshot ? (
            <div className="space-y-4">
              <div className="h-6 w-1/2 rounded bg-slate-200 dark:bg-white/10" />
              <div className="h-20 rounded-xl bg-slate-100 dark:bg-white/5" />
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-white/5" />
              <div className="h-20 rounded-xl bg-slate-100 dark:bg-white/5" />
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-white/10">
                  <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                    القراءة الفنية المباشرة
                  </h2>
                  <span className="font-mono-num text-xs text-[#0055FF] font-semibold">
                    {selectedChartTimeframe}
                  </span>
                </div>

                <div className="mt-5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-[#94A3B8]">RSI (14)</span>
                    <span className={`font-mono-num tabular-nums font-bold text-sm ${rsiColor}`}>
                      {snapshot.rsi14}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F8FAFC] dark:bg-[#09090B] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        snapshot.rsi14 >= 70
                          ? 'bg-[#EF4444]'
                          : snapshot.rsi14 <= 30
                          ? 'bg-[#10B981]'
                          : 'bg-[#0055FF]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(5, snapshot.rsi14))}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] font-mono-num text-slate-400">
                    <span>30 بيعي</span>
                    <span>50 حياد</span>
                    <span>70 شرائي</span>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="text-slate-500 dark:text-[#94A3B8]">الاتجاه (EMA)</span>
                    <span
                      className={`font-semibold truncate ${
                        snapshot.trendBias === 'BULLISH'
                          ? 'text-[#10B981]'
                          : snapshot.trendBias === 'BEARISH'
                          ? 'text-[#EF4444]'
                          : 'text-[#F59E0B]'
                      }`}
                    >
                      {trendLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 rounded-xl p-2.5">
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">EMA 20</div>
                      <div className="font-mono-num tabular-nums text-[11px] sm:text-xs font-semibold text-[#0F172A] dark:text-white mt-0.5 truncate">
                        {formatPrice(snapshot.ema20, meta.decimals)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">EMA 50</div>
                      <div className="font-mono-num tabular-nums text-[11px] sm:text-xs font-semibold text-[#0F172A] dark:text-white mt-0.5 truncate">
                        {formatPrice(snapshot.ema50, meta.decimals)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] text-slate-500 dark:text-[#94A3B8]">EMA 200</div>
                      <div className="font-mono-num tabular-nums text-[11px] sm:text-xs font-semibold text-[#0F172A] dark:text-white mt-0.5 truncate">
                        {formatPrice(snapshot.ema200, meta.decimals)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-200 dark:border-white/10 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-[#94A3B8]">تذبذب ATR (14)</span>
                    <span className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white truncate">
                      {formatPrice(snapshot.atr14, meta.decimals)} ({snapshot.volatilityLabel})
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-[#94A3B8]">هيستوغرام MACD</span>
                    <span
                      dir="ltr"
                      className={`font-mono-num tabular-nums font-semibold ${
                        snapshot.macdHistogram >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {snapshot.macdHistogram >= 0 ? '+' : ''}
                      {snapshot.macdHistogram}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-[#94A3B8]">مقاومة السيولة</span>
                    <span className="font-mono-num tabular-nums font-semibold text-[#EF4444]">
                      ${formatPrice(snapshot.resistanceLevel, meta.decimals)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-[#94A3B8]">منطقة الطلب</span>
                    <span className="font-mono-num tabular-nums font-semibold text-[#10B981]">
                      ${formatPrice(snapshot.supportLevel, meta.decimals)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#0055FF]/8 border border-[#0055FF]/20 p-3.5 text-xs">
                <div className="font-semibold text-[#0055FF] mb-1">قراءة السيولة الحالية</div>
                <p className="text-slate-700 dark:text-slate-200 leading-relaxed break-words">
                  {snapshot.liquidityNote}
                </p>
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  );
};
