-- CreateEnum
CREATE TYPE "CfoMode" AS ENUM ('RELEASE', 'APPROVAL');

-- AlterEnum
ALTER TYPE "RequestStatus" ADD VALUE 'CFO_DECISION';

-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "cfoMode" "CfoMode",
ADD COLUMN     "cfoTriggerReasons" JSONB;
