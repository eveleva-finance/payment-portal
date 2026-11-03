-- CreateEnum
CREATE TYPE "TokenPurpose" AS ENUM ('INVITE', 'RESET');

-- AlterTable
ALTER TABLE "login_tokens" ADD COLUMN     "purpose" "TokenPurpose" NOT NULL DEFAULT 'RESET';
