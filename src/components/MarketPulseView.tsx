import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Flame, Newspaper } from 'lucide-react';
import { useMarket } from '../context/MarketContext';
import { CORE_SIGNAL_PAIRS } from '../services/marketDataService';
import { getAssetMeta } from '../services/quantEngine';
import { getSafeHttpUrl } from '../utils/safeUrl';
import { ConnectionLostBanner, LivePriceFlash } from './LivePriceFlash';
import { AssetLogo } from './AssetLogo';
import { FearGreedGauge } from './FearGreedGauge';

interface MarketPulseViewProps {
  isDark: boolean;
}

interface SessionSpec {
  id: string;
  name: string;
  city: string;
  openHourUtc: number;
  closeHourUtc: number;
  liquidityNote: string;
}

const SESSIONS: SessionSpec[] = [
  {
    id: 'sydney',
    name: 'جلسة سيدني',
    city: 'أستراليا',
    openHourUtc: 22,
    closeHourUtc: 7,
    liquidityNote: 'سيولة الافتتاح وتداولات أزواج المحيط الهادئ',
  },
  {
    id: 'tokyo',
    name: 'جلسة طوكيو',
    city: 'آسيا',
    openHourUtc: 0,
    closeHourUtc: 9,
    liquidityNote: 'تجميع سيولة الذهب وتحديد النطاق الآسيوي',
  },
  {
    id: 'london',
    name: 'جلسة لندن',
    city: 'أوروبا',
    openHourUtc: 8,
    closeHourUtc: 17,
    liquidityNote: 'افتتاح السيولة المؤسسية الأوروبية',
  },
  {
    id: 'newyork',
    name: 'جلسة نيويورك',
    city: 'أمريكا الشمالية',
    openHourUtc: 13,
    closeHourUtc: 22,
    liquidityNote: 'ذروة سيولة الذهب XAU/USD والبيانات الأمريكية',
  },
];

function computeSessionState(spec: SessionSpec, now: Date): {
  isOpen: boolean;
  countdown: string;
  nextLabel: string;
} {
  const dayOfWeek = now.getUTCDay(); // 0 = Sunday, 6 = Saturday
  const isWeekend = dayOfWeek === 0 || (dayOfWeek === 6 && now.getUTCHours() >= 21);

  if (isWeekend) {
    return {
      isOpen: false,
      countdown: 'عطلة أسبوعية',
      nextLabel: 'تفتح الأحد 22:00 UTC',
    };
  }

  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const utcSeconds = now.getUTCSeconds();
  const currentSec = utcMinutes * 60 + utcSeconds;

  const openSec = spec.openHourUtc * 3600;
  const closeSec = spec.closeHourUtc * 3600;
  const daySec = 24 * 3600;

  let isOpen = false;
  if (openSec < closeSec) {
    isOpen = currentSec >= openSec && currentSec < closeSec;
  } else {
    isOpen = currentSec >= openSec || currentSec < closeSec;
  }

  let remainingSec = 0;
  if (isOpen) {
    remainingSec =
      closeSec > currentSec ? closeSec - currentSec : daySec - currentSec + closeSec;
  } else {
    remainingSec =
      openSec > currentSec ? openSec - currentSec : daySec - currentSec + openSec;
  }

  const hrs = Math.floor(remainingSec / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    isOpen,
    countdown: `${pad(hrs)}:${pad(mins)}:${pad(secs)}`,
    nextLabel: isOpen ? 'تغلق خلال' : 'تفتح خلال',
  };
}

