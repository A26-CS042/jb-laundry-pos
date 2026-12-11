import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ToastItem } from '../../types/pos';

export interface FeedbackToastProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function FeedbackToast({ toasts, onDismiss }: FeedbackToastProps): JSX.Element | null {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="no-print fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'rounded-xl border shadow-lg px-4 py-3 flex items-start gap-3 bg-white',
              isSuccess && 'border-green-200 bg-green-50/95',
              isError && 'border-rose-200 bg-rose-50/95',
              !isSuccess && !isError && 'border-sky-200 bg-sky-50/95'
            )}
          >
            {isSuccess ? (
              <CheckCircle2 className="w-5 h-5 text-green-700 shrink-0 mt-0.5" />
            ) : isError ? (
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            )}

            <div className="flex-1 min-w-0">
              <p
                className={cn(
                  'text-sm font-semibold leading-5',
                  isSuccess && 'text-green-900',
                  isError && 'text-rose-900',
                  !isSuccess && !isError && 'text-sky-900'
                )}
              >
                {toast.title}
              </p>
              {toast.description && (
                <p
                  className={cn(
                    'text-xs mt-0.5 leading-[18px]',
                    isSuccess && 'text-green-700',
                    isError && 'text-rose-700',
                    !isSuccess && !isError && 'text-sky-700'
                  )}
                >
                  {toast.description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Tutup notifikasi"
              className="text-slate-400 hover:text-slate-700 p-0.5 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export default FeedbackToast;
