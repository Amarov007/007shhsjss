import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  Flame,
  Loader2,
  Newspaper,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { AssetPair, MarketNewsItem, MarketTicker, TradingSignal } from '../types/trading';
import { useMarket } from '../context/MarketContext';
import { formatPrice, getAssetMeta } from '../services/quantEngine';
import { AssetLogo } from './AssetLogo';
import { ConnectionLostBanner, LivePriceFlash } from './LivePriceFlash';
import { VoiceSearchInput } from './VoiceSearchInput';
import { TradingViewLogo } from './BrandIcons';
import { ConicalDialOption, ConicalDrumDial } from './ConicalDrumDial';

type MarketFilter = 'all' | 'favorites' | 'volume' | 'gainers' | 'losers' | 'bingx_binance';

const FAVORITES_KEY = 'alliance_favorite_pairs_v1';

const SPOTLIGHT_PAIRS: { pair: AssetPair; label: string; isGold?: boolean }[] = [
  { pair: 'XAUUSD', label: 'GOLD CFD (XAU/USD)', isGold: true },
  { pair: 'BTCUSDT', label: 'BTC' },
  { pair: 'ETHUSDT', label: 'ETH' },
  { pair: 'SOLUSDT', label: 'SOL' },
];

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((p) => (p === 'PAXGUSDT' ? 'XAUUSD' : p));
      }
    }
  } catch {
    // ignore storage errors
  }
  return ['XAUUSD', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
}

interface MarketsExplorerViewProps {
  onSelectAnalyzedSignal: (signal: TradingSignal) => void;
  onOpenChartPair: (pair: string) => void;
  onOpenNewsTab?: () => void;
  onNotify: (msg: string) => void;
}

function formatCompactVolume(vol: number | null | undefined): string {
  if (vol === null || vol === undefined || !Number.isFinite(vol)) return '-';
  if (vol >= 1_000_000_000) return `$${(vol / 1_000_000_000).toFixed(2)}B`;
  if (vol >= 1_000_000) return `$${(vol / 1_000_000).toFixed(1)}M`;
  if (vol >= 1_000) return `$${(vol / 1_000).toFixed(0)}K`;
  return `$${vol.toFixed(0)}`;
}

