import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  Copy,
  Pin,
  Trash2,
} from 'lucide-react';
import { SignalStatus, TradingSignal } from '../types/trading';
import { formatPrice, getAssetMeta, getTradeClassification } from '../services/quantEngine';
import { useAuth } from '../context/AuthContext';
import { LivePriceFlash } from './LivePriceFlash';
import { AssetLogo } from './AssetLogo';

interface SignalCardProps {
  signal: TradingSignal;
  livePrice: number | undefined;
  onSelectSignal: (signal: TradingSignal) => void;
  onCopySuccess: (msg: string) => void;
  onDeleteCustom?: (signalId: string) => void;
}

type CopyFieldKey = 'entry' | 'sl' | 'tp1' | 'tp2' | 'tp3';

function getStatusMeta(
  status: SignalStatus,
  slAfterTp1?: boolean
): { label: string; colorClass: string } {
  switch (status) {
    case 'TP1_HIT':
      return { label: 'تحقق TP1', colorClass: 'text-[#10B981]' };
    case 'TP2_HIT':
      return { label: 'تحقق TP2', colorClass: 'text-[#10B981]' };
    case 'TP3_HIT':
      return { label: 'اكتملت الأهداف', colorClass: 'text-[#10B981]' };
    case 'SL_HIT':
      return {
        label: slAfterTp1 ? 'SL بعد TP1' : 'وقف الخسارة',
        colorClass: 'text-[#EF4444]',
      };
    default:
      return { label: 'قيد المتابعة', colorClass: 'text-[#0055FF]' };
  }
}

function formatRelativeArabicTime(timestamp: number): string {
  const diffMin = Math.max(1, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `منذ ${diffHours} س`;
  return `منذ ${Math.floor(diffHours / 24)} ي`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return true;
  } catch {
    return false;
  }
}

