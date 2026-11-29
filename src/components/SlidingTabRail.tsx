import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { playLuggageLockClick } from '../utils/soundEffects';
import { triggerTelegramHaptic } from '../services/telegramBridge';

export interface SlidingTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
  badge?: number | string;
  tone?: 'blue' | 'emerald' | 'amber' | 'rose';
}

interface SlidingTabRailProps<T extends string = string> {
  items: readonly SlidingTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  variant?: 'subnav' | 'panel' | 'subtle';
  size?: 'sm' | 'md';
  stretch?: boolean;
  className?: string;
}

const INDICATOR_TONE_CLASSES: Record<NonNullable<SlidingTabItem['tone']>, string> = {
  blue: 'bg-gradient-to-l from-[#0055FF] to-[#1D4ED8] shadow-[0_4px_14px_rgba(0,85,255,0.28)]',
  emerald:
    'bg-gradient-to-l from-[#10B981] to-[#059669] shadow-[0_4px_14px_rgba(16,185,129,0.25)]',
  amber:
    'bg-gradient-to-l from-[#F59E0B] to-[#D97706] shadow-[0_4px_14px_rgba(245,158,11,0.28)]',
  rose: 'bg-gradient-to-l from-[#EF4444] to-[#DC2626] shadow-[0_4px_14px_rgba(239,68,68,0.25)]',
};

