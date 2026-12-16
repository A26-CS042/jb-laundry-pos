import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface StepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  itemLabel: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Stepper -/+ untuk jumlah item satuan. Jumlah tidak boleh di bawah batas minimum.
 */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  itemLabel,
  disabled = false,
  className,
}: StepperProps): JSX.Element {
  const canDecrease = !disabled && value > min;
  const canIncrease = !disabled && value < max;

  return (
    <div
      className={cn(
        'inline-flex h-11 shrink-0 items-center overflow-hidden rounded-inset border border-field bg-white',
        value > 0 && 'border-brand-600',
        className
      )}
    >
      <button
        type="button"
        onClick={() => canDecrease && onChange(value - 1)}
        disabled={!canDecrease}
        aria-label={`Kurangi ${itemLabel}`}
        className="flex h-full w-11 shrink-0 items-center justify-center text-ink-2 transition-colors duration-150 ease-out hover:bg-canvas enabled:active:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-35 [&_svg]:size-4"
      >
        <Minus />
      </button>
      <span
        aria-live="polite"
        aria-label={`Jumlah ${itemLabel}: ${value}`}
        className={cn(
          'flex h-full min-w-[40px] flex-1 items-center justify-center text-[15px] font-bold tabular-nums',
          value > 0 ? 'text-ink' : 'text-ink-3'
        )}
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => canIncrease && onChange(value + 1)}
        disabled={!canIncrease}
        aria-label={`Tambah ${itemLabel}`}
        className="flex h-full w-11 shrink-0 items-center justify-center text-brand-600 transition-colors duration-150 ease-out hover:bg-brand-50 enabled:active:bg-brand-100 disabled:cursor-not-allowed disabled:opacity-35 [&_svg]:size-4"
      >
        <Plus />
      </button>
    </div>
  );
}

export default Stepper;
