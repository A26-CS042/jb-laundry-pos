import React, { useRef } from 'react';
import { motion } from 'motion/react';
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
  /** Wajib unik per kontrol di satu halaman; dua grup dengan id sama akan saling "menarik" indikatornya. */
  layoutId: string;
  size?: 'sm' | 'md';
  className?: string;
}

const INDICATOR_SPRING = { type: 'spring', duration: 0.4, bounce: 0 } as const;

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  layoutId,
  size = 'md',
  className,
}: SegmentedProps<T>): JSX.Element {
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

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
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('inline-flex rounded-full bg-ink/[0.06] p-1', className)}
    >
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
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              'relative flex flex-1 items-center justify-center rounded-full font-semibold transition-colors duration-150 ease-out',
              size === 'sm' ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-ui',
              selected ? 'text-ink' : 'text-ink-3 hover:text-ink-2'
            )}
          >
            {selected && (
              <motion.span
                layoutId={layoutId}
                aria-hidden="true"
                className="absolute inset-0 rounded-full border border-transparent bg-white shadow-ring"
                transition={INDICATOR_SPRING}
              />
            )}
            <span className="relative inline-flex items-center gap-2 whitespace-nowrap [&_svg]:size-4">
              {option.icon}
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default Segmented;
