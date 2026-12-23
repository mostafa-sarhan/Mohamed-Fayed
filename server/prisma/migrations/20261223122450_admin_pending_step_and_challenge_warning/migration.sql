-- AlterTable
ALTER TABLE "AdminTwoFactor" ADD COLUMN     "challengeWarningAt" TIMESTAMP(3),
ADD COLUMN     "pendingLastUsedStep" INTEGER;