export function SlidingTabRail<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  variant = 'panel',
  size = 'md',
  stretch = false,
  className = '',
}: SlidingTabRailProps<T>) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });

  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });
  const [overflow, setOverflow] = useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });

  const activeItem = items.find((i) => i.id === value) ?? items[0];
  const activeTone = activeItem?.tone ?? 'blue';

  const measureIndicator = useCallback(() => {
    const inner = innerRef.current;
    const activeBtn = buttonRefs.current[value];
    if (!inner || !activeBtn) return;

    const innerRect = inner.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const left = btnRect.left - innerRect.left;
    const width = btnRect.width;

    if (width > 0) {
      setIndicator((prev) => {
        if (
          prev.ready &&
          Math.abs(prev.left - left) < 0.5 &&
          Math.abs(prev.width - width) < 0.5
        ) {
          return prev;
        }
        return { left, width, ready: true };
      });
    }
  }, [value]);

  const measureOverflow = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || items.length === 0) return;

    const firstBtn = buttonRefs.current[items[0].id];
    const lastBtn = buttonRefs.current[items[items.length - 1].id];
    if (!firstBtn || !lastBtn) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const firstRect = firstBtn.getBoundingClientRect();
    const lastRect = lastBtn.getBoundingClientRect();

    const minEdge = Math.min(firstRect.left, lastRect.left);
    const maxEdge = Math.max(firstRect.right, lastRect.right);

    const hasLeft = minEdge < scrollerRect.left - 4;
    const hasRight = maxEdge > scrollerRect.right + 4;

    setOverflow((prev) =>
      prev.left === hasLeft && prev.right === hasRight
        ? prev
        : { left: hasLeft, right: hasRight }
    );
  }, [items]);

  useLayoutEffect(() => {
    measureIndicator();
    measureOverflow();
  }, [measureIndicator, measureOverflow, items]);

  // Smoothly keep active tab visible and centered horizontally on selection
  useEffect(() => {
    const activeBtn = buttonRefs.current[value];
    if (!activeBtn) return;
    const rafId = window.requestAnimationFrame(() => {
      activeBtn.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
      measureIndicator();
      measureOverflow();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [value, measureIndicator, measureOverflow]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const inner = innerRef.current;
    if (!scroller || !inner) return;

    const handleScrollOrResize = () => {
      measureIndicator();
      measureOverflow();
    };

    scroller.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleScrollOrResize);
      ro.observe(scroller);
      ro.observe(inner);
    }

    return () => {
      scroller.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
      ro?.disconnect();
    };
  }, [measureIndicator, measureOverflow]);

  const scrollByDirection = (dir: 'left' | 'right') => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const step = Math.max(180, Math.round(scroller.clientWidth * 0.58));
    scroller.scrollBy({
      left: dir === 'left' ? -step : step,
      behavior: 'smooth',
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (e.pointerType === 'touch') return; // Native momentum touch scroll is superior on touchscreens
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: scroller.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    const drag = dragRef.current;
    if (!scroller || !drag.active || drag.pointerId !== e.pointerId) return;

    const deltaX = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(deltaX) > 6) {
      drag.moved = true;
      try {
        scroller.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }
    if (!drag.moved) return;
    scroller.scrollLeft = drag.startScrollLeft - deltaX;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const scroller = scrollerRef.current;
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    if (scroller && drag.moved) {
      try {
        if (scroller.hasPointerCapture(e.pointerId)) {
          scroller.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    drag.active = false;
    drag.pointerId = null;
    window.setTimeout(() => {
      drag.moved = false;
    }, 0);
  };

  const handleTabSelect = (id: T) => {
    if (dragRef.current.moved) return;
    if (id !== value) {
      playLuggageLockClick(1.02);
      triggerTelegramHaptic('light');
      onChange(id);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = items.findIndex((i) => i.id === value);
    if (idx < 0) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = items[(idx - 1 + items.length) % items.length];
      if (next) handleTabSelect(next.id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = items[(idx + 1) % items.length];
      if (next) handleTabSelect(next.id);
    }
  };

  const wrapperClasses =
    variant === 'subnav'
      ? 'relative w-full'
      : variant === 'subtle'
      ? 'relative rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-slate-200 dark:border-white/10 p-1'
      : 'relative rounded-2xl bg-white dark:bg-[#121216] border border-slate-200 dark:border-white/10 p-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]';

  const edgeBg =
    variant === 'subnav'
      ? 'from-white via-white/95 dark:from-[#09090B] dark:via-[#09090B]/95'
      : variant === 'subtle'
      ? 'from-[#F8FAFC] via-[#F8FAFC]/95 dark:from-[#09090B] dark:via-[#09090B]/95'
      : 'from-white via-white/95 dark:from-[#121216] dark:via-[#121216]/95';

  const btnPadding =
    size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-3.5 sm:px-4 py-2 text-xs';

  return (
    <div className={`${wrapperClasses} ${className}`}>
      {/* Right Edge Scroll Button & Optical Fade */}
      {overflow.right && (
        <div
          className={`pointer-events-none absolute inset-y-0 right-0 z-20 flex items-center pr-1 pl-6 bg-gradient-to-l ${edgeBg} to-transparent rounded-r-xl`}
        >
          <button
            type="button"
            onClick={() => scrollByDirection('right')}
            aria-label="التمرير لليمين"
            className="pointer-events-auto w-7 h-7 rounded-full bg-white dark:bg-[#1A1C23] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:text-[#0055FF] hover:border-[#0055FF]/40 shadow-sm flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Left Edge Scroll Button & Optical Fade */}
      {overflow.left && (
        <div
          className={`pointer-events-none absolute inset-y-0 left-0 z-20 flex items-center pl-1 pr-6 bg-gradient-to-r ${edgeBg} to-transparent rounded-l-xl`}
        >
          <button
            type="button"
            onClick={() => scrollByDirection('left')}
            aria-label="التمرير لليسار"
            className="pointer-events-auto w-7 h-7 rounded-full bg-white dark:bg-[#1A1C23] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:text-[#0055FF] hover:border-[#0055FF]/40 shadow-sm flex items-center justify-center transition-all active:scale-95 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Drag & Touch Scrollable Viewport */}
      <div
        ref={scrollerRef}
        role="tablist"
        aria-label={ariaLabel}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative overflow-x-auto no-scrollbar scroll-smooth select-none cursor-grab active:cursor-grabbing"
      >
        <div
          ref={innerRef}
          className={`relative inline-flex items-center gap-1 ${
            stretch ? 'min-w-full' : ''
          }`}
        >
          {/* Hardware-Accelerated Floating Active Capsule Indicator */}
          {indicator.ready && (
            <div
              aria-hidden="true"
              style={{
                width: `${indicator.width}px`,
                transform: `translate3d(${indicator.left}px, 0, 0)`,
              }}
              className={`pointer-events-none absolute inset-y-0 left-0 rounded-xl transition-[transform,width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                INDICATOR_TONE_CLASSES[activeTone]
              }`}
            >
              <span className="absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/45 to-transparent" />
            </div>
          )}

          {items.map((tab) => {
            const isActive = tab.id === value;
            const useDarkInkOnAmber = isActive && (tab.tone === 'amber');
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  buttonRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleTabSelect(tab.id)}
                className={`relative z-10 ${btnPadding} ${
                  stretch ? 'flex-1 justify-center' : ''
                } rounded-xl font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0055FF]/60 ${
                  isActive
                    ? useDarkInkOnAmber
                      ? 'text-[#09090B] font-bold'
                      : 'text-white font-bold'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-white'
                }`}
              >
                {tab.icon && <span className="shrink-0 flex items-center">{tab.icon}</span>}
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
                  <span
                    dir="ltr"
                    className={`font-mono-num tabular-nums text-[10px] px-1.5 py-0.5 rounded-md font-bold leading-none ${
                      isActive
                        ? useDarkInkOnAmber
                          ? 'bg-black/15 text-[#09090B]'
                          : 'bg-white/20 text-white'
                        : 'bg-[#0055FF]/10 text-[#0055FF] dark:bg-white/10 dark:text-slate-200'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
