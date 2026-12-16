import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ToastItem } from '../../types/pos';

export interface FeedbackToastProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const ICON = {
  success: { Icon: CheckCircle2, className: 'text-success' },
  error: { Icon: AlertCircle, className: 'text-danger' },
  info: { Icon: Info, className: 'text-brand-600' },
} as const;

/** Permukaan putih yang sama untuk semua jenis; warna hanya di ikon agar toast tidak bersaing dengan konten. */
export function FeedbackToast({ toasts, onDismiss }: FeedbackToastProps): JSX.Element {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="no-print pointer-events-none fixed right-4 top-4 z-[60] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const { Icon, className } = ICON[toast.type] ?? ICON.info;
          return (
            <motion.div
              key={toast.id}
              role={toast.type === 'error' ? 'alert' : 'status'}
              layout
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', duration: 0.3, bounce: 0 } }}
              exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15, ease: 'easeOut' } }}
              style={{ transformOrigin: 'top right' }}
              className="pointer-events-auto flex items-start gap-3 rounded-surface border border-transparent bg-white px-4 py-3.5 shadow-overlay"
            >
              <Icon aria-hidden="true" className={cn('mt-0.5 size-5 shrink-0', className)} />
              <div className="min-w-0 flex-1">
                <p className="break-words text-ui font-bold text-ink">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 line-clamp-4 break-words [overflow-wrap:anywhere] text-ui text-ink-3">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Tutup notifikasi"
                className="-mr-1.5 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-canvas hover:text-ink [&_svg]:size-4"
              >
                <X />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export default FeedbackToast;
