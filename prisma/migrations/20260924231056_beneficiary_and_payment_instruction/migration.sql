-- CreateEnum
CREATE TYPE "BeneficiaryStatus" AS ENUM ('NEW', 'MATCHED', 'MISMATCH');

-- CreateEnum
CREATE TYPE "ValidationStatus" AS ENUM ('VALID', 'INVALID', 'NOT_CHECKED');

-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "beneficiaryId" TEXT,
ADD COLUMN     "beneficiaryStatus" "BeneficiaryStatus";

-- CreateTable
CREATE TABLE "beneficiaries" (
    "id" TEXT NOT NULL,
    "vendorKey" TEXT NOT NULL,
    "vendorName" TEXT NOT NULL,
    "iban" TEXT,
    "accountNumber" TEXT,
    "swift" TEXT,
    "bankCode" TEXT,
    "bankName" TEXT,
    "bankAddress" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "supersedesId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "beneficiaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_instructions" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "creditorName" TEXT NOT NULL,
    "creditorIban" TEXT,
    "creditorAccount" TEXT,
    "creditorSwift" TEXT,
    "creditorBankCode" TEXT,
    "creditorBankName" TEXT,
    "creditorBankAddress" TEXT,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "rail" TEXT NOT NULL,
    "validationStatus" "ValidationStatus" NOT NULL DEFAULT 'NOT_CHECKED',
    "validationErrors" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_instructions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "beneficiaries_supersedesId_key" ON "beneficiaries"("supersedesId");

-- CreateIndex
CREATE INDEX "beneficiaries_vendorKey_active_idx" ON "beneficiaries"("vendorKey", "active");

-- CreateIndex
CREATE UNIQUE INDEX "payment_instructions_requestId_key" ON "payment_instructions"("requestId");

-- AddForeignKey
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_beneficiaryId_fkey" FOREIGN KEY ("beneficiaryId") REFERENCES "beneficiaries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "beneficiaries" ADD CONSTRAINT "beneficiaries_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "beneficiaries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_instructions" ADD CONSTRAINT "payment_instructions_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "payment_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
