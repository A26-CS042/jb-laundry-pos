import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
}

export interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly SegmentedOption<T>[];
  ariaLabel: string;
  /** Dipertahankan demi kompatibilitas pemanggil; indikator kini selalu meluncur horizontal di dalam kontainer. */
  layoutId?: string;
  size?: 'sm' | 'md';
  className?: string;
}

interface IndicatorRect {
  left: number;
  width: number;
  ready: boolean;
  animated: boolean;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = 'md',
  className,
}: SegmentedProps<T>): JSX.Element {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const hasMeasuredRef = useRef<boolean>(false);
  const prevValueRef = useRef<T>(value);

  const [indicator, setIndicator] = useState<IndicatorRect>({
    left: 0,
    width: 0,
    ready: false,
    animated: false,
  });

  const activeIndex = options.findIndex((option) => option.value === value);

  const measure = useCallback(
    (animate: boolean) => {
      const btn = activeIndex >= 0 ? buttonsRef.current[activeIndex] : null;
      if (!btn) {
        setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
        return;
      }
      const nextLeft = btn.offsetLeft;
      const nextWidth = btn.offsetWidth;
      setIndicator((prev) => {
        if (
          prev.ready &&
          prev.left === nextLeft &&
          prev.width === nextWidth &&
          prev.animated === animate
        ) {
          return prev;
        }
        return {
          left: nextLeft,
          width: nextWidth,
          ready: true,
          animated: animate,
        };
      });
    },
    [activeIndex]
  );

  useLayoutEffect(() => {
    const valueChanged = prevValueRef.current !== value;
    const shouldAnimate = hasMeasuredRef.current && valueChanged;
    measure(shouldAnimate);
    hasMeasuredRef.current = true;
    prevValueRef.current = value;
  }, [value, options.length, measure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      measure(false);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [measure]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number): void => {
    const last = options.length - 1;
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else return;
    event.preventDefault();
    onChange(options[next].value);
    buttonsRef.current[next]?.focus();
  };

  return (
    <div
      ref={containerRef}
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'relative inline-flex max-w-full overflow-x-auto rounded-full bg-ink/[0.06] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className
      )}
    >
      {indicator.ready && (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-y-1 left-0 rounded-full border border-transparent bg-white shadow-ring',
            indicator.animated &&
              'transition-[transform,width] duration-200 ease-out motion-reduce:transition-none'
          )}
          style={{
            width: `${indicator.width}px`,
            transform: `translate3d(${indicator.left}px, 0, 0)`,
          }}
        />
      )}
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonsRef.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (activeIndex === -1 && index === 0) ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              'relative z-[1] flex flex-1 min-w-0 items-center justify-center rounded-full font-semibold transition-colors duration-150 ease-out',
              size === 'sm'
                ? 'h-9 px-2.5 text-[12px] sm:h-8 sm:px-3 sm:text-[13px]'
                : 'h-10 px-3 text-[13px] sm:px-4 sm:text-ui',
              selected ? 'text-ink' : 'text-ink-3 hover:text-ink-2'
            )}
          >
            <span className="relative inline-flex items-center gap-1.5 whitespace-nowrap [&_svg]:size-4">
              {option.icon}
              <span>{option.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default Segmented;
