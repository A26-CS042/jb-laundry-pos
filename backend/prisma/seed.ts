/**
 * Prisma Database Seed Script (TypeScript)
 * Proyek Capstone: A26-CS042 - JB Laundry POS & Rekap Kas Otomatis MVP
 * 
 * Mengisi data awal:
 * 1. Akun Pemilik (Pak Mujahidin) & Staf Kasir (Daffa Ramadhia Nova)
 * 2. Katalog Tarif Resmi JB Laundry (Kiloan & Satuan)
 */

import { PrismaClient, ServiceCategory, PackageType, ServiceUnit } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  console.log('[INFO] Memulai Seeding Basis Data JB Laundry');

  // 1. Seed Pengguna (Users)
  const salt = await bcrypt.genSalt(10);
  const defaultPasswordHash = await bcrypt.hash('Password123!', salt);

  const owner = await prisma.user.upsert({
    where: { email: 'mujahidin@jblaundry.com' },
    update: {},
    create: {
      name: 'Pak Mujahidin',
      email: 'mujahidin@jblaundry.com',
      password_hash: defaultPasswordHash,
      role: 'OWNER',
      is_active: true,
    },
  });

  const staff = await prisma.user.upsert({
    where: { email: 'daffa@jblaundry.com' },
    update: {},
    create: {
      name: 'Daffa Ramadhia Nova',
      email: 'daffa@jblaundry.com',
      password_hash: defaultPasswordHash,
      role: 'STAFF',
      is_active: true,
    },
  });

  console.log(`[INFO] [Users] Akun siap: Owner (${owner.name}) & Staf (${staff.name})`);

  // 2. Seed Katalog Layanan Resmi JB Laundry (Services)
  const servicesData: Array<{
    code: string;
    name: string;
    category: ServiceCategory;
    package_type: PackageType;
    unit: ServiceUnit;
    price: number;
    default_duration_hours: number;
  }> = [
    {
      code: 'CKR',
      name: 'Cuci Komplit Reguler (Cuci, Kering, Setrika)',
      category: 'KILOAN',
      package_type: 'REGULER',
      unit: 'KG',
      price: 7000,
      default_duration_hours: 48,
    },
    {
      code: 'CKE',
      name: 'Cuci Komplit Express (1 Hari Jadi)',
      category: 'KILOAN',
      package_type: 'EXPRESS',
      unit: 'KG',
      price: 10000,
      default_duration_hours: 24,
    },
    {
      code: 'CKK',
      name: 'Cuci Komplit Kilat (Same-Day 6 Jam)',
      category: 'KILOAN',
      package_type: 'KILAT',
      unit: 'KG',
      price: 15000,
      default_duration_hours: 6,
    },
    {
      code: 'CKLR',
      name: 'Cuci Kering Lipat Reguler (Tanpa Setrika)',
      category: 'KILOAN',
      package_type: 'REGULER',
      unit: 'KG',
      price: 5000,
      default_duration_hours: 48,
    },
    {
      code: 'SPR',
      name: 'Cuci Sprei Satuan',
      category: 'SATUAN',
      package_type: 'SATUAN',
      unit: 'PCS',
      price: 15000,
      default_duration_hours: 48,
    },
    {
      code: 'BC',
      name: 'Cuci Bed Cover Satuan',
      category: 'SATUAN',
      package_type: 'SATUAN',
      unit: 'PCS',
      price: 25000,
      default_duration_hours: 48,
    },
    {
      code: 'SPT',
      name: 'Deep Clean Sepatu Satuan',
      category: 'SATUAN',
      package_type: 'SATUAN',
      unit: 'PCS',
      price: 30000,
      default_duration_hours: 72,
    },
    {
      code: 'JAS',
      name: 'Dry Clean Jas / Blazer Satuan',
      category: 'SATUAN',
      package_type: 'SATUAN',
      unit: 'PCS',
      price: 35000,
      default_duration_hours: 72,
    },
  ];

  for (const s of servicesData) {
    await prisma.service.upsert({
      where: { code: s.code },
      update: s,
      create: s,
    });
  }

  console.log(`[INFO] [Services] ${servicesData.length} katalog layanan resmi berhasil di-seed`);
  console.log('[SUCCESS] Seeding Basis Data Selesai Sukses');
}

main()
  .catch((e: unknown) => {
    console.error('[ERROR] Terjadi error saat menjalankan seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
