import React, { useCallback, useMemo, useState } from 'react';
import { Clock, Lock, RefreshCw, TrendingUp, Zap } from 'lucide-react';
import {
  SignalTier,
  Timeframe,
  TradeReadiness,
  TradeStrength,
  TradingSignal,
  TradingStyle,
} from '../types/trading';
import { useAuth } from '../context/AuthContext';
import { useMarket } from '../context/MarketContext';
import {
  classifyTradingStyleByTimeframe,
  getTradeClassification,
} from '../services/quantEngine';
import { SignalCard } from './SignalCard';
import { ConnectionLostBanner, LivePriceFlash } from './LivePriceFlash';
import { BingxCtaButton } from './BingxCtaButton';
import { SignalsConicalFilterConsole } from './TimeframeDialBar';
import { VipCrownedButton } from './VipCrownedButton';

type ReadinessFilter = 'ALL' | TradeReadiness;
type StrengthFilter = 'ALL' | TradeStrength;

interface SignalsDeskViewProps {
  tierScope: SignalTier;
  forcedStyle?: TradingStyle;
  title: string;
  subtitle: string;
  onSelectSignal: (signal: TradingSignal) => void;
  onCopySuccess: (msg: string) => void;
  onOpenAuth?: () => void;
  onGoToPaidSection?: () => void;
}

