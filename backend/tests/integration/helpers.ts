/**
 * Utilitas bersama pengujian integrasi. Hanya dijalankan lewat tests/integration/run.ts,
 * yang sudah mengarahkan DATABASE_URL ke database uji dan FASTAPI_SERVICE_URL ke stub lokal.
 */

import http from 'node:http';
import { AddressInfo } from 'node:net';
import app from '../../src/app';
import prisma from '../../src/config/prisma';
import { settings, tariffs } from '../../prisma/seed-data';

export { prisma };

export interface ApiResponse {
  status: number;
  json: any;
  headers: Headers;
  elapsedMs: number;
}

export type Api = (method: string, path: string, body?: unknown, rawBody?: string) => Promise<ApiResponse>;

export const startApp = async (): Promise<{ api: Api; close: () => Promise<void> }> => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const api: Api = async (method, path, body, rawBody) => {
    const started = Date.now();
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, headers: res.headers, elapsedMs: Date.now() - started };
  };

  return {
    api,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

/** Mengosongkan seluruh tabel lalu mengisi ulang tarif & pengaturan. Hanya untuk database *_test. */
export const resetDatabase = async (): Promise<void> => {
  const [{ db }] = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
  if (!db.endsWith('_test')) {
    throw new Error(`Menolak mengosongkan database "${db}" karena bukan database uji (_test).`);
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "ai_parsing_logs", "transactions", "orders", "daily_cash_recap", "services", "settings", "users" RESTART IDENTITY CASCADE'
  );
  await prisma.service.createMany({ data: tariffs });
  await prisma.setting.createMany({ data: settings });
};

export type StubMode = 'ok' | 'error' | 'slow';

export const STUB_SLOW_MS = 1500;

export const PARSE_CHAT_OK = {
  status: 'success',
  message: 'Teks pesan WhatsApp berhasil diurai oleh model AI NLP.',
  data: {
    intent: 'PEMESANAN',
    confidence: 0.94,
    entities: {
      customer_name: 'Pelanggan Demo 1',
      service_code: 'CKR',
      service_name: 'Cuci Komplit Reguler',
      estimated_weight_kg: 5,
      pickup_address: null,
      needs_manual_review: false,
      notes: null,
    },
  },
  meta: { log_id: 'stub-log', is_fallback: false },
};

export const DEMAND_OK = { status: 'success', predicted_total_kg: 42.5, predicted_orders: 12 };

/** Pengganti FastAPI AI/DS dengan mode yang bisa diganti per pengujian. */
export const createFastApiStub = () => {
  const port = Number(process.env.FASTAPI_STUB_PORT);
  let mode: StubMode = 'ok';
  let server: http.Server | null = null;
  const calls: Array<{ path: string; body: unknown }> = [];

  const handler: http.RequestListener = (req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      calls.push({ path: req.url ?? '', body: raw ? JSON.parse(raw) : null });
      const reply = (status: number, payload: unknown): void => {
        if (res.writableEnded || res.destroyed) return;
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const ok = (): void => {
        if (req.url === '/api/v1/parse-chat') return reply(200, PARSE_CHAT_OK);
        if (req.url === '/api/v1/predict-demand') return reply(200, DEMAND_OK);
        return reply(404, { status: 'error', message: 'not found' });
      };

      if (mode === 'error') return reply(500, { status: 'error', message: 'model error' });
      if (mode === 'slow') {
        setTimeout(ok, STUB_SLOW_MS);
        return;
      }
      ok();
    });
  };

  return {
    calls,
    setMode: (next: StubMode): void => {
      mode = next;
    },
    start: (): Promise<void> =>
      new Promise((resolve) => {
        server = http.createServer(handler);
        server.listen(port, '127.0.0.1', () => resolve());
      }),
    stop: (): Promise<void> =>
      new Promise((resolve) => {
        if (!server) return resolve();
        server.closeAllConnections();
        server.close(() => resolve());
        server = null;
      }),
  };
};

export const customer = (n: number) => ({
  customer_name: `Pelanggan Demo ${n}`,
  customer_phone: `08120000000${n}`,
});
