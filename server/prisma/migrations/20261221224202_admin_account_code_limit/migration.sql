-- AlterTable
ALTER TABLE "AdminTwoFactor" ADD COLUMN     "codeFailureCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "codeFailureFirstAt" TIMESTAMP(3),
ADD COLUMN     "codeLockedUntil" TIMESTAMP(3);

