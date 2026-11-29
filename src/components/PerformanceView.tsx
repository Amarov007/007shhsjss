import React, { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMarket } from '../context/MarketContext';
import { formatPrice, getAssetMeta } from '../services/quantEngine';
import { AssetLogo } from './AssetLogo';
import { SlidingTabRail } from './SlidingTabRail';

interface PerformanceViewProps {
  isDark: boolean;
}

type HistoryFilter = 'all' | 'gold' | 'crypto' | 'wins';

export const PerformanceView: React.FC<PerformanceViewProps> = ({ isDark }) => {
  const { trackedClosedSignals, signals } = useMarket();
  const [filter, setFilter] = useState<HistoryFilter>('all');

  const closedSignals = useMemo(() => {
    return [...trackedClosedSignals].sort(
      (a, b) => (b.closedAt ?? b.createdAt) - (a.closedAt ?? a.createdAt)
    );
  }, [trackedClosedSignals]);

  const filteredRows = useMemo(() => {
    return closedSignals.filter((s) => {
      if (filter === 'gold' && !s.isGold) return false;
      if (filter === 'crypto' && s.isGold) return false;
      if (filter === 'wins' && s.status === 'SL_HIT') return false;
      return true;
    });
  }, [closedSignals, filter]);

  const metrics = useMemo(() => {
    const total = closedSignals.length;
    if (total === 0) return null;

    const wins = closedSignals.filter((s) => s.status !== 'SL_HIT').length;
    const winRate = Math.round((wins / total) * 1000) / 10;

    let grossGain = 0;
    let grossLoss = 0;
    let totalGoldPips = 0;
    let totalCryptoPct = 0;

    closedSignals.forEach((s) => {
      const val = s.resultPipsOrPct ?? 0;
      if (s.isGold) totalGoldPips += val;
      else totalCryptoPct += val;
      if (val >= 0) grossGain += s.riskRewardNumeric * 100;
      else grossLoss += 100;
    });

    const profitFactor =
      grossLoss > 0 ? (grossGain / grossLoss).toFixed(2) : grossGain > 0 ? '∞' : '0.00';

    return {
      winRate,
      total,
      wins,
      totalGoldPips: Math.round(totalGoldPips),
      totalCryptoPct: totalCryptoPct.toFixed(2),
      profitFactor,
    };
  }, [closedSignals]);

  const equityData = useMemo(() => {
    if (closedSignals.length === 0) return [];
    const chronological = [...closedSignals].reverse();
    let balance = 10000;
    const series = [{ label: 'البداية', equity: 10000 }];

    chronological.forEach((s, idx) => {
      const riskAmount = balance * 0.015;
      const delta =
        s.status === 'SL_HIT'
          ? -riskAmount
          : s.status === 'TP1_HIT'
          ? riskAmount * 1.15
          : s.status === 'TP2_HIT'
          ? riskAmount * 2.1
          : riskAmount * s.riskRewardNumeric;
      balance = Math.round(balance + delta);
      series.push({
        label: `#${idx + 1} ${s.symbolLabel}`,
        equity: balance,
      });
    });

    return series;
  }, [closedSignals]);

  const activeMonitoredCount = signals.filter((s) => s.status === 'ACTIVE').length;

  const statusLabel = (status: string, slAfterTp1?: boolean) => {
    if (status === 'TP3_HIT') return 'الهدف الثالث (TP3)';
    if (status === 'TP2_HIT') return 'الهدف الثاني (TP2)';
    if (status === 'TP1_HIT') return 'الهدف الأول (TP1)';
    if (status === 'SL_HIT' && slAfterTp1) return 'وقف الخسارة بعد TP1 (SL)';
    return 'وقف الخسارة (SL)';
  };

  if (!metrics) {
    return (
      <section className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
            سجل الأداء الحقيقي
          </h1>
          <p className="text-sm text-slate-600 dark:text-[#94A3B8] mt-1">
            تُسجل النتائج تلقائياً عند تحقق الأهداف أو وقف الخسارة.
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-10 sm:p-14 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#0055FF]/10 text-[#0055FF] flex items-center justify-center mx-auto">
            <Activity className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white font-display">
            جاري تتبع الصفقات الحية...
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] leading-relaxed">
            لا توجد صفقات مغلقة بعد. تتم مراقبة{' '}
            <strong className="font-mono-num text-[#0055FF]">{activeMonitoredCount}</strong>{' '}
            صفقة نشطة، وسيظهر هنا السجل ومنحنى الأداء عند إغلاق أول صفقة.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-white font-display">
          سجل الأداء الحقيقي
        </h1>
        <p className="text-sm text-slate-600 dark:text-[#94A3B8] mt-1">
          نتائج الصفقات المغلقة على الأسعار المباشرة.
        </p>
      </div>

      {/* Real KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">نسبة النجاح الفعلية</div>
          <div className="font-mono-num tabular-nums text-2xl font-bold text-[#10B981] mt-1.5">
            {metrics.winRate}%
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">
            {metrics.wins} رابحة من أصل {metrics.total}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">صافي نقاط الذهب</div>
          <div className="font-mono-num tabular-nums text-2xl font-bold text-[#F59E0B] mt-1.5" dir="ltr">
            {metrics.totalGoldPips >= 0 ? `+${metrics.totalGoldPips}` : metrics.totalGoldPips} Pips
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">XAU/USD صفقات متتبعة</div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">عائد العملات الرقمية</div>
          <div className="font-mono-num tabular-nums text-2xl font-bold text-[#0055FF] mt-1.5" dir="ltr">
            {Number(metrics.totalCryptoPct) >= 0 ? `+${metrics.totalCryptoPct}` : metrics.totalCryptoPct}%
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">نتائج حية مسجلة</div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-4">
          <div className="text-xs text-slate-500 dark:text-[#94A3B8]">معامل الربح (Profit Factor)</div>
          <div className="font-mono-num tabular-nums text-2xl font-bold text-[#0F172A] dark:text-white mt-1.5">
            {metrics.profitFactor}
          </div>
          <div className="text-xs text-slate-500 dark:text-[#94A3B8] mt-1">محسوب من الإغلاقات الحية</div>
        </div>
      </div>

      {/* Real Equity Curve */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
              منحنى الأداء التراكمي
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              بافتراض التزام ثابت بمخاطرة 1.5% لكل صفقة من قاعدة $10,000
            </p>
          </div>
          <span className="font-mono-num tabular-nums text-sm font-bold text-[#10B981]">
            ${formatPrice(equityData[equityData.length - 1]?.equity ?? 10000, 0)}
          </span>
        </div>

        <div className="h-72 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={equityData}>
              <defs>
                <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0'}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
              />
              <YAxis
                domain={['auto', 'auto']}
                tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                width={65}
              />
              <Tooltip
                formatter={(value: unknown) => [`$${Number(value).toLocaleString()}`, 'قيمة المحفظة']}
                contentStyle={{
                  backgroundColor: isDark ? '#121216' : '#FFFFFF',
                  borderColor: isDark ? 'rgba(255,255,255,0.1)' : '#E2E8F0',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="equity"
                stroke="#10B981"
                strokeWidth={2}
                fill="url(#equityGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Closed Signals History Table */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-white font-display">
            سجل الإغلاقات الحية
          </h2>
          <SlidingTabRail
            items={[
              { id: 'all', label: 'الكل' },
              { id: 'gold', label: 'الذهب', tone: 'amber' },
              { id: 'crypto', label: 'العملات' },
              { id: 'wins', label: 'الرابحة', tone: 'emerald' },
            ]}
            value={filter}
            onChange={setFilter}
            ariaLabel="تصفية سجل الإغلاقات"
            variant="subtle"
            size="sm"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#09090B]">
                <th className="py-3 px-4 font-medium">الأصل</th>
                <th className="py-3 px-4 font-medium">الاتجاه</th>
                <th className="py-3 px-4 font-medium">الفريم</th>
                <th className="py-3 px-4 font-medium">سعر الدخول</th>
                <th className="py-3 px-4 font-medium">النتيجة</th>
                <th className="py-3 px-4 font-medium">صافي العائد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-white/10">
              {filteredRows.map((row) => {
                const decimals = getAssetMeta(row.pair, row.entryMid).decimals;
                const isWin = row.status !== 'SL_HIT';
                const val = row.resultPipsOrPct ?? 0;
                return (
                  <tr
                    key={row.id}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-3.5 px-4 font-semibold text-[#0F172A] dark:text-white whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <AssetLogo pair={row.pair} isGold={row.isGold} size="sm" />
                        <span className={row.isGold ? 'text-[#F59E0B]' : ''}>
                          {row.displayName}
                        </span>
                        <span className="font-mono-num text-slate-400 font-normal">
                          {row.symbolLabel}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          row.direction === 'BUY' ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {row.direction === 'BUY' ? 'شراء BUY' : 'بيع SELL'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-slate-600 dark:text-[#94A3B8]">
                      {row.timeframe}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num tabular-nums text-[#0F172A] dark:text-white">
                      ${formatPrice(row.entryMid, decimals)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          isWin ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {statusLabel(row.status, row.slAfterTp1)}
                      </span>
                    </td>
                    <td
                      dir="ltr"
                      className={`py-3.5 px-4 font-mono-num tabular-nums font-bold text-right ${
                        isWin ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {row.isGold
                        ? `${val >= 0 ? '+' : ''}${val} Pips`
                        : `${val >= 0 ? '+' : ''}${val}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
