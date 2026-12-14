-- AlterTable: tambah kolom tracking_code sementara nullable agar order lama bisa di-backfill terlebih dahulu.
ALTER TABLE "orders" ADD COLUMN "tracking_code" VARCHAR(16);

-- Backfill sekali jalan: hasilkan kode lacak 8 karakter unik (JBL + 5 karakter dari alfabet 32 karakter bebas ambigu)
-- untuk seluruh order lama tanpa memerlukan ekstensi PostgreSQL tambahan.
DO $$
DECLARE
    alphabet CONSTANT TEXT := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    rec RECORD;
    candidate TEXT;
    i INT;
BEGIN
    FOR rec IN SELECT "id" FROM "orders" WHERE "tracking_code" IS NULL LOOP
        LOOP
            candidate := 'JBL';
            FOR i IN 1..5 LOOP
                candidate := candidate || substr(alphabet, floor(random() * length(alphabet))::INT + 1, 1);
            END LOOP;
            EXIT WHEN NOT EXISTS (SELECT 1 FROM "orders" WHERE "tracking_code" = candidate);
        END LOOP;

        UPDATE "orders"
        SET "tracking_code" = candidate
        WHERE "id" = rec."id";
    END LOOP;
END $$;

-- Kunci kolom tracking_code agar wajib terisi dan unik di level database.
ALTER TABLE "orders" ALTER COLUMN "tracking_code" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "orders_tracking_code_key" ON "orders"("tracking_code");
