-- AlterEnum
ALTER TYPE "MandateStatus" ADD VALUE 'PENDING_CFO';

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'DEPUTY_CFO';

-- AlterTable
ALTER TABLE "mandates" ALTER COLUMN "cfoApprovedBy" DROP NOT NULL,
ALTER COLUMN "cfoApprovedAt" DROP NOT NULL;

-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "ownerUnmapped" BOOLEAN NOT NULL DEFAULT false;
