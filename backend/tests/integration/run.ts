/**
 * Runner pengujian integrasi: `npm run test:integration`.
 *
 * 1. Menentukan database uji: TEST_DATABASE_URL, atau DATABASE_URL dengan nama
 *    database diganti `jb_laundry_test`. Runner menolak jalan bila nama database
 *    tidak berakhiran `_test`, karena pengujian mengosongkan seluruh tabel.
 * 2. Menerapkan migrasi (`prisma migrate deploy`) ke database uji.
 * 3. Menjalankan seluruh `*.integration.test.ts` satu per satu (berbagi database).
 */

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import dotenv from 'dotenv';

const BACKEND_DIR = path.resolve(__dirname, '..', '..');
const TEST_DB_NAME = 'jb_laundry_test';

dotenv.config({ path: path.join(BACKEND_DIR, '.env') });

const resolveTestDatabaseUrl = (): string => {
  const explicit = process.env.TEST_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) {
    throw new Error('Set TEST_DATABASE_URL atau DATABASE_URL untuk menjalankan pengujian integrasi.');
  }
  const url = new URL(base);
  if (!explicit) url.pathname = `/${TEST_DB_NAME}`;
  const dbName = decodeURIComponent(url.pathname.slice(1));
  if (!dbName.endsWith('_test')) {
    throw new Error(`Database uji "${dbName}" harus berakhiran _test; pengujian dibatalkan agar data lain tidak terhapus.`);
  }
  return url.toString();
};

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
  });

const run = (args: string[], env: NodeJS.ProcessEnv): void => {
  const result = spawnSync('npx', args, {
    cwd: BACKEND_DIR,
    env,
    stdio: 'inherit',
    // npx di Windows adalah npx.cmd dan hanya bisa dijalankan lewat shell.
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

const main = async (): Promise<void> => {
  const databaseUrl = resolveTestDatabaseUrl();
  const stubPort = await freePort();

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    FASTAPI_SERVICE_URL: `http://127.0.0.1:${stubPort}`,
    FASTAPI_STUB_PORT: String(stubPort),
    FASTAPI_TIMEOUT_MS: '500',
    FASTAPI_CHAT_TIMEOUT_MS: '500',
    FASTAPI_CUSTOM_HEADERS: '',
    BUSINESS_TIMEZONE: 'Asia/Jakarta',
    BUSINESS_NAME: 'JB Laundry',
    PUBLIC_WEB_URL: 'http://localhost:5173',
    // Nilai khusus pengujian; atribut cookie dikunci agar asersi Set-Cookie tidak bergantung pada .env lokal.
    CLIENT_ORIGIN: 'http://localhost:5173',
    JWT_SECRET: 'integration-test-only-jwt-secret-do-not-use-elsewhere',
    AUTH_COOKIE_NAME: 'jbl_session',
    AUTH_COOKIE_SAMESITE: 'lax',
    AUTH_COOKIE_SECURE: 'false',
    AUTH_COOKIE_DOMAIN: '',
  };

  console.log(`[INFO] Database uji: ${new URL(databaseUrl).pathname.slice(1)} di ${new URL(databaseUrl).host}`);
  run(['prisma', 'migrate', 'deploy'], env);

  const files = readdirSync(__dirname)
    .filter((f) => f.endsWith('.integration.test.ts'))
    .sort()
    .map((f) => path.join('tests', 'integration', f));

  run(['tsx', '--test', '--test-concurrency=1', ...files], env);
};

main().catch((err: unknown) => {
  console.error(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
