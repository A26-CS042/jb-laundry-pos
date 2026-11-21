/**
 * HTTP Server Entry Point
 * Proyek Capstone: A26-CS042 - JB Laundry POS
 */

import http from 'http';
import app from './app';
import { PORT, NODE_ENV } from './config/env';

const server: http.Server = app.listen(PORT, () => {
  console.log('=======================================================');
  console.log('[INFO] [JB Laundry Backend Gateway] Server running normally');
  console.log(`[INFO] Access URL : http://localhost:${PORT}`);
  console.log(`[INFO] Health API : http://localhost:${PORT}/api/v1/health`);
  console.log(`[INFO] Mode       : ${NODE_ENV}`);
  console.log('=======================================================');
});

const handleShutdown = (signal: string): void => {
  console.log(`\n[INFO] [Server] Menerima sinyal ${signal}. Menutup server dengan aman...`);
  server.close(() => {
    console.log('[INFO] [Server] Koneksi HTTP berhasil ditutup.');
    process.exit(0);
  });
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

export default server;
