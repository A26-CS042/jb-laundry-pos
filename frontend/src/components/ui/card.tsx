import React from 'react';
import { cn } from '../../lib/utils';

/** Permukaan putih: cincin bayangan 1px untuk struktur, border transparan agar mode forced-colors tetap menggambar tepi. */
export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div className={cn('rounded-surface border border-transparent bg-white shadow-ring', className)} {...props}>
      {children}
    </div>
  );
}

export function CardHeader({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div className={cn('px-5 pb-2 pt-5', className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({ className, children, ...props }: React.HTMLAttributes<HTMLHeadingElement>): JSX.Element {
  return (
    <h3 className={cn('text-section font-bold text-ink', className)} {...props}>
      {children}
    </h3>
  );
}

export function CardDescription({ className, children, ...props }: React.HTMLAttributes<HTMLParagraphElement>): JSX.Element {
  return (
    <p className={cn('mt-1 text-ui text-ink-3', className)} {...props}>
      {children}
    </p>
  );
}

export function CardContent({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div className={cn('p-5', className)} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div
      className={cn('flex items-center justify-between border-t border-ink/[0.08] px-5 py-4', className)}
      {...props}
    >
      {children}
    </div>
  );
}

export default Card;
