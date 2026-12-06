/**
 * Simulasi Live End-to-End Endpoint Chatbot: POST /api/v1/chat
 *
 * Alur yang diuji secara nyata:
 * Client -> Express (Joi + Normalisasi) -> Axios Gateway -> FastAPI AI Service
 * -> Express Post-Processing (server_action ke PostgreSQL + ai_parsing_logs) -> JSON Response
 *
 * Jalankan dari folder backend/:
 *   npx tsx scripts/simulate-chat.ts
 */

import { AddressInfo } from 'node:net';
import app from '../src/app';
import { FASTAPI_CUSTOM_HEADERS, FASTAPI_SERVICE_URL, FASTAPI_TIMEOUT_MS } from '../src/config/env';
import prisma from '../src/config/prisma';
import { WebsiteChatMessageInput } from '../src/types/aiDs.types';

interface SimScenario {
  name: string;
  sessionId: string;
  payload: {
    session_id: string;
    messages?: WebsiteChatMessageInput[];
    message?: string;
  };
}

const hr = (char = '-'): string => char.repeat(78);

const formatScenarioOutput = (index: number, scenario: SimScenario, status: number, elapsedMs: number, body: any) => {
  const data = body?.data ?? {};
  const msg = data?.message ?? {};
  const meta = msg?.meta ?? {};
  const blocks = Array.isArray(msg?.blocks) ? msg.blocks : [];

  console.log(`\n${hr('=')}`);
  console.log(`[Skenario ${index + 1}] ${scenario.name}`);
  console.log(hr());
  console.log('1) Input ke Express POST /api/v1/chat:');
  console.log(`   session_id : ${scenario.payload.session_id}`);
  if (scenario.payload.messages) {
    scenario.payload.messages.forEach((m, i) => console.log(`   turn[${i}]    : (${m.role}) "${m.content}"`));
  } else {
    console.log(`   shorthand  : "${scenario.payload.message}"`);
  }

  console.log('2) Proses di FastAPI AI Service (UDRIL + RAG + LLM):');
  console.log(`   routing_zone      : ${meta.routing_zone ?? '-'}`);
  console.log(`   top_intent        : ${meta.classifier_top_intent ?? '-'} (conf=${meta.classifier_confidence ?? '-'}, margin=${meta.classifier_margin ?? '-'}, entropy=${meta.classifier_entropy ?? '-'})`);
  console.log(`   resolved_intents  : ${JSON.stringify(meta.resolved_intents ?? [])}`);
  console.log(`   rag_used          : ${Boolean(meta.rag_used)} | kb_source=${meta.kb_source ?? '-'} | docs=${JSON.stringify(meta.retrieved_doc_ids ?? [])}`);
  console.log(`   ai_latency_ms     : ${meta.processing_time_ms ?? '-'} ms | is_fallback=${Boolean(data.is_fallback)}`);

  console.log('3) Post-Processing di Express (server_action -> PostgreSQL):');
  console.log(`   server_action        : ${JSON.stringify(data.server_action ?? null)}`);
  console.log(`   server_action_result : ${JSON.stringify(data.server_action_result ?? null)}`);

  console.log('4) Response Akhir Express -> Frontend:');
  console.log(`   HTTP ${status} (${elapsedMs} ms) | reply: "${data.reply ?? '-'}"`);
  console.log(`   blocks (${blocks.length})      : ${JSON.stringify(blocks.map((b: any) => ({ type: b.type, action: b.action ?? undefined, prefill: b.prefill ?? undefined })))}`);
  console.log(`   quick_replies     : ${JSON.stringify(data.quick_replies?.map((q: any) => q.label) ?? [])}`);
};

