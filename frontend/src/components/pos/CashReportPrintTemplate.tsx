import React from 'react';
import { CashReportData } from '../../types/pos';
import { OUTLET_ADDRESS, OUTLET_WA_DISPLAY } from '../../config/outlet';
import { formatRupiah, formatWeightId } from '../../utils/format';

export interface CashReportPrintTemplateProps {
  report: CashReportData;
  source: 'backend' | 'fallback';
}

function formatSharePercent(amount: number, total: number): string {
  if (total <= 0) return '0,0%';
  const pct = (amount / total) * 100;
  return `${pct.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

export function CashReportPrintTemplate({
  report,
  source,
}: CashReportPrintTemplateProps): JSX.Element {
  const totalCashIn = report.summary.cash_in_total;
  const totalTransactions = report.summary.transactions;
  const avgPerTransaction =
    totalTransactions > 0 ? Math.round(totalCashIn / totalTransactions) : 0;

  const methodAmount = (method: 'CASH' | 'QRIS' | 'BCA_TRANSFER'): number =>
    report.by_method.find((m) => m.method === method)?.amount ?? 0;

  const isLongDailyRange = report.daily.length > 31;
  const displayedDaily = isLongDailyRange
    ? report.daily.filter((d) => d.transactions > 0)
    : report.daily;

  const emptyText =
    report.empty_message ||
    `Nihil transaksi: tidak ada kas masuk pada periode ${report.report.period.label}.`;

  return (
    <div className="hidden print:block bg-white text-slate-900">
      {/* Kop Resmi JB Laundry */}
      <header className="print-avoid-break pb-4 border-b-2 border-brand-600 flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-brand-600 text-white flex items-center justify-center font-extrabold text-sm shrink-0">
            JB
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">
              {report.report.business_name}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Java Brothers · {OUTLET_ADDRESS} · WA {OUTLET_WA_DISPLAY}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="text-sm font-bold text-slate-900">{report.report.title}</p>
          <p className="text-xs text-slate-600 mt-0.5">
            Periode: {report.report.period.label} ({report.report.period.days} hari)
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Dicetak: {report.report.generated_at_label}
          </p>
        </div>
      </header>

      {/* 4 KPI Ringkasan (membedakan Kas Masuk vs Total Tagihan Order) */}
      <section className="grid grid-cols-4 gap-3 mt-5 print-avoid-break">
        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Total Kas Masuk (Cash In)</p>
          <p className="text-base font-bold text-slate-900 tabular-nums mt-1">
            {report.summary.cash_in_total_label}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
            {totalTransactions} transaksi kas
          </p>
        </div>
        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Total Tagihan (Omzet Order)</p>
          <p className="text-base font-bold text-slate-900 tabular-nums mt-1">
            {report.operational.total_billed_label}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
            {report.operational.orders} order aktif
          </p>
        </div>
        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Rata-rata / Transaksi Kas</p>
          <p className="text-base font-bold text-slate-900 tabular-nums mt-1">
            {formatRupiah(avgPerTransaction)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
            {formatWeightId(report.operational.total_weight_kg)} kg total berat
          </p>
        </div>
        <div className="border border-slate-200 rounded-lg p-3">
          <p className="text-[11px] text-slate-500">Sisa Piutang (Belum Lunas)</p>
          <p className="text-base font-bold text-slate-900 tabular-nums mt-1">
            {report.operational.outstanding_label}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
            Dari order periode ini
          </p>
        </div>
      </section>

      {/* Ringkasan Kas Masuk per Metode Pembayaran */}
      <section className="mt-6 print-avoid-break">
        <h2 className="text-sm font-bold text-slate-900 mb-2">
          Ringkasan Kas Masuk per Metode Pembayaran
        </h2>
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
              <th className="py-2 px-3 text-left">Metode Pembayaran</th>
              <th className="py-2 px-3 text-right">Transaksi</th>
              <th className="py-2 px-3 text-right">Jumlah</th>
              <th className="py-2 px-3 text-right">Porsi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums">
            {report.by_method.map((row) => (
              <tr key={row.method}>
                <td className="py-2 px-3 text-slate-800 font-medium">{row.label}</td>
                <td className="py-2 px-3 text-right text-slate-700">{row.transactions}</td>
                <td className="py-2 px-3 text-right text-slate-800">{row.amount_label}</td>
                <td className="py-2 px-3 text-right text-slate-700">
                  {formatSharePercent(row.amount, totalCashIn)}
                </td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-bold text-slate-900 border-y border-slate-200">
              <td className="py-2.5 px-3">Total Kas Masuk</td>
              <td className="py-2.5 px-3 text-right">{totalTransactions}</td>
              <td className="py-2.5 px-3 text-right">{report.summary.cash_in_total_label}</td>
              <td className="py-2.5 px-3 text-right">{totalCashIn > 0 ? '100%' : '0%'}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Tabel Rincian Transaksi */}
      <section className="mt-6">
        <h2 className="text-sm font-bold text-slate-900 mb-2">
          Rincian Transaksi Kas Masuk ({totalTransactions} transaksi)
        </h2>
        {report.is_empty || report.transactions.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-lg p-4 text-xs text-slate-600 bg-slate-50">
            {emptyText}
          </div>
        ) : (
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                <th className="py-2 px-2 text-left w-8">No</th>
                <th className="py-2 px-2 text-left">Waktu</th>
                <th className="py-2 px-2 text-left">No. Nota</th>
                <th className="py-2 px-2 text-left">Pelanggan</th>
                <th className="py-2 px-2 text-left">Layanan</th>
                <th className="py-2 px-2 text-left">Metode</th>
                <th className="py-2 px-2 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {report.transactions.map((tx) => (
                <tr key={`${tx.no}-${tx.order_code}-${tx.paid_at}`}>
                  <td className="py-1.5 px-2 text-slate-600">{tx.no}</td>
                  <td className="py-1.5 px-2 text-slate-700 whitespace-nowrap">
                    {tx.paid_at_label}
                  </td>
                  <td className="py-1.5 px-2 font-semibold text-slate-900 whitespace-nowrap">
                    {tx.order_code}
                  </td>
                  <td className="py-1.5 px-2 text-slate-800">{tx.customer_name}</td>
                  <td className="py-1.5 px-2 text-slate-700">{tx.service_label}</td>
                  <td className="py-1.5 px-2 text-slate-700 whitespace-nowrap">
                    {tx.payment_method_label}
                  </td>
                  <td className="py-1.5 px-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                    {tx.amount_label}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold text-slate-900 border-y border-slate-200">
                <td colSpan={6} className="py-2 px-2">
                  Total ({report.transactions.length} transaksi)
                </td>
                <td className="py-2 px-2 text-right whitespace-nowrap">
                  {report.summary.cash_in_total_label}
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      {/* Tabel Rekap Harian per Metode Pembayaran */}
      <section className="mt-6">
        <div className="flex items-baseline justify-between gap-2 mb-2">
          <h2 className="text-sm font-bold text-slate-900">
            Rekap Harian ({report.report.period.label})
          </h2>
          {isLongDailyRange && (
            <p className="text-[10px] text-slate-500">
              Menampilkan {displayedDaily.length} hari dengan transaksi dari {report.daily.length}{' '}
              hari dalam periode
            </p>
          )}
        </div>

        {displayedDaily.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-lg p-4 text-xs text-slate-600 bg-slate-50">
            {report.empty_message || 'Tidak ada transaksi harian pada periode ini.'}
          </div>
        ) : (
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-slate-50 border-y border-slate-200 text-slate-600 font-semibold">
                <th className="py-2 px-2.5 text-left">Tanggal</th>
                <th className="py-2 px-2.5 text-right">Transaksi</th>
                <th className="py-2 px-2.5 text-right">Tunai</th>
                <th className="py-2 px-2.5 text-right">QRIS</th>
                <th className="py-2 px-2.5 text-right">Transfer BCA</th>
                <th className="py-2 px-2.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {displayedDaily.map((row) => (
                <tr key={row.date}>
                  <td className="py-1.5 px-2.5 font-medium text-slate-900">{row.label}</td>
                  <td className="py-1.5 px-2.5 text-right text-slate-700">{row.transactions}</td>
                  <td className="py-1.5 px-2.5 text-right text-slate-700">
                    {formatRupiah(row.cash)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right text-slate-700">
                    {formatRupiah(row.qris)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right text-slate-700">
                    {formatRupiah(row.bca_transfer)}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-bold text-slate-900">
                    {row.total_label}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold text-slate-900 border-y border-slate-200">
                <td className="py-2 px-2.5">Total Periode</td>
                <td className="py-2 px-2.5 text-right">{totalTransactions}</td>
                <td className="py-2 px-2.5 text-right">{formatRupiah(methodAmount('CASH'))}</td>
                <td className="py-2 px-2.5 text-right">{formatRupiah(methodAmount('QRIS'))}</td>
                <td className="py-2 px-2.5 text-right">
                  {formatRupiah(methodAmount('BCA_TRANSFER'))}
                </td>
                <td className="py-2 px-2.5 text-right">{report.summary.cash_in_total_label}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      {/* Footer Laporan A4 */}
      <footer className="mt-6 pt-3 border-t border-slate-200 flex items-center justify-between gap-4 text-[10px] text-slate-500 print-avoid-break">
        <span>
          Dokumen ini dibuat otomatis oleh sistem JB Laundry POS. Angka kas masuk berdasarkan
          pembayaran tercatat (order dibatalkan dikecualikan); nomor telepon pelanggan tidak
          dicantumkan demi privasi.
        </span>
        <span className="whitespace-nowrap">
          {source === 'fallback' ? 'Pratinjau offline' : 'Tersinkron Backend'} ·{' '}
          {report.report.period.from} s/d {report.report.period.to}
        </span>
      </footer>
    </div>
  );
}

export default CashReportPrintTemplate;
