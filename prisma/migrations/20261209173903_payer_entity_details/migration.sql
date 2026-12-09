-- AlterTable
ALTER TABLE "payer_entities" ADD COLUMN     "address" TEXT,
ADD COLUMN     "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "bankAccounts" TEXT,
ADD COLUMN     "code1c" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "legalName" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "signatory" TEXT,
ADD COLUMN     "taxId" TEXT,
ADD COLUMN     "vatStatus" TEXT;

-- Countries of the entities seeded in 20261209142927_payer_entities, where the name makes them certain.
UPDATE "payer_entities" SET "country" = 'Canada' WHERE "name" = 'Provectus Canada, Inc.' AND "country" IS NULL;
UPDATE "payer_entities" SET "country" = 'United States' WHERE "name" = 'Provectus IT, inc.' AND "country" IS NULL;
UPDATE "payer_entities" SET "country" = 'Costa Rica' WHERE "name" = 'Provectus IT Costa Rica S.R.L.' AND "country" IS NULL;
UPDATE "payer_entities" SET "country" = 'Ukraine'
  WHERE "name" IN ('ДАТА РУМ ТОВ', 'КОВОРК4 ТОВ', 'КОВОРК45 ТОВ', 'Провектус IT ТОВ', 'ФОП Лісневська') AND "country" IS NULL;