const main = async (): Promise<void> => {
  const simSessionPrefix = `sim-chat-${Date.now()}`;
  const headerKeys = Object.keys(FASTAPI_CUSTOM_HEADERS);

  console.log('Memulai Simulasi Live Chatbot Endpoint POST /api/v1/chat');
  console.log(`- FastAPI Target : ${FASTAPI_SERVICE_URL} (timeout=${FASTAPI_TIMEOUT_MS}ms)`);
  console.log(`- Custom Headers : ${headerKeys.length ? headerKeys.join(', ') : '(tidak ada)'}`);

  let sampleOrderCode = 'JBL-20261206-999';
  let dbConnected = false;
  try {
    const latestOrder = await prisma.order.findFirst({
      select: { order_code: true },
      orderBy: { created_at: 'desc' },
    });
    dbConnected = true;
    if (latestOrder?.order_code) {
      sampleOrderCode = latestOrder.order_code;
    }
    console.log(`- PostgreSQL     : terhubung (sampel order_code lookup: ${sampleOrderCode})`);
  } catch (err: unknown) {
    console.warn(`- PostgreSQL     : tidak dapat membaca sampel order (${err instanceof Error ? err.message : String(err)})`);
  }

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  const endpointUrl = `http://127.0.0.1:${port}/api/v1/chat`;

  const scenarios: SimScenario[] = [
    {
      name: 'Single-Turn Tanya Tarif (RAG Katalog -> price_table)',
      sessionId: `${simSessionPrefix}-1`,
      payload: {
        session_id: `${simSessionPrefix}-1`,
        message: 'Harga cuci komplit express berapa per kg?',
      },
    },
    {
      name: 'Multi-Turn Follow-Up Pemesanan (Riwayat messages[] -> action_card + prefill)',
      sessionId: `${simSessionPrefix}-2`,
      payload: {
        session_id: `${simSessionPrefix}-2`,
        messages: [
          { role: 'user', content: 'Kalau cuci bed cover berapa kak?' },
          { role: 'assistant', content: 'Untuk cuci satuan bed cover tarifnya Rp45.000/pcs ya, Kak.' },
          {
            role: 'user',
            content: 'Oke saya mau pesan cuci komplit express 4 kg sama 1 bed cover, jemput di Jl. Melati No. 12 ya',
          },
        ],
      },
    },
    {
      name: 'Tanya Status Pesanan (server_action LOOKUP_ORDER -> Query PostgreSQL)',
      sessionId: `${simSessionPrefix}-3`,
      payload: {
        session_id: `${simSessionPrefix}-3`,
        message: `Kak, cek status cucian nomor nota ${sampleOrderCode} sudah selesai belum?`,
      },
    },
    {
      name: 'Keluhan Pelanggan (server_action CREATE_COMPLAINT -> Tersimpan ke ai_parsing_logs)',
      sessionId: `${simSessionPrefix}-4`,
      payload: {
        session_id: `${simSessionPrefix}-4`,
        message: 'Kak baju kemeja putih saya luntur waktu dicuci kemarin, tolong dicek ya',
      },
    },
    {
      name: 'Out-of-Domain Guardrail (Penolakan Sopan Tanpa UI Block)',
      sessionId: `${simSessionPrefix}-5`,
      payload: {
        session_id: `${simSessionPrefix}-5`,
        message: 'Tolong buatkan resep nasi goreng spesial dong',
      },
    },
  ];

  try {
    for (let i = 0; i < scenarios.length; i += 1) {
      const scenario = scenarios[i];
      const started = Date.now();
      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scenario.payload),
      });
      const elapsedMs = Date.now() - started;
      const body = await res.json();
      formatScenarioOutput(i, scenario, res.status, elapsedMs, body);
    }
    console.log(`\n${hr('=')}\nSimulasi selesai.`);
  } finally {
    if (dbConnected) {
      try {
        const deleted = await prisma.$executeRaw`
          DELETE FROM "ai_parsing_logs"
          WHERE extracted_entities->>'session_id' LIKE ${`${simSessionPrefix}%`}
        `;
        console.log(`[Cleanup] Menghapus ${deleted} log simulasi sementara dari ai_parsing_logs.`);
      } catch (cleanupErr: unknown) {
        console.warn(`[Cleanup Warning] Gagal menghapus log simulasi: ${cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)}`);
      }
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
};

main().catch((err: unknown) => {
  console.error(`[ERROR] Simulasi gagal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
