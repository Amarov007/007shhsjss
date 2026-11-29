import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyValueButtonProps {
  value: string;
  label?: string;
  onCopied?: (msg: string) => void;
  size?: 'xs' | 'sm';
  showText?: boolean;
  className?: string;
}

export const CopyValueButton: React.FC<CopyValueButtonProps> = ({
  value,
  label = 'الرقم',
  onCopied,
  size = 'xs',
  showText = false,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      onCopied?.(`تم نسخ ${label}: ${value}`);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      onCopied?.('تعذر النسخ التلقائي — تأكد من صلاحيات الحافظة في المتصفح.');
    }
  };

  const sizeClasses = showText
    ? size === 'sm'
      ? 'h-7 px-2.5 rounded-lg text-[11px] gap-1.5'
      : 'h-6 px-2 rounded-lg text-[10px] gap-1'
    : size === 'sm'
    ? 'h-7 min-w-[28px] px-1.5 rounded-lg text-[10px] gap-1'
    : 'h-6 min-w-[24px] px-1.5 rounded-md text-[10px] gap-1';

  const iconSizing = size === 'sm' ? 'w-3.5 h-3.5' : 'w-3 h-3';

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`نسخ ${label}`}
      title={copied ? 'تم النسخ' : `نسخ ${label}`}
      className={`inline-flex items-center justify-center shrink-0 font-semibold border transition-all duration-150 active:scale-[0.94] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0055FF] ${sizeClasses} ${
        copied
          ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981] shadow-[0_2px_10px_-3px_rgba(16,185,129,0.45)]'
          : 'bg-white dark:bg-[#141419] border-slate-200/90 dark:border-white/12 text-slate-500 dark:text-[#94A3B8] hover:text-[#0055FF] dark:hover:text-white hover:border-[#0055FF]/50 hover:bg-[#0055FF]/[0.06] shadow-[0_1px_2px_rgba(15,23,42,0.04)]'
      } ${className}`}
    >
      {copied ? (
        <>
          <Check className={`${iconSizing} shrink-0`} />
          <span className="leading-none whitespace-nowrap">تم</span>
        </>
      ) : (
        <>
          <Copy className={`${iconSizing} shrink-0`} />
          {showText && <span className="leading-none whitespace-nowrap">نسخ</span>}
        </>
      )}
    </button>
  );
};
