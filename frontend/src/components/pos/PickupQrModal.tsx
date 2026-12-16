import React from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink, Printer, Send, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { getPublicPickupUrl } from '../../config/outlet';
import { Button } from '../ui/button';

export interface PickupQrModalProps {
  open: boolean;
  onClose: () => void;
  onCopySuccess: () => void;
}

export function PickupQrModal({
  open,
  onClose,
  onCopySuccess,
}: PickupQrModalProps): JSX.Element | null {
  if (!open) return null;

  const pickupUrl = getPublicPickupUrl();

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
        <div className="flex items-center justify-between gap-3">
          <h3 id="modal-pickup-qr-title" className="text-lg font-bold text-slate-900">
            Link &amp; QR form pick-up
          </h3>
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
            <QRCodeSVG
              value={pickupUrl}
              size={176}
              level="M"
              marginSize={2}
              bgColor="#ffffff"
              fgColor="#020617"
              title="QR Code Form Pick-Up JB Laundry"
              className="w-44 h-44 block"
            />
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
            <span>Buka Form Pick-Up</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default PickupQrModal;
