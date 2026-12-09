-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "payerEntityId" TEXT;

-- CreateTable
CREATE TABLE "payer_entities" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payer_entities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payer_entities_name_key" ON "payer_entities"("name");

-- AddForeignKey
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_payerEntityId_fkey" FOREIGN KEY ("payerEntityId") REFERENCES "payer_entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Provectus's payer entities (short names; the rest of each entity's details come later).
INSERT INTO "payer_entities" ("id", "name") VALUES
  (gen_random_uuid()::text, 'Provectus Canada, Inc.'),
  (gen_random_uuid()::text, 'Provectus IT, inc.'),
  (gen_random_uuid()::text, 'ДАТА РУМ ТОВ'),
  (gen_random_uuid()::text, 'КОВОРК4 ТОВ'),
  (gen_random_uuid()::text, 'КОВОРК45 ТОВ'),
  (gen_random_uuid()::text, 'Провектус IT ТОВ'),
  (gen_random_uuid()::text, 'ФОП Лісневська'),
  (gen_random_uuid()::text, 'Provectus IT Costa Rica S.R.L.');
