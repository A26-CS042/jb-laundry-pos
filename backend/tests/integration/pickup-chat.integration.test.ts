import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bearerFor,
  createFastApiStub,
  prisma,
  RawRequest,
  resetDatabase,
  startApp,
  TEST_USERS,
} from './helpers';

let request: RawRequest;
let close: () => Promise<void>;
const stub = createFastApiStub();

before(async () => {
  await stub.start();
  ({ request, close } = await startApp({ asRole: null }));
});

beforeEach(async () => {
  await resetDatabase();
  stub.setMode('ok');
  stub.setChatReply();
  stub.calls.length = 0;
});

after(async () => {
  await close();
  await stub.stop();
  await prisma.$disconnect();
});

describe('Pick-Up Queue & 2-Way Customer Chat Cross-Device Sync (CS042-101)', () => {
  test('public pickup submission persists to PostgreSQL and syncs across cashier/owner endpoints', async () => {
    // Anonim dengan nomor WA kosong ditolak 400
    const badAnon = await request('POST', '/pickups', {
      body: {
        customer_name: 'Ibu Ani',
        customer_phone: '',
        location_type: 'POS_WISMA_SANI',
        pickup_location: 'Pos Wisma Sani',
      },
    });
    assert.equal(badAnon.status, 400);

    // Anonim mengirim Form Pick-Up lengkap -> 201 + PKP-YYYYMMDD-001
    const created1 = await request('POST', '/pickups', {
      body: {
        customer_name: 'Ibu Ani',
        customer_phone: '+62812-3456-7890',
        location_type: 'POS_WISMA_SANI',
        pickup_location: 'Pos Wisma Sani',
        bag_type: 'TOTEBAG_JB',
        bag_label: 'Totebag JB Laundry',
        checklist: [{ id: 'kemeja', label: 'Kemeja / Baju Atasan', quantity: 4 }],
        total_pieces: 4,
        note: 'Ada 1 sprei dan pisahkan baju putih',
      },
    });
    assert.equal(created1.status, 201);
    assert.match(created1.json.data.order_code, /^PKP-\d{8}-001$/);
    assert.equal(created1.json.data.customer_phone, '081234567890');
    assert.equal(created1.json.data.status, 'MENUNGGU_JEMPUT');

    // Staf kasir memindahkan thread Web Chat ke antrean tanpa nomor WA -> diizinkan
    const staffHeaders = bearerFor('STAFF');
    const created2 = await request('POST', '/pickups', {
      headers: staffHeaders,
      body: {
        customer_name: 'Pelanggan Web',
        customer_phone: '',
        location_type: 'RUMAH',
        pickup_location: 'Jl. Melati No. 5',
        bag_type: 'LAINNYA',
        bag_label: 'Dari Chat Pelanggan',
        source: 'WEB_CHAT',
        note: 'Tolong jemput jam 4 sore',
      },
    });
    assert.equal(created2.status, 201);
    assert.match(created2.json.data.order_code, /^PKP-\d{8}-002$/);
    assert.equal(created2.json.data.source, 'WEB_CHAT');

    // Endpoint kasir wajib terautentikasi
    assert.equal((await request('GET', '/pickups')).status, 401);
    assert.equal(
      (await request('PATCH', `/pickups/${created1.json.data.id}/status`, { body: { status: 'MENUNGGU_TIMBANG' } })).status,
      401
    );
    assert.equal((await request('DELETE', `/pickups/${created1.json.data.id}`)).status, 401);

    // Kasir mengambil daftar lintas-device
    const listRes = await request('GET', '/pickups', { headers: staffHeaders });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.length, 2);

    // Kasir memperbarui status -> MENUNGGU_TIMBANG
    const patchRes = await request('PATCH', `/pickups/${created1.json.data.id}/status`, {
      headers: staffHeaders,
      body: { status: 'MENUNGGU_TIMBANG' },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.data.status, 'MENUNGGU_TIMBANG');

    // Setelah nota diterbitkan, kasir menghapus item dari antrean
    const delRes = await request('DELETE', `/pickups/${created1.json.data.id}`, {
      headers: staffHeaders,
    });
    assert.equal(delRes.status, 200);

    const remaining = await request('GET', '/pickups', { headers: staffHeaders });
    assert.equal(remaining.json.data.length, 1);
    assert.equal(remaining.json.data[0].id, created2.json.data.id);
  });

  test('2-way customer chat syncs to admin inbox, supports admin reply with AI pause, and syncs back to customer widget', async () => {
    const sessionId = 'sess-550e8400-e29b-41d4-a716-446655440101';
    const staffHeaders = bearerFor('STAFF');

    // Anonim tidak boleh mengakses inbox admin, dan sessionId terlalu pendek ditolak
    assert.equal((await request('GET', '/chat-inbox')).status, 401);
    assert.equal((await request('GET', '/chat/sessions/short')).status, 400);

    // 1. Pelanggan mengirim pesan pertama lewat widget publik
    const turn1 = await request('POST', '/chat', {
      body: {
        session_id: sessionId,
        customer_name: 'Ibu Dewi',
        messages: [{ role: 'user', content: 'Kak tarif express berapa?' }],
      },
    });
    assert.equal(turn1.status, 200);
    assert.equal(turn1.json.data.ai_paused, false);
    assert.equal(turn1.json.data.thread.session_id, sessionId);
    assert.equal(turn1.json.data.thread.customer_name, 'Ibu Dewi');
    assert.equal(turn1.json.data.thread.messages.length, 2);
    assert.equal(turn1.json.data.thread.messages[0].sender, 'customer');
    assert.equal(turn1.json.data.thread.messages[1].sender, 'bot');
    assert.equal(stub.calls.length, 1);

    // 2. Perangkat Kasir membuka /ai-intent dan melihat pesan pelanggan
    const inboxRes = await request('GET', '/chat-inbox', { headers: staffHeaders });
    assert.equal(inboxRes.status, 200);
    assert.equal(inboxRes.json.data.length, 1);
    assert.equal(inboxRes.json.data[0].session_id, sessionId);
    assert.equal(inboxRes.json.data[0].unread_by_admin, 1);

    // 3. Kasir membalas langsung -> Asisten AI otomatis dimatikan + unread_by_customer naik
    const replyRes = await request('POST', `/chat-inbox/${sessionId}/reply`, {
      headers: staffHeaders,
      body: { text: 'Halo Ibu Dewi, express Rp10.000/kg selesai 24 jam ya.' },
    });
    assert.equal(replyRes.status, 201);
    assert.equal(replyRes.json.data.ai_enabled, false);
    assert.equal(replyRes.json.data.status, 'DIBALAS_ADMIN');
    assert.equal(replyRes.json.data.unread_by_admin, 0);
    assert.equal(replyRes.json.data.unread_by_customer, 1);
    const adminMsg = replyRes.json.data.messages[2];
    assert.equal(adminMsg.sender, 'admin');
    assert.equal(adminMsg.sender_name, TEST_USERS.STAFF.name);
    assert.equal(adminMsg.sender_role, 'STAFF');

    // 4. Widget pelanggan polling GET /chat/sessions/:sessionId -> melihat balasan admin + status AI mati
    const customerPoll = await request('GET', `/chat/sessions/${sessionId}`);
    assert.equal(customerPoll.status, 200);
    assert.equal(customerPoll.json.data.ai_enabled, false);
    assert.equal(customerPoll.json.data.unread_by_customer, 1);
    assert.equal(customerPoll.json.data.messages.length, 3);
    assert.equal(customerPoll.json.data.messages[2].text, 'Halo Ibu Dewi, express Rp10.000/kg selesai 24 jam ya.');

    // Pelanggan menandai pesan sudah dibaca & mengubah nama
    assert.equal((await request('PATCH', `/chat/sessions/${sessionId}/read`, { body: {} })).status, 200);
    const renameRes = await request('PATCH', `/chat/sessions/${sessionId}/name`, {
      body: { customer_name: 'Ibu Dewi Anggraini' },
    });
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.json.data.customer_name, 'Ibu Dewi Anggraini');
    assert.equal(renameRes.json.data.unread_by_customer, 0);

    // 5. Pelanggan mengirim pesan lanjutan saat AI paused -> FastAPI TIDAK dipanggil lagi
    const turn2 = await request('POST', '/chat', {
      body: {
        session_id: sessionId,
        customer_name: 'Ibu Dewi Anggraini',
        messages: [{ role: 'user', content: 'Baik kak tolong jemput di rumah jam 3.' }],
      },
    });
    assert.equal(turn2.status, 200);
    assert.equal(turn2.json.data.ai_paused, true);
    assert.equal(stub.calls.length, 1);
    assert.equal(turn2.json.data.thread.messages.length, 4);
    assert.equal(turn2.json.data.thread.unread_by_admin, 1);

    // 6. Kasir menandai owner_notified & status MASUK_ANTREAN via PATCH
    const patchThread = await request('PATCH', `/chat-inbox/${sessionId}`, {
      headers: staffHeaders,
      body: { owner_notified: true, status: 'MASUK_ANTREAN', mark_read: true },
    });
    assert.equal(patchThread.status, 200);
    assert.equal(patchThread.json.data.owner_notified, true);
    assert.equal(patchThread.json.data.status, 'MASUK_ANTREAN');
    assert.equal(patchThread.json.data.unread_by_admin, 0);
  });
});
