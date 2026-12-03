-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "payOn" DATE,
ADD COLUMN     "payScheduledBy" TEXT,
ADD COLUMN     "payUrgent" BOOLEAN NOT NULL DEFAULT false;
