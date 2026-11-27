/**
 * Prisma Database Seed Script
 * Proyek Capstone: A26-CS042 - JB Laundry POS & Rekap Kas Otomatis MVP
 *
 * Mengisi data awal:
 * 1. Akun demo Pemilik & Staf Kasir (data sintetis, bukan data asli)
 * 2. Tarif resmi model 3-dimensi DS (Project Hub, 26 Nov 2026)
 * 3. Aturan pembulatan harga di tabel settings
 */

import { PrismaClient, TariffDimension, PricingUnit } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'Password123!';

const tariffs: Array<{
  dimension: TariffDimension;
  code: string;
  name: string;
  pricing_unit: PricingUnit;
  price: number;
  default_duration_hours: number | null;
}> = [
  { dimension: 'LAUNDRY_TYPE', code: 'REGULER', name: 'Cuci Komplit Reguler', pricing_unit: 'PER_KG', price: 7000, default_duration_hours: 72 },
  { dimension: 'LAUNDRY_TYPE', code: 'EXPRESS', name: 'Cuci Komplit Express', pricing_unit: 'PER_KG', price: 10000, default_duration_hours: 24 },
  { dimension: 'LAUNDRY_TYPE', code: 'KILAT', name: 'Cuci Komplit Kilat', pricing_unit: 'PER_KG', price: 12000, default_duration_hours: 12 },
  // KHUSUS = jasa setrika saja; tarif & durasi diambil dari varian setrika.
  { dimension: 'LAUNDRY_TYPE', code: 'KHUSUS', name: 'Khusus Setrika (Tanpa Cuci)', pricing_unit: 'PER_KG', price: 0, default_duration_hours: null },

  { dimension: 'ADDITIONAL_SERVICE', code: 'TIDAK_ADA', name: 'Tanpa Layanan Tambahan', pricing_unit: 'PER_ORDER', price: 0, default_duration_hours: null },
  // Rp6.000/kg masih menunggu konfirmasi final pemilik (Jun/Ags tercatat Rp5.000/kg).
  { dimension: 'ADDITIONAL_SERVICE', code: 'SETRIKA', name: 'Setrika', pricing_unit: 'PER_KG', price: 6000, default_duration_hours: null },
  { dimension: 'ADDITIONAL_SERVICE', code: 'SETRIKA_EXPRESS', name: 'Setrika Express', pricing_unit: 'PER_KG', price: 8000, default_duration_hours: null },
  { dimension: 'ADDITIONAL_SERVICE', code: 'SETRIKA_KILAT', name: 'Setrika Kilat', pricing_unit: 'PER_KG', price: 10000, default_duration_hours: null },
  { dimension: 'ADDITIONAL_SERVICE', code: 'TREATMENT', name: 'Treatment Noda / Khusus', pricing_unit: 'PER_ORDER', price: 10000, default_duration_hours: null },
  { dimension: 'ADDITIONAL_SERVICE', code: 'LAINNYA', name: 'Lainnya (Sesuai Nota)', pricing_unit: 'PER_ORDER', price: 0, default_duration_hours: null },
];

const settings: Array<{ key: string; value: string; description: string }> = [
  {
    key: 'price_rounding_mode',
    value: 'NEAREST',
    description: 'Mode pembulatan biaya kiloan: NEAREST (ke ribuan terdekat) atau FLOOR (ke bawah).',
  },
  {
    key: 'price_rounding_unit',
    value: '1000',
    description: 'Kelipatan pembulatan biaya kiloan dalam Rupiah.',
  },
];

async function main(): Promise<void> {
  console.log('[INFO] Memulai Seeding Basis Data JB Laundry');

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const owner = await prisma.user.upsert({
    where: { email: 'pemilik.demo@example.com' },
    update: {},
    create: { name: 'Pemilik Demo', email: 'pemilik.demo@example.com', password_hash: passwordHash, role: 'OWNER' },
  });

  const staff = await prisma.user.upsert({
    where: { email: 'kasir.demo@example.com' },
    update: {},
    create: { name: 'Kasir Demo', email: 'kasir.demo@example.com', password_hash: passwordHash, role: 'STAFF' },
  });

  console.log(`[INFO] [Users] Akun demo siap: ${owner.name} & ${staff.name}`);

  for (const t of tariffs) {
    await prisma.service.upsert({
      where: { dimension_code: { dimension: t.dimension, code: t.code } },
      update: t,
      create: t,
    });
  }
  console.log(`[INFO] [Services] ${tariffs.length} tarif layanan 3-dimensi berhasil di-seed`);

  for (const s of settings) {
    await prisma.setting.upsert({ where: { key: s.key }, update: s, create: s });
  }
  console.log(`[INFO] [Settings] ${settings.length} pengaturan bisnis berhasil di-seed`);

  console.log('[SUCCESS] Seeding Basis Data Selesai');
}

main()
  .catch((e: unknown) => {
    console.error('[ERROR] Terjadi error saat menjalankan seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
