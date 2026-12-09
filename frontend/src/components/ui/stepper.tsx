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
        'h-10 rounded-lg border border-slate-300 bg-white inline-flex items-center overflow-hidden shrink-0 select-none',
        className
      )}
    >
      <button
        type="button"
        onClick={() => canDecrease && onChange(value - 1)}
        disabled={!canDecrease}
        aria-label={`Kurangi ${itemLabel}`}
        className="w-10 h-full shrink-0 flex items-center justify-center text-slate-700 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
      >
        <Minus className="w-4 h-4" strokeWidth={2.2} />
      </button>
      <span
        aria-live="polite"
        aria-label={`Jumlah ${itemLabel}: ${value}`}
        className="flex-1 min-w-[36px] h-full border-x border-slate-200 flex items-center justify-center text-[15px] font-bold text-slate-900 tabular-nums"
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => canIncrease && onChange(value + 1)}
        disabled={!canIncrease}
        aria-label={`Tambah ${itemLabel}`}
        className="w-10 h-full shrink-0 flex items-center justify-center text-brand-600 hover:bg-brand-50 active:bg-brand-100 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
      >
        <Plus className="w-4 h-4" strokeWidth={2.2} />
      </button>
    </div>
  );
}

export default Stepper;
