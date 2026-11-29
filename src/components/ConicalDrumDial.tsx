import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { playLuggageLockClick } from '../utils/soundEffects';
import { triggerTelegramHaptic } from '../services/telegramBridge';

export interface ConicalDialOption<T extends string = string> {
  value: T;
  label: string;
  sublabel?: string;
  count?: number;
  tone?: 'neutral' | 'blue' | 'emerald' | 'amber' | 'rose';
}

interface ConicalDrumDialProps<T extends string = string> {
  title: string;
  options: ConicalDialOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  size?: 'md' | 'sm';
  dir?: 'rtl' | 'ltr';
  className?: string;
}

const TONE_ACCENTS: Record<
  NonNullable<ConicalDialOption['tone']>,
  { text: string; bar: string; border: string; tint: string }
> = {
  neutral: {
    text: 'text-[#0055FF] dark:text-[#60A5FA]',
    bar: 'bg-[#0055FF] dark:bg-[#3B82F6]',
    border: 'border-[#0055FF]/50 dark:border-[#3B82F6]/65',
    tint: 'bg-[#0055FF]/[0.05] dark:bg-[#3B82F6]/[0.09]',
  },
  blue: {
    text: 'text-[#0055FF] dark:text-[#60A5FA]',
    bar: 'bg-[#0055FF] dark:bg-[#3B82F6]',
    border: 'border-[#0055FF]/55 dark:border-[#3B82F6]/70',
    tint: 'bg-[#0055FF]/[0.06] dark:bg-[#3B82F6]/[0.10]',
  },
  emerald: {
    text: 'text-[#059669] dark:text-[#34D399]',
    bar: 'bg-[#10B981]',
    border: 'border-[#10B981]/55 dark:border-[#34D399]/65',
    tint: 'bg-[#10B981]/[0.06] dark:bg-[#10B981]/[0.10]',
  },
  amber: {
    text: 'text-[#D97706] dark:text-[#FBBF24]',
    bar: 'bg-[#F59E0B]',
    border: 'border-[#F59E0B]/60 dark:border-[#FBBF24]/70',
    tint: 'bg-[#F59E0B]/[0.07] dark:bg-[#F59E0B]/[0.11]',
  },
  rose: {
    text: 'text-[#DC2626] dark:text-[#F87171]',
    bar: 'bg-[#EF4444]',
    border: 'border-[#EF4444]/55 dark:border-[#F87171]/65',
    tint: 'bg-[#EF4444]/[0.06] dark:bg-[#EF4444]/[0.10]',
  },
};

