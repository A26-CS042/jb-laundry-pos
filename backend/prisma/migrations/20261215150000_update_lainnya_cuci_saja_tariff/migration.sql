-- Menyelaraskan tarif default ADDITIONAL_SERVICE:LAINNYA menjadi Cuci Kering / Cuci Saja (Rp5.000/kg, 48 jam)
-- sesuai standar Data Science & AI RAG tanpa mengubah enum 3-dimensi.
UPDATE "services"
SET
  "name" = 'Cuci Kering / Cuci Saja (Tanpa Setrika)',
  "pricing_unit" = 'PER_KG',
  "price" = 5000,
  "default_duration_hours" = 48,
  "updated_at" = CURRENT_TIMESTAMP
WHERE "dimension" = 'ADDITIONAL_SERVICE'
  AND "code" = 'LAINNYA'
  AND "pricing_unit" = 'PER_ORDER'
  AND "price" = 0;
