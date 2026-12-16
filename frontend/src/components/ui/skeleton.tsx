import React from 'react';
import { cn } from '../../lib/utils';

export function Skeleton({ className }: { className?: string }): JSX.Element {
  return <span aria-hidden="true" className={cn('skeleton', className)} />;
}

/** Wadah status memuat: pembaca layar mendengar label, mata melihat shimmer. */
export function SkeletonRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}): JSX.Element {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export default Skeleton;
