/**
 * Utilitas bersama pengujian integrasi. Hanya dijalankan lewat tests/integration/run.ts,
 * yang sudah mengarahkan DATABASE_URL ke database uji dan FASTAPI_SERVICE_URL ke stub lokal.
 */

import http from 'node:http';
import { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import { UserRole } from '@prisma/client';
import app from '../../src/app';
import prisma from '../../src/config/prisma';
import { issueAccessToken, SESSION_TTL_SECONDS } from '../../src/services/auth.service';
import { settings, tariffs } from '../../prisma/seed-data';

export { prisma };

export interface ApiResponse {
  status: number;
  json: any;
  headers: Headers;
  elapsedMs: number;
}

export type Api = (method: string, path: string, body?: unknown, rawBody?: string) => Promise<ApiResponse>;

export interface RequestOptions {
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
}

/** Request tanpa header autentikasi bawaan, untuk menguji login, cookie, dan penolakan akses. */
export type RawRequest = (method: string, path: string, options?: RequestOptions) => Promise<ApiResponse>;

// ID tetap agar token yang dibuat sekali tetap berlaku setelah resetDatabase() membuat ulang akun.
export const TEST_USERS = {
  OWNER: { id: '00000000-0000-4000-8000-00000000a001', name: 'Pemilik Uji', email: 'pemilik.uji@example.com', role: 'OWNER' },
  STAFF: { id: '00000000-0000-4000-8000-00000000b001', name: 'Kasir Uji', email: 'kasir.uji@example.com', role: 'STAFF' },
} as const satisfies Record<UserRole, { id: string; name: string; email: string; role: UserRole }>;

export const TEST_PASSWORD = 'kata-sandi-uji-123';
const TEST_PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 4);

export const bearerFor = (role: UserRole): Record<string, string> => ({
  Authorization: `Bearer ${issueAccessToken(TEST_USERS[role], SESSION_TTL_SECONDS).token}`,
});

/**
 * `api` mengirim token Bearer akun OWNER uji secara bawaan (akses penuh) agar pengujian endpoint
 * fokus pada logika bisnis; `asRole: null` untuk request anonim.
 */
export const startApp = async (
  { asRole = 'OWNER' }: { asRole?: UserRole | null } = {}
): Promise<{ api: Api; request: RawRequest; close: () => Promise<void> }> => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const request: RawRequest = async (method, path, { body, rawBody, headers = {} } = {}) => {
    const started = Date.now();
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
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

  const api: Api = (method, path, body, rawBody) =>
    request(method, path, { body, rawBody, headers: asRole ? bearerFor(asRole) : {} });

  return {
    api,
    request,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
};

/** Mengosongkan seluruh tabel lalu mengisi ulang tarif, pengaturan, dan akun uji. Hanya untuk database *_test. */
export const resetDatabase = async (): Promise<void> => {
  const [{ db }] = await prisma.$queryRaw<Array<{ db: string }>>`SELECT current_database() AS db`;
  if (!db.endsWith('_test')) {
    throw new Error(`Menolak mengosongkan database "${db}" karena bukan database uji (_test).`);
  }
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "chat_messages", "chat_threads", "pickup_requests", "ai_parsing_logs", "transactions", "orders", "services", "settings", "users" RESTART IDENTITY CASCADE'
  );
  await prisma.service.createMany({ data: tariffs });
  await prisma.setting.createMany({ data: settings });
  await prisma.user.createMany({
    data: Object.values(TEST_USERS).map((user) => ({ ...user, password_hash: TEST_PASSWORD_HASH })),
  });
};

export type StubMode = 'ok' | 'error' | 'slow';

export const STUB_SLOW_MS = 1500;

/** Kontrak flat response + entitas 3-dimensi sesuai A26-CS042/ai-service POST /api/v1/parse-chat. */
export const PARSE_CHAT_OK = {
  status: 'success',
  intent: 'PEMESANAN',
  confidence: 0.94,
  entities: {
    customer_name: 'Pelanggan Demo 1',
    clothing_type: 'BIASA',
    laundry_type: 'REGULER',
    additional_service: 'TIDAK_ADA',
    service_name: 'Cuci Komplit Reguler',
    estimated_weight_kg: 5,
    pickup_address: null,
    needs_manual_review: false,
    notes: null,
  },
  is_fallback: false,
  processing_time_ms: 12.4,
};

