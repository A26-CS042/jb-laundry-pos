import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Shield, User } from 'lucide-react';
import { useApp } from '../context/AppContext';
import jbLogo from '../assets/jb-laundry-logo.png';

export function PortalPage(): JSX.Element {
  const navigate = useNavigate();
  const { isAuthenticated, user } = useApp();

  const handleEnterStaff = (): void => {
    if (isAuthenticated && user.role === 'STAFF') {
      navigate('/kasir');
      return;
    }
    navigate('/login', { state: { preferredRole: 'STAFF' } });
  };

  const handleEnterOwner = (): void => {
    if (isAuthenticated && user.role === 'OWNER') {
      navigate('/rekap-kas');
      return;
    }
    navigate('/login', { state: { preferredRole: 'OWNER' } });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-5 py-8 gap-5 sm:gap-6">
      <div className="w-full max-w-[520px] bg-white border border-slate-200 rounded-xl px-6 pt-8 pb-7 sm:px-10 sm:pt-10 sm:pb-9 flex flex-col items-center gap-5 sm:gap-6">
        <img
          src={jbLogo}
          alt="JB Laundry Java Brothers"
          className="w-[240px] h-[135px] sm:w-[320px] sm:h-[180px] object-contain rounded-lg"
        />

        <div className="flex flex-col items-center gap-2 text-center w-full">
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-brand-50 text-brand-600 text-xs font-semibold">
            Portal Internal · JB Laundry
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-7 sm:leading-8">
            Portal Kasir &amp; Pemilik
          </h1>
          <p className="text-[13px] sm:text-sm text-slate-600 leading-5 sm:leading-[21px]">
            Masuk ke sistem kasir POS dan manajemen outlet JB Laundry.
          </p>
        </div>

        <div className="h-px bg-slate-200 w-full" />

        <div className="flex flex-col gap-3 w-full">
          <button
            type="button"
            onClick={handleEnterStaff}
            className="w-full h-12 rounded-lg bg-brand-600 hover:bg-brand-800 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
          >
            <User className="w-[18px] h-[18px]" />
            <span>Masuk sebagai Kasir</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleEnterOwner}
            className="w-full h-12 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.99]"
          >
            <Shield className="w-[18px] h-[18px]" />
            <span>Masuk sebagai Pemilik (Owner)</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="w-full rounded-lg bg-slate-100 px-4 py-3 text-xs text-slate-500 text-center leading-[18px]">
          Kasir: transaksi, antrean pick-up &amp; pesanan. Pemilik: akses penuh termasuk Rekap Kas &amp; laporan.
        </div>
      </div>

      <p className="text-xs text-slate-500 text-center max-w-[520px] leading-[18px]">
        JB Laundry · Jl. Raya Duren Sawit, Jakarta Timur · Buka 07.00–21.00
      </p>
    </div>
  );
}

export default PortalPage;
