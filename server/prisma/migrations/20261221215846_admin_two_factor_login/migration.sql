-- CreateEnum
CREATE TYPE "SessionKind" AS ENUM ('STUDENT', 'ADMIN');

-- AlterEnum
ALTER TYPE "EmailTokenPurpose" ADD VALUE 'ADMIN_SETUP';

-- AlterTable
ALTER TABLE "AdminTwoFactor" ADD COLUMN     "lastUsedStep" INTEGER,
ADD COLUMN     "pendingSecretEncrypted" TEXT,
ADD COLUMN     "pendingStartedAt" TIMESTAMP(3),
ALTER COLUMN "secretEncrypted" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "kind" "SessionKind" NOT NULL DEFAULT 'STUDENT';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "passwordChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AdminSignInChallenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "deviceId" TEXT NOT NULL,
    "deviceLabel" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminSignInChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminKnownDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceIdHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminKnownDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminSignInChallenge_tokenHash_key" ON "AdminSignInChallenge"("tokenHash");

-- CreateIndex
CREATE INDEX "AdminSignInChallenge_userId_expiresAt_idx" ON "AdminSignInChallenge"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "AdminSignInChallenge_expiresAt_idx" ON "AdminSignInChallenge"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AdminKnownDevice_userId_deviceIdHash_key" ON "AdminKnownDevice"("userId", "deviceIdHash");

-- CreateIndex
CREATE INDEX "Session_userId_kind_revokedAt_idx" ON "Session"("userId", "kind", "revokedAt");

-- AddForeignKey
ALTER TABLE "AdminSignInChallenge" ADD CONSTRAINT "AdminSignInChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminKnownDevice" ADD CONSTRAINT "AdminKnownDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

