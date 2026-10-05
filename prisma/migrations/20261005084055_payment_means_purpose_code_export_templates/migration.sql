-- AlterTable
ALTER TABLE "payment_instructions" ADD COLUMN     "paymentMeansLabel" TEXT,
ADD COLUMN     "paymentMeansRail" TEXT,
ADD COLUMN     "purposeCode" TEXT;

-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "purposeCode" TEXT;

-- CreateTable
CREATE TABLE "bank_export_templates" (
    "id" TEXT NOT NULL,
    "bank" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "columnSpec" JSONB NOT NULL,
    "delimiter" TEXT,
    "dateFormat" TEXT,
    "decimalSeparator" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_export_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bank_export_templates_bank_country_format_key" ON "bank_export_templates"("bank", "country", "format");
