import { ChatMessage, ChatSenderType, ChatThread, Prisma, UserRole } from '@prisma/client';
import prisma from '../config/prisma';
import AppError from '../utils/appError';

export type NormalizedInboxIntent =
  | 'PEMESANAN'
  | 'TANYA_STATUS'
  | 'TANYA_TARIF'
  | 'KELUHAN'
  | 'OUT_OF_DOMAIN';

export interface SerializedChatMessage {
  id: string;
  thread_id: string;
  sender: ChatSenderType;
  sender_name: string | null;
  sender_role: UserRole | null;
  text: string;
  state: string;
  rich_block: unknown;
  source_meta: string | null;
  created_at: string;
}

export interface SerializedChatThread {
  id: string;
  session_id: string;
  customer_name: string;
  customer_phone: string;
  last_message_text: string;
  intent: NormalizedInboxIntent;
  confidence: number;
  is_fallback: boolean;
  status: string;
  route_label: string;
  suggested_reply: string;
  ai_enabled: boolean;
  unread_by_admin: number;
  unread_by_customer: number;
  owner_notified: boolean;
  last_message_at: string;
  created_at: string;
  updated_at: string;
  messages: SerializedChatMessage[];
}

export const normalizeThreadIntent = (rawIntent?: string | null): NormalizedInboxIntent => {
  const upper = (rawIntent ?? '').trim().toUpperCase();
  if (upper === 'PEMESANAN') return 'PEMESANAN';
  if (upper === 'TANYA_STATUS' || upper === 'LACAK_STATUS') return 'TANYA_STATUS';
  if (upper === 'KELUHAN') return 'KELUHAN';
  if (upper === 'OUT_OF_DOMAIN') return 'OUT_OF_DOMAIN';
  return 'TANYA_TARIF';
};

const normalizeConfidencePercent = (raw?: number | null, isFallback = false): number => {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return isFallback ? 65 : 95;
  }
  return Math.round(raw <= 1 ? raw * 100 : raw);
};

const buildSuggestedReply = (intent: NormalizedInboxIntent, customerName: string): string => {
  const greetingName = customerName && customerName !== 'Pelanggan Web' ? `Kak ${customerName}` : 'Kak';
  switch (intent) {
    case 'PEMESANAN':
      return `Baik ${greetingName}, permintaan pick-up sudah kami catat. Kurir JB Laundry akan segera menjemput cucian Anda.`;
    case 'KELUHAN':
      return `Mohon maaf atas ketidaknyamanannya, ${greetingName}. Keluhan Anda sedang kami teruskan ke pemilik outlet untuk segera ditindaklanjuti.`;
    case 'TANYA_TARIF':
      return `Halo ${greetingName}, untuk cuci komplit Reguler Rp7.000/kg, Express Rp10.000/kg, Kilat Rp12.000/kg, dan cuci saja Reguler Rp6.000/kg. Ada yang ingin ditanyakan lagi?`;
    case 'OUT_OF_DOMAIN':
      return `Halo ${greetingName}, kami siap membantu seputar layanan JB Laundry seperti tarif, penjemputan, atau pelacakan status cucian.`;
    case 'TANYA_STATUS':
    default:
      return `Halo ${greetingName}, silakan kirimkan kode lacak 8 karakter Anda (contoh: JBL7K9M2) agar admin bisa langsung membantu pengecekan.`;
  }
};

const resolveRouteLabel = (intent: NormalizedInboxIntent): string => {
  if (intent === 'KELUHAN') return 'Web Chat Pelanggan -> Eskalasi Owner';
  if (intent === 'PEMESANAN') return 'Web Chat Pelanggan -> Siap Antrean Pick-Up';
  return 'Web Chat Pelanggan -> Kotak Masuk Admin';
};

const resolveThreadStatusForTurn = (
  currentStatus: string | null,
  intent: NormalizedInboxIntent
): string => {
  if (currentStatus === 'MASUK_ANTREAN') return 'MASUK_ANTREAN';
  if (intent === 'KELUHAN') return 'ESKALASI_OWNER';
  if (intent === 'OUT_OF_DOMAIN') return 'DITOLAK_SOPAN';
  return 'MENUNGGU_ADMIN';
};

export const serializeChatMessage = (msg: ChatMessage): SerializedChatMessage => ({
  id: msg.id,
  thread_id: msg.thread_id,
  sender: msg.sender,
  sender_name: msg.sender_name,
  sender_role: msg.sender_role,
  text: msg.text,
  state: msg.state,
  rich_block: msg.rich_block ?? null,
  source_meta: msg.source_meta,
  created_at: msg.created_at.toISOString(),
});

