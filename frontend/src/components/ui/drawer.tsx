import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useMediaQuery } from '../../lib/useMediaQuery';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const PANEL_SPRING = { type: 'spring', duration: 0.45, bounce: 0 } as const;
const EXIT = { duration: 0.2, ease: 'easeOut' } as const;

/**
 * Panel samping (desktop) / bottom sheet (ponsel). Fokus terkunci di dalam, Escape menutup,
 * dan fokus kembali ke pemicu saat ditutup.
 */
export function Drawer({ open, onClose, title, description, children, footer }: DrawerProps): JSX.Element {
  const isDesktop = useMediaQuery('(min-width: 640px)');
  const reduceMotion = useReducedMotion();
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement as HTMLElement | null;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      const preferred = panel?.querySelector<HTMLElement>('[data-autofocus]');
      (preferred ?? panel)?.focus();
    }, 0);

    return () => {
      window.clearTimeout(focusTimer);
      root.style.overflow = previousOverflow;
      trigger?.focus?.();
    };
  }, [open]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    if (event.key !== 'Tab' || !panelRef.current) return;
    const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (nodes.length === 0) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const hidden = reduceMotion ? { opacity: 0 } : isDesktop ? { x: '104%' } : { y: '100%' };
  const shown = reduceMotion ? { opacity: 1 } : isDesktop ? { x: 0 } : { y: 0 };

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50" onKeyDown={handleKeyDown}>
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.2, ease: 'easeOut' } }}
            exit={{ opacity: 0, transition: EXIT }}
            onClick={() => onCloseRef.current()}
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            tabIndex={-1}
            className={cn(
              'absolute flex flex-col bg-white shadow-overlay focus-visible:outline-none',
              isDesktop
                ? 'bottom-2 right-2 top-2 w-[min(440px,calc(100%-16px))] rounded-surface'
                : 'inset-x-0 bottom-0 max-h-[88dvh] rounded-t-surface pb-[env(safe-area-inset-bottom)]'
            )}
            initial={hidden}
            animate={{ ...shown, transition: reduceMotion ? { duration: 0.2, ease: 'easeOut' } : PANEL_SPRING }}
            exit={{ ...hidden, transition: EXIT }}
          >
            {!isDesktop && <span aria-hidden="true" className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink/15" />}
            <div className="flex items-start gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-6">
              <div className="min-w-0 flex-1">
                <h2 id={titleId} className="text-[18px] font-bold leading-tight text-ink">
                  {title}
                </h2>
                {description && (
                  <p id={descriptionId} className="mt-1 text-ui text-ink-3">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onCloseRef.current()}
                aria-label="Tutup panel"
                className="-mr-2 -mt-1 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-canvas hover:text-ink [&_svg]:size-5"
              >
                <X />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">{children}</div>
            {footer && (
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink/[0.08] px-5 py-4 sm:px-6">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default Drawer;
