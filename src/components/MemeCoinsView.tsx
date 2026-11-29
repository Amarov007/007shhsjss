import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  Crown,
  ExternalLink,
  Flame,
  Info,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  MemeRiskBadge,
  MemeSignalItem,
  MemeTokenItem,
  MemeTrackRecordStats,
  MemeWatchlistItem,
} from '../types/trading';
import { PUMP_FUN_REFERRAL_DISCLOSURE_AR, PUMP_FUN_REFERRAL_URL } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { SlidingTabRail } from './SlidingTabRail';
import {
  deleteMemeWatchlistApi,
  fetchMemeSignalsApi,
  fetchMemeStatsApi,
  fetchMemeWatchlistApi,
  fetchTrendingMemesApi,
  upsertMemeWatchlistApi,
} from '../services/serverAuth';

interface MemeCoinsViewProps {
  initialSearch?: string;
  onOpenAuth: () => void;
  onGoToVip: () => void;
  onNotify: (msg: string) => void;
}

function formatMemePrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 1) return `$${price.toFixed(4)}`;
  if (price >= 0.01) return `$${price.toFixed(5)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;
  return `$${price.toExponential(2)}`;
}

function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '$0';
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

function formatAgeHours(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} د`;
  if (hours < 48) return `${Math.round(hours)} س`;
  return `${Math.round(hours / 24)} ي`;
}

function getRiskBadgeStyle(badge: MemeRiskBadge): string {
  if (badge === 'Low') return 'text-[#10B981] bg-[#10B981]/12';
  if (badge === 'Medium') return 'text-[#F59E0B] bg-[#F59E0B]/12';
  if (badge === 'High') return 'text-[#EA580C] bg-[#EA580C]/12';
  return 'text-[#EF4444] bg-[#EF4444]/12';
}

function getRiskLabelAr(badge: MemeRiskBadge): string {
  if (badge === 'Low') return 'منخفض';
  if (badge === 'Medium') return 'متوسط';
  if (badge === 'High') return 'مرتفع';
  return 'مرتفع جداً';
}

