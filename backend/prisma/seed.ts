/**
 * Prisma Database Seed Script
 * Proyek Capstone: A26-CS042 - JB Laundry POS & Rekap Kas Otomatis MVP
 *
 * Mengisi data awal:
 * 1. Akun demo Pemilik & Staf Kasir (data sintetis, bukan data asli)
 * 2. Tarif resmi model 3-dimensi DS (Project Hub, 26 Nov 2026)
 * 3. Aturan pembulatan harga di tabel settings
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { settings, tariffs } from './seed-data';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'Password123!';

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
