-- DropForeignKey
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_daily_recap_id_fkey";

-- AlterTable
ALTER TABLE "transactions" DROP COLUMN "daily_recap_id",
ADD COLUMN     "idempotency_key" VARCHAR(100);

-- DropTable
DROP TABLE "daily_cash_recap";

-- CreateIndex
CREATE INDEX "ai_parsing_logs_order_id_idx" ON "ai_parsing_logs"("order_id");

-- CreateIndex
CREATE INDEX "ai_parsing_logs_created_at_idx" ON "ai_parsing_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "transactions_idempotency_key_key" ON "transactions"("idempotency_key");
