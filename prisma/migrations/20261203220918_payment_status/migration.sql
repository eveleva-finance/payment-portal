-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('TO_BE_PAID', 'PAID');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'PAYMENT_OFFICER';

-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "paidBy" TEXT,
ADD COLUMN     "paidOn" DATE,
ADD COLUMN     "paymentStatus" "PaymentStatus";

-- Requests approved before this step existed are waiting to be paid too.
UPDATE "payment_requests" SET "paymentStatus" = 'TO_BE_PAID' WHERE "status" = 'APPROVED';
