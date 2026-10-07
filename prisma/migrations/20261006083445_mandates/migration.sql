-- CreateEnum
CREATE TYPE "MandateState" AS ENUM ('NONE', 'MATCHED', 'DEVIATED');

-- CreateEnum
CREATE TYPE "MandatePeriodicity" AS ENUM ('MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL');

-- CreateEnum
CREATE TYPE "MandateStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "MandateDrawOutcome" AS ENUM ('WITHIN_TOLERANCE', 'DEVIATED');

-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "mandateId" TEXT,
ADD COLUMN     "mandateState" "MandateState",
ADD COLUMN     "mandateVariancePct" DECIMAL(6,2);

-- CreateTable
CREATE TABLE "mandates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "beneficiaryId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "tolerancePct" DECIMAL(5,2) NOT NULL,
    "periodicity" "MandatePeriodicity" NOT NULL,
    "maxDrawsPerPeriod" INTEGER NOT NULL DEFAULT 1,
    "costCentreId" TEXT NOT NULL,
    "validFrom" DATE NOT NULL,
    "validTo" DATE NOT NULL,
    "ownerApprovedBy" TEXT NOT NULL,
    "ownerApprovedAt" TIMESTAMP(3) NOT NULL,
    "cfoApprovedBy" TEXT NOT NULL,
    "cfoApprovedAt" TIMESTAMP(3) NOT NULL,
    "approvalEvidence" TEXT NOT NULL,
    "status" "MandateStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mandates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mandate_draws" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "drawSeq" INTEGER NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "variancePct" DECIMAL(6,2) NOT NULL,
    "outcome" "MandateDrawOutcome" NOT NULL,
    "claimedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mandate_draws_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mandate_draws_requestId_key" ON "mandate_draws"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "mandate_draws_mandateId_periodKey_drawSeq_key" ON "mandate_draws"("mandateId", "periodKey", "drawSeq");

-- AddForeignKey
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "mandates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_beneficiaryId_fkey" FOREIGN KEY ("beneficiaryId") REFERENCES "beneficiaries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandates" ADD CONSTRAINT "mandates_costCentreId_fkey" FOREIGN KEY ("costCentreId") REFERENCES "cost_centres"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandate_draws" ADD CONSTRAINT "mandate_draws_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "mandates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mandate_draws" ADD CONSTRAINT "mandate_draws_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "payment_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- §3: "mandate_draws ... with a check that draw_seq <= max_draws_per_period."
-- A plain CHECK constraint can't see another table's column, so this is a
-- trigger instead — the same pattern as the append-only triggers elsewhere
-- in this schema.
CREATE OR REPLACE FUNCTION enforce_mandate_draw_limit()
RETURNS trigger AS $$
DECLARE
  max_draws INTEGER;
BEGIN
  SELECT "maxDrawsPerPeriod" INTO max_draws FROM mandates WHERE id = NEW."mandateId";
  IF NEW."drawSeq" > max_draws THEN
    RAISE EXCEPTION 'mandate_draws: drawSeq % exceeds maxDrawsPerPeriod % for mandate %', NEW."drawSeq", max_draws, NEW."mandateId";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER mandate_draws_check_limit
  BEFORE INSERT ON mandate_draws
  FOR EACH ROW EXECUTE FUNCTION enforce_mandate_draw_limit();
