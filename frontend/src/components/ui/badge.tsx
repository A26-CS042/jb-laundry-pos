import React from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'default' | 'primary';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ className, variant = 'neutral', children, ...props }: BadgeProps): JSX.Element {
  const variants: Record<BadgeVariant, string> = {
    neutral: 'bg-slate-100 text-slate-700',
    default: 'bg-slate-100 text-slate-700',
    info: 'bg-sky-100 text-sky-700',
    primary: 'bg-sky-100 text-sky-700',
    success: 'bg-green-100 text-green-700',
    warning: 'bg-amber-100 text-amber-700',
    danger: 'bg-rose-100 text-rose-700',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center h-6 px-2.5 rounded-full text-xs font-semibold leading-[18px] whitespace-nowrap',
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export default Badge;
