import React from 'react';
import { Check, Plus } from 'lucide-react';
import { cn } from '../../lib/utils';
import { QUICK_NOTE_CHIPS } from '../../utils/pricing';

export interface NotesCardProps {
  notes: string;
  onNotesChange: (next: string) => void;
}

export function NotesCard({ notes, onNotesChange }: NotesCardProps): JSX.Element {
  const handleToggleChip = (chipText: string): void => {
    const trimmed = notes.trim();
    const parts = trimmed
      ? trimmed
          .split(/\.\s*/)
          .map((p) => p.replace(/\.$/, '').trim())
          .filter(Boolean)
      : [];

    const existingIndex = parts.findIndex((p) => p.toLowerCase() === chipText.toLowerCase());
    if (existingIndex >= 0) {
      parts.splice(existingIndex, 1);
      onNotesChange(parts.length > 0 ? `${parts.join('. ')}.` : '');
      return;
    }

    const updated = trimmed ? `${trimmed.replace(/\.$/, '')}. ${chipText}.` : `${chipText}.`;
    onNotesChange(updated.slice(0, 500));
  };

  return (
    <section
      aria-labelledby="heading-catatan"
      className="bg-white border border-slate-200 rounded-xl p-4 lg:p-6 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="heading-catatan" className="text-base font-semibold text-slate-900 leading-[22.4px]">
          Catatan Khusus
        </h2>
        {notes.length > 400 && (
          <span className="text-xs text-slate-500 tabular-nums">{notes.length}/500</span>
        )}
      </div>

      <textarea
        id="order-notes"
        value={notes}
        onChange={(e) => onNotesChange(e.target.value)}
        maxLength={500}
        rows={3}
        placeholder="Contoh: Kemeja biru ada noda tinta di saku kiri. Jangan pakai pemutih."
        className="w-full min-h-[84px] rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-[15px] text-slate-900 placeholder:text-slate-400 leading-6 focus:outline-none focus:border-brand-600 focus:ring-[3px] focus:ring-brand-100 transition-all resize-y"
      />

      <div className="flex flex-wrap gap-2">
        {QUICK_NOTE_CHIPS.map((chip) => {
          const isActive = notes.toLowerCase().includes(chip.toLowerCase());
          return (
            <button
              key={chip}
              type="button"
              onClick={() => handleToggleChip(chip)}
              aria-pressed={isActive}
              className={cn(
                'inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border text-[13px] font-medium transition-all active:scale-[0.98]',
                isActive
                  ? 'bg-brand-50 border-brand-600 text-brand-800 font-semibold'
                  : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
              )}
            >
              {isActive ? (
                <Check className="w-3.5 h-3.5 text-brand-600" />
              ) : (
                <Plus className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>{chip}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default NotesCard;