const SparklineSvg: React.FC<{ points: number[]; positive: boolean }> = React.memo(
  ({ points, positive }) => {
    const path = useMemo(() => {
      if (!points || points.length < 2) return '';
      const min = Math.min(...points);
      const max = Math.max(...points);
      const span = max - min || 1;
      return points
        .map((v, idx) => {
          const x = (idx / (points.length - 1)) * 84;
          const y = 26 - ((v - min) / span) * 22;
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    }, [points]);

    return (
      <svg width="84" height="28" viewBox="0 0 84 28" fill="none" aria-hidden="true">
        <path
          d={path}
          stroke={positive ? '#10B981' : '#EF4444'}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
);

const TokenAvatar: React.FC<{ logoUrl: string | null; symbol: string }> = React.memo(
  ({ logoUrl, symbol }) => {
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      setFailed(false);
    }, [logoUrl]);
    if (logoUrl && !failed) {
      return (
        <img
          src={logoUrl}
          alt={symbol}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-9 h-9 rounded-xl object-cover border border-slate-200 dark:border-white/10 shrink-0"
        />
      );
    }
    return (
      <div className="w-9 h-9 rounded-xl bg-[#0055FF]/12 text-[#0055FF] font-mono-num font-bold text-xs flex items-center justify-center shrink-0">
        {symbol.slice(0, 3)}
      </div>
    );
  }
);

const MemeSignalCard: React.FC<{
  sig: MemeSignalItem;
  onGoToVip: () => void;
}> = React.memo(({ sig, onGoToVip }) => {
  const locked = Boolean(sig.lockedForFree);

  return (
    <article className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <TokenAvatar logoUrl={sig.logoUrl} symbol={sig.symbol} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[#0F172A] dark:text-white truncate font-mono-num">
                  {sig.symbol}
                </h3>
                {sig.isEarlyLaunch && (
                  <span className="text-[11px] font-bold text-[#F59E0B]">إطلاق مبكر</span>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">{sig.name}</div>
            </div>
          </div>

          <div className="text-left shrink-0">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${getRiskBadgeStyle(
                sig.riskBadge
              )}`}
            >
              درجة المخاطر (ليست احتمال ربح): {sig.riskScore}/100 ({getRiskLabelAr(sig.riskBadge)})
            </span>
            <div className="text-[11px] font-mono-num text-slate-500 mt-1">
              {sig.status}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-[#94A3B8] leading-relaxed">
          {sig.rationale}
        </p>

        {locked ? (
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-[#F59E0B]/35 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#F59E0B]">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>تفاصيل الدخول والأهداف TP1–TP3 ووقف الخسارة متاحة لأعضاء VIP</span>
            </div>
            <button
              type="button"
              onClick={onGoToVip}
              className="w-full py-2 px-3 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold cursor-pointer"
            >
              الترقية إلى VIP لفتح الإشارة اللحظية
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 text-xs">
            <div>
              <div className="text-[11px] text-slate-500">منطقة الدخول</div>
              <div dir="ltr" className="font-mono-num tabular-nums font-bold text-[#0F172A] dark:text-white">
                {formatMemePrice(sig.entryMin ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">TP1 / TP2 / TP3</div>
              <div dir="ltr" className="font-mono-num tabular-nums font-bold text-[#10B981]">
                {formatMemePrice(sig.tp1 ?? 0)} · {formatMemePrice(sig.tp3 ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">وقف الخسارة SL</div>
              <div dir="ltr" className="font-mono-num tabular-nums font-bold text-[#EF4444]">
                {formatMemePrice(sig.stopLoss ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">العائد/المخاطرة</div>
              <div dir="ltr" className="font-mono-num font-bold text-[#0055FF]">
                {sig.riskReward}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">حجم المركز المقترح</div>
              <div className="font-mono-num tabular-nums font-bold text-[#0F172A] dark:text-white">
                {sig.suggestedSizePct ?? 1}% كحد أقصى
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">التوقيت</div>
              <div className="font-mono-num text-slate-500">
                {new Date(sig.createdAt).toLocaleTimeString('ar-EG', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
        <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
          {PUMP_FUN_REFERRAL_DISCLOSURE_AR}
        </span>
        <a
          href={PUMP_FUN_REFERRAL_URL}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="px-3.5 py-2 rounded-xl bg-[#0055FF] hover:bg-[#0044CC] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <span>Trade on Pump.fun</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </article>
  );
});

const MemeBoardRow: React.FC<{
  token: MemeTokenItem;
  isVip: boolean;
  isWatched: boolean;
  onToggleWatch: (token: MemeTokenItem) => void;
}> = React.memo(({ token, isVip, isWatched, onToggleWatch }) => {
  const [showRiskBreakdown, setShowRiskBreakdown] = useState(false);

  return (
    <tr className="hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03] transition-colors">
      <td className="py-3.5 px-4">
        <div className="flex items-center gap-3 min-w-[160px]">
          <TokenAvatar logoUrl={token.logoUrl} symbol={token.symbol} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-[#0F172A] dark:text-white font-mono-num">
                {token.symbol}
              </span>
              {token.isEarlyLaunch && (
                <span className="text-[10px] font-bold text-[#F59E0B]">جديد</span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8] truncate max-w-[130px]">
              {token.name}
            </div>
          </div>
        </div>
      </td>

      <td className="py-3.5 px-3 font-mono-num tabular-nums font-bold text-[#0F172A] dark:text-white whitespace-nowrap" dir="ltr">
        {formatMemePrice(token.priceUsd)}
      </td>

      <td className="py-3.5 px-3 font-mono-num tabular-nums whitespace-nowrap" dir="ltr">
        <div className={token.change5m >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
          5m: {token.change5m >= 0 ? '+' : ''}
          {token.change5m.toFixed(1)}%
        </div>
        <div className={token.change1h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
          1h: {token.change1h >= 0 ? '+' : ''}
          {token.change1h.toFixed(1)}%
        </div>
      </td>

      <td
        dir="ltr"
        className={`py-3.5 px-3 font-mono-num tabular-nums font-semibold whitespace-nowrap ${
          token.change24h >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
        }`}
      >
        {token.change24h >= 0 ? '+' : ''}
        {token.change24h.toFixed(1)}%
      </td>

      <td
        className="py-3.5 px-3"
        title="اتجاه تقديري مستوفى من نسب التغير (24س / 6س / 1س / 5د) وليس سجل تداولات تاريخي"
      >
        <SparklineSvg points={token.sparkline} positive={token.change1h >= 0} />
      </td>

      <td className="py-3.5 px-3 font-mono-num tabular-nums text-xs whitespace-nowrap" dir="ltr">
        <div className="font-semibold text-[#0F172A] dark:text-white">
          Liq: {formatCompactUsd(token.liquidityUsd)}
        </div>
        <div className="text-slate-500">Vol: {formatCompactUsd(token.volume24hUsd)}</div>
      </td>

      <td className="py-3.5 px-3 font-mono-num tabular-nums text-xs whitespace-nowrap" dir="ltr">
        <div className="text-[#0F172A] dark:text-white">{formatCompactUsd(token.marketCapUsd)}</div>
        <div className="text-slate-500">{formatAgeHours(token.ageHours)}</div>
      </td>

      <td className="py-3.5 px-3 font-mono-num tabular-nums text-xs whitespace-nowrap" dir="ltr">
        <span className="text-[#10B981]">{token.buys24h}</span> /{' '}
        <span className="text-[#EF4444]">{token.sells24h}</span>
      </td>

      <td className="py-3.5 px-3 relative">
        <button
          type="button"
          onClick={() => setShowRiskBreakdown((p) => !p)}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${getRiskBadgeStyle(
            token.riskBadge
          )}`}
          title="اضغط لعرض تفصيل عوامل المخاطر"
        >
          <span>{token.riskScore}/100</span>
          <span>({getRiskLabelAr(token.riskBadge)})</span>
          <Info className="w-3 h-3" />
        </button>

        {showRiskBreakdown && (
          <div className="absolute left-4 top-12 z-30 w-72 rounded-xl bg-white dark:bg-[#18181F] border border-slate-200 dark:border-white/15 p-3.5 shadow-xl space-y-2 text-right">
            <div className="flex items-center justify-between text-xs font-bold text-[#0F172A] dark:text-white">
              <span>درجة المخاطر — ليست احتمال ربح ({token.riskScore}/100)</span>
              <button
                type="button"
                onClick={() => setShowRiskBreakdown(false)}
                className="text-slate-400 hover:text-[#EF4444] cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="space-y-1.5">
              {token.riskFactors.map((f) => (
                <div key={f.key} className="text-[11px] border-t border-slate-100 dark:border-white/10 pt-1">
                  <div className="flex items-center justify-between font-semibold text-[#0F172A] dark:text-white">
                    <span>{f.label}</span>
                    <span className="font-mono-num text-[#F59E0B]">
                      {f.score}/{f.maxScore}
                    </span>
                  </div>
                  <div className="text-slate-500 dark:text-[#94A3B8]">{f.detail}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </td>

      <td className="py-3.5 px-4 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleWatch(token)}
            aria-label={isWatched ? 'إزالة من المراقبة' : 'إضافة لتنبيهات المراقبة'}
            title={
              isVip
                ? isWatched
                  ? 'مضاف لقائمة المراقبة'
                  : 'إضافة إلى قائمة مراقبة البوت'
                : 'ميزة مراقبة البوت متاحة لباقة VIP'
            }
            className={`p-2 rounded-lg border transition-colors cursor-pointer ${
              isWatched
                ? 'border-[#F59E0B] bg-[#F59E0B]/15 text-[#F59E0B]'
                : 'border-slate-200 dark:border-white/10 text-slate-500 hover:text-[#0055FF]'
            }`}
          >
            {isWatched ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
          </button>

          <a
            href={PUMP_FUN_REFERRAL_URL}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="px-3 py-1.5 rounded-lg bg-[#0055FF] hover:bg-[#0044CC] text-white text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <span>Trade on Pump.fun</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </td>
    </tr>
  );
});

export const MemeCoinsView: React.FC<MemeCoinsViewProps> = ({
  initialSearch = '',
  onOpenAuth,
  onGoToVip,
  onNotify,
}) => {
  const { user, hasVipAccess } = useAuth();

  const [tokens, setTokens] = useState<MemeTokenItem[]>([]);
  const [signals, setSignals] = useState<MemeSignalItem[]>([]);
  const [stats, setStats] = useState<MemeTrackRecordStats | null>(null);
  const [watchlist, setWatchlist] = useState<MemeWatchlistItem[]>([]);
  const [isLoadingBoard, setIsLoadingBoard] = useState(true);
  const [boardError, setBoardError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [boardTab, setBoardTab] = useState<'all' | 'early'>('all');
  const [sortBy, setSortBy] = useState<'boost' | 'volume' | 'liquidity' | 'change1h' | 'lowest_risk'>('boost');

  // VIP advanced filters
  const [minLiquidity, setMinLiquidity] = useState<number>(0);
  const [maxRiskScore, setMaxRiskScore] = useState<number>(100);
  const [maxAgeHours, setMaxAgeHours] = useState<number>(0);

  // Watchlist alert target modal
  const [watchTargetToken, setWatchTargetToken] = useState<MemeTokenItem | null>(null);
  const [watchPriceInput, setWatchPriceInput] = useState('');
  const [watchDirection, setWatchDirection] = useState<'above' | 'below'>('above');

  useEffect(() => {
    if (initialSearch) setSearchQuery(initialSearch);
  }, [initialSearch]);

  const loadAllMemeData = useCallback(async () => {
    setIsLoadingBoard(true);
    setBoardError(null);
    try {
      const [trendingRes, signalsRes, statsRes, watchRes] = await Promise.all([
        fetchTrendingMemesApi(),
        fetchMemeSignalsApi(),
        fetchMemeStatsApi(),
        hasVipAccess ? fetchMemeWatchlistApi() : Promise.resolve([]),
      ]);

      if (!trendingRes.success) {
        setBoardError(trendingRes.error ?? 'تعذر جلب بيانات عملات الميم حالياً.');
      } else {
        setTokens(trendingRes.tokens);
      }

      setSignals(signalsRes.signals);
      setStats(statsRes);
      setWatchlist(watchRes);
    } finally {
      setIsLoadingBoard(false);
    }
  }, [hasVipAccess]);

  useEffect(() => {
    void loadAllMemeData();
    const timer = setInterval(() => {
      void loadAllMemeData();
    }, 45000);
    return () => clearInterval(timer);
  }, [loadAllMemeData]);

  const filteredTokens = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tokens.filter((t) => {
      if (boardTab === 'early' && !t.isEarlyLaunch) return false;
      if (q && !t.symbol.toLowerCase().includes(q) && !t.name.toLowerCase().includes(q) && !t.tokenAddress.toLowerCase().includes(q)) {
        return false;
      }
      if (hasVipAccess) {
        if (minLiquidity > 0 && t.liquidityUsd < minLiquidity) return false;
        if (maxRiskScore < 100 && t.riskScore > maxRiskScore) return false;
        if (maxAgeHours > 0 && t.ageHours > maxAgeHours) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'volume') return b.volume24hUsd - a.volume24hUsd;
      if (sortBy === 'liquidity') return b.liquidityUsd - a.liquidityUsd;
      if (sortBy === 'change1h') return b.change1h - a.change1h;
      if (sortBy === 'lowest_risk') return a.riskScore - b.riskScore;
      return b.boostAmount - a.boostAmount || b.volume24hUsd - a.volume24hUsd;
    });
  }, [tokens, searchQuery, boardTab, sortBy, hasVipAccess, minLiquidity, maxRiskScore, maxAgeHours]);

  const watchlistByToken = useMemo(() => {
    const map = new Map<string, MemeWatchlistItem>();
    watchlist.forEach((w) => map.set(w.tokenAddress, w));
    return map;
  }, [watchlist]);

  const handleToggleWatch = useCallback(
    (token: MemeTokenItem) => {
      if (!user) {
        onOpenAuth();
        return;
      }
      if (!hasVipAccess) {
        onNotify('قائمة مراقبة عملات الميم وتنبيهات البوت حصرية لباقة VIP.');
        onGoToVip();
        return;
      }
      const existing = watchlistByToken.get(token.tokenAddress);
      if (existing) {
        void deleteMemeWatchlistApi(existing.id).then((ok) => {
          if (ok) {
            onNotify(`تمت إزالة ${token.symbol} من قائمة المراقبة.`);
            void fetchMemeWatchlistApi().then(setWatchlist);
          }
        });
        return;
      }
      setWatchTargetToken(token);
      setWatchPriceInput(String(token.priceUsd));
      setWatchDirection('above');
    },
    [user, hasVipAccess, watchlistByToken, onOpenAuth, onGoToVip, onNotify]
  );

  useEffect(() => {
    if (!watchTargetToken) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWatchTargetToken(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [watchTargetToken]);

  const handleSaveWatchAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!watchTargetToken) return;
    const trimmedPrice = watchPriceInput.trim();
    const targetPrice = trimmedPrice ? parseFloat(trimmedPrice) : null;
    if (trimmedPrice && (!Number.isFinite(targetPrice) || (targetPrice ?? 0) <= 0)) {
      onNotify('يرجى إدخال سعر مستهدف موجب وصالح.');
      return;
    }
    const res = await upsertMemeWatchlistApi({
      tokenAddress: watchTargetToken.tokenAddress,
      pairAddress: watchTargetToken.pairAddress,
      symbol: watchTargetToken.symbol,
      name: watchTargetToken.name,
      targetPriceUsd: targetPrice,
      alertDirection: watchDirection,
    });
    if (!res.success) {
      onNotify(res.error ?? 'تعذر حفظ التنبيه.');
      return;
    }
    onNotify(`تمت إضافة ${watchTargetToken.symbol} لقائمة مراقبة VIP مع تنبيه البوت.`);
    setWatchTargetToken(null);
    const updated = await fetchMemeWatchlistApi();
    setWatchlist(updated);
  };

  return (
    <section className="space-y-6">
      {/* Mandatory Prominent Risk Warning */}
      <div className="rounded-2xl bg-[#EF4444]/8 border border-[#EF4444]/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <h2 className="font-bold text-[#0F172A] dark:text-white">
              تحذير مخاطر — عملات الميم (Solana)
            </h2>
            <p className="text-slate-600 dark:text-[#94A3B8] leading-relaxed">
              تداول عملات الميم شديد التقلب وعالي المخاطرة. التزم بإدارة رأس المال (1–2% كحد أقصى للصفقة).
            </p>
          </div>
        </div>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8] shrink-0">
          {PUMP_FUN_REFERRAL_DISCLOSURE_AR}
        </span>
      </div>

      {/* Real SQLite Track Record Strip (No Fake Stats) */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F172A] dark:text-white font-display">
              عملات الميم | Meme Coins (Solana)
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
              بيانات Solana المباشرة مع تقييم المخاطر (0–100).
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadAllMemeData()}
            disabled={isLoadingBoard}
            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#0F172A] dark:text-white hover:border-[#0055FF] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingBoard ? 'animate-spin' : ''}`} />
            <span>تحديث البيانات</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">إجمالي الإشارات المسجلة</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-[#0F172A] dark:text-white">
              {stats?.totalSignals ?? 0}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">صفقات نشطة حالياً</div>
            <div className="font-mono-num tabular-nums text-lg font-bold text-[#0055FF]">
              {stats?.activeCount ?? 0}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">الصاعد / الخاسر (شامل المنتهي)</div>
            <div className="font-mono-num tabular-nums text-lg font-bold">
              <span className="text-[#10B981]">{stats?.winsCount ?? 0}</span> /{' '}
              <span className="text-[#EF4444]">{stats?.lossesCount ?? 0}</span>
              {(stats?.expiredCount ?? 0) > 0 && (
                <span className="text-[10px] font-normal text-slate-500 mr-1.5">
                  (منتهي: {stats?.expiredCount})
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">نسبة النجاح الحقيقية (DB)</div>
            <div className="font-mono-num tabular-nums text-sm font-bold text-[#F59E0B]">
              {stats && stats.decidedCount > 0 && stats.winRatePct !== null
                ? `${stats.winRatePct}% (متوسط ${stats.avgPnlPct ?? 0}%)`
                : 'لا توجد صفقات محسومة بعد'}
            </div>
          </div>
        </div>
      </div>

      {/* Signals Deck */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-white font-display flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#F59E0B]" />
            <span>إشارات عملات الميم المقيّمة</span>
          </h2>
          {!hasVipAccess && (
            <button
              type="button"
              onClick={onGoToVip}
              className="text-xs font-semibold text-[#0055FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5 text-[#F59E0B]" />
              <span>الإشارات المجانية متأخرة 15 دقيقة · الترقية لـ VIP</span>
            </button>
          )}
        </div>

        {signals.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
            لا توجد إشارات نشطة مطابقة لمعايير السيولة والمخاطر في هذه اللحظة.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {signals.map((sig) => (
              <MemeSignalCard key={sig.id} sig={sig} onGoToVip={onGoToVip} />
            ))}
          </div>
        )}
      </div>

      {/* Watchlist Section (VIP) */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#0055FF]" />
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
              قائمة المراقبة وتنبيهات بوت تيليغرام (VIP)
            </h2>
          </div>
          {!hasVipAccess && (
            <button
              type="button"
              onClick={onGoToVip}
              className="px-3 py-1.5 rounded-lg bg-[#0055FF]/10 text-[#0055FF] text-xs font-semibold cursor-pointer"
            >
              تفعيل VIP للمراقبة التلقائية
            </button>
          )}
        </div>

        {!hasVipAccess ? (
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            يتيح اشتراك VIP حفظ عملات الميم مع سعر مستهدف واستلام إشعار مباشر على بوت تيليغرام عند وصول السعر.
          </p>
        ) : watchlist.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            قائمة المراقبة فارغة. اضغط على أيقونة الجرس بجانب أي عملة في الجدول أدناه لإضافة تنبيه سعر.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {watchlist.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-3 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-bold font-mono-num text-[#0F172A] dark:text-white">
                    {item.symbol}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono-num" dir="ltr">
                    {item.targetPriceUsd
                      ? `${item.alertDirection === 'above' ? '≥' : '≤'} ${formatMemePrice(item.targetPriceUsd)}`
                      : 'مراقبة عامة'}
                    {item.triggeredAt ? ' · تم التنبيه' : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await deleteMemeWatchlistApi(item.id);
                    if (ok) {
                      setWatchlist((prev) => prev.filter((w) => w.id !== item.id));
                      onNotify(`تمت إزالة ${item.symbol} من المراقبة.`);
                    }
                  }}
                  className="p-1.5 text-[#EF4444] hover:bg-[#EF4444]/10 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Live Trending Solana Board */}
      <div className="rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-white/10 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <SlidingTabRail
              items={[
                { id: 'all', label: 'العملات الرائجة', badge: tokens.length },
                {
                  id: 'early',
                  label: 'إطلاقات مبكرة <24h',
                  badge: tokens.filter((t) => t.isEarlyLaunch).length,
                  tone: 'amber',
                },
              ]}
              value={boardTab}
              onChange={setBoardTab}
              ariaLabel="تبويبات عملات الميم"
              variant="subtle"
              size="sm"
            />

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالرمز أو العقد..."
                  className="w-full pr-8 pl-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs font-semibold"
              >
                <option value="boost">الأكثر رواجاً</option>
                <option value="volume">أعلى حجم 24h</option>
                <option value="liquidity">أعلى سيولة</option>
                <option value="change1h">تغير 1h</option>
                <option value="lowest_risk">أقل مخاطرة</option>
              </select>
            </div>
          </div>

          {/* VIP Advanced Filters Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/10 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#0F172A] dark:text-white">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#0055FF]" />
              <span>فلاتر VIP المتقدمة (السيولة / المخاطر / العمر):</span>
            </div>

            {hasVipAccess ? (
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={minLiquidity}
                  onChange={(e) => setMinLiquidity(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <option value={0}>كل مستويات السيولة</option>
                  <option value={25000}>سيولة ≥ $25K</option>
                  <option value={100000}>سيولة ≥ $100K</option>
                  <option value={500000}>سيولة ≥ $500K</option>
                </select>
                <select
                  value={maxRiskScore}
                  onChange={(e) => setMaxRiskScore(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <option value={100}>كل درجات المخاطر</option>
                  <option value={35}>منخفض فقط (≤35)</option>
                  <option value={60}>متوسط وأقل (≤60)</option>
                </select>
                <select
                  value={maxAgeHours}
                  onChange={(e) => setMaxAgeHours(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <option value={0}>كل الأعمار</option>
                  <option value={6}>أقل من 6 ساعات</option>
                  <option value={24}>أقل من 24 ساعة</option>
                </select>
              </div>
            ) : (
              <button
                type="button"
                onClick={onGoToVip}
                className="text-xs font-semibold text-[#F59E0B] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>فلاتر السيولة والمخاطر والعمر متاحة لـ VIP</span>
              </button>
            )}
          </div>
        </div>

        {isLoadingBoard && tokens.length === 0 ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-white/5" />
            ))}
          </div>
        ) : boardError && tokens.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <ShieldAlert className="w-8 h-8 text-[#EF4444] mx-auto" />
            <p className="text-xs text-slate-600 dark:text-[#94A3B8]">{boardError}</p>
            <button
              type="button"
              onClick={() => void loadAllMemeData()}
              className="px-4 py-2 rounded-xl bg-[#0055FF] text-white text-xs font-semibold cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : filteredTokens.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
            لا توجد عملات ميم مطابقة لشروط البحث والتصفية الحالية.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] text-slate-500 dark:text-[#94A3B8]">
                  <th className="py-3 px-4 font-medium">العملة</th>
                  <th className="py-3 px-3 font-medium">السعر</th>
                  <th className="py-3 px-3 font-medium">5m / 1h</th>
                  <th className="py-3 px-3 font-medium">24h</th>
                  <th
                    className="py-3 px-3 font-medium"
                    title="مسار تقديري مستوفى من نسب التغير (24س / 6س / 1س / 5د)"
                  >
                    اتجاه تقديري مستوفى (24س ← 5د)
                  </th>
                  <th className="py-3 px-3 font-medium">السيولة / الحجم</th>
                  <th className="py-3 px-3 font-medium">MCap / العمر</th>
                  <th className="py-3 px-3 font-medium">شراء / بيع</th>
                  <th className="py-3 px-3 font-medium">درجة المخاطر (ليست احتمال ربح)</th>
                  <th className="py-3 px-4 font-medium">التنفيذ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {filteredTokens.map((token) => (
                  <MemeBoardRow
                    key={token.pairAddress}
                    token={token}
                    isVip={hasVipAccess}
                    isWatched={watchlistByToken.has(token.tokenAddress)}
                    onToggleWatch={handleToggleWatch}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Watchlist Price Target Modal */}
      {watchTargetToken && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setWatchTargetToken(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveWatchAlert}
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
              تفعيل تنبيه سعر {watchTargetToken.symbol} عبر البوت
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">الشرط</label>
                <select
                  value={watchDirection}
                  onChange={(e) => setWatchDirection(e.target.value as 'above' | 'below')}
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 text-xs"
                >
                  <option value="above">صعود أعلى من</option>
                  <option value="below">هبوط أقل من</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">السعر المستهدف ($)</label>
                <input
                  type="number"
                  step="any"
                  value={watchPriceInput}
                  onChange={(e) => setWatchPriceInput(e.target.value)}
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 font-mono-num text-xs"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWatchTargetToken(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0055FF] text-white text-xs font-semibold cursor-pointer"
              >
                حفظ التنبيه
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
