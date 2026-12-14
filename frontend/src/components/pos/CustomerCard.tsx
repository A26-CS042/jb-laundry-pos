import React from 'react';
import { Phone, User } from 'lucide-react';
import { Input } from '../ui/input';

export interface CustomerCardProps {
  customerName: string;
  customerPhone: string;
  nameError?: string;
  phoneError?: string;
  onNameChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
  onPhoneBlur?: () => void;
}

export function CustomerCard({
  customerName,
  customerPhone,
  nameError,
  phoneError,
  onNameChange,
  onPhoneChange,
  onPhoneBlur,
}: CustomerCardProps): JSX.Element {
  return (
    <section
      aria-labelledby="heading-data-pelanggan"
      className="bg-white border border-slate-200 rounded-xl p-4 lg:p-6 flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2
          id="heading-data-pelanggan"
          className="text-base font-semibold text-slate-900 leading-[22.4px]"
        >
          Data Pelanggan
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="flex flex-col">
          <label
            htmlFor="customer-name"
            className="text-[13px] font-semibold text-slate-600 leading-[19.5px] mb-1.5"
          >
            Nama pelanggan
          </label>
          <Input
            id="customer-name"
            value={customerName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Contoh: Budi Santoso"
            autoComplete="name"
            leadingIcon={<User className="w-[18px] h-[18px]" />}
            error={nameError}
          />
        </div>

        <div className="flex flex-col">
          <label
            htmlFor="customer-phone"
            className="text-[13px] font-semibold text-slate-600 leading-[19.5px] mb-1.5"
          >
            No. WhatsApp (untuk kirim nota)
          </label>
          <Input
            id="customer-phone"
            type="tel"
            inputMode="tel"
            value={customerPhone}
            onChange={(e) => onPhoneChange(e.target.value)}
            onBlur={onPhoneBlur}
            placeholder="0812-0000-0001"
            autoComplete="tel"
            leadingIcon={<Phone className="w-[18px] h-[18px]" />}
            helperText="Wajib diawali 08 (contoh: 0812-3456-7890). Nota dikirim lewat wa.me."
            error={phoneError}
          />
        </div>
      </div>
    </section>
  );
}

export default CustomerCard;
