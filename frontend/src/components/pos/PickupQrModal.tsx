import React from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink, Printer, Send, X } from 'lucide-react';
import { Button } from '../ui/button';

export interface PickupQrModalProps {
  open: boolean;
  onClose: () => void;
  onCopySuccess: () => void;
}

const QR_MATRIX_ROWS = [
  '111111101010101111111',
  '100000100111001000001',
  '101110101100101011101',
  '101110101011001011101',
  '101110100100101011101',
  '100000101010101000001',
  '111111101010101111111',
  '000000001101000000000',
  '101101110101110110101',
  '010010001010001001010',
  '110110101110101101110',
  '001001010001010010001',
  '101011101010111011011',
  '000000001011001000100',
  '111111100101101011010',
  '100000101110000010001',
  '101110101001111011101',
  '101110100110101000110',
  '101110101010010111001',
  '100000101100101001010',
  '111111101011011010111',
];

export function PickupQrModal({
  open,
  onClose,
  onCopySuccess,
}: PickupQrModalProps): JSX.Element | null {
  if (!open) return null;

  const pickupUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/pickup`
      : 'http://localhost:5173/pickup';

  const waShareText =
    `Halo Kak, silakan isi Form Titip & Pick-Up JB Laundry di tautan berikut agar pesanan dapat segera dijemput & ditimbang oleh kasir:\n${pickupUrl}`;
  const waHref = `https://wa.me/?text=${encodeURIComponent(waShareText)}`;

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(pickupUrl);
      onCopySuccess();
    } catch {
      // Fallback jika clipboard diblokir browser
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-pickup-qr-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-[420px] p-6 relative">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="modal-pickup-qr-title" className="text-lg font-bold text-slate-900">
              Link &amp; QR form pick-up
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Kirim ke pelanggan atau tempel QR di Pos Wisma Sani.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal QR"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="my-5 flex flex-col items-center">
          <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-xs">
            <svg
              viewBox="0 0 21 21"
              className="w-44 h-44 text-slate-950"
              role="img"
              aria-label="QR Code Form Pick-Up JB Laundry"
            >
              <rect width="21" height="21" fill="#ffffff" />
              {QR_MATRIX_ROWS.map((row, y) =>
                row
                  .split('')
                  .map((cell, x) =>
                    cell === '1' ? (
                      <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" />
                    ) : null
                  )
              )}
            </svg>
          </div>

          <p className="text-sm font-semibold text-slate-900 mt-4">
            Scan untuk isi form pick-up
          </p>
          <p className="text-xs text-slate-500 mt-0.5 break-all text-center">{pickupUrl}</p>
        </div>

        <div className="flex flex-col gap-2.5">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-11 rounded-lg bg-brand-600 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-brand-800 transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>Kirim link via WhatsApp</span>
          </a>

          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="secondary" size="md" onClick={handleCopy} className="w-full">
              <Copy className="w-4 h-4 text-slate-600" />
              <span>Salin link</span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={() => window.print()}
              className="w-full"
            >
              <Printer className="w-4 h-4 text-slate-600" />
              <span>Cetak QR</span>
            </Button>
          </div>

          <Link
            to="/pickup"
            onClick={onClose}
            className="w-full h-9 rounded-lg text-xs font-semibold text-brand-600 hover:bg-brand-50 flex items-center justify-center gap-1.5 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Buka pratinjau Form Pick-Up pelanggan</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default PickupQrModal;
