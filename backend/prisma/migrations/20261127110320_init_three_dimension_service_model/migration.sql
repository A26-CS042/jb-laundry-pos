-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'STAFF');

-- CreateEnum
CREATE TYPE "ClothingType" AS ENUM ('BIASA', 'SATUAN', 'BIASA_SATUAN');

-- CreateEnum
CREATE TYPE "LaundryType" AS ENUM ('REGULER', 'EXPRESS', 'KILAT', 'KHUSUS');

-- CreateEnum
CREATE TYPE "AdditionalService" AS ENUM ('TIDAK_ADA', 'SETRIKA', 'SETRIKA_EXPRESS', 'SETRIKA_KILAT', 'TREATMENT', 'LAINNYA');

-- CreateEnum
CREATE TYPE "TariffDimension" AS ENUM ('LAUNDRY_TYPE', 'ADDITIONAL_SERVICE');

-- CreateEnum
CREATE TYPE "PricingUnit" AS ENUM ('PER_KG', 'PER_ORDER');

-- CreateEnum
CREATE TYPE "OrderSource" AS ENUM ('WALK_IN', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'READY', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'QRIS', 'BCA_TRANSFER');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'STAFF',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" TEXT NOT NULL,
    "dimension" "TariffDimension" NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "pricing_unit" "PricingUnit" NOT NULL,
    "price" INTEGER NOT NULL,
    "default_duration_hours" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "key" VARCHAR(50) NOT NULL,
    "value" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "order_code" VARCHAR(30) NOT NULL,
    "customer_name" VARCHAR(100) NOT NULL,
    "customer_phone" VARCHAR(25) NOT NULL,
    "pickup_address" TEXT,
    "order_source" "OrderSource" NOT NULL DEFAULT 'WALK_IN',
    "clothing_type" "ClothingType" NOT NULL,
    "laundry_type" "LaundryType" NOT NULL,
    "additional_service" "AdditionalService" NOT NULL DEFAULT 'TIDAK_ADA',
    "weight_kg" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "price_per_kg" INTEGER NOT NULL DEFAULT 0,
    "kiloan_subtotal" INTEGER NOT NULL DEFAULT 0,
    "additional_fee" INTEGER NOT NULL DEFAULT 0,
    "satuan_price" INTEGER NOT NULL DEFAULT 0,
    "total_price" INTEGER NOT NULL,
    "estimated_completion_at" TIMESTAMP(3),
    "raw_whatsapp_text" TEXT,
    "ai_intent_result" VARCHAR(50),
    "ai_extracted_metadata" JSONB,
    "order_status" "OrderStatus" NOT NULL DEFAULT 'RECEIVED',
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "daily_recap_id" TEXT,
    "payment_method" "PaymentMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recorded_by" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_cash_recap" (
    "id" TEXT NOT NULL,
    "recap_date" DATE NOT NULL,
    "total_orders" INTEGER NOT NULL DEFAULT 0,
    "total_cash" INTEGER NOT NULL DEFAULT 0,
    "total_qris" INTEGER NOT NULL DEFAULT 0,
    "total_bca_transfer" INTEGER NOT NULL DEFAULT 0,
    "total_revenue" INTEGER NOT NULL DEFAULT 0,
    "predicted_demand_next_day" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_cash_recap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_parsing_logs" (
    "id" TEXT NOT NULL,
    "raw_chat_text" TEXT NOT NULL,
    "detected_intent" VARCHAR(50) NOT NULL,
    "confidence_score" DOUBLE PRECISION,
    "extracted_entities" JSONB NOT NULL,
    "is_fallback" BOOLEAN NOT NULL DEFAULT false,
    "order_id" TEXT,
    "requested_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_parsing_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "services_dimension_code_key" ON "services"("dimension", "code");

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_code_key" ON "orders"("order_code");

-- CreateIndex
CREATE INDEX "orders_created_at_idx" ON "orders"("created_at");

-- CreateIndex
CREATE INDEX "transactions_order_id_idx" ON "transactions"("order_id");

-- CreateIndex
CREATE INDEX "transactions_paid_at_idx" ON "transactions"("paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "daily_cash_recap_recap_date_key" ON "daily_cash_recap"("recap_date");

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_daily_recap_id_fkey" FOREIGN KEY ("daily_recap_id") REFERENCES "daily_cash_recap"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_parsing_logs" ADD CONSTRAINT "ai_parsing_logs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_parsing_logs" ADD CONSTRAINT "ai_parsing_logs_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