const SignalCardComponent: React.FC<SignalCardProps> = ({
  signal,
  livePrice,
  onSelectSignal,
  onCopySuccess,
  onDeleteCustom,
}) => {
  const { isAdmin } = useAuth();
  const [copiedFull, setCopiedFull] = useState(false);
  const [copiedField, setCopiedField] = useState<CopyFieldKey | null>(null);
  const fieldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fullTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (fieldTimerRef.current) clearTimeout(fieldTimerRef.current);
      if (fullTimerRef.current) clearTimeout(fullTimerRef.current);
    };
  }, []);

  const meta = getAssetMeta(signal.pair, livePrice ?? signal.entryMid);
  const decimals = meta.decimals;
  const isBuy = signal.direction === 'BUY';
  const statusMeta = getStatusMeta(signal.status, signal.slAfterTp1);
  const classification = getTradeClassification(signal, livePrice);

  const handleCopyPriceBox = async (
    e: React.MouseEvent,
    field: CopyFieldKey,
    value: string,
    label: string
  ) => {
    e.stopPropagation();
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedField(field);
      onCopySuccess(`تم نسخ ${label}: ${value}`);
      if (fieldTimerRef.current) clearTimeout(fieldTimerRef.current);
      fieldTimerRef.current = setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2000);
    } else {
      onCopySuccess('تعذر النسخ التلقائي — تأكد من صلاحيات الحافظة في المتصفح.');
    }
  };

  const handleCopySignal = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const dirAr = isBuy ? 'شراء (BUY)' : 'بيع (SELL)';
    const text = [
      `Alliance-strategy | ${signal.displayName} (${signal.symbolLabel})`,
      `التصنيف: ${classification.readinessLabel} · القوة: ${classification.strengthLabel}`,
      `الاتجاه: ${dirAr} · الإطار: ${signal.timeframe}`,
      `نطاق الدخول: ${formatPrice(signal.entryMin, decimals)} - ${formatPrice(signal.entryMax, decimals)}`,
      `TP1: ${formatPrice(signal.tp1, decimals)} | TP2: ${formatPrice(signal.tp2, decimals)} | TP3: ${formatPrice(signal.tp3, decimals)}`,
      `SL: ${formatPrice(signal.stopLoss, decimals)}`,
      `العائد للمخاطرة: ${signal.riskReward}`,
    ].join('\n');

    await copyTextToClipboard(text);
    setCopiedFull(true);
    onCopySuccess('تم نسخ تفاصيل التوصية جاهزة للتنفيذ.');
    if (fullTimerRef.current) clearTimeout(fullTimerRef.current);
    fullTimerRef.current = setTimeout(() => setCopiedFull(false), 2000);
  };

  const progressSteps = [
    { key: 'ACTIVE', label: 'الدخول', reached: true },
    {
      key: 'TP1',
      label: 'TP1',
      reached:
        signal.status === 'TP1_HIT' ||
        signal.status === 'TP2_HIT' ||
        signal.status === 'TP3_HIT',
    },
    {
      key: 'TP2',
      label: 'TP2',
      reached: signal.status === 'TP2_HIT' || signal.status === 'TP3_HIT',
    },
    {
      key: 'TP3',
      label: 'TP3',
      reached: signal.status === 'TP3_HIT',
    },
  ];

  const readinessBadge =
    classification.readiness === 'READY_ENTRY'
      ? {
          label: 'صالحة',
          dotClass: 'bg-[#10B981]',
          boxClass:
            'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25',
        }
      : classification.readiness === 'PENDING_ORDER'
      ? {
          label: 'أمر معلق',
          dotClass: 'bg-[#F59E0B]',
          boxClass:
            'bg-[#F59E0B]/12 text-[#D97706] dark:text-[#FBBF24] border-[#F59E0B]/30',
        }
      : {
          label: 'منتهية',
          dotClass: 'bg-slate-400',
          boxClass:
            'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-[#94A3B8] border-slate-200 dark:border-white/10',
        };

  const strengthClass =
    classification.strength === 'STRONG'
      ? 'bg-[#0055FF]/10 text-[#0055FF] border-[#0055FF]/25'
      : 'bg-[#F59E0B]/10 text-[#D97706] dark:text-[#FBBF24] border-[#F59E0B]/25';

  const entryRangeValue = `${formatPrice(signal.entryMin, decimals)} - ${formatPrice(
    signal.entryMax,
    decimals
  )}`;

  return (
    <article
      onClick={() => onSelectSignal(signal)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectSignal(signal);
        }
      }}
      className={`group overflow-hidden [contain:layout_style] rounded-2xl bg-white dark:bg-[#121216] border transition-all duration-200 p-4 sm:p-5 flex flex-col gap-3.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0055FF] shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] dark:shadow-none hover:shadow-[0_12px_28px_-12px_rgba(0,85,255,0.18)] ${
        signal.isPinned
          ? 'border-[#0055FF]/60 hover:border-[#0055FF]'
          : 'border-slate-200/90 dark:border-white/[0.09] hover:border-[#0055FF]/55'
      }`}
    >
      {/* Top Row: Asset Identity & Fixed-Width Live Price */}
      <div className="flex items-start justify-between gap-2.5 min-w-0">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <AssetLogo pair={signal.pair} isGold={signal.isGold} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-white truncate tracking-tight">
                {signal.displayName}
              </h3>
              <span className="text-[11px] font-mono-num tabular-nums font-semibold text-slate-500 dark:text-[#94A3B8] shrink-0">
                {signal.symbolLabel}
              </span>
              {signal.isPinned && (
                <Pin className="w-3.5 h-3.5 text-[#0055FF] shrink-0" aria-label="مثبتة" />
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#94A3B8] mt-1 truncate">
              <span
                className={`font-semibold ${
                  signal.tradingStyle === 'SCALP' ? 'text-[#0055FF]' : 'text-[#F59E0B]'
                }`}
              >
                {signal.tradingStyle === 'SCALP' ? 'سكالبينج' : 'سوينغ'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num tabular-nums font-medium">{signal.timeframe}</span>
              {signal.adx !== undefined && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num tabular-nums">ADX {signal.adx}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{formatRelativeArabicTime(signal.createdAt)}</span>
            </div>
          </div>
        </div>

        <div className="w-[122px] sm:w-[144px] min-h-[46px] shrink-0 overflow-hidden text-left [contain:layout_style]">
          <div className="text-base sm:text-lg font-extrabold text-[#0F172A] dark:text-white h-7 flex items-center justify-end overflow-hidden tracking-tight font-mono-num tabular-nums">
            <LivePriceFlash price={livePrice ?? signal.entryMid} decimals={decimals} />
          </div>
          <div className="h-4 leading-4 text-[10px] font-medium text-slate-400 dark:text-[#94A3B8] mt-0.5 truncate text-left font-mono-num tabular-nums">
            {classification.readiness === 'READY_ENTRY'
              ? `دخول مباشر · ${classification.distanceToEntryPct.toFixed(2)}%`
              : classification.readiness === 'PENDING_ORDER'
              ? `بانتظار الدخول · ${classification.distanceToEntryPct.toFixed(2)}%`
              : 'إشارة منتهية'}
          </div>
        </div>
      </div>

      {/* Unified Compact Header Badges: BUY/SELL + Trade Readiness + Strength */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
              isBuy
                ? 'bg-[#10B981]/12 text-[#10B981]'
                : 'bg-[#EF4444]/12 text-[#EF4444]'
            }`}
          >
            {isBuy ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            <span>{isBuy ? 'شراء BUY' : 'بيع SELL'}</span>
          </span>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap ${readinessBadge.boxClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${readinessBadge.dotClass}`} />
            <span>{readinessBadge.label}</span>
          </span>
        </div>

        <span
          className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 ${strengthClass}`}
        >
          {classification.strengthLabel}
        </span>
      </div>

      {/* Clean Levels Section (No Confusing Status Tabs, Full-Card Click-to-Copy Price Boxes) */}
      <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200/90 dark:border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span className="text-[11px] font-bold text-slate-600 dark:text-[#94A3B8]">
            المستويات والأهداف السعرية
          </span>
          <span className="text-[10px] text-slate-400 dark:text-[#94A3B8]">
            اضغط على أي سعر للنسخ
          </span>
        </div>

        {/* Clickable Entry Range Card */}
        <button
          type="button"
          onClick={(e) => handleCopyPriceBox(e, 'entry', entryRangeValue, 'نطاق الدخول')}
          aria-label="نسخ نطاق الدخول المعتمد"
          className={`group/box relative w-full text-right rounded-xl px-3.5 py-2.5 border transition-all duration-150 active:scale-[0.98] cursor-pointer ${
            copiedField === 'entry'
              ? 'bg-[#10B981]/8 border-[#10B981]/50'
              : 'bg-white dark:bg-[#121216] border-slate-200/80 dark:border-white/[0.08] hover:border-[#0055FF]/45'
          }`}
        >
          <span
            className={`absolute top-2 left-2.5 transition-all duration-150 ${
              copiedField === 'entry'
                ? 'opacity-100 text-[#10B981]'
                : 'opacity-40 group-hover/box:opacity-85 text-slate-400 dark:text-[#94A3B8]'
            }`}
          >
            {copiedField === 'entry' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </span>
          <div className="text-[10px] font-medium text-slate-500 dark:text-[#94A3B8] pl-6">
            نطاق الدخول المعتمد
          </div>
          <div
            dir="ltr"
            className="font-mono-num tabular-nums text-[13px] sm:text-sm font-bold text-[#0F172A] dark:text-white mt-0.5 text-right truncate"
          >
            {formatPrice(signal.entryMin, decimals)} — {formatPrice(signal.entryMax, decimals)}
          </div>
        </button>

        {/* Stop Loss (Clickable Copy) & Risk/Reward (Reference Only — No Copy) */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={(e) =>
              handleCopyPriceBox(
                e,
                'sl',
                formatPrice(signal.stopLoss, decimals),
                'وقف الخسارة'
              )
            }
            aria-label="نسخ وقف الخسارة"
            className={`group/box relative text-right rounded-xl px-3 py-2.5 border transition-all duration-150 active:scale-[0.98] cursor-pointer min-w-0 ${
              copiedField === 'sl'
                ? 'bg-[#10B981]/8 border-[#10B981]/50'
                : 'bg-white dark:bg-[#121216] border-slate-200/80 dark:border-white/[0.08] hover:border-[#EF4444]/45'
            }`}
          >
            <span
              className={`absolute top-2 left-2 transition-all duration-150 ${
                copiedField === 'sl'
                  ? 'opacity-100 text-[#10B981]'
                  : 'opacity-40 group-hover/box:opacity-85 text-slate-400 dark:text-[#94A3B8]'
              }`}
            >
              {copiedField === 'sl' ? (
                <Check className="w-3 h-3" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </span>
            <div className="text-[10px] font-medium text-slate-500 dark:text-[#94A3B8] truncate pl-5">
              وقف الخسارة (SL)
            </div>
            <div
              dir="ltr"
              className="font-mono-num tabular-nums text-[13px] sm:text-sm font-bold text-[#EF4444] mt-0.5 truncate text-right"
            >
              {formatPrice(signal.stopLoss, decimals)}
            </div>
          </button>

          {/* Reference-Only Risk/Reward (No Copy Affordance) */}
          <div className="rounded-xl bg-white dark:bg-[#121216] border border-slate-200/80 dark:border-white/[0.08] px-3 py-2.5 min-w-0">
            <div className="text-[10px] font-medium text-slate-500 dark:text-[#94A3B8] truncate">
              العائد / المخاطرة
            </div>
            <div
              dir="ltr"
              className="font-mono-num tabular-nums text-[13px] sm:text-sm font-bold text-[#0055FF] mt-0.5 truncate text-right"
            >
              {signal.riskReward}
            </div>
          </div>
        </div>

        {/* Clickable Targets Ladder (TP1 / TP2 / TP3) */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { key: 'tp1', label: 'الهدف 1', val: signal.tp1 },
              { key: 'tp2', label: 'الهدف 2', val: signal.tp2 },
              { key: 'tp3', label: 'الهدف 3', val: signal.tp3 },
            ] as const
          ).map((tp) => {
            const isCopied = copiedField === tp.key;
            const formatted = formatPrice(tp.val, decimals);
            return (
              <button
                key={tp.key}
                type="button"
                onClick={(e) => handleCopyPriceBox(e, tp.key, formatted, tp.label)}
                aria-label={`نسخ ${tp.label}`}
                className={`group/box relative text-right rounded-xl px-2.5 py-2 border transition-all duration-150 active:scale-[0.98] cursor-pointer min-w-0 ${
                  isCopied
                    ? 'bg-[#10B981]/10 border-[#10B981]/60'
                    : 'bg-white dark:bg-[#121216] border-[#10B981]/25 hover:border-[#10B981]/60'
                }`}
              >
                <span
                  className={`absolute top-1.5 left-1.5 transition-all duration-150 ${
                    isCopied
                      ? 'opacity-100 text-[#10B981]'
                      : 'opacity-35 group-hover/box:opacity-85 text-slate-400 dark:text-[#94A3B8]'
                  }`}
                >
                  {isCopied ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </span>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-[#94A3B8] truncate pl-4">
                  {tp.label}
                </div>
                <div
                  dir="ltr"
                  className="font-mono-num tabular-nums text-xs sm:text-[13px] font-bold text-[#10B981] mt-0.5 truncate text-right"
                >
                  {formatted}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Status & Step Tracker */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`font-semibold truncate ${statusMeta.colorClass}`}>
            {statusMeta.label}
          </span>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-500 dark:text-[#94A3B8] whitespace-nowrap">
            توافق المؤشرات:{' '}
            <strong className="font-mono-num tabular-nums text-[#0F172A] dark:text-white">
              {signal.confluenceScore}%
            </strong>
            <span className="text-[10px] text-slate-400 mr-1">
              (مؤشر توافق فني — غير مختبر تاريخياً)
            </span>
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {progressSteps.map((step) => (
            <span
              key={step.key}
              className={`font-mono-num tabular-nums text-[10px] px-1.5 py-0.5 rounded-md ${
                signal.status === 'SL_HIT' && step.key !== 'ACTIVE'
                  ? 'bg-slate-100 dark:bg-white/5 text-slate-400'
                  : step.reached
                  ? 'bg-[#10B981]/15 text-[#10B981] font-semibold'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-[#94A3B8]'
              }`}
            >
              {step.label}
            </span>
          ))}
        </div>
      </div>

      {/* Rationale Summary */}
      <p className="text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8] line-clamp-2 break-words">
        {signal.rationale}
      </p>

      {/* Action Footer: Primary Solid Blue Copy Signal CTA + Secondary RTL Ghost Details Button */}
      <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleCopySignal}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-all duration-150 active:scale-[0.97] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
            copiedFull
              ? 'bg-[#10B981] text-white shadow-[0_6px_16px_-4px_rgba(16,185,129,0.55)]'
              : 'bg-[#0055FF] hover:bg-[#0044CC] text-white shadow-[0_6px_18px_-4px_rgba(0,85,255,0.45)]'
          }`}
        >
          {copiedFull ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copiedFull ? 'تم نسخ الصفقة' : 'نسخ التوصية'}</span>
        </button>

        <div className="flex items-center gap-1.5">
          {isAdmin && signal.isCustomAdmin && onDeleteCustom && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteCustom(signal.id);
              }}
              title="حذف التوصية المخصصة"
              className="p-2 rounded-xl text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectSignal(signal);
            }}
            className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-[#94A3B8] hover:text-[#0055FF] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>التفاصيل الكاملة</span>
            <ChevronLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" />
          </button>
        </div>
      </div>
    </article>
  );
};

export const SignalCard = React.memo(SignalCardComponent, (prev, next) => {
  return (
    prev.signal.id === next.signal.id &&
    prev.signal.status === next.signal.status &&
    prev.signal.hasEntered === next.signal.hasEntered &&
    prev.signal.slAfterTp1 === next.signal.slAfterTp1 &&
    prev.signal.confluenceScore === next.signal.confluenceScore &&
    prev.signal.entryMin === next.signal.entryMin &&
    prev.signal.entryMax === next.signal.entryMax &&
    prev.signal.entryMid === next.signal.entryMid &&
    prev.signal.tp1 === next.signal.tp1 &&
    prev.signal.tp2 === next.signal.tp2 &&
    prev.signal.tp3 === next.signal.tp3 &&
    prev.signal.stopLoss === next.signal.stopLoss &&
    prev.signal.isPinned === next.signal.isPinned &&
    prev.livePrice === next.livePrice &&
    prev.onSelectSignal === next.onSelectSignal &&
    prev.onCopySuccess === next.onCopySuccess &&
    prev.onDeleteCustom === next.onDeleteCustom
  );
});
