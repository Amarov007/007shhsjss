import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FearGreedData } from '../types/trading';

interface FearGreedGaugeProps {
  fearGreed: FearGreedData | null;
  error: boolean;
  isDark: boolean;
  onRetry: () => void;
}

export function getFearGreedTone(val: number): {
  color: string;
  bgClass: string;
  textClass: string;
  label: string;
} {
  if (val >= 75) {
    return {
      color: '#10B981',
      bgClass: 'bg-[#10B981]/12',
      textClass: 'text-[#10B981]',
      label: 'طمع شديد',
    };
  }
  if (val >= 55) {
    return {
      color: '#84CC16',
      bgClass: 'bg-[#84CC16]/12',
      textClass: 'text-[#65A30D] dark:text-[#A3E635]',
      label: 'طمع',
    };
  }
  if (val >= 45) {
    return {
      color: '#EAB308',
      bgClass: 'bg-[#EAB308]/12',
      textClass: 'text-[#CA8A04] dark:text-[#FACC15]',
      label: 'حياد',
    };
  }
  if (val >= 25) {
    return {
      color: '#F97316',
      bgClass: 'bg-[#F97316]/12',
      textClass: 'text-[#EA580C] dark:text-[#FB923C]',
      label: 'خوف',
    };
  }
  return {
    color: '#EF4444',
    bgClass: 'bg-[#EF4444]/12',
    textClass: 'text-[#EF4444]',
    label: 'خوف شديد',
  };
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  // angleDeg: 180 = far left (score 0), 90 = top center (score 50), 0 = far right (score 100)
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy - r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startScore: number,
  endScore: number
): string {
  const startAngle = 180 - (startScore / 100) * 180;
  const endAngle = 180 - (endScore / 100) * 180;
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 0 1 ${end.x.toFixed(
    2
  )} ${end.y.toFixed(2)}`;
}

const GAUGE_SEGMENTS = [
  { from: 0.5, to: 23.5, color: '#EF4444' }, // Extreme Fear
  { from: 25.5, to: 43.5, color: '#F97316' }, // Fear
  { from: 45.5, to: 53.5, color: '#EAB308' }, // Neutral
  { from: 55.5, to: 73.5, color: '#84CC16' }, // Greed
  { from: 75.5, to: 99.5, color: '#10B981' }, // Extreme Greed
] as const;

export const FearGreedGauge: React.FC<FearGreedGaugeProps> = ({
  fearGreed,
  error,
  isDark,
  onRetry,
}) => {
  const [range, setRange] = useState<'7d' | '30d'>('30d');

  const value = fearGreed?.value ?? null;
  const clamped = value !== null ? Math.min(100, Math.max(0, value)) : 50;
  const tone = value !== null ? getFearGreedTone(clamped) : null;

  const chartData = useMemo(() => {
    if (!fearGreed?.history) return [];
    return range === '7d' ? fearGreed.history.slice(-7) : fearGreed.history;
  }, [fearGreed, range]);

  // Indicator dot on the outer semi-circular arc
  const indicatorAngle = 180 - (clamped / 100) * 180;
  const indicatorPt = polarToCartesian(130, 126, 98, indicatorAngle);
  // Needle tip pointing toward arc
  const needleRotationDeg = -90 + (clamped / 100) * 180;

  const historicalRows = [
    { label: 'أمس', point: fearGreed?.yesterday },
    { label: 'قبل أسبوع', point: fearGreed?.lastWeek },
    { label: 'قبل شهر', point: fearGreed?.lastMonth },
  ];

  return (
    <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 sm:p-6 flex flex-col justify-between gap-5 overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
            مؤشر الخوف والطمع
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
            مقياس معنويات سوق الكريبتو المباشر
          </p>
        </div>

        <span
          dir="ltr"
          className="text-[11px] font-mono-num text-slate-400 dark:text-[#94A3B8] shrink-0"
        >
          Alternative.me
        </span>
      </div>

      {error ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-xs text-[#EF4444]">تعذر تحميل قراءة المؤشر حالياً.</p>
          <button
            type="button"
            onClick={onRetry}
            className="px-4 py-2 rounded-xl bg-[#0055FF] text-white text-xs font-semibold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : value === null || !tone ? (
        <div className="space-y-4">
          <div className="h-40 rounded-xl bg-slate-100 dark:bg-white/5" />
          <div className="h-32 rounded-xl bg-slate-100 dark:bg-white/5" />
        </div>
      ) : (
        <>
          {/* Global Speedometer Semi-Circular Gauge (Always LTR 0 -> 100) */}
          <div className="flex flex-col items-center">
            <div className="relative w-full max-w-[280px]" dir="ltr">
              <svg
                viewBox="0 0 260 154"
                className="w-full h-auto overflow-visible"
                role="img"
                aria-label={`مؤشر الخوف والطمع: ${clamped} من 100 - ${tone.label}`}
              >
                {/* Track Backing */}
                <path
                  d={describeArc(130, 126, 98, 0, 100)}
                  fill="none"
                  stroke={isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9'}
                  strokeWidth="16"
                  strokeLinecap="round"
                />

                {/* 5 Segmented Sentiment Arcs */}
                {GAUGE_SEGMENTS.map((seg) => (
                  <path
                    key={seg.color}
                    d={describeArc(130, 126, 98, seg.from, seg.to)}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="13"
                    strokeLinecap="round"
                    opacity={0.92}
                  />
                ))}

                {/* Subtle Inner Tick Arc */}
                <path
                  d={describeArc(130, 126, 78, 2, 98)}
                  fill="none"
                  stroke={isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'}
                  strokeWidth="1"
                  strokeDasharray="2 6"
                />

                {/* Animated Precision Needle */}
                <g
                  style={{
                    transform: `rotate(${needleRotationDeg}deg)`,
                    transformOrigin: '130px 126px',
                    transition: 'transform 700ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  <polygon
                    points="126.5,126 130,44 133.5,126"
                    fill={isDark ? '#F8FAFC' : '#0F172A'}
                    opacity="0.9"
                  />
                </g>

                {/* Active Marker Ring on Arc */}
                <circle
                  cx={indicatorPt.x}
                  cy={indicatorPt.y}
                  r="7.5"
                  fill={isDark ? '#121216' : '#FFFFFF'}
                  stroke={tone.color}
                  strokeWidth="3.5"
                />

                {/* Center Pivot Hub */}
                <circle
                  cx="130"
                  cy="126"
                  r="8"
                  fill={isDark ? '#121216' : '#FFFFFF'}
                  stroke={tone.color}
                  strokeWidth="3"
                />

                {/* Scale Endpoints */}
                <text
                  x="22"
                  y="144"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill={isDark ? '#64748B' : '#94A3B8'}
                >
                  0
                </text>
                <text
                  x="130"
                  y="14"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill={isDark ? '#64748B' : '#94A3B8'}
                >
                  50
                </text>
                <text
                  x="238"
                  y="144"
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="600"
                  fill={isDark ? '#64748B' : '#94A3B8'}
                >
                  100
                </text>
              </svg>

              {/* Center Score + Arabic Sentiment Readout */}
              <div className="mt-1 flex flex-col items-center text-center" dir="rtl">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="font-mono-num tabular-nums text-4xl font-extrabold tracking-tight"
                    style={{ color: tone.color }}
                  >
                    {clamped}
                  </span>
                  <span className="font-mono-num tabular-nums text-xs font-semibold text-slate-400">
                    / 100
                  </span>
                </div>
                <span
                  className={`mt-1 text-sm font-bold ${tone.textClass}`}
                >
                  {fearGreed?.arabicLabel ?? tone.label}
                </span>
              </div>
            </div>
          </div>

          {/* Real Historical Benchmarks Strip (Yesterday / 7d / 30d) */}
          <div className="grid grid-cols-3 divide-x divide-x-reverse divide-slate-200 dark:divide-white/10 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 py-2.5">
            {historicalRows.map((item) => {
              const pTone = item.point ? getFearGreedTone(item.point.value) : null;
              const delta = item.point ? clamped - item.point.value : null;
              return (
                <div key={item.label} className="px-2.5 text-center space-y-0.5 min-w-0">
                  <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate">
                    {item.label}
                  </div>
                  <div className="font-mono-num tabular-nums text-sm font-bold flex items-center justify-center gap-1">
                    <span style={{ color: pTone?.color ?? '#94A3B8' }}>
                      {item.point ? item.point.value : '—'}
                    </span>
                    {delta !== null && delta !== 0 && (
                      <span
                        dir="ltr"
                        className={`text-[10px] font-semibold ${
                          delta > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {delta > 0 ? `+${delta}` : delta}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-medium text-slate-500 dark:text-[#94A3B8] truncate">
                    {item.point ? item.point.arabicLabel : '—'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive 7D / 30D Trend Chart */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-[#94A3B8]">
                المسار التاريخي
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10">
                {(
                  [
                    { id: '7d', label: '7 أيام' },
                    { id: '30d', label: '30 يوماً' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRange(opt.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                      range === opt.id
                        ? 'bg-[#0055FF] text-white'
                        : 'text-slate-500 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-36 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fngAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={tone.color} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={tone.color} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke={isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0'}
                  />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 10, fill: isDark ? '#94A3B8' : '#64748B' }}
                    minTickGap={18}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    tick={{ fontSize: 10, fill: isDark ? '#94A3B8' : '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine
                    y={50}
                    stroke={isDark ? 'rgba(255,255,255,0.16)' : '#CBD5E1'}
                    strokeDasharray="3 3"
                  />
                  <Tooltip
                    formatter={(v: unknown) => [`${v}/100`, 'المؤشر']}
                    labelFormatter={(_label, payload) => {
                      const row = payload?.[0]?.payload as
                        | { fullDate?: string; arabicLabel?: string }
                        | undefined;
                      return row?.fullDate
                        ? `${row.fullDate} · ${row.arabicLabel ?? ''}`
                        : String(_label ?? '');
                    }}
                    contentStyle={{
                      backgroundColor: isDark ? '#121216' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255,255,255,0.12)' : '#E2E8F0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      textAlign: 'right',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke={tone.color}
                    strokeWidth={2.2}
                    fill="url(#fngAreaFill)"
                    activeDot={{ r: 4, fill: tone.color, stroke: isDark ? '#121216' : '#FFFFFF', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
