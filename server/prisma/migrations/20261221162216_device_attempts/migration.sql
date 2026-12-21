-- CreateEnum
CREATE TYPE "DeviceAttemptOutcome" AS ENUM ('REFUSED', 'RESOLVED', 'COOLDOWN');

-- CreateTable
CREATE TABLE "DeviceAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "deviceLabel" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "outcome" "DeviceAttemptOutcome" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeviceAttempt_userId_createdAt_idx" ON "DeviceAttempt"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "DeviceAttempt_createdAt_idx" ON "DeviceAttempt"("createdAt");

-- AddForeignKey
ALTER TABLE "DeviceAttempt" ADD CONSTRAINT "DeviceAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

