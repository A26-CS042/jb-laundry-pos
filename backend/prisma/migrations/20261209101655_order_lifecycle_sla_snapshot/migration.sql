-- CreateEnum
CREATE TYPE "EstimateSource" AS ENUM ('SLA', 'MODEL');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "estimate_source" "EstimateSource",
ADD COLUMN     "status_reason" VARCHAR(255);

-- Backfill sekali jalan: samakan customer_phone lama ke format lokal kanonik 08xx.
-- Aturannya identik dengan normalizePhoneLocal() di src/utils/phone.ts:
-- prefiks +62 / 62 / 0062 diganti 0 dan nol ganda di depan nomor nasional dibuang.
UPDATE "orders" AS o
SET "customer_phone" = n."normalized"
FROM (
    SELECT "id",
           '0' || regexp_replace(
               CASE
                   WHEN "digits" LIKE '0062%' THEN substr("digits", 5)
                   WHEN "digits" LIKE '62%' THEN substr("digits", 3)
                   ELSE "digits"
               END,
               '^0+', ''
           ) AS "normalized"
    FROM (
        SELECT "id", regexp_replace("customer_phone", '[^0-9]', '', 'g') AS "digits"
        FROM "orders"
    ) AS raw
    WHERE "digits" <> ''
) AS n
WHERE o."id" = n."id"
  AND o."customer_phone" IS DISTINCT FROM n."normalized";

-- CreateIndex
CREATE INDEX "orders_order_status_created_at_idx" ON "orders"("order_status", "created_at");

-- CreateIndex
CREATE INDEX "orders_payment_status_created_at_idx" ON "orders"("payment_status", "created_at");

-- CreateIndex
CREATE INDEX "orders_customer_phone_idx" ON "orders"("customer_phone");