export const MarketPulseView: React.FC<MarketPulseViewProps> = ({ isDark }) => {
  const {
    fearGreed,
    fearGreedError,
    tickers,
    newsItems,
    getSnapshot,
    connectionStatus,
    isLoading,
    reconnect,
  } = useMarket();
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const sessionStates = useMemo(
    () => SESSIONS.map((s) => ({ ...s, state: computeSessionState(s, now) })),
    [now]
  );

  const londonOpen = sessionStates.find((s) => s.id === 'london')?.state.isOpen;
  const nyOpen = sessionStates.find((s) => s.id === 'newyork')?.state.isOpen;
  const isOverlap = Boolean(londonOpen && nyOpen);

  const snapshots = useMemo(
    () =>
      CORE_SIGNAL_PAIRS.slice(0, 12)
        .map((pair) => getSnapshot(pair, '1h'))
        .filter((s): s is NonNullable<typeof s> => Boolean(s)),
    [getSnapshot, tickers]
  );

  return (
    <section className="space-y-6">
      {connectionStatus === 'disconnected' && (
        <ConnectionLostBanner onReconnect={reconnect} isLoading={isLoading} />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
            الجلسات العالمية ومؤشر الخوف والطمع
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] mt-1">
            مواقيت السيولة ومقياس معنويات السوق المباشر.
          </p>
        </div>

        <div className="min-w-[144px] text-center text-xs font-mono-num tabular-nums text-slate-600 dark:text-[#94A3B8] bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 px-3.5 py-2 rounded-xl self-start">
          توقيت UTC: {now.toISOString().slice(11, 19)}
        </div>
      </div>

      {isOverlap && (
        <div className="rounded-2xl bg-[#0055FF]/8 border border-[#0055FF]/25 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="font-semibold text-[#0055FF]">
            تداخل جلستي لندن ونيويورك نشط الآن
          </span>
          <span className="text-slate-600 dark:text-[#94A3B8]">
            ذروة السيولة المؤسسية وأعلى حجم تداول للذهب XAU/USD.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {sessionStates.map((item) => (
          <div
            key={item.id}
            className={`rounded-2xl bg-white dark:bg-[#121216] border p-4 sm:p-5 flex flex-col justify-between gap-4 overflow-hidden ${
              item.state.isOpen
                ? 'border-[#10B981]/40'
                : 'border-slate-200 dark:border-white/10'
            }`}
          >
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-[#0F172A] dark:text-white truncate">
                  {item.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">{item.city}</p>
              </div>
              <span
                className={`text-xs font-semibold shrink-0 ${
                  item.state.isOpen ? 'text-[#10B981]' : 'text-slate-400'
                }`}
              >
                {item.state.isOpen ? 'مفتوحة الآن' : 'مغلقة'}
              </span>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
                {item.state.nextLabel}
              </span>
              <span className="font-mono-num tabular-nums text-sm font-bold text-[#0F172A] dark:text-white shrink-0" dir="ltr">
                {item.state.countdown}
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed break-words">
              {item.liquidityNote}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 flex flex-col">
          <FearGreedGauge
            fearGreed={fearGreed}
            error={fearGreedError}
            isDark={isDark}
            onRetry={reconnect}
          />
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10">
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
              خريطة السيولة والزخم للأصول الرئيسية
            </h2>
          </div>

          <div className="overflow-x-auto flex-1">
            {snapshots.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
                {connectionStatus === 'disconnected'
                  ? 'انقطع الاتصال بمزود البيانات المباشر.'
                  : 'جاري تحميل بيانات السيولة من Binance...'}
              </div>
            ) : (
              <table className="w-full table-fixed text-right text-xs min-w-[580px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#09090B]">
                    <th className="py-3 px-4 font-medium w-[125px]">الأصل</th>
                    <th className="py-3 px-4 font-medium w-[120px]">السعر المباشر</th>
                    <th className="py-3 px-4 font-medium w-[95px]">التغير 24س</th>
                    <th className="py-3 px-4 font-medium w-[80px]">RSI (14)</th>
                    <th className="py-3 px-4 font-medium w-[80px]">التذبذب</th>
                    <th className="py-3 px-4 font-medium w-[110px]">منطقة السيولة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                  {snapshots.map((snap) => {
                    const t = tickers[snap.pair];
                    const meta = getAssetMeta(snap.pair, t?.price ?? snap.price);
                    const isUp = (t?.change24h ?? 0) >= 0;
                    return (
                      <tr
                        key={snap.pair}
                        className="hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <AssetLogo pair={snap.pair} isGold={meta.isGold} size="sm" />
                            <span className={meta.isGold ? 'text-[#F59E0B]' : 'text-[#0F172A] dark:text-white'}>
                              {meta.symbolLabel}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#0F172A] dark:text-white whitespace-nowrap">
                          <LivePriceFlash price={t?.price ?? snap.price} decimals={meta.decimals} />
                        </td>
                        <td
                          dir="ltr"
                          className={`py-3 px-4 font-mono-num tabular-nums font-semibold text-right whitespace-nowrap ${
                            isUp ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }`}
                        >
                          {t ? `${isUp ? '+' : ''}${t.change24h.toFixed(2)}%` : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                          {snap.rsi14}
                        </td>
                        <td className="py-3 px-4 text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
                          {snap.volatilityLabel}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              snap.trendBias === 'BULLISH'
                                ? 'text-[#10B981]'
                                : snap.trendBias === 'BEARISH'
                                ? 'text-[#EF4444]'
                                : 'text-[#F59E0B]'
                            }`}
                          >
                            {snap.trendBias === 'BULLISH'
                              ? 'تجميع شرائي'
                              : snap.trendBias === 'BEARISH'
                              ? 'تصريف بيعي'
                              : 'نطاق عرضي'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Live High-Impact Market News Strip */}
      {newsItems.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-[#0055FF]" />
              <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
                أهم الأخبار اللحظية المؤثرة على السيولة
              </h2>
            </div>
            <span className="font-mono-num tabular-nums text-xs text-slate-500 dark:text-[#94A3B8]">
              تحديث آلي مستمر
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {newsItems.slice(0, 4).map((item) => {
              const safeUrl = getSafeHttpUrl(item.url);
              if (!safeUrl) return null;
              return (
                <a
                  key={item.id}
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 hover:border-[#0055FF]/50 p-3.5 space-y-1.5 transition-colors block"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        item.impact === 'HIGH'
                          ? 'text-[#EF4444]'
                          : item.sentiment === 'BULLISH'
                          ? 'text-[#10B981]'
                          : 'text-[#0055FF]'
                      }`}
                    >
                      {item.impact === 'HIGH' && <Flame className="w-3 h-3" />}
                      <span>{item.categoryLabel}</span>
                    </span>
                    <span className="font-mono-num text-slate-400 inline-flex items-center gap-1">
                      <span>{item.source}</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#0F172A] dark:text-white line-clamp-2">
                    {item.arabicTitle}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] line-clamp-1">
                    {item.arabicSummary}
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