/** Kontrak forecasts[] sesuai A26-CS042/ai-service POST /api/v1/predict-demand. */
export const DEMAND_OK = {
  status: 'success',
  horizon_days: 1,
  data_source: 'database_payload',
  forecasts: [
    {
      Tanggal: '2026-12-01',
      Hari: 'Tuesday',
      Total_Berat_kg: 42.5,
      Total_Berat_kg_low: 36.0,
      Total_Berat_kg_high: 49.0,
      Total_Transaksi: 12,
      Total_Transaksi_low: 10,
      Total_Transaksi_high: 14,
      Total_Omzet_Rp: 340000,
      Total_Omzet_Rp_low: 280000,
      Total_Omzet_Rp_high: 400000,
    },
  ],
  is_fallback: false,
  processing_time_ms: 8.1,
};

export const CHURN_OK = {
  status: 'success',
  is_churn: true,
  churn_probability: 0.82,
  risk_level: 'HIGH',
  recommended_action: 'Pelanggan berisiko churn. Kirim pengingat layanan pick-up via WhatsApp.',
  is_fallback: false,
};

export const CHAT_OK = {
  status: 'success',
  session_id: 'sess-demo-1',
  message: {
    role: 'assistant',
    text: 'Bisa, Kak! Cuci komplit Express 24 jam Rp10.000/kg.',
    blocks: [
      {
        type: 'price_table',
        groups: [{ items: [{ label: 'Cuci Komplit Express', meta: '24 jam', price: 'Rp10.000/kg', highlighted: true }] }],
        footnote: 'Harga final setelah ditimbang di outlet.',
      },
    ],
    meta: {
      routing_zone: 'rag_direct',
      classifier_top_intent: 'TANYA_TARIF',
      classifier_confidence: 0.95,
      classifier_margin: 0.8,
      classifier_entropy: 0.1,
      resolved_intents: ['TANYA_TARIF'],
      source_label: 'FAISS RAG Katalog Tarif',
      rag_used: true,
      retrieved_doc_ids: ['tarif_express'],
      kb_source: 'local_json',
      is_fallback: false,
      processing_time_ms: 15.2,
    },
    quick_replies: ['Mau pesan pick-up', 'Lacak cucian'],
  },
  server_action: null,
};

/** Pengganti FastAPI AI/DS dengan mode yang bisa diganti per pengujian. */
export const createFastApiStub = () => {
  const port = Number(process.env.FASTAPI_STUB_PORT);
  let mode: StubMode = 'ok';
  let chatReply: unknown = CHAT_OK;
  let server: http.Server | null = null;
  const calls: Array<{ path: string; body: unknown }> = [];
  const callHeaders: Array<Record<string, string | string[] | undefined>> = [];

  const handler: http.RequestListener = (req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      calls.push({ path: req.url ?? '', body: raw ? JSON.parse(raw) : null });
      callHeaders.push(req.headers);
      const reply = (status: number, payload: unknown): void => {
        if (res.writableEnded || res.destroyed) return;
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      const ok = (): void => {
        if (req.url === '/health') return reply(200, { status: 'healthy' });
        if (req.url === '/api/v1/parse-chat') return reply(200, PARSE_CHAT_OK);
        if (req.url === '/api/v1/predict-demand') return reply(200, DEMAND_OK);
        if (req.url === '/api/v1/predict-churn') return reply(200, CHURN_OK);
        if (req.url === '/api/v1/chat') return reply(200, chatReply);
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
    callHeaders,
    setMode: (next: StubMode): void => {
      mode = next;
    },
    /** Mengganti respons POST /api/v1/chat (misal untuk menguji server_action); tanpa argumen kembali ke CHAT_OK. */
    setChatReply: (next: unknown = CHAT_OK): void => {
      chatReply = next;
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
