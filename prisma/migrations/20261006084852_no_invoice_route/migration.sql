-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "noInvoice" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "noInvoiceNote" TEXT,
ADD COLUMN     "noInvoiceReasonCode" TEXT,
ALTER COLUMN "fileKey" DROP NOT NULL,
ALTER COLUMN "fileName" DROP NOT NULL,
ALTER COLUMN "fileBytes" DROP NOT NULL,
ALTER COLUMN "fileSha256" DROP NOT NULL;
