-- CreateEnum
CREATE TYPE "DeputyMode" AS ENUM ('STANDING', 'ABSENCE');

-- CreateTable
CREATE TABLE "owner_delegations" (
    "id" TEXT NOT NULL,
    "fromOwnerName" TEXT NOT NULL,
    "toName" TEXT NOT NULL,
    "costCentreId" TEXT,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "owner_delegations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cfo_deputy_activations" (
    "id" TEXT NOT NULL,
    "mode" "DeputyMode" NOT NULL,
    "startsOn" DATE,
    "endsOn" DATE,
    "activatedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cfo_deputy_activations_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "owner_delegations" ADD CONSTRAINT "owner_delegations_costCentreId_fkey" FOREIGN KEY ("costCentreId") REFERENCES "cost_centres"("id") ON DELETE SET NULL ON UPDATE CASCADE;