export const serializeChatThread = (
  thread: ChatThread & { messages: ChatMessage[] }
): SerializedChatThread => ({
  id: thread.id,
  session_id: thread.session_id,
  customer_name: thread.customer_name,
  customer_phone: thread.customer_phone,
  last_message_text: thread.last_message_text,
  intent: normalizeThreadIntent(thread.intent),
  confidence: thread.confidence,
  is_fallback: thread.is_fallback,
  status: thread.status,
  route_label: thread.route_label,
  suggested_reply: thread.suggested_reply,
  ai_enabled: thread.ai_enabled,
  unread_by_admin: thread.unread_by_admin,
  unread_by_customer: thread.unread_by_customer,
  owner_notified: thread.owner_notified,
  last_message_at: thread.last_message_at.toISOString(),
  created_at: thread.created_at.toISOString(),
  updated_at: thread.updated_at.toISOString(),
  messages: thread.messages.map(serializeChatMessage),
});

const THREAD_INCLUDE = {
  messages: {
    orderBy: [{ created_at: 'asc' as const }, { id: 'asc' as const }],
  },
};

export const getThreadBySessionId = async (
  sessionId: string
): Promise<SerializedChatThread | null> => {
  const row = await prisma.chatThread.findUnique({
    where: { session_id: sessionId },
    include: THREAD_INCLUDE,
  });
  return row ? serializeChatThread(row) : null;
};

const findThreadBySessionOrId = async (sessionOrId: string) => {
  return prisma.chatThread.findFirst({
    where: {
      OR: [{ session_id: sessionOrId }, { id: sessionOrId }],
    },
    select: {
      id: true,
      session_id: true,
      status: true,
      ai_enabled: true,
    },
  });
};

export interface RecordCustomerTurnInput {
  sessionId: string;
  customerName?: string | null;
  customerText: string;
  rawIntent?: string | null;
  confidence?: number | null;
  isFallback?: boolean;
  botMessage?: {
    text: string;
    state?: string;
    richBlock?: unknown;
    sourceMeta?: string | null;
  } | null;
  routeLabel?: string;
}

export const recordWebsiteChatTurn = async (
  input: RecordCustomerTurnInput
): Promise<SerializedChatThread> => {
  const cleanedName = input.customerName?.trim() || 'Pelanggan Web';
  const now = new Date();
  const botTime = new Date(now.getTime() + 1);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.chatThread.findUnique({
      where: { session_id: input.sessionId },
    });

    const effectiveName =
      cleanedName !== 'Pelanggan Web'
        ? cleanedName
        : existing?.customer_name || 'Pelanggan Web';

    const intent = input.rawIntent
      ? normalizeThreadIntent(input.rawIntent)
      : existing
      ? normalizeThreadIntent(existing.intent)
      : 'TANYA_STATUS';

    const isFallback = Boolean(input.isFallback);
    const confidence =
      input.rawIntent || typeof input.confidence === 'number'
        ? normalizeConfidencePercent(input.confidence, isFallback)
        : existing?.confidence ?? 100;

    const nextStatus = existing?.ai_enabled === false
      ? 'MENUNGGU_ADMIN'
      : resolveThreadStatusForTurn(existing?.status ?? null, intent);

    const routeLabel =
      input.routeLabel ??
      (existing?.ai_enabled === false
        ? 'Web Chat Pelanggan -> Ditangani Admin Langsung'
        : resolveRouteLabel(intent));

    const suggestedReply = buildSuggestedReply(intent, effectiveName);

    const thread = existing
      ? await tx.chatThread.update({
          where: { id: existing.id },
          data: {
            customer_name: effectiveName,
            last_message_text: input.customerText,
            intent,
            confidence,
            is_fallback: isFallback,
            status: nextStatus,
            route_label: routeLabel,
            suggested_reply: suggestedReply,
            unread_by_admin: { increment: 1 },
            last_message_at: input.botMessage ? botTime : now,
          },
        })
      : await tx.chatThread.create({
          data: {
            session_id: input.sessionId,
            customer_name: effectiveName,
            last_message_text: input.customerText,
            intent,
            confidence,
            is_fallback: isFallback,
            status: nextStatus,
            route_label: routeLabel,
            suggested_reply: suggestedReply,
            ai_enabled: true,
            unread_by_admin: 1,
            unread_by_customer: 0,
            last_message_at: input.botMessage ? botTime : now,
          },
        });

    await tx.chatMessage.create({
      data: {
        thread_id: thread.id,
        sender: 'customer',
        sender_name: effectiveName,
        text: input.customerText,
        state: 'sent',
        created_at: now,
      },
    });

    if (input.botMessage && input.botMessage.text.trim()) {
      await tx.chatMessage.create({
        data: {
          thread_id: thread.id,
          sender: 'bot',
          sender_name: 'Asisten JB Laundry',
          text: input.botMessage.text,
          state: input.botMessage.state || 'text',
          rich_block:
            input.botMessage.richBlock !== undefined && input.botMessage.richBlock !== null
              ? (input.botMessage.richBlock as Prisma.InputJsonValue)
              : undefined,
          source_meta: input.botMessage.sourceMeta ?? null,
          created_at: botTime,
        },
      });
    }

    const hydrated = await tx.chatThread.findUniqueOrThrow({
      where: { id: thread.id },
      include: THREAD_INCLUDE,
    });
    return serializeChatThread(hydrated);
  });
};

