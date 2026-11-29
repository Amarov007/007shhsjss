import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ExternalLink,
  Flame,
  Newspaper,
  RefreshCw,
} from 'lucide-react';
import { AssetPair } from '../types/trading';
import { useMarket } from '../context/MarketContext';
import { getAssetMeta } from '../services/quantEngine';
import { getSafeHttpUrl } from '../utils/safeUrl';
import { AssetLogo } from './AssetLogo';
import { EconomicCalendarWidget } from './EconomicCalendarWidget';
import { TradingViewLogo } from './BrandIcons';
import { SlidingTabRail } from './SlidingTabRail';

type NewsFilter = 'all' | 'high' | 'macro_gold' | 'crypto';

interface MarketNewsViewProps {
  onOpenChartPair: (pair: AssetPair) => void;
  onNotify: (msg: string) => void;
}

function formatTimeAgoArabic(ts: number): string {
  const diffMin = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `منذ ${diffH} س`;
  return `منذ ${Math.floor(diffH / 24)} ي`;
}

export const MarketNewsView: React.FC<MarketNewsViewProps> = ({ onOpenChartPair, onNotify }) => {
  const { newsItems, isNewsLoading, newsError, refreshNews } = useMarket();
  const [filter, setFilter] = useState<NewsFilter>('all');

  const filteredNews = useMemo(() => {
    return newsItems.filter((item) => {
      if (filter === 'high') return item.impact === 'HIGH';
      if (filter === 'macro_gold') {
        return item.relatedPairs.includes('XAUUSD') || item.categoryLabel.includes('الذهب');
      }
      if (filter === 'crypto') {
        return (
          item.relatedPairs.includes('BTCUSDT') ||
          item.relatedPairs.includes('ETHUSDT') ||
          item.relatedPairs.includes('SOLUSDT')
        );
      }
      return true;
    });
  }, [newsItems, filter]);

  const highImpactCount = useMemo(
    () => newsItems.filter((n) => n.impact === 'HIGH').length,
    [newsItems]
  );

  const bullishCount = useMemo(
    () => newsItems.filter((n) => n.sentiment === 'BULLISH').length,
    [newsItems]
  );
  const bearishCount = useMemo(
    () => newsItems.filter((n) => n.sentiment === 'BEARISH').length,
    [newsItems]
  );

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
            الأخبار اللحظية المؤثرة على الأسواق
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] mt-1">
            أخبار الذهب والماكرو والعملات الرقمية المؤثرة على الأسواق.
          </p>
        </div>

        <button
          type="button"
          onClick={() => refreshNews()}
          disabled={isNewsLoading}
          className="px-4 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 self-start cursor-pointer transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isNewsLoading ? 'animate-spin' : ''}`} />
          <span>{isNewsLoading ? 'جاري التحديث...' : 'تحديث الأخبار الآن'}</span>
        </button>
      </div>

      {/* Live Economic Calendar with countdowns & audio alerts */}
      <EconomicCalendarWidget onNotify={onNotify} />

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">الأخبار المرصودة الآن</div>
          <div className="font-mono-num tabular-nums text-2xl font-bold text-[#0F172A] dark:text-white mt-1">
            {newsItems.length}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">أخبار عالية التأثير على السيولة</div>
          <div className="font-mono-num tabular-nums text-2xl font-bold text-[#F59E0B] mt-1">
            {highImpactCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">مؤشر نبرة الأخبار</div>
          <div className="font-mono-num tabular-nums text-base sm:text-lg font-bold mt-1.5 flex items-center gap-3">
            <span className="text-[#10B981]">إيجابي: {bullishCount}</span>
            <span className="text-slate-300 dark:text-white/15">|</span>
            <span className="text-[#EF4444]">سلبي: {bearishCount}</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <SlidingTabRail
        items={[
          { id: 'all', label: 'كل الأخبار', badge: newsItems.length },
          { id: 'high', label: 'عالي التأثير', badge: highImpactCount, tone: 'rose' },
          { id: 'macro_gold', label: 'الذهب XAU والماكرو', tone: 'amber' },
          { id: 'crypto', label: 'BTC · ETH · SOL' },
        ]}
        value={filter}
        onChange={setFilter}
        ariaLabel="تصنيف الأخبار اللحظية"
        variant="panel"
        size="sm"
      />

      {/* Feed Content */}
      {isNewsLoading && newsItems.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-44 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10"
            />
          ))}
        </div>
      ) : newsError && newsItems.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-10 text-center space-y-3">
          <Newspaper className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-xs text-[#EF4444]">تعذر الاتصال بمزود الأخبار اللحظية حالياً.</p>
          <button
            type="button"
            onClick={() => refreshNews()}
            className="px-4 py-2 rounded-xl bg-[#0055FF] text-white text-xs font-semibold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
          لا توجد أخبار مطابقة لهذا التصنيف حالياً.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredNews.map((item) => {
            const impactBadge =
              item.impact === 'HIGH'
                ? 'bg-[#EF4444]/12 text-[#EF4444] border-[#EF4444]/30'
                : item.impact === 'MEDIUM'
                ? 'bg-[#F59E0B]/12 text-[#D97706] dark:text-[#F59E0B] border-[#F59E0B]/30'
                : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-[#94A3B8] border-slate-200 dark:border-white/10';

            const sentimentStyle =
              item.sentiment === 'BULLISH'
                ? {
                    label: 'إيجابي صاعد',
                    className: 'bg-[#10B981]/12 text-[#10B981]',
                    icon: <ArrowUpRight className="w-3.5 h-3.5" />,
                  }
                : item.sentiment === 'BEARISH'
                ? {
                    label: 'سلبي هابط',
                    className: 'bg-[#EF4444]/12 text-[#EF4444]',
                    icon: <ArrowDownRight className="w-3.5 h-3.5" />,
                  }
                : {
                    label: 'تأثير متوازن',
                    className: 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-[#94A3B8]',
                    icon: null,
                  };

            return (
              <article
                key={item.id}
                className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 sm:p-5 flex flex-col justify-between gap-3.5 hover:border-[#0055FF]/45 transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold ${impactBadge}`}
                      >
                        {item.impact === 'HIGH' && <Flame className="w-3 h-3" />}
                        <span>
                          {item.impact === 'HIGH'
                            ? 'تأثير مرتفع'
                            : item.impact === 'MEDIUM'
                            ? 'تأثير متوسط'
                            : 'متابعة'}
                        </span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold ${sentimentStyle.className}`}
                      >
                        {sentimentStyle.icon}
                        <span>{sentimentStyle.label}</span>
                      </span>
                      <span className="text-[11px] font-semibold text-[#0055FF]">
                        {item.categoryLabel}
                      </span>
                    </div>

                    <span className="font-mono-num tabular-nums text-[11px] text-slate-400">
                      {item.source} · {formatTimeAgoArabic(item.publishedAt)}
                    </span>
                  </div>

                  <h2 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-white leading-snug">
                    {item.arabicTitle}
                  </h2>

                  <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed">
                    {item.arabicSummary}
                  </p>

                  {item.arabicTitle !== item.title && (
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono-num text-slate-400 dark:text-slate-500 line-clamp-1"
                    >
                      {item.title}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.relatedPairs.slice(0, 3).map((pair) => {
                      const meta = getAssetMeta(pair);
                      return (
                        <button
                          key={pair}
                          type="button"
                          onClick={() => onOpenChartPair(pair)}
                          className="px-2 py-1 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 hover:border-[#0055FF] text-[11px] font-semibold text-[#0F172A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <AssetLogo pair={pair} isGold={meta.isGold} size="sm" />
                          <span className="font-mono-num">{meta.symbolLabel}</span>
                          <TradingViewLogo className="w-3.5 h-3 text-[#0F172A] dark:text-white shrink-0" />
                        </button>
                      );
                    })}
                  </div>

                  {getSafeHttpUrl(item.url) && (
                    <a
                      href={getSafeHttpUrl(item.url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-[#0055FF] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>المصدر الكامل</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
