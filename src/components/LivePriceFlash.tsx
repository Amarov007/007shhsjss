import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { formatPrice } from '../services/quantEngine';

interface LivePriceFlashProps {
  price: number | undefined;
  decimals?: number;
  className?: string;
  prefix?: string;
}

export const LivePriceFlash: React.FC<LivePriceFlashProps> = React.memo(
  ({ price, decimals = 2, className = '', prefix = '$' }) => {
    if (price === undefined) {
      return (
        <span
          dir="ltr"
          className={`inline-flex items-center justify-end font-mono-num tabular-nums leading-tight shrink-0 [contain:layout_style] text-slate-400 ${className}`}
        >
          —
        </span>
      );
    }

    return (
      <span
        dir="ltr"
        className={`inline-flex items-center justify-end font-mono-num tabular-nums leading-tight whitespace-nowrap shrink-0 [contain:layout_style] transition-colors duration-200 ${className}`}
      >
        {prefix}
        {formatPrice(price, decimals)}
      </span>
    );
  }
);

interface ConnectionLostBannerProps {
  onReconnect: () => void;
  isLoading: boolean;
}

export const ConnectionLostBanner: React.FC<ConnectionLostBannerProps> = ({
  onReconnect,
  isLoading,
}) => {
  return (
    <div className="rounded-xl bg-[#EF4444]/8 border border-[#EF4444]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 text-xs">
        <WifiOff className="w-4 h-4 text-[#EF4444] shrink-0" />
        <div>
          <span className="font-semibold text-[#EF4444]">انقطع الاتصال بمزود البيانات</span>
          <span className="text-slate-600 dark:text-[#94A3B8] mr-2">
            تعذر استلام التحديثات الحية من خادم Binance في الوقت الفعلي.
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onReconnect}
        disabled={isLoading}
        className="px-3.5 py-1.5 rounded-lg bg-[#EF4444] hover:bg-[#dc2626] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
        <span>إعادة الاتصال</span>
      </button>
    </div>
  );
};
