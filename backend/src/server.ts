/**
 * HTTP Server Entry Point
 * Proyek Capstone: A26-CS042 - JB Laundry POS
 */

import http from 'http';
import app from './app';
import { PORT, NODE_ENV } from './config/env';
import prisma from './config/prisma';

const SHUTDOWN_FORCE_TIMEOUT_MS = 10_000;

const server: http.Server = app.listen(PORT, () => {
  console.log('=======================================================');
  console.log('[INFO] [JB Laundry Backend Gateway] Server running normally');
  console.log(`[INFO] Access URL : http://localhost:${PORT}`);
  console.log(`[INFO] Health API : http://localhost:${PORT}/api/v1/health`);
  console.log(`[INFO] Mode       : ${NODE_ENV}`);
  console.log('=======================================================');
});

let isShuttingDown = false;

const handleShutdown = (signal: string): void => {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`\n[INFO] [Server] Menerima sinyal ${signal}. Menutup server dengan aman...`);
  const forceTimer = setTimeout(() => {
    console.error('[ERROR] [Server] Batas waktu shutdown terlampaui. Memaksa proses berhenti.');
    process.exit(1);
  }, SHUTDOWN_FORCE_TIMEOUT_MS);
  forceTimer.unref();

  server.close(() => {
    void prisma
      .$disconnect()
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[WARN] [Server] Gagal memutus koneksi Prisma saat shutdown: ${msg}`);
      })
      .finally(() => {
        clearTimeout(forceTimer);
        console.log('[INFO] [Server] Koneksi HTTP dan database berhasil ditutup.');
        process.exit(0);
      });
  });
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

export default server;