export const MarketsExplorerView: React.FC<MarketsExplorerViewProps> = ({
  onSelectAnalyzedSignal,
  onOpenChartPair,
  onOpenNewsTab,
  onNotify,
}) => {
  const {
    tickers,
    tickerList,
    newsItems,
    isLoading,
    connectionStatus,
    reconnect,
    analyzePairOnDemand,
  } = useMarket();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<MarketFilter>('all');
  const [visibleCount, setVisibleCount] = useState(50);
  const [analyzingPair, setAnalyzingPair] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);

  const toggleFavorite = (pair: string) => {
    setFavorites((prev) => {
      const next = prev.includes(pair) ? prev.filter((p) => p !== pair) : [pair, ...prev];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const newsByPair = useMemo(() => {
    const map: Record<string, MarketNewsItem | undefined> = {};
    SPOTLIGHT_PAIRS.forEach(({ pair }) => {
      map[pair] =
        newsItems.find((n) => n.relatedPairs.includes(pair)) ?? newsItems[0];
    });
    return map;
  }, [newsItems]);

  const filteredCoins = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = tickerList.filter((item) => {
      if (filter === 'favorites' && !favoriteSet.has(item.pair)) return false;
      if (filter === 'bingx_binance' && !item.exchanges.includes('BingX')) return false;
      if (filter === 'gainers' && item.change24h <= 0) return false;
      if (filter === 'losers' && item.change24h >= 0) return false;
      if (
        q &&
        !item.pair.toLowerCase().includes(q) &&
        !item.baseAsset.toLowerCase().includes(q) &&
        !item.displayName.toLowerCase().includes(q) &&
        !item.symbolLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (filter === 'gainers') {
      list = [...list].sort((a, b) => b.change24h - a.change24h);
    } else if (filter === 'losers') {
      list = [...list].sort((a, b) => a.change24h - b.change24h);
    } else if (filter === 'volume') {
      list = [...list].sort((a, b) => (b.volume24h ?? -1) - (a.volume24h ?? -1));
    }
    return list;
  }, [tickerList, search, filter, favoriteSet]);

  const displayedCoins = useMemo(
    () => filteredCoins.slice(0, visibleCount),
    [filteredCoins, visibleCount]
  );

  const handleAnalyzeCoin = async (ticker: MarketTicker) => {
    setAnalyzingPair(ticker.pair);
    const sig = await analyzePairOnDemand(ticker.pair, '1h');
    setAnalyzingPair(null);
    if (sig) {
      onSelectAnalyzedSignal(sig);
    } else {
      onNotify(`تعذر جلب بيانات الشموع لـ ${ticker.symbolLabel} حالياً.`);
    }
  };

  return (
    <section className="space-y-5">
      {connectionStatus === 'disconnected' && (
        <ConnectionLostBanner onReconnect={reconnect} isLoading={isLoading} />
      )}

      {/* BingX-Inspired Search & Header Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
            أسواق Binance و BingX المباشرة
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] mt-1">
            أسعار مباشرة لـ{' '}
            <strong className="font-mono-num tabular-nums text-[#0055FF]">
              {tickerList.length}
            </strong>{' '}
            زوج تداول.
          </p>
        </div>

        <div className="w-full lg:w-80">
          <VoiceSearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setVisibleCount(50);
            }}
            placeholder="بحث بالصوت أو النص: BTC, GOLD, SOL..."
            onNotify={onNotify}
          />
        </div>
      </div>

      {/* BingX Pro 2x2 Spotlight Market Cards with Live % + 1-Line Market News */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {SPOTLIGHT_PAIRS.map((spot) => {
          const ticker = tickers[spot.pair];
          const meta = getAssetMeta(spot.pair, ticker?.price);
          const isUp = (ticker?.change24h ?? 0) >= 0;
          const relatedNews = newsByPair[spot.pair];

          return (
            <div
              key={spot.pair}
              onClick={() => onOpenChartPair(spot.pair)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpenChartPair(spot.pair);
                }
              }}
              className="group rounded-2xl bg-white dark:bg-[#121216] border border-slate-200/90 dark:border-white/[0.09] hover:border-[#0055FF]/50 p-3.5 sm:p-4 space-y-2.5 transition-all cursor-pointer overflow-hidden"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <AssetLogo pair={spot.pair} isGold={spot.isGold ?? meta.isGold} size="md" />
                <div className="text-left min-w-0 flex-1">
                  <div
                    dir="ltr"
                    className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-white truncate text-right"
                  >
                    {spot.label}
                  </div>
                  <div
                    dir="ltr"
                    className={`font-mono-num tabular-nums text-xs sm:text-sm font-bold text-right mt-0.5 ${
                      ticker
                        ? isUp
                          ? 'text-[#10B981]'
                          : 'text-[#EF4444]'
                        : 'text-slate-400'
                    }`}
                  >
                    {ticker ? `${isUp ? '+' : ''}${ticker.change24h.toFixed(2)}%` : '—'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] text-slate-400">أحدث سعر</span>
                <span className="font-mono-num tabular-nums font-bold text-[#0F172A] dark:text-white h-5 flex items-center">
                  <LivePriceFlash price={ticker?.price} decimals={meta.decimals} />
                </span>
              </div>

              <div
                onClick={(e) => {
                  if (onOpenNewsTab) {
                    e.stopPropagation();
                    onOpenNewsTab();
                  }
                }}
                className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06] flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8] hover:text-[#0055FF] min-w-0"
              >
                <Newspaper className="w-3 h-3 text-[#0055FF] shrink-0" />
                <span className="truncate">
                  {relatedNews
                    ? relatedNews.arabicTitle
                    : 'متابعة حركة السيولة والتدفقات الفورية...'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Breaking News Ticker Strip Link */}
      {newsItems.length > 0 && onOpenNewsTab && (
        <button
          type="button"
          onClick={onOpenNewsTab}
          className="w-full rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 hover:border-[#0055FF]/40 px-4 py-2.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-lg bg-[#EF4444]/12 text-[#EF4444] text-[10px] font-bold inline-flex items-center gap-1 shrink-0">
              <Flame className="w-3 h-3" />
              <span>خبر مؤثر</span>
            </span>
            <span className="text-xs font-medium text-[#0F172A] dark:text-white truncate">
              {newsItems[0].arabicTitle}
            </span>
          </div>
          <span className="text-[11px] font-semibold text-[#0055FF] inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
            <span>كل الأخبار</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* Conical Market Filter Barrel */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3.5 sm:p-4">
        <ConicalDrumDial
          title="تصفية قائمة الأسواق"
          size="sm"
          options={
            [
              { value: 'all', label: 'جميع الأسواق', count: tickerList.length, tone: 'blue' },
              { value: 'favorites', label: 'المفضلة', count: favorites.length, tone: 'amber' },
              { value: 'volume', label: 'الأكثر سيولة', sublabel: 'حجم 24س', tone: 'blue' },
              { value: 'gainers', label: 'الرابحون', sublabel: 'أعلى صعود', tone: 'emerald' },
              { value: 'losers', label: 'الأكثر هبوطاً', sublabel: 'أعلى تراجع', tone: 'rose' },
              { value: 'bingx_binance', label: 'Binance · BingX', sublabel: 'الأزواج المشتركة', tone: 'blue' },
            ] as ConicalDialOption<MarketFilter>[]
          }
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setVisibleCount(50);
          }}
          ariaLabel="بكرة تصفية الأسواق المخروطية"
        />
      </div>

      {/* Loading / Empty / Content */}
      {isLoading && tickerList.length === 0 ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-16 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10"
            />
          ))}
        </div>
      ) : displayedCoins.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
          لا توجد عملات مطابقة للبحث أو التصفية الحالية.
        </div>
      ) : (
        <>
          {/* Mobile BingX Pro Clean List (< md) — Matches Screenshot Layout */}
          <div className="md:hidden rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
            {/* BingX Column Headers (RTL: Name right | Last Price middle | 24h Change left) */}
            <div className="grid grid-cols-12 items-center px-3.5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
              <div className="col-span-5 text-right">الاسم</div>
              <div className="col-span-4 text-left pl-2">أحدث سعر</div>
              <div className="col-span-3 text-left">تغير 24سا</div>
            </div>

            <div className="divide-y divide-slate-200/80 dark:divide-white/[0.07]">
              {displayedCoins.map((item) => {
                const isUp = item.change24h >= 0;
                const isAnalyzing = analyzingPair === item.pair;
                const isFav = favoriteSet.has(item.pair);

                return (
                  <div key={item.pair} className="px-3.5 py-3 space-y-2">
                    <div className="grid grid-cols-12 items-center gap-1.5">
                      {/* Right: Circular Logo + Bold Symbol + Muted Name */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenChartPair(item.pair)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenChartPair(item.pair);
                          }
                        }}
                        className="col-span-5 flex items-center gap-2.5 min-w-0 cursor-pointer"
                      >
                        <AssetLogo pair={item.pair} isGold={item.isGold} size="md" />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#0F172A] dark:text-white truncate font-mono-num">
                            {item.baseAsset === 'PAXG' ? 'GOLD' : item.baseAsset}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                            {item.displayName}
                          </div>
                        </div>
                      </div>

                      {/* Middle: Tabular Live Price + Compact Volume */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenChartPair(item.pair)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenChartPair(item.pair);
                          }
                        }}
                        className="col-span-4 text-left pl-1 min-w-0 cursor-pointer"
                      >
                        <div className="text-sm font-bold text-[#0F172A] dark:text-white h-6 flex items-center justify-end font-mono-num tabular-nums">
                          <LivePriceFlash price={item.price} decimals={item.decimals} prefix="" />
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono-num tabular-nums text-[11px] text-slate-400 dark:text-[#94A3B8] text-right truncate"
                        >
                          Vol {formatCompactVolume(item.volume24h)}
                        </div>
                      </div>

                      {/* Left: Solid BingX Green / Red Rounded Tabular % Block */}
                      <div className="col-span-3 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleAnalyzeCoin(item)}
                          disabled={isAnalyzing}
                          dir="ltr"
                          className={`min-w-[80px] py-2 px-2 rounded-lg text-white font-mono-num tabular-nums text-xs font-bold text-center transition-opacity cursor-pointer disabled:opacity-70 ${
                            isUp
                              ? 'bg-[#10B981] hover:bg-[#0ea572]'
                              : 'bg-[#EF4444] hover:bg-[#dc2626]'
                          }`}
                        >
                          {isAnalyzing ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" />
                          ) : (
                            `${isUp ? '+' : ''}${item.change24h.toFixed(2)}%`
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Subtle Compact Action Strip */}
                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(item.pair)}
                        className={`inline-flex items-center gap-1 cursor-pointer ${
                          isFav ? 'text-[#F59E0B] font-semibold' : 'text-slate-400'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                        <span>{isFav ? 'في المفضلة' : 'تفضيل'}</span>
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenChartPair(item.pair)}
                          className="px-2 py-1 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#94A3B8] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <TradingViewLogo className="w-3.5 h-3 shrink-0" />
                          <span>TradingView</span>
                        </button>
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          onClick={() => handleAnalyzeCoin(item)}
                          className="px-2 py-1 rounded-lg bg-[#0055FF]/10 text-[#0055FF] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>تحليل فوري</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Desktop Institutional BingX-Style Table (md+) */}
          <div className="hidden md:block rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#09090B]">
                    <th className="py-3 px-4 font-medium w-[235px]">الاسم والزوج</th>
                    <th className="py-3 px-4 font-medium w-[125px]">المنصات</th>
                    <th className="py-3 px-4 font-medium w-[140px]">أحدث سعر</th>
                    <th className="py-3 px-4 font-medium w-[120px]">تغير 24سا</th>
                    <th className="py-3 px-4 font-medium w-[165px]">أعلى / أدنى 24س</th>
                    <th className="py-3 px-4 font-medium w-[115px]">حجم 24س</th>
                    <th className="py-3 px-4 font-medium w-[170px]">الإجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                  {displayedCoins.map((item) => {
                    const isUp = item.change24h >= 0;
                    const isAnalyzing = analyzingPair === item.pair;
                    const isFav = favoriteSet.has(item.pair);

                    return (
                      <tr
                        key={item.pair}
                        className="hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => toggleFavorite(item.pair)}
                              aria-label="إضافة للمفضلة"
                              className={`p-1 rounded-md shrink-0 cursor-pointer ${
                                isFav
                                  ? 'text-[#F59E0B]'
                                  : 'text-slate-300 dark:text-slate-600 hover:text-[#F59E0B]'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                            </button>
                            <AssetLogo pair={item.pair} isGold={item.isGold} size="md" />
                            <div className="min-w-0">
                              <div className="font-bold text-[#0F172A] dark:text-white truncate font-mono-num">
                                {item.pair === 'XAUUSD' ? 'XAU/USD (CFD)' : item.symbolLabel}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                                {item.displayName}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono-num text-[11px] text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                          {item.exchanges.join(' · ')}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#0F172A] dark:text-white whitespace-nowrap font-mono-num tabular-nums">
                          <LivePriceFlash price={item.price} decimals={item.decimals} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            dir="ltr"
                            className={`inline-block min-w-[82px] text-center py-1.5 px-2.5 rounded-lg font-mono-num tabular-nums font-bold text-white ${
                              isUp ? 'bg-[#10B981]' : 'bg-[#EF4444]'
                            }`}
                          >
                            {isUp ? '+' : ''}
                            {item.change24h.toFixed(2)}%
                          </span>
                        </td>
                        <td
                          dir="ltr"
                          className="py-3 px-4 font-mono-num tabular-nums text-slate-500 dark:text-[#94A3B8] text-right whitespace-nowrap"
                        >
                          ${formatPrice(item.high24h, item.decimals)} / ${formatPrice(item.low24h, item.decimals)}
                        </td>
                        <td className="py-3 px-4 font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white whitespace-nowrap">
                          {formatCompactVolume(item.volume24h)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isAnalyzing}
                              onClick={() => handleAnalyzeCoin(item)}
                              className="px-3 py-1.5 rounded-lg bg-[#0055FF]/10 hover:bg-[#0055FF] text-[#0055FF] hover:text-white font-semibold transition-all active:scale-[0.98] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              {isAnalyzing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                              )}
                              <span>تحليل فوري</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenChartPair(item.pair)}
                              title="فتح في TradingView"
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:text-[#2962FF] hover:border-[#2962FF] transition-colors cursor-pointer"
                            >
                              <TradingViewLogo className="w-4 h-3.5 shrink-0" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {filteredCoins.length > visibleCount && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + 60)}
                className="px-6 py-2.5 rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] text-xs font-semibold text-[#0F172A] dark:text-white hover:border-[#0055FF] transition-all cursor-pointer"
              >
                رؤية المزيد ({filteredCoins.length - visibleCount} عملة متبقية)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
