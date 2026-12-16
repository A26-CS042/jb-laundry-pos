import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  tone?: 'brand' | 'success' | 'warning';
  children: React.ReactNode;
  className?: string;
}

const TONE: Record<NonNullable<CheckboxProps['tone']>, string> = {
  brand: 'border-brand-600 bg-brand-600',
  success: 'border-success bg-success',
  warning: 'border-warning bg-warning',
};

export function Checkbox({ checked, onChange, disabled, tone = 'brand', children, className }: CheckboxProps): JSX.Element {
  return (
    <label className={cn('flex cursor-pointer items-start gap-3', disabled && 'cursor-not-allowed opacity-60', className)}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          'mt-px flex size-5 shrink-0 items-center justify-center rounded-[6px] border-2 text-white transition-colors duration-150 ease-out',
          'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-600',
          checked ? TONE[tone] : 'border-field bg-white'
        )}
      >
        {checked && <Check className="size-3.5" />}
      </span>
      <span className="min-w-0 text-ui text-ink-2">{children}</span>
    </label>
  );
}

export default Checkbox;