export const SignalsDeskView: React.FC<SignalsDeskViewProps> = ({
  tierScope,
  forcedStyle,
  title,
  subtitle,
  onSelectSignal,
  onCopySuccess,
  onOpenAuth,
  onGoToPaidSection,
}) => {
  const {
    user,
    isAdmin,
    hasProAccess,
    freeAccessStatus,
    deleteCustomSignal,
  } = useAuth();
  const {
    signals,
    tickers,
    candlesByPair,
    isLoading,
    connectionStatus,
    reconnect,
    refreshSignals,
  } = useMarket();

  const [readinessFilter, setReadinessFilter] = useState<ReadinessFilter>('ALL');
  const [strengthFilter, setStrengthFilter] = useState<StrengthFilter>('ALL');
  const [timeframeFilter, setTimeframeFilter] = useState<'all' | Timeframe>('all');

  const activeStyle = forcedStyle ?? 'ALL';
  const showFreeTrialStatus = tierScope === 'FREE' && !hasProAccess && !isAdmin;
  const isFreeLocked = showFreeTrialStatus && freeAccessStatus.isFreeExpired;

  // Automatic candle-timeframe classification (5m/15m -> SCALP, 1h/4h/1d -> SWING)
  const resolveCandleTradingStyle = useCallback(
    (sig: TradingSignal): TradingStyle => {
      const pairCandles = candlesByPair[sig.pair];
      if (sig.timeframe === '15m' || sig.timeframe === '5m') {
        if (
          !pairCandles ||
          (pairCandles[sig.timeframe]?.length ?? 0) > 0 ||
          (pairCandles['15m']?.length ?? 0) > 0
        ) {
          return 'SCALP';
        }
      }
      if (sig.timeframe === '1h' || sig.timeframe === '4h' || sig.timeframe === '1d') {
        if (
          !pairCandles ||
          (pairCandles[sig.timeframe]?.length ?? 0) > 0 ||
          (pairCandles['1h']?.length ?? 0) > 0 ||
          (pairCandles['4h']?.length ?? 0) > 0
        ) {
          return 'SWING';
        }
      }
      return sig.tradingStyle ?? classifyTradingStyleByTimeframe(sig.timeframe);
    },
    [candlesByPair]
  );

  const scopedSignals = useMemo(() => {
    return signals.filter((sig) => {
      if (sig.tier !== tierScope) return false;
      const derivedStyle = resolveCandleTradingStyle(sig);
      if (forcedStyle && derivedStyle !== forcedStyle) return false;
      return true;
    });
  }, [signals, tierScope, forcedStyle, resolveCandleTradingStyle]);

  const classificationCounts = useMemo(() => {
    let ready = 0;
    let pending = 0;
    let expired = 0;
    let strong = 0;
    let weak = 0;
    let scalp = 0;
    let swing = 0;

    scopedSignals.forEach((sig) => {
      const style = resolveCandleTradingStyle(sig);
      if (style === 'SCALP') scalp += 1;
      else swing += 1;

      const c = getTradeClassification(sig, tickers[sig.pair]?.price);
      if (c.readiness === 'READY_ENTRY') ready += 1;
      else if (c.readiness === 'PENDING_ORDER') pending += 1;
      else expired += 1;

      if (c.strength === 'STRONG') strong += 1;
      else weak += 1;
    });

    return { total: scopedSignals.length, ready, pending, expired, strong, weak, scalp, swing };
  }, [scopedSignals, tickers, resolveCandleTradingStyle]);

  const filteredSignals = useMemo(() => {
    const list = scopedSignals.filter((sig) => {
      if (timeframeFilter !== 'all' && sig.timeframe !== timeframeFilter) return false;

      const classification = getTradeClassification(sig, tickers[sig.pair]?.price);
      if (readinessFilter !== 'ALL' && classification.readiness !== readinessFilter) {
        return false;
      }
      if (strengthFilter !== 'ALL' && classification.strength !== strengthFilter) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return b.confluenceScore - a.confluenceScore;
    });
  }, [
    scopedSignals,
    timeframeFilter,
    readinessFilter,
    strengthFilter,
    tickers,
  ]);

  const scalpSignals = useMemo(
    () => filteredSignals.filter((s) => resolveCandleTradingStyle(s) === 'SCALP'),
    [filteredSignals, resolveCandleTradingStyle]
  );

  const swingSignals = useMemo(
    () => filteredSignals.filter((s) => resolveCandleTradingStyle(s) === 'SWING'),
    [filteredSignals, resolveCandleTradingStyle]
  );

  const activeCount = useMemo(
    () =>
      scopedSignals.filter(
        (s) => s.status === 'ACTIVE' || s.status === 'TP1_HIT' || s.status === 'TP2_HIT'
      ).length,
    [scopedSignals]
  );

  const avgConfluence = useMemo(() => {
    if (scopedSignals.length === 0) return null;
    const sum = scopedSignals.reduce((acc, s) => acc + s.confluenceScore, 0);
    return Math.round(sum / scopedSignals.length);
  }, [scopedSignals]);

  const goldTicker = tickers.XAUUSD;
  const btcTicker = tickers.BTCUSDT;

  const availableTimeframes: ('all' | Timeframe)[] =
    activeStyle === 'SCALP'
      ? ['all', '5m', '15m']
      : activeStyle === 'SWING'
      ? ['all', '1h', '4h', '1d']
      : ['all', '5m', '15m', '1h', '4h', '1d'];

  return (
    <div className="space-y-6">
      {connectionStatus === 'disconnected' && (
        <ConnectionLostBanner onReconnect={reconnect} isLoading={isLoading} />
      )}

      {showFreeTrialStatus && !isFreeLocked && (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-[#0055FF]/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Clock className="w-4 h-4 text-[#0055FF] shrink-0" />
            <span className="text-slate-600 dark:text-[#94A3B8]">
              الخطة المجانية الشهرية نشطة — متبقي{' '}
              <strong className="font-mono-num tabular-nums text-[#0F172A] dark:text-white">
                {freeAccessStatus.daysRemaining}
              </strong>{' '}
              يوم من أصل <span className="font-mono-num tabular-nums">30</span> يوماً.
            </span>
          </div>
          {onGoToPaidSection && (
            <VipCrownedButton
              variant="cta"
              label="ترقية فورية إلى VIP"
              onClick={onGoToPaidSection}
              className="!px-4 !py-2 !text-xs"
            />
          )}
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] mt-1 max-w-2xl">
            {subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => (connectionStatus === 'disconnected' ? reconnect() : refreshSignals())}
          className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121216] text-[#0F172A] dark:text-white hover:border-[#0055FF] transition-all active:scale-[0.98] flex items-center gap-2 whitespace-nowrap self-start cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>تحديث التوصيات</span>
        </button>
      </div>

      {/* Live 4-Column Structural KPI Strip (Zero Layout Shift) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3.5 sm:p-4 min-w-0 overflow-hidden [contain:layout_style]">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
            الذهب الفوري XAU/USD (CFD)
          </div>
          <div className="mt-1.5 h-7 flex items-baseline justify-between gap-2 overflow-hidden whitespace-nowrap">
            <span className="font-mono-num tabular-nums text-sm sm:text-lg font-bold text-[#F59E0B] truncate">
              <LivePriceFlash price={goldTicker?.price} decimals={2} />
            </span>
            {goldTicker && (
              <span
                dir="ltr"
                className={`font-mono-num tabular-nums text-[11px] sm:text-xs font-semibold shrink-0 text-left ${
                  goldTicker.change24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {goldTicker.change24h >= 0 ? '+' : ''}
                {goldTicker.change24h.toFixed(2)}%
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3.5 sm:p-4 min-w-0 overflow-hidden [contain:layout_style]">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
            بيتكوين BTC/USDT
          </div>
          <div className="mt-1.5 h-7 flex items-baseline justify-between gap-2 overflow-hidden whitespace-nowrap">
            <span className="font-mono-num tabular-nums text-sm sm:text-lg font-bold text-[#0F172A] dark:text-white truncate">
              <LivePriceFlash price={btcTicker?.price} decimals={2} />
            </span>
            {btcTicker && (
              <span
                dir="ltr"
                className={`font-mono-num tabular-nums text-[11px] sm:text-xs font-semibold shrink-0 text-left ${
                  btcTicker.change24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {btcTicker.change24h >= 0 ? '+' : ''}
                {btcTicker.change24h.toFixed(2)}%
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3.5 sm:p-4 min-w-0 overflow-hidden [contain:layout_style]">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
            {forcedStyle === 'SCALP'
              ? 'صفقات السكالب النشطة'
              : forcedStyle === 'SWING'
              ? 'صفقات السوينغ النشطة'
              : 'التوصيات النشطة'}
          </div>
          <div className="mt-1.5 h-7 flex items-baseline justify-between gap-2 overflow-hidden whitespace-nowrap">
            <span className="font-mono-num tabular-nums text-sm sm:text-lg font-bold text-[#0F172A] dark:text-white">
              {isLoading ? '—' : activeCount}
            </span>
            <span className="text-[11px] sm:text-xs text-[#0055FF] font-medium whitespace-nowrap shrink-0">
              تتبع مباشر
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3.5 sm:p-4 min-w-0 overflow-hidden [contain:layout_style]">
          <div className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
            متوسط التوافق الفني
          </div>
          <div className="mt-1.5 h-7 flex items-baseline justify-between gap-2 overflow-hidden whitespace-nowrap">
            <span className="font-mono-num tabular-nums text-sm sm:text-lg font-bold text-[#10B981]">
              {avgConfluence !== null ? `${avgConfluence}%` : '—'}
            </span>
            <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
              مؤشر توافق فني (غير مختبر تاريخياً)
            </span>
          </div>
        </div>
      </div>

      <BingxCtaButton variant="card" />

      {/* 3-Barrel Synchronized Conical Filter Console */}
      <SignalsConicalFilterConsole
        readiness={readinessFilter}
        onChangeReadiness={setReadinessFilter}
        strength={strengthFilter}
        onChangeStrength={setStrengthFilter}
        timeframe={timeframeFilter}
        onChangeTimeframe={setTimeframeFilter}
        availableTimeframes={availableTimeframes}
        counts={classificationCounts}
      />

      {/* Signals Display: Locked if 30-Day Free Trial Expired, else Scalp & Swing Sections */}
      {isFreeLocked ? (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-[#F59E0B]/40 p-6 sm:p-10 text-center max-w-2xl mx-auto space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#F59E0B]/12 text-[#F59E0B] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] dark:text-white font-display">
              انتهت صلاحية الخطة المجانية الشهرية (30 يوماً)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] leading-relaxed">
              انتهت مدة الخطة المجانية. يمكنك طلب التجديد من الإدارة أو الترقية لباقة VIP.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {!user && onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-5 py-2.5 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold transition-all active:scale-[0.98] cursor-pointer"
              >
                تسجيل الدخول
              </button>
            )}

            {onGoToPaidSection && (
              <VipCrownedButton
                variant="cta"
                label="الترقية إلى باقة VIP عبر USDT"
                onClick={onGoToPaidSection}
              />
            )}
          </div>
        </div>
      ) : isLoading && scopedSignals.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-72 rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-4"
            >
              <div className="flex justify-between">
                <div className="h-10 w-36 rounded-xl bg-slate-200 dark:bg-white/10" />
                <div className="h-10 w-24 rounded-xl bg-slate-200 dark:bg-white/10" />
              </div>
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-white/5" />
              <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-white/10" />
            </div>
          ))}
        </div>
      ) : filteredSignals.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-12 text-center">
          <p className="text-sm text-slate-600 dark:text-[#94A3B8]">
            {connectionStatus === 'disconnected'
              ? 'تعذر استخلاص توصيات جديدة لعدم توفر اتصال مباشر بمزود البيانات.'
              : 'لا توجد توصيات مطابقة لخيارات التصنيف والبحث الحالية.'}
          </p>
          <button
            type="button"
            onClick={() => {
              if (connectionStatus === 'disconnected') {
                reconnect();
              } else {
                setReadinessFilter('ALL');
                setStrengthFilter('ALL');
                setTimeframeFilter('all');
              }
            }}
            className="mt-4 px-4 py-2 text-xs font-semibold rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white transition-all active:scale-[0.98] cursor-pointer"
          >
            {connectionStatus === 'disconnected' ? 'إعادة الاتصال الآن' : 'إعادة ضبط التصفية'}
          </button>
        </div>
      ) : activeStyle === 'ALL' ? (
        <div className="space-y-8">
          {scalpSignals.length > 0 && (
            <section className="space-y-4">
              <div className="rounded-2xl bg-white dark:bg-[#121216] border border-[#0055FF]/30 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#0055FF]/10 text-[#0055FF] flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-white font-display truncate">
                      قسم صفقات السكالب السريعة (Scalp)
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                      مُصنفة تلقائياً على إطارات 5m و 15m بأهداف سريعة ووقف خسارة مضبوط هيكلياً.
                    </p>
                  </div>
                </div>
                <span className="font-mono-num tabular-nums text-xs font-bold text-[#0055FF] shrink-0">
                  {scalpSignals.length} صفقات
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {scalpSignals.map((sig) => (
                  <SignalCard
                    key={sig.id}
                    signal={sig}
                    livePrice={tickers[sig.pair]?.price}
                    onSelectSignal={onSelectSignal}
                    onCopySuccess={onCopySuccess}
                    onDeleteCustom={deleteCustomSignal}
                  />
                ))}
              </div>
            </section>
          )}

          {swingSignals.length > 0 && (
            <section className="space-y-4">
              <div className="rounded-2xl bg-white dark:bg-[#121216] border border-[#F59E0B]/30 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#F59E0B]/10 text-[#F59E0B] flex items-center justify-center shrink-0">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-white font-display truncate">
                      قسم صفقات السوينغ الهيكلية (Swing)
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                      مُصنفة تلقائياً على إطارات 1h و 4h بتأكيد الاتجاه العام وأهداف ممتدة.
                    </p>
                  </div>
                </div>
                <span className="font-mono-num tabular-nums text-xs font-bold text-[#F59E0B] shrink-0">
                  {swingSignals.length} صفقات
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {swingSignals.map((sig) => (
                  <SignalCard
                    key={sig.id}
                    signal={sig}
                    livePrice={tickers[sig.pair]?.price}
                    onSelectSignal={onSelectSignal}
                    onCopySuccess={onCopySuccess}
                    onDeleteCustom={deleteCustomSignal}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredSignals.map((sig) => (
            <SignalCard
              key={sig.id}
              signal={sig}
              livePrice={tickers[sig.pair]?.price}
              onSelectSignal={onSelectSignal}
              onCopySuccess={onCopySuccess}
              onDeleteCustom={deleteCustomSignal}
            />
          ))}
        </div>
      )}
    </div>
  );
};
