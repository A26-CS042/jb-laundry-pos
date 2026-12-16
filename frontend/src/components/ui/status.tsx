import React from 'react';
import { cn } from '../../lib/utils';
import { StatusTone } from '../../utils/orderStatus';

const DOT: Record<StatusTone, string> = {
  neutral: 'bg-ink-3',
  progress: 'bg-brand-600',
  ready: 'bg-success',
  done: 'bg-ink-2',
  warning: 'bg-warning',
  danger: 'bg-danger',
};

const TEXT: Record<StatusTone, string> = {
  neutral: 'text-ink-2',
  progress: 'text-ink',
  ready: 'text-success',
  done: 'text-ink-2',
  warning: 'text-warning',
  danger: 'text-danger',
};

/** Titik + teks: warna tidak pernah menjadi satu-satunya penanda, labelnya selalu tertulis. */
export function StatusDot({
  tone,
  children,
  className,
}: {
  tone: StatusTone;
  children: React.ReactNode;
  className?: string;
}): JSX.Element {
  return (
    <span className={cn('inline-flex items-center gap-2 whitespace-nowrap text-ui font-semibold', TEXT[tone], className)}>
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[tone])} />
      {children}
    </span>
  );
}

export function PaymentLabel({ status, className }: { status: 'PAID' | 'UNPAID'; className?: string }): JSX.Element {
  return status === 'PAID' ? (
    <span className={cn('text-ui font-medium text-ink-3', className)}>Lunas</span>
  ) : (
    <span className={cn('text-ui font-semibold text-warning', className)}>Belum lunas</span>
  );
}

export default StatusDot;
