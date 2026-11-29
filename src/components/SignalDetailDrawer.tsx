import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  BellRing,
  Check,
  Copy,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import { TradingSignal } from '../types/trading';
import { useAuth } from '../context/AuthContext';
import { formatPrice, getAssetMeta, getTradeClassification } from '../services/quantEngine';
import { copyTextWithFallback } from '../utils/safeUrl';
import { LivePriceFlash } from './LivePriceFlash';
import { AssetLogo } from './AssetLogo';
import { CopyValueButton } from './CopyValueButton';
import { TradingViewLogo } from './BrandIcons';

interface SignalDetailDrawerProps {
  signal: TradingSignal | null;
  livePrice: number | undefined;
  hasAlert: boolean;
  onToggleAlert: (signalId: string) => void;
  onClose: () => void;
  onCopySuccess: (msg: string) => void;
  onOpenChart: (signal: TradingSignal) => void;
}

export const SignalDetailDrawer: React.FC<SignalDetailDrawerProps> = ({
  signal,
  livePrice,
  hasAlert,
  onToggleAlert,
  onClose,
  onCopySuccess,
  onOpenChart,
}) => {
  const { pushSignalToTelegramBot } = useAuth();
  const [copied, setCopied] = useState(false);
  const [pushingBot, setPushingBot] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!signal) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [signal, onClose]);

  if (!signal) return null;

  const meta = getAssetMeta(signal.pair, livePrice ?? signal.entryMid);
  const decimals = meta.decimals;
  const isBuy = signal.direction === 'BUY';
  const current = livePrice ?? signal.entryMid;
  const classification = getTradeClassification(signal, livePrice);

  const totalSpan = Math.abs(signal.tp3 - signal.stopLoss) || 1;
  const rawProgress = isBuy
    ? ((current - signal.stopLoss) / totalSpan) * 100
    : ((signal.stopLoss - current) / totalSpan) * 100;
  const progressPct = Math.min(100, Math.max(0, rawProgress));

  const entryPosPct = isBuy
    ? ((signal.entryMid - signal.stopLoss) / totalSpan) * 100
    : ((signal.stopLoss - signal.entryMid) / totalSpan) * 100;

  const distToTp1Pct = isBuy
    ? ((signal.tp1 - current) / current) * 100
    : ((current - signal.tp1) / current) * 100;

  const handleCopy = async () => {
    const dirAr = isBuy ? 'شراء (BUY)' : 'بيع (SELL)';
    const text = [
      `Alliance-strategy | ${signal.displayName} (${signal.symbolLabel})`,
      `الاتجاه: ${dirAr} · الإطار: ${signal.timeframe}`,
      `نطاق الدخول: ${formatPrice(signal.entryMin, decimals)} - ${formatPrice(signal.entryMax, decimals)}`,
      `TP1: ${formatPrice(signal.tp1, decimals)} | TP2: ${formatPrice(signal.tp2, decimals)} | TP3: ${formatPrice(signal.tp3, decimals)}`,
      `SL: ${formatPrice(signal.stopLoss, decimals)}`,
      `العائد إلى المخاطرة: ${signal.riskReward}`,
    ].join('\n');

    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopied(true);
      onCopySuccess('تم نسخ تفاصيل التوصية جاهزة للتنفيذ.');
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } else {
      onCopySuccess('تعذر النسخ التلقائي — يمكنك نسخ التفاصيل يدوياً.');
    }
  };

  const handlePushToBot = async () => {
    if (pushingBot) return;
    setPushingBot(true);
    try {
      const res = await pushSignalToTelegramBot(signal, decimals);
      if (!res.success) {
        onCopySuccess(res.error ?? 'يرجى ربط حسابك ببوت تيليغرام من صفحة حسابي أولاً.');
        return;
      }
      onCopySuccess(res.message ?? 'تم إرسال التوصية إلى بوت تيليغرام بنجاح.');
    } finally {
      setPushingBot(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-[2px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        aria-label="تفاصيل التوصية"
        className="relative z-10 w-full max-w-lg h-full bg-white dark:bg-[#09090B] border-r border-slate-200 dark:border-white/10 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AssetLogo pair={signal.pair} isGold={signal.isGold} size="md" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display truncate">
                  {signal.displayName}
                </h2>
                <span className="font-mono-num tabular-nums text-xs text-slate-500 dark:text-[#94A3B8] shrink-0">
                  {signal.symbolLabel}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                <span>{signal.signalType}</span>
                <span>·</span>
                <span className="font-mono-num tabular-nums">{signal.timeframe}</span>
                <span>·</span>
                <span className={isBuy ? 'text-[#10B981] font-semibold' : 'text-[#EF4444] font-semibold'}>
                  {isBuy ? 'شراء BUY' : 'بيع SELL'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق (ESC)"
            className="p-2 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white transition-colors active:scale-[0.98] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3 bg-[#F8FAFC] dark:bg-[#121216]">
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                  classification.readiness === 'READY_ENTRY'
                    ? 'bg-[#10B981]/12 text-[#10B981] border-[#10B981]/30'
                    : classification.readiness === 'PENDING_ORDER'
                    ? 'bg-[#F59E0B]/12 text-[#F59E0B] border-[#F59E0B]/30'
                    : 'bg-slate-200/70 dark:bg-white/10 text-slate-500 dark:text-[#94A3B8] border-slate-300 dark:border-white/15'
                }`}
              >
                {classification.readinessLabel}
              </span>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                  classification.strength === 'STRONG'
                    ? 'bg-[#0055FF]/12 text-[#0055FF] border-[#0055FF]/30'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-[#94A3B8] border-slate-200 dark:border-white/10'
                }`}
              >
                صفقة {classification.strengthLabel}
              </span>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              {signal.status === 'SL_HIT' && signal.slAfterTp1
                ? 'SL بعد TP1 · '
                : ''}
              {classification.readinessReason}
            </span>
          </div>

          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-[136px] flex-1">
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">السعر اللحظي المباشر</div>
                <div className="text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-white mt-0.5 h-8 flex items-center font-mono-num tabular-nums overflow-hidden">
                  <LivePriceFlash price={livePrice} decimals={decimals} />
                </div>
              </div>
              <div className="text-left shrink-0 min-w-[112px]">
                <div className="text-xs text-slate-500 dark:text-[#94A3B8]">المسافة إلى TP1</div>
                <div
                  dir="ltr"
                  className={`font-mono-num tabular-nums text-sm font-bold mt-1 flex items-center justify-end gap-1 ${
                    distToTp1Pct <= 0 ? 'text-[#10B981]' : 'text-[#0055FF]'
                  }`}
                >
                  {isBuy ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                  {distToTp1Pct <= 0 ? 'تحقق TP1' : `${distToTp1Pct.toFixed(2)}%`}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-[#94A3B8] gap-2">
                <span dir="ltr" className="text-[#EF4444] truncate">SL {formatPrice(signal.stopLoss, decimals)}</span>
                <span className="shrink-0">الدخول</span>
                <span dir="ltr" className="text-[#10B981] truncate">TP3 {formatPrice(signal.tp3, decimals)}</span>
              </div>
              <div className="relative h-2.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-500 dark:bg-white/50 z-10"
                  style={{ left: `${Math.min(95, Math.max(5, entryPosPct))}%` }}
                />
                <div
                  className={`h-full transition-all duration-300 ${
                    progressPct >= entryPosPct ? 'bg-[#10B981]' : 'bg-[#EF4444]'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Exact Levels Grid with Professional Copy Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3.5 min-w-0">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                  نطاق الدخول (Min / Max)
                </span>
                <div className="flex items-center gap-1">
                  <CopyValueButton
                    value={formatPrice(signal.entryMin, decimals)}
                    label="الحد الأدنى للدخول"
                    onCopied={onCopySuccess}
                  />
                  <CopyValueButton
                    value={formatPrice(signal.entryMax, decimals)}
                    label="الحد الأقصى للدخول"
                    onCopied={onCopySuccess}
                  />
                </div>
              </div>
              <div
                dir="ltr"
                className="font-mono-num tabular-nums text-base font-bold text-[#0F172A] dark:text-white mt-1.5 text-right truncate"
              >
                {formatPrice(signal.entryMin, decimals)} — {formatPrice(signal.entryMax, decimals)}
              </div>
              <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-slate-200/80 dark:border-white/10 text-[11px]">
                <span className="text-slate-500 dark:text-[#94A3B8]">
                  متوسط الدخول:{' '}
                  <strong dir="ltr" className="font-mono-num tabular-nums text-[#0F172A] dark:text-white">
                    {formatPrice(signal.entryMid, decimals)}
                  </strong>
                </span>
                <CopyValueButton
                  value={formatPrice(signal.entryMid, decimals)}
                  label="نقطة الدخول الوسطى"
                  onCopied={onCopySuccess}
                  showText
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#121216] border border-[#EF4444]/25 p-3.5 min-w-0 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                  وقف الخسارة (SL)
                </span>
                <CopyValueButton
                  value={formatPrice(signal.stopLoss, decimals)}
                  label="وقف الخسارة SL"
                  onCopied={onCopySuccess}
                  size="sm"
                  showText
                />
              </div>
              <div
                dir="ltr"
                className="font-mono-num tabular-nums text-lg font-bold text-[#EF4444] mt-1.5 text-right truncate"
              >
                {formatPrice(signal.stopLoss, decimals)}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#121216] border border-[#10B981]/25 p-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                  الهدف الأول (TP1)
                </span>
                <CopyValueButton
                  value={formatPrice(signal.tp1, decimals)}
                  label="الهدف الأول TP1"
                  onCopied={onCopySuccess}
                  size="sm"
                  showText
                />
              </div>
              <div
                dir="ltr"
                className="font-mono-num tabular-nums text-base font-bold text-[#10B981] mt-1.5 text-right truncate"
              >
                {formatPrice(signal.tp1, decimals)}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#121216] border border-[#10B981]/25 p-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                  الهدف الثاني (TP2)
                </span>
                <CopyValueButton
                  value={formatPrice(signal.tp2, decimals)}
                  label="الهدف الثاني TP2"
                  onCopied={onCopySuccess}
                  size="sm"
                  showText
                />
              </div>
              <div
                dir="ltr"
                className="font-mono-num tabular-nums text-base font-bold text-[#10B981] mt-1.5 text-right truncate"
              >
                {formatPrice(signal.tp2, decimals)}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#121216] border border-[#10B981]/25 p-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                  الهدف الثالث (TP3)
                </span>
                <CopyValueButton
                  value={formatPrice(signal.tp3, decimals)}
                  label="الهدف الثالث TP3"
                  onCopied={onCopySuccess}
                  size="sm"
                  showText
                />
              </div>
              <div
                dir="ltr"
                className="font-mono-num tabular-nums text-base font-bold text-[#10B981] mt-1.5 text-right truncate"
              >
                {formatPrice(signal.tp3, decimals)}
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#121216] border border-[#0055FF]/25 p-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
                  العائد / التوافق
                </span>
                <CopyValueButton
                  value={signal.riskReward}
                  label="نسبة العائد للمخاطرة"
                  onCopied={onCopySuccess}
                  size="sm"
                  showText
                />
              </div>
              <div
                dir="ltr"
                className="font-mono-num tabular-nums text-base font-bold text-[#0055FF] mt-1.5 text-right truncate"
              >
                {signal.riskReward} · {signal.confluenceScore}%
              </div>
              <div className="text-[10px] text-slate-500 dark:text-[#94A3B8] mt-1">
                مؤشر توافق فني (غير مختبر تاريخياً) · Indicator agreement score, not backtested
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#0F172A] dark:text-white">
                القراءة الفنية ومنطقة السيولة
              </div>
              <span
                className={`text-[11px] font-bold ${
                  signal.tradingStyle === 'SCALP' ? 'text-[#0055FF]' : 'text-[#F59E0B]'
                }`}
              >
                {signal.tradingStyle === 'SCALP' ? 'صفقة سكالب سريعة' : 'صفقة سوينغ هيكلية'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8] break-words">
              {signal.rationale}
            </p>
            {signal.confluenceFactors && signal.confluenceFactors.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
                  نقاط التأكيد (
                  <span className="font-mono-num tabular-nums">
                    {signal.confluenceFactors.length}
                  </span>{' '}
                  عوامل):
                </div>
                <ul className="space-y-1 text-xs text-[#0F172A] dark:text-white">
                  {signal.confluenceFactors.map((factor, idx) => (
                    <li key={idx} className="flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                      <span className="break-words">{factor}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F8FAFC] dark:bg-[#121216] border-b border-slate-200 dark:border-white/10 text-xs font-bold text-[#0F172A] dark:text-white">
              المؤشرات الفنية اللحظية
            </div>
            <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs">
              {signal.supertrendBias && (
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">
                    اتجاه Supertrend <span className="font-mono-num tabular-nums">(10,3)</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`font-semibold inline-flex items-center gap-1 ${
                        signal.supertrendBias === 'BULLISH' ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      <span>{signal.supertrendBias === 'BULLISH' ? 'مسار صاعد' : 'مسار هابط'}</span>
                      {signal.supertrendLevel && (
                        <span dir="ltr" className="font-mono-num tabular-nums">
                          ({formatPrice(signal.supertrendLevel, decimals)})
                        </span>
                      )}
                    </span>
                    {signal.supertrendLevel && (
                      <CopyValueButton
                        value={formatPrice(signal.supertrendLevel, decimals)}
                        label="مستوى Supertrend"
                        onCopied={onCopySuccess}
                      />
                    )}
                  </div>
                </div>
              )}
              {signal.chopIndex !== undefined && (
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">
                    مؤشر نقاء الاتجاه CHOP <span className="font-mono-num tabular-nums">(14)</span>
                  </span>
                  <span
                    className={`font-semibold inline-flex items-center gap-1 ${
                      signal.chopIndex < 46
                        ? 'text-[#10B981]'
                        : signal.chopIndex <= 60
                        ? 'text-[#0055FF]'
                        : 'text-[#F59E0B]'
                    }`}
                  >
                    <span dir="ltr" className="font-mono-num tabular-nums">
                      {signal.chopIndex}
                    </span>
                    <span>
                      ({signal.chopIndex < 46 ? 'اتجاهي قوي' : signal.chopIndex <= 60 ? 'متوازن' : 'نطاق متذبذب'})
                    </span>
                  </span>
                </div>
              )}
              {signal.obvBias && (
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">تدفق السيولة OBV</span>
                  <span
                    className={`font-semibold ${
                      signal.obvBias === 'BULLISH'
                        ? 'text-[#10B981]'
                        : signal.obvBias === 'BEARISH'
                        ? 'text-[#EF4444]'
                        : 'text-slate-500 dark:text-[#94A3B8]'
                    }`}
                  >
                    {signal.obvBias === 'BULLISH'
                      ? 'تجميع سيولة صاعد'
                      : signal.obvBias === 'BEARISH'
                      ? 'تصريف سيولة هابط'
                      : 'محايد'}
                  </span>
                </div>
              )}
              {signal.fvgDetected && (
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">فجوة القيمة العادلة (FVG)</span>
                  <span className="font-semibold text-[#0055FF]">
                    تم رصد فجوة سيولة هيكلية متوافقة
                  </span>
                </div>
              )}
              {signal.stochRsiK !== undefined && (
                <div className="px-4 py-2.5 flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">StochRSI (14,14)</span>
                  <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                    {signal.stochRsiK}
                  </span>
                </div>
              )}
              {signal.fibZone && (
                <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">نطاق السيولة (فيبوناتشي)</span>
                  <span className="font-semibold text-[#0055FF]">
                    {signal.fibZone}
                  </span>
                </div>
              )}
              {signal.adx !== undefined && (
                <div className="px-4 py-2.5 flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">قوة الاتجاه ADX (14)</span>
                  <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0055FF]">
                    {signal.adx}
                  </span>
                </div>
              )}
              {signal.vwap !== undefined && (
                <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">متوسط السيولة VWAP</span>
                  <div className="flex items-center gap-1.5">
                    <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                      {formatPrice(signal.vwap, decimals)}
                    </span>
                    <CopyValueButton
                      value={formatPrice(signal.vwap, decimals)}
                      label="مستوى VWAP"
                      onCopied={onCopySuccess}
                    />
                  </div>
                </div>
              )}
              {signal.volumeRatio !== undefined && (
                <div className="px-4 py-2.5 flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-[#94A3B8]">زخم السيولة (Volume Ratio)</span>
                  <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#10B981]">
                    {signal.volumeRatio}x
                  </span>
                </div>
              )}
              <div className="px-4 py-2.5 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">RSI (14)</span>
                <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                  {signal.indicators.rsi}
                </span>
              </div>
              <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">EMA (20 / 50 / 200)</span>
                <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                  {formatPrice(signal.indicators.ema20, decimals)} / {formatPrice(signal.indicators.ema50, decimals)} / {formatPrice(signal.indicators.ema200, decimals)}
                </span>
              </div>
              <div className="px-4 py-2.5 flex justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">MACD (12,26,9)</span>
                <span
                  dir="ltr"
                  className={`font-mono-num tabular-nums font-semibold ${
                    signal.indicators.macdHistogram >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                  }`}
                >
                  {signal.indicators.macdHistogram >= 0 ? '+' : ''}
                  {signal.indicators.macdHistogram}
                </span>
              </div>
              <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">بولينجر (Upper / Lower)</span>
                <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                  {formatPrice(signal.indicators.bbUpper, decimals)} / {formatPrice(signal.indicators.bbLower, decimals)}
                </span>
              </div>
              <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">تذبذب ATR (14)</span>
                <div className="flex items-center gap-1.5">
                  <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                    {formatPrice(signal.indicators.atr, decimals)}
                  </span>
                  <CopyValueButton
                    value={formatPrice(signal.indicators.atr, decimals)}
                    label="تذبذب ATR"
                    onCopied={onCopySuccess}
                  />
                </div>
              </div>
              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-[#94A3B8]">دعم / مقاومة السيولة</span>
                <div className="flex items-center gap-1.5">
                  <span dir="ltr" className="font-mono-num tabular-nums font-semibold text-[#0F172A] dark:text-white">
                    {formatPrice(signal.indicators.supportLevel, decimals)} / {formatPrice(signal.indicators.resistanceLevel, decimals)}
                  </span>
                  <CopyValueButton
                    value={formatPrice(signal.indicators.supportLevel, decimals)}
                    label="مستوى الدعم"
                    onCopied={onCopySuccess}
                  />
                  <CopyValueButton
                    value={formatPrice(signal.indicators.resistanceLevel, decimals)}
                    label="مستوى المقاومة"
                    onCopied={onCopySuccess}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="p-3.5 sm:p-4 border-t border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#121216] grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="py-2.5 px-3 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
          </button>

          <button
            type="button"
            disabled={pushingBot}
            onClick={handlePushToBot}
            className="py-2.5 px-3 rounded-xl border border-[#0055FF]/35 bg-[#0055FF]/10 hover:bg-[#0055FF] text-[#0055FF] hover:text-white disabled:opacity-60 text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            {pushingBot ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>إرسال للبوت</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleAlert(signal.id)}
            className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
              hasAlert
                ? 'border-[#0055FF] bg-[#0055FF]/10 text-[#0055FF]'
                : 'border-slate-200 dark:border-white/10 text-[#0F172A] dark:text-white hover:border-[#0055FF]'
            }`}
          >
            {hasAlert ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
            <span>{hasAlert ? 'تنبيه مفعل' : 'تنبيه'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenChart(signal);
            }}
            className="py-2.5 px-3 rounded-xl border border-slate-200 dark:border-white/10 text-[#0F172A] dark:text-white hover:border-[#0055FF] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <TradingViewLogo className="w-4 h-3.5 shrink-0" />
            <span>TradingView</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
