/**
 * Prisma Database Seed Script
 * Proyek Capstone: A26-CS042 - JB Laundry POS & Rekap Kas Otomatis MVP
 *
 * Mengisi data awal:
 * 1. Akun demo Pemilik & Staf Kasir (data sintetis, bukan data asli)
 * 2. Tarif resmi model 3-dimensi DS (Project Hub, 26 Nov 2026)
 * 3. Aturan pembulatan harga di tabel settings
 */

import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { settings, tariffs } from './seed-data';

const DEMO_PASSWORD = 'Password123!';

export interface SeedPrismaClient {
  user: {
    upsert: (args: {
      where: { email: string };
      update: Record<string, never>;
      create: { name: string; email: string; password_hash: string; role: UserRole };
    }) => Promise<{ name: string }>;
  };
  service: {
    upsert: (args: {
      where: { dimension_code: { dimension: (typeof tariffs)[number]['dimension']; code: (typeof tariffs)[number]['code'] } };
      update: (typeof tariffs)[number];
      create: (typeof tariffs)[number];
    }) => Promise<unknown>;
  };
  setting: {
    upsert: (args: {
      where: { key: string };
      update: (typeof settings)[number];
      create: (typeof settings)[number];
    }) => Promise<unknown>;
  };
}

/**
 * Akun demo ber-password bawaan hanya boleh dibuat di luar environment production.
 */
export const shouldSeedDemoUsers = (nodeEnv: string | undefined = process.env.NODE_ENV): boolean => {
  return (nodeEnv ?? '').trim().toLowerCase() !== 'production';
};

export const seedMasterData = async (
  prismaClient: SeedPrismaClient
): Promise<{ tariffsCount: number; settingsCount: number }> => {
  for (const t of tariffs) {
    await prismaClient.service.upsert({
      where: { dimension_code: { dimension: t.dimension, code: t.code } },
      update: t,
      create: t,
    });
  }
  console.log(`[INFO] [Services] ${tariffs.length} tarif layanan 3-dimensi berhasil di-seed`);

  for (const s of settings) {
    await prismaClient.setting.upsert({ where: { key: s.key }, update: s, create: s });
  }
  console.log(`[INFO] [Settings] ${settings.length} pengaturan bisnis berhasil di-seed`);

  return { tariffsCount: tariffs.length, settingsCount: settings.length };
};

export const seedDemoUsers = async (prismaClient: SeedPrismaClient): Promise<void> => {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const owner = await prismaClient.user.upsert({
    where: { email: 'pemilik.demo@example.com' },
    update: {},
    create: { name: 'Pemilik Demo', email: 'pemilik.demo@example.com', password_hash: passwordHash, role: 'OWNER' },
  });

  const staff = await prismaClient.user.upsert({
    where: { email: 'kasir.demo@example.com' },
    update: {},
    create: { name: 'Kasir Demo', email: 'kasir.demo@example.com', password_hash: passwordHash, role: 'STAFF' },
  });

  console.log(`[INFO] [Users] Akun demo siap: ${owner.name} & ${staff.name}`);
};

export const runSeed = async (
  prismaClient: SeedPrismaClient,
  options: { nodeEnv?: string; masterOnly?: boolean } = {}
): Promise<{ demoUsersSeeded: boolean; tariffsCount: number; settingsCount: number }> => {
  console.log('[INFO] Memulai Seeding Basis Data JB Laundry');

  const { tariffsCount, settingsCount } = await seedMasterData(prismaClient);

  const effectiveNodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  let demoUsersSeeded = false;

  if (options.masterOnly) {
    console.log('[INFO] [Users] Mode --master-only aktif; pembuatan akun demo dilewati.');
  } else if (!shouldSeedDemoUsers(effectiveNodeEnv)) {
    console.warn(
      '[WARN] [Users] NODE_ENV=production terdeteksi; pembuatan akun demo dilewati. Buat akun OWNER/STAFF produksi secara terpisah dengan kata sandi unik.'
    );
  } else {
    await seedDemoUsers(prismaClient);
    demoUsersSeeded = true;
  }

  console.log('[SUCCESS] Seeding Basis Data Selesai');
  return { demoUsersSeeded, tariffsCount, settingsCount };
};

async function main(): Promise<void> {
  dotenv.config();
  const prisma = new PrismaClient();
  const masterOnly = process.argv.includes('--master-only');

  try {
    await runSeed(prisma, { nodeEnv: process.env.NODE_ENV, masterOnly });
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((e: unknown) => {
    console.error('[ERROR] Terjadi error saat menjalankan seed:', e);
    process.exit(1);
  });
}
