import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface RowMenuItem {
  label: string;
  icon?: React.ReactNode;
  href?: string;
  external?: boolean;
  onSelect?: () => void;
}

/** Menu "⋯" untuk aksi sekunder baris tabel. Panah atas/bawah berpindah item, Escape menutup. */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }): JSX.Element {
  const [open, setOpen] = useState<boolean>(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    itemRefs.current[0]?.focus();
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const close = (refocus: boolean): void => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event: React.KeyboardEvent): void => {
    const nodes = itemRefs.current.filter(Boolean) as HTMLElement[];
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      nodes[(index + 1) % nodes.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      nodes[(index - 1 + nodes.length) % nodes.length]?.focus();
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  const itemClass =
    'flex h-11 w-full items-center gap-2.5 rounded-inset px-3 text-left text-ui font-semibold text-ink transition-colors duration-150 ease-out hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-none [&_svg]:size-[18px] [&_svg]:text-ink-3';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="flex size-9 items-center justify-center rounded-full text-ink-3 transition-colors duration-150 ease-out hover:bg-canvas hover:text-ink [&_svg]:size-5"
      >
        <MoreHorizontal />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKeyDown}
            initial={{ opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.2, ease: 'easeOut' } }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.12, ease: 'easeOut' } }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 top-11 z-30 w-60 rounded-surface border border-transparent bg-white p-1.5 shadow-overlay"
          >
            {items.map((item, index) =>
              item.href ? (
                <a
                  key={item.label}
                  ref={(el) => {
                    itemRefs.current[index] = el;
                  }}
                  role="menuitem"
                  href={item.href}
                  target={item.external ? '_blank' : undefined}
                  rel={item.external ? 'noopener noreferrer' : undefined}
                  onClick={() => {
                    item.onSelect?.();
                    close(false);
                  }}
                  className={cn(itemClass)}
                >
                  {item.icon}
                  {item.label}
                </a>
              ) : (
                <button
                  key={item.label}
                  ref={(el) => {
                    itemRefs.current[index] = el;
                  }}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    item.onSelect?.();
                    close(true);
                  }}
                  className={cn(itemClass)}
                >
                  {item.icon}
                  {item.label}
                </button>
              )
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default RowMenu;
