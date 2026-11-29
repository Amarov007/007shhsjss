import React, { useEffect, useMemo, useState } from 'react';
import { PropFirmItemMinimal } from '../utils/propFirmData';

interface PropFirmLogoProps {
  firm: PropFirmItemMinimal;
  size?: 'sm' | 'md' | 'lg';
}

export const PropFirmLogo: React.FC<PropFirmLogoProps> = ({ firm, size = 'lg' }) => {
  const sources = useMemo(() => {
    if (Array.isArray(firm.logoUrl)) return firm.logoUrl.filter(Boolean);
    return [firm.logoUrl].filter(Boolean);
  }, [firm.logoUrl]);

  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => {
    setSourceIndex(0);
  }, [firm.logoUrl]);

  const dimsClass =
    size === 'sm'
      ? 'w-6 h-6 rounded-md text-[10px]'
      : size === 'md'
      ? 'w-8 h-8 rounded-lg text-xs'
      : 'w-11 h-11 rounded-xl text-sm';

  if (sourceIndex >= sources.length || sources.length === 0) {
    return (
      <div
        className={`${dimsClass} flex items-center justify-center text-white font-display font-extrabold shrink-0 shadow-sm`}
        style={{ backgroundColor: firm.accentHex }}
        aria-hidden="true"
        title={firm.name}
      >
        {firm.monogram}
      </div>
    );
  }

  return (
    <img
      src={sources[sourceIndex]}
      alt={`شعار ${firm.name} الرسمي`}
      loading="lazy"
      decoding="async"
      onError={() => setSourceIndex((prev) => prev + 1)}
      className={`${dimsClass} object-contain bg-white dark:bg-[#18181F] border border-slate-200 dark:border-white/10 p-0.5 shrink-0 select-none shadow-sm`}
    />
  );
};