export function ConicalDrumDial<T extends string = string>({
  title,
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  dir = 'rtl',
  className = '',
}: ConicalDrumDialProps<T>) {
  const uid = useId().replace(/:/g, '_');
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const momentumRafRef = useRef<number | null>(null);

  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startY: number;
    startIndex: number;
    lastY: number;
    lastTime: number;
    velocityY: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: null,
    startY: 0,
    startIndex: 0,
    lastY: 0,
    lastTime: 0,
    velocityY: 0,
    moved: false,
  });

  const lastEmittedIdxRef = useRef<number>(
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const lastWheelAtRef = useRef<number>(0);

  const [dragFraction, setDragFraction] = useState<number>(0);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isHovered, setIsHovered] = useState<boolean>(false);

  const activeIndex = useMemo(() => {
    const idx = options.findIndex((o) => o.value === value);
    return idx >= 0 ? idx : 0;
  }, [options, value]);

  useEffect(() => {
    lastEmittedIdxRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    return () => {
      if (momentumRafRef.current !== null) {
        window.cancelAnimationFrame(momentumRafRef.current);
      }
    };
  }, []);

  const activeOption = options[activeIndex] ?? options[0];
  const activeTone = TONE_ACCENTS[activeOption?.tone ?? 'blue'];

  const stepPx = size === 'sm' ? 32 : 38;
  const itemSpacingPx = size === 'sm' ? 31 : 38;
  const viewportHeightPx = size === 'sm' ? 128 : 158;

  const commitIndex = useCallback(
    (rawIdx: number) => {
      if (options.length === 0) return;
      const clamped = Math.max(0, Math.min(options.length - 1, rawIdx));
      const next = options[clamped];
      if (!next) return;
      if (clamped !== lastEmittedIdxRef.current) {
        lastEmittedIdxRef.current = clamped;
        const pitch = 0.92 + (clamped / Math.max(1, options.length - 1)) * 0.22;
        playLuggageLockClick(pitch);
        triggerTelegramHaptic('light');
      }
      if (next.value !== value) {
        onChange(next.value);
      }
    },
    [onChange, options, value]
  );

  // Non-passive wheel listener for responsive vertical drum rotation without trapping page scroll at bounds
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      if (options.length <= 1) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(delta) < 6) return;

      const dirStep = delta > 0 ? 1 : -1;
      const currentIdx = lastEmittedIdxRef.current;
      const nextIdx = currentIdx + dirStep;
      const canStep = nextIdx >= 0 && nextIdx < options.length;
      if (!canStep) return;

      e.preventDefault();
      const now = Date.now();
      if (now - lastWheelAtRef.current < 80) return;
      lastWheelAtRef.current = now;
      commitIndex(nextIdx);
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleNativeWheel);
    };
  }, [commitIndex, options.length]);

  const stopMomentum = useCallback(() => {
    if (momentumRafRef.current !== null) {
      window.cancelAnimationFrame(momentumRafRef.current);
      momentumRafRef.current = null;
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (options.length <= 1) return;
    if ((e.target as HTMLElement).closest('[data-stepper-btn="true"]')) return;
    stopMomentum();
    const now = performance.now();
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startIndex: activeIndex,
      lastY: e.clientY,
      lastTime: now,
      velocityY: 0,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const deltaY = e.clientY - drag.startY;
    const now = performance.now();
    const dt = Math.max(8, now - drag.lastTime);
    const instantVy = (e.clientY - drag.lastY) / dt;
    drag.velocityY = drag.velocityY * 0.6 + instantVy * 0.4;
    drag.lastY = e.clientY;
    drag.lastTime = now;

    if (!drag.moved && Math.abs(deltaY) > 5) {
      drag.moved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    if (!drag.moved) return;

    // Dragging bottom -> top (negative deltaY) advances downward; top -> bottom (positive deltaY) returns upward
    const rawPos = drag.startIndex + -deltaY / stepPx;
    const minBound = -0.32;
    const maxBound = options.length - 1 + 0.32;
    const boundedPos = Math.max(minBound, Math.min(maxBound, rawPos));

    const snappedIdx = Math.max(0, Math.min(options.length - 1, Math.round(boundedPos)));
    if (snappedIdx !== lastEmittedIdxRef.current) {
      commitIndex(snappedIdx);
    }
    setDragFraction(boundedPos - snappedIdx);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;

    const wasMoved = drag.moved;
    const releaseVy = drag.velocityY; // px/ms

    if (wasMoved) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release error
      }
    }

    dragStateRef.current.active = false;
    dragStateRef.current.pointerId = null;
    setIsDragging(false);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!wasMoved || prefersReduced || Math.abs(releaseVy) < 0.35) {
      setDragFraction(0);
      return;
    }

    // Smooth inertial coast along the conical drum after a brisk flick
    let currentPos = lastEmittedIdxRef.current + dragFraction;
    let velStepsPerFrame = (-releaseVy * 16) / stepPx;
    velStepsPerFrame = Math.max(-0.55, Math.min(0.55, velStepsPerFrame));

    const tickCoast = () => {
      velStepsPerFrame *= 0.86;
      currentPos += velStepsPerFrame;
      const clampedPos = Math.max(0, Math.min(options.length - 1, currentPos));
      const nearestIdx = Math.round(clampedPos);

      if (nearestIdx !== lastEmittedIdxRef.current) {
        commitIndex(nearestIdx);
      }

      if (Math.abs(velStepsPerFrame) < 0.02 || clampedPos !== currentPos) {
        setDragFraction(0);
        momentumRafRef.current = null;
        return;
      }

      setDragFraction(clampedPos - nearestIdx);
      momentumRafRef.current = window.requestAnimationFrame(tickCoast);
    };

    momentumRafRef.current = window.requestAnimationFrame(tickCoast);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      commitIndex(activeIndex - 1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      commitIndex(activeIndex + 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      commitIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      commitIndex(options.length - 1);
    }
  };

  const visualPosition = activeIndex + dragFraction;
  const knurlShift = Math.round(visualPosition * 20) % 7;

  return (
    <div className={`flex flex-col gap-2.5 select-none min-w-0 ${className}`}>
      {/* Clean Typographic Drum Header */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-1.5 h-3.5 rounded-full shrink-0 ${activeTone.bar}`} />
          <span className="text-xs font-bold text-[#0F172A] dark:text-white truncate">
            {title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] shrink-0">
          <span className={`font-semibold truncate max-w-[110px] ${activeTone.text}`}>
            {activeOption?.label}
          </span>
          <span className="text-slate-300 dark:text-white/20" aria-hidden="true">
            ·
          </span>
          <span
            dir="ltr"
            className="font-mono-num tabular-nums text-[10px] font-semibold text-slate-500 dark:text-[#94A3B8]"
          >
            {options.length > 0 ? `${activeIndex + 1}/${options.length}` : '0/0'}
          </span>
        </div>
      </div>

      {/* Double-Tapered Conical Frustum Drum + Precision Detent Rail */}
      <div className="relative flex items-center gap-2">
        <div className="relative flex-1 min-w-0 flex flex-col items-center">
          {/* Tapered Top Conical Crown Trigger */}
          <button
            type="button"
            data-stepper-btn="true"
            onClick={() => commitIndex(activeIndex - 1)}
            disabled={activeIndex <= 0}
            aria-label={`${title}: السابق للأعلى`}
            style={{
              clipPath: 'polygon(14% 0%, 86% 0%, 96% 100%, 4% 100%)',
            }}
            className="w-[74%] h-7 bg-gradient-to-b from-slate-200 to-slate-100 dark:from-[#202430] dark:to-[#161922] border-t border-slate-300/90 dark:border-white/15 text-slate-600 dark:text-[#94A3B8] hover:text-[#0055FF] dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1 transition-all active:scale-[0.98] cursor-pointer shadow-xs"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span className="text-[10px] font-semibold tracking-tight">أعلى</span>
          </button>

          {/* True Tapered Double-Cone Viewport Chamber */}
          <div
            ref={viewportRef}
            role="listbox"
            tabIndex={0}
            aria-label={ariaLabel ?? title}
            onKeyDown={handleKeyDown}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            style={{
              height: `${viewportHeightPx}px`,
              perspective: '740px',
              clipPath:
                'polygon(11% 0%, 89% 0%, 100% 42%, 100% 58%, 89% 100%, 11% 100%, 0% 58%, 0% 42%)',
            }}
            className={`relative w-full overflow-hidden touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0055FF] bg-gradient-to-b from-slate-300/90 via-slate-50 to-slate-300/90 dark:from-[#06070A] dark:via-[#161923] dark:to-[#06070A] cursor-grab active:cursor-grabbing transition-shadow duration-200 ${
              isDragging || isHovered
                ? 'shadow-[inset_0_0_24px_rgba(0,85,255,0.14)]'
                : 'shadow-inner'
            }`}
          >
            {/* Precision Vector Conical Bevel Frame & Specular Contour */}
            <svg
              aria-hidden="true"
              viewBox="0 0 200 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full z-20"
            >
              <defs>
                <linearGradient id={`coneEdge_${uid}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.45" />
                  <stop offset="50%" stopColor="#3B82F6" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.45" />
                </linearGradient>
                <radialGradient id={`coneSheen_${uid}`} cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.16" />
                  <stop offset="62%" stopColor="#FFFFFF" stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#000000" stopOpacity="0.22" />
                </radialGradient>
              </defs>
              <polygon
                points="22,0 178,0 200,42 200,58 178,100 22,100 0,58 0,42"
                fill={`url(#coneSheen_${uid})`}
                stroke={`url(#coneEdge_${uid})`}
                strokeWidth="1.25"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            {/* Cylindrical Depth Vignette (Top & Bottom Curves) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-12 z-20 bg-gradient-to-b from-slate-300/95 via-slate-200/50 to-transparent dark:from-[#050608]/95 dark:via-[#050608]/55 dark:to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-12 z-20 bg-gradient-to-t from-slate-300/95 via-slate-200/50 to-transparent dark:from-[#050608]/95 dark:via-[#050608]/55 dark:to-transparent"
            />

            {/* Animated Mechanical Vernier Knurl Tracks along Tapered Waist */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-4 left-1.5 w-1.5 z-20 opacity-45 dark:opacity-35 text-slate-600 dark:text-slate-400"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, currentColor 0px, currentColor 1.5px, transparent 1.5px, transparent 7px)',
                backgroundPositionY: `${knurlShift}px`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-4 right-1.5 w-1.5 z-20 opacity-45 dark:opacity-35 text-slate-600 dark:text-slate-400"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, currentColor 0px, currentColor 1.5px, transparent 1.5px, transparent 7px)',
                backgroundPositionY: `${knurlShift}px`,
              }}
            />

            {/* Optical Center Loupe Ring + Caliper Index Pointers */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 ${
                size === 'sm' ? 'h-9' : 'h-11'
              } z-10 rounded-xl border ${activeTone.border} ${
                activeTone.tint
              } backdrop-blur-[1px] shadow-[0_6px_18px_rgba(0,85,255,0.12),inset_0_1px_0_rgba(255,255,255,0.35)]`}
            >
              {/* Precision Specular Highlight Line */}
              <div className="absolute inset-x-4 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/70 dark:via-white/30 to-transparent" />
              {/* Left & Right Caliper Markers */}
              <span
                className={`absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-3.5 rounded-full ${activeTone.bar}`}
              />
              <span
                className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-1.5 h-3.5 rounded-full ${activeTone.bar}`}
              />
            </div>

            {/* 3D Conical Rotating Option Slices */}
            <div className="relative w-full h-full z-10" style={{ transformStyle: 'preserve-3d' }}>
              {options.map((opt, idx) => {
                const offset = idx - visualPosition;
                const absOffset = Math.abs(offset);
                if (absOffset > 2.35) return null;

                const angleRad = Math.max(-1.18, Math.min(1.18, offset * 0.54));
                const translateY = Math.sin(angleRad) * (itemSpacingPx * 2.02);
                const rotateX = Math.max(-72, Math.min(72, -offset * 32));
                const scaleX = Math.max(0.62, 1 - absOffset * 0.16);
                const scaleY = Math.max(0.7, 1 - absOffset * 0.13);
                const opacity = Math.max(0, 1 - absOffset * 0.37);
                const isCentered = idx === activeIndex && Math.abs(dragFraction) < 0.25;
                const optTone = TONE_ACCENTS[opt.tone ?? 'blue'];

                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={idx === activeIndex}
                    dir={dir}
                    onClick={() => {
                      if (dragStateRef.current.moved) return;
                      commitIndex(idx);
                    }}
                    style={{
                      transform: `translate3d(0, ${translateY.toFixed(
                        2
                      )}px, 0) rotateX(${rotateX.toFixed(1)}deg) scale(${scaleX.toFixed(
                        3
                      )}, ${scaleY.toFixed(3)})`,
                      opacity: Number(opacity.toFixed(3)),
                      transition: isDragging
                        ? 'none'
                        : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1), opacity 180ms ease-out',
                    }}
                    className={`absolute inset-x-5 top-1/2 -translate-y-1/2 ${
                      size === 'sm' ? 'h-9' : 'h-11'
                    } rounded-lg px-3 flex items-center justify-between gap-2 cursor-pointer whitespace-nowrap will-change-transform ${
                      isCentered
                        ? 'text-[#0F172A] dark:text-white font-bold'
                        : 'text-slate-600 dark:text-[#94A3B8] font-medium hover:text-[#0F172A] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <span
                        className={`text-xs sm:text-[13px] truncate ${
                          isCentered ? optTone.text : ''
                        }`}
                      >
                        {opt.label}
                      </span>
                      {opt.sublabel && (
                        <span className="text-[10px] text-slate-500 dark:text-[#94A3B8] truncate hidden sm:inline">
                          · {opt.sublabel}
                        </span>
                      )}
                    </span>

                    {typeof opt.count === 'number' && (
                      <span
                        dir="ltr"
                        className={`font-mono-num tabular-nums text-[11px] font-semibold shrink-0 ${
                          isCentered
                            ? optTone.text
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tapered Bottom Conical Base Trigger */}
          <button
            type="button"
            data-stepper-btn="true"
            onClick={() => commitIndex(activeIndex + 1)}
            disabled={activeIndex >= options.length - 1}
            aria-label={`${title}: التالي للأسفل`}
            style={{
              clipPath: 'polygon(4% 0%, 96% 0%, 86% 100%, 14% 100%)',
            }}
            className="w-[74%] h-7 bg-gradient-to-t from-slate-200 to-slate-100 dark:from-[#202430] dark:to-[#161922] border-b border-slate-300/90 dark:border-white/15 text-slate-600 dark:text-[#94A3B8] hover:text-[#0055FF] dark:hover:text-white disabled:opacity-35 disabled:cursor-not-allowed flex items-center justify-center gap-1 transition-all active:scale-[0.98] cursor-pointer shadow-xs"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span className="text-[10px] font-semibold tracking-tight">أسفل</span>
          </button>
        </div>

        {/* Clickable Vertical Step-Detent Index Rail */}
        {options.length > 1 && (
          <div
            aria-label={`فهرس ${title}`}
            className="flex flex-col items-center justify-center gap-1.5 py-2 px-0.5 shrink-0"
          >
            {options.map((opt, idx) => {
              const isCurrent = idx === activeIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  title={opt.label}
                  aria-label={`${opt.label}`}
                  onClick={() => commitIndex(idx)}
                  className={`rounded-full transition-all duration-150 cursor-pointer ${
                    isCurrent
                      ? `w-2 h-4 ${activeTone.bar}`
                      : 'w-1.5 h-1.5 bg-slate-300 dark:bg-white/20 hover:bg-slate-400 dark:hover:bg-white/40'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
