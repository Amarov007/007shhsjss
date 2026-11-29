import React, { useEffect, useMemo, useState } from 'react';
import { getOfficialCryptoLogoSources } from '../services/cryptoLogos';

interface AssetLogoProps {
  pair: string;
  isGold?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const AssetLogo: React.FC<AssetLogoProps> = ({
  pair,
  isGold = false,
  size = 'md',
}) => {
  const { baseSymbol, sources } = useMemo(() => getOfficialCryptoLogoSources(pair), [pair]);
  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => {
    setSourceIndex(0);
  }, [pair]);

  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 text-[10px]'
      : size === 'lg'
      ? 'w-11 h-11 text-xs'
      : 'w-9 h-9 text-xs';

  if (isGold || baseSymbol === 'XAU' || pair.toUpperCase() === 'XAUUSD') {
    return (
      <div
        className={`${sizeClass} rounded-full bg-[#F59E0B]/15 border border-[#F59E0B]/40 flex items-center justify-center shrink-0 overflow-hidden`}
        title="الذهب الفوري XAU/USD (CFD)"
      >
        <svg viewBox="0 0 32 32" className="w-[68%] h-[68%]" aria-hidden="true">
          <defs>
            <linearGradient id="goldIngotGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <polygon points="7,22 11,10 21,10 25,22" fill="url(#goldIngotGrad)" />
          <polygon points="11,10 13,13 19,13 21,10" fill="#FEF3C7" opacity="0.7" />
        </svg>
      </div>
    );
  }

  if (sourceIndex >= sources.length) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-[#0055FF]/12 border border-[#0055FF]/30 text-[#0055FF] flex items-center justify-center font-mono-num font-bold shrink-0`}
        title={baseSymbol}
      >
        {baseSymbol.slice(0, 3)}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-white dark:bg-[#18181F] border border-slate-200 dark:border-white/15 flex items-center justify-center shrink-0 overflow-hidden p-0.5`}
      title={baseSymbol}
    >
      <img
        src={sources[sourceIndex]}
        alt={`${baseSymbol} official logo`}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setSourceIndex((prev) => prev + 1)}
        className="w-full h-full object-contain rounded-full"
      />
    </div>
  );
};
