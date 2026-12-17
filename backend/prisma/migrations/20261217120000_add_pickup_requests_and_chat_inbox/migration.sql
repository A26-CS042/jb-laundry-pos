-- CreateEnum
CREATE TYPE "PickupLocationType" AS ENUM ('POS_WISMA_SANI', 'OUTLET', 'RUMAH');

-- CreateEnum
CREATE TYPE "PickupBagType" AS ENUM ('TOTEBAG_JB', 'KANTONG_PLASTIK', 'TAS_KAIN_SENDIRI', 'LAINNYA');

-- CreateEnum
CREATE TYPE "PickupRequestStatus" AS ENUM ('MENUNGGU_JEMPUT', 'MENUNGGU_TIMBANG');

-- CreateEnum
CREATE TYPE "PickupRequestSource" AS ENUM ('PUBLIC_FORM', 'WEB_CHAT');

-- CreateEnum
CREATE TYPE "ChatSenderType" AS ENUM ('customer', 'bot', 'admin');

-- CreateTable
CREATE TABLE "pickup_requests" (
    "id" TEXT NOT NULL,
    "order_code" VARCHAR(30) NOT NULL,
    "customer_name" VARCHAR(100) NOT NULL,
    "customer_phone" VARCHAR(25) NOT NULL DEFAULT '',
    "location_type" "PickupLocationType" NOT NULL DEFAULT 'POS_WISMA_SANI',
    "pickup_location" TEXT NOT NULL,
    "bag_type" "PickupBagType" NOT NULL DEFAULT 'TOTEBAG_JB',
    "bag_label" VARCHAR(100) NOT NULL,
    "checklist" JSONB NOT NULL DEFAULT '[]',
    "total_pieces" INTEGER NOT NULL DEFAULT 0,
    "detected_satuan" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT NOT NULL DEFAULT '',
    "ai_tags" JSONB NOT NULL DEFAULT '[]',
    "status" "PickupRequestStatus" NOT NULL DEFAULT 'MENUNGGU_JEMPUT',
    "source" "PickupRequestSource" NOT NULL DEFAULT 'PUBLIC_FORM',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pickup_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_threads" (
    "id" TEXT NOT NULL,
    "session_id" VARCHAR(120) NOT NULL,
    "customer_name" VARCHAR(100) NOT NULL DEFAULT 'Pelanggan Web',
    "customer_phone" VARCHAR(25) NOT NULL DEFAULT '',
    "last_message_text" TEXT NOT NULL DEFAULT '',
    "intent" VARCHAR(50) NOT NULL DEFAULT 'TANYA_STATUS',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "is_fallback" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(30) NOT NULL DEFAULT 'MENUNGGU_ADMIN',
    "route_label" VARCHAR(200) NOT NULL DEFAULT 'Web Chat Pelanggan -> Kotak Masuk Admin',
    "suggested_reply" TEXT NOT NULL DEFAULT '',
    "ai_enabled" BOOLEAN NOT NULL DEFAULT true,
    "unread_by_admin" INTEGER NOT NULL DEFAULT 0,
    "unread_by_customer" INTEGER NOT NULL DEFAULT 0,
    "owner_notified" BOOLEAN NOT NULL DEFAULT false,
    "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_threads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "thread_id" TEXT NOT NULL,
    "sender" "ChatSenderType" NOT NULL,
    "sender_name" VARCHAR(100),
    "sender_role" "UserRole",
    "text" TEXT NOT NULL,
    "state" VARCHAR(20) NOT NULL DEFAULT 'text',
    "rich_block" JSONB,
    "source_meta" VARCHAR(50),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pickup_requests_order_code_key" ON "pickup_requests"("order_code");

-- CreateIndex
CREATE INDEX "pickup_requests_status_created_at_idx" ON "pickup_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "pickup_requests_created_at_idx" ON "pickup_requests"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "chat_threads_session_id_key" ON "chat_threads"("session_id");

-- CreateIndex
CREATE INDEX "chat_threads_last_message_at_idx" ON "chat_threads"("last_message_at");

-- CreateIndex
CREATE INDEX "chat_messages_thread_id_created_at_idx" ON "chat_messages"("thread_id", "created_at");

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "chat_threads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
