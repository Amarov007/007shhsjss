import React, { useMemo, useState } from 'react';
import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Timeframe, TradeReadiness, TradeStrength } from '../types/trading';
import {
  isDialSoundEnabled,
  playLuggageLockClick,
  setDialSoundEnabled,
} from '../utils/soundEffects';
import { ConicalDialOption, ConicalDrumDial } from './ConicalDrumDial';

export type DialTimeframeValue = 'all' | Timeframe;
export type DialReadinessValue = 'ALL' | TradeReadiness;
export type DialStrengthValue = 'ALL' | TradeStrength;

interface TimeframeDialBarProps {
  options: DialTimeframeValue[];
  value: DialTimeframeValue;
  onChange: (next: DialTimeframeValue) => void;
}

const TF_META: Record<DialTimeframeValue, { code: string; hint: string }> = {
  all: { code: 'ALL', hint: 'جميع الإطارات' },
  '5m': { code: '5M', hint: 'سكالب سريع' },
  '15m': { code: '15M', hint: 'سكالبينج' },
  '1h': { code: '1H', hint: 'تداول يومي' },
  '4h': { code: '4H', hint: 'سوينغ متوسط' },
  '1d': { code: '1D', hint: 'اتجاه عام' },
};

export const TimeframeDialBar: React.FC<TimeframeDialBarProps> = ({
  options,
  value,
  onChange,
}) => {
  const [soundOn, setSoundOn] = useState<boolean>(() => isDialSoundEnabled());

  const tfOptions = useMemo<ConicalDialOption<DialTimeframeValue>[]>(
    () =>
      options.map((tf) => ({
        value: tf,
        label: TF_META[tf].code,
        sublabel: TF_META[tf].hint,
        tone: 'blue',
      })),
    [options]
  );

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setDialSoundEnabled(next);
    if (next) playLuggageLockClick(1.08);
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-[#94A3B8]">
          <span className="font-bold text-[#0F172A] dark:text-white">قرص الإطار الزمني المخروطي</span>
          <span aria-hidden="true">·</span>
          <span>اسحب من الأسفل للأعلى أو العكس</span>
        </div>

        <button
          type="button"
          onClick={handleToggleSound}
          aria-label={soundOn ? 'كتم الصوت' : 'تفعيل الصوت'}
          className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
            soundOn
              ? 'border-[#0055FF]/30 bg-[#0055FF]/8 text-[#0055FF]'
              : 'border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-400'
          }`}
        >
          {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          <span className="text-[11px]">{soundOn ? 'صوت البكرة' : 'صامت'}</span>
        </button>
      </div>

      <ConicalDrumDial
        title="الإطار الزمني"
        options={tfOptions}
        value={value}
        onChange={onChange}
        dir="ltr"
        size="sm"
        ariaLabel="اختيار الإطار الزمني على البكرة المخروطية"
      />
    </div>
  );
};

interface SignalsConicalFilterConsoleProps {
  readiness: DialReadinessValue;
  onChangeReadiness: (next: DialReadinessValue) => void;
  strength: DialStrengthValue;
  onChangeStrength: (next: DialStrengthValue) => void;
  timeframe: DialTimeframeValue;
  onChangeTimeframe: (next: DialTimeframeValue) => void;
  availableTimeframes: DialTimeframeValue[];
  counts: {
    total: number;
    ready: number;
    pending: number;
    expired: number;
    strong: number;
    weak: number;
  };
}

export const SignalsConicalFilterConsole: React.FC<SignalsConicalFilterConsoleProps> = ({
  readiness,
  onChangeReadiness,
  strength,
  onChangeStrength,
  timeframe,
  onChangeTimeframe,
  availableTimeframes,
  counts,
}) => {
  const [soundOn, setSoundOn] = useState<boolean>(() => isDialSoundEnabled());

  const readinessOptions = useMemo<ConicalDialOption<DialReadinessValue>[]>(
    () => [
      { value: 'ALL', label: 'جميع الصفقات', count: counts.total, tone: 'blue' },
      { value: 'READY_ENTRY', label: 'صالحة للدخول', count: counts.ready, tone: 'emerald' },
      { value: 'PENDING_ORDER', label: 'أمر معلق', count: counts.pending, tone: 'amber' },
      { value: 'EXPIRED', label: 'منتهية', count: counts.expired, tone: 'rose' },
    ],
    [counts.expired, counts.pending, counts.ready, counts.total]
  );

  const strengthOptions = useMemo<ConicalDialOption<DialStrengthValue>[]>(
    () => [
      { value: 'ALL', label: 'كل المستويات', count: counts.total, tone: 'blue' },
      { value: 'STRONG', label: 'إشارات قوية', count: counts.strong, tone: 'emerald' },
      { value: 'WEAK', label: 'إشارات ضعيفة', count: counts.weak, tone: 'amber' },
    ],
    [counts.strong, counts.total, counts.weak]
  );

  const timeframeOptions = useMemo<ConicalDialOption<DialTimeframeValue>[]>(
    () =>
      availableTimeframes.map((tf) => ({
        value: tf,
        label: TF_META[tf].code,
        sublabel: TF_META[tf].hint,
        tone: 'blue',
      })),
    [availableTimeframes]
  );

  const hasActiveFilter =
    readiness !== 'ALL' || strength !== 'ALL' || timeframe !== 'all';

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setDialSoundEnabled(next);
    if (next) {
      playLuggageLockClick(1.08);
    }
  };

  const handleResetAll = () => {
    playLuggageLockClick(0.95);
    onChangeReadiness('ALL');
    onChangeStrength('ALL');
    onChangeTimeframe('all');
  };

  const activeReadinessLabel =
    readinessOptions.find((o) => o.value === readiness)?.label ?? 'جميع الصفقات';
  const activeStrengthLabel =
    strengthOptions.find((o) => o.value === strength)?.label ?? 'كل المستويات';
  const activeTimeframeLabel = TF_META[timeframe]?.code ?? 'ALL';

  return (
    <section
      aria-label="لوحة الفلاتر المخروطية"
      className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4 sm:p-5 space-y-5"
    >
      {/* Top Console Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-200 dark:border-white/10">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <h2 className="font-bold text-[#0F172A] dark:text-white">
              بكرات التصفية المخروطية
            </h2>
            <span className="text-slate-300 dark:text-white/20 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
              {activeReadinessLabel} · {activeStrengthLabel} ·{' '}
              <span dir="ltr" className="font-mono-num font-semibold text-[#0055FF]">
                {activeTimeframeLabel}
              </span>
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
            اسحب لأعلى أو لأسفل للتمرير بالقصور الذاتي، أو استخدم عجلة الفأرة وفهرس الخطوات الجانبي.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetAll}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-700 dark:text-slate-200 hover:border-[#0055FF]/40 hover:text-[#0055FF] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة ضبط</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleSound}
            title={soundOn ? 'كتم صوت البكرات' : 'تفعيل صوت البكرات'}
            aria-label={soundOn ? 'كتم صوت البكرات' : 'تفعيل صوت البكرات'}
            className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer whitespace-nowrap ${
              soundOn
                ? 'border-[#0055FF]/30 bg-[#0055FF]/8 text-[#0055FF]'
                : 'border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-400'
            }`}
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{soundOn ? 'صوت البكرات' : 'صامت'}</span>
          </button>
        </div>
      </div>

      {/* Synchronized 3-Barrel Conical Drums separated by Hairline Dividers */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-0 md:divide-x md:divide-x-reverse md:divide-slate-200/80 dark:md:divide-white/10">
        <div className="md:pl-5">
          <ConicalDrumDial
            title="تصنيف الصفقات"
            options={readinessOptions}
            value={readiness}
            onChange={onChangeReadiness}
            ariaLabel="بكرة تصنيف الصفقات"
          />
        </div>

        <div className="md:px-5 pt-4 md:pt-0 border-t md:border-t-0 border-slate-200/80 dark:border-white/10">
          <ConicalDrumDial
            title="قوة الإشارة"
            options={strengthOptions}
            value={strength}
            onChange={onChangeStrength}
            ariaLabel="بكرة قوة الإشارة"
          />
        </div>

        <div className="md:pr-5 pt-4 md:pt-0 border-t md:border-t-0 border-slate-200/80 dark:border-white/10">
          <ConicalDrumDial
            title="الإطار الزمني"
            options={timeframeOptions}
            value={timeframe}
            onChange={onChangeTimeframe}
            dir="ltr"
            ariaLabel="بكرة الإطار الزمني"
          />
        </div>
      </div>
    </section>
  );
};
