import React from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'default' | 'primary';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const VARIANTS: Record<BadgeVariant, string> = {
  neutral: 'bg-ink/[0.06] text-ink-2',
  default: 'bg-ink/[0.06] text-ink-2',
  info: 'bg-brand-100 text-brand-700',
  primary: 'bg-brand-100 text-brand-700',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};

/** Label status singkat. Untuk status pesanan di daftar/tabel gunakan StatusDot agar tidak menjadi "pill confetti". */
export function Badge({ className, variant = 'neutral', children, ...props }: BadgeProps): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-caption font-semibold',
        VARIANTS[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export default Badge;
