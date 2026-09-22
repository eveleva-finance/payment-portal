-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('EXTRACTING', 'AWAITING_CONFIRMATION', 'FC_REVIEW', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "payment_requests" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'EXTRACTING',
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileBytes" INTEGER NOT NULL,
    "fileSha256" TEXT NOT NULL,
    "vendorName" TEXT,
    "vendorTaxId" TEXT,
    "vendorIban" TEXT,
    "vendorAccountNumber" TEXT,
    "vendorSwift" TEXT,
    "vendorBankCode" TEXT,
    "vendorBankName" TEXT,
    "vendorBankAddress" TEXT,
    "invoiceNumber" TEXT,
    "invoiceDate" DATE,
    "dueDate" DATE,
    "amount" DECIMAL(18,2),
    "currency" TEXT,
    "description" TEXT,
    "extractionRaw" JSONB,
    "extractionConfidence" JSONB,
    "requesterName" TEXT NOT NULL DEFAULT 'Demo Requester',
    "fcName" TEXT NOT NULL DEFAULT 'Demo Financial Controller',
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "request_events" (
    "id" BIGSERIAL NOT NULL,
    "requestId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "eventType" TEXT NOT NULL,
    "fromStatus" "RequestStatus",
    "toStatus" "RequestStatus",
    "actor" TEXT NOT NULL,
    "comment" TEXT,
    "changedFields" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "request_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_requests_number_key" ON "payment_requests"("number");

-- CreateIndex
CREATE INDEX "request_events_requestId_seq_idx" ON "request_events"("requestId", "seq");

-- AddForeignKey
ALTER TABLE "request_events" ADD CONSTRAINT "request_events_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "payment_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
