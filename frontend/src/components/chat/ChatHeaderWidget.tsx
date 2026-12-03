import React from 'react';
import { Phone, RotateCcw, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ChatHeaderWidgetProps {
  isOnline: boolean;
  waAdminUrl: string;
  onReset: () => void;
  onClose: () => void;
}

export function ChatHeaderWidget({
  isOnline,
  waAdminUrl,
  onReset,
  onClose,
}: ChatHeaderWidgetProps): JSX.Element {
  return (
    <header className="h-16 bg-white border-b border-slate-200 px-3 flex items-center gap-3 shrink-0">
      <div className="w-9 h-9 rounded-[10px] bg-brand-600 text-white flex items-center justify-center font-extrabold text-[13px] shrink-0">
        JB
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-base font-bold text-slate-900 leading-6 truncate">
          Asisten JB Laundry
        </p>
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              'w-2 h-2 rounded-full shrink-0',
              isOnline ? 'bg-green-600' : 'bg-rose-600'
            )}
          />
          <span
            className={cn(
              'text-xs leading-[18px] truncate',
              isOnline ? 'text-slate-600' : 'text-rose-700'
            )}
          >
            {isOnline ? 'Online · AI & Admin siap bantu' : 'Asisten sibuk · hubungi WA admin'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onReset}
          title="Mulai chat baru"
          aria-label="Mulai chat baru"
          className="w-[30px] h-[30px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <a
          href={waAdminUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Hubungi Admin via WhatsApp"
          aria-label="Hubungi Admin via WhatsApp"
          className={cn(
            'w-[30px] h-[30px] rounded-full flex items-center justify-center transition-colors',
            isOnline
              ? 'text-slate-600 hover:bg-slate-100'
              : 'bg-green-100 text-green-700 hover:bg-green-200'
          )}
        >
          <Phone className="w-4 h-4" />
        </a>

        <button
          type="button"
          onClick={onClose}
          title="Tutup chat"
          aria-label="Tutup panel chat"
          className="w-[30px] h-[30px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