export const listChatInbox = async (): Promise<SerializedChatThread[]> => {
  const rows = await prisma.chatThread.findMany({
    orderBy: [{ last_message_at: 'desc' }, { updated_at: 'desc' }],
    take: 100,
    include: THREAD_INCLUDE,
  });
  return rows.map(serializeChatThread);
};

export const sendAdminReply = async (
  sessionOrId: string,
  adminUserId: string,
  replyText: string
): Promise<SerializedChatThread> => {
  const existing = await findThreadBySessionOrId(sessionOrId);
  if (!existing) {
    throw new AppError(404, 'Percakapan pelanggan tidak ditemukan.');
  }

  const adminUser = await prisma.user.findUnique({
    where: { id: adminUserId },
    select: { name: true, role: true },
  });
  if (!adminUser) {
    throw new AppError(401, 'Akun staf tidak ditemukan.');
  }

  const now = new Date();
  const nextStatus = existing.status === 'MASUK_ANTREAN' ? 'MASUK_ANTREAN' : 'DIBALAS_ADMIN';

  return prisma.$transaction(async (tx) => {
    await tx.chatMessage.create({
      data: {
        thread_id: existing.id,
        sender: 'admin',
        sender_name: adminUser.name,
        sender_role: adminUser.role,
        text: replyText.trim(),
        state: 'text',
        created_at: now,
      },
    });

    const updated = await tx.chatThread.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ai_enabled: false,
        unread_by_admin: 0,
        unread_by_customer: { increment: 1 },
        last_message_at: now,
      },
      include: THREAD_INCLUDE,
    });

    return serializeChatThread(updated);
  });
};

export interface UpdateChatThreadInput {
  ai_enabled?: boolean;
  status?: string;
  owner_notified?: boolean;
  mark_read?: boolean;
}

export const updateChatThread = async (
  sessionOrId: string,
  patch: UpdateChatThreadInput
): Promise<SerializedChatThread> => {
  const existing = await findThreadBySessionOrId(sessionOrId);
  if (!existing) {
    throw new AppError(404, 'Percakapan pelanggan tidak ditemukan.');
  }

  const data: Prisma.ChatThreadUpdateInput = {};
  if (typeof patch.ai_enabled === 'boolean') data.ai_enabled = patch.ai_enabled;
  if (typeof patch.status === 'string') data.status = patch.status;
  if (typeof patch.owner_notified === 'boolean') data.owner_notified = patch.owner_notified;
  if (patch.mark_read) data.unread_by_admin = 0;

  const updated = await prisma.chatThread.update({
    where: { id: existing.id },
    data,
    include: THREAD_INCLUDE,
  });

  return serializeChatThread(updated);
};

export const markCustomerSessionRead = async (sessionId: string): Promise<void> => {
  await prisma.chatThread.updateMany({
    where: { session_id: sessionId },
    data: { unread_by_customer: 0 },
  });
};

export const updateCustomerSessionName = async (
  sessionId: string,
  customerName: string
): Promise<SerializedChatThread | null> => {
  const cleaned = customerName.trim();
  const existing = await prisma.chatThread.findUnique({
    where: { session_id: sessionId },
    select: { id: true },
  });
  if (!existing) {
    return null;
  }

  const updated = await prisma.chatThread.update({
    where: { id: existing.id },
    data: { customer_name: cleaned },
    include: THREAD_INCLUDE,
  });
  return serializeChatThread(updated);
};
