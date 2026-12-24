-- CreateEnum
CREATE TYPE "ReplyTime" AS ENUM ('FEW_HOURS', 'WITHIN_24_HOURS');

-- AlterTable
ALTER TABLE "FaqItem" ADD COLUMN     "answerAr" TEXT,
ADD COLUMN     "questionAr" TEXT;

-- AlterTable
ALTER TABLE "HomeContent" ADD COLUMN     "footerDescriptionAr" TEXT,
ADD COLUMN     "heroCtaLabelAr" TEXT,
ADD COLUMN     "heroKickerAr" TEXT,
ADD COLUMN     "heroSubtitleAr" TEXT,
ADD COLUMN     "heroTitleAr" TEXT,
ADD COLUMN     "mentorBioAr" TEXT,
ADD COLUMN     "mentorNameAr" TEXT,
ADD COLUMN     "mentorRoleAr" TEXT,
ADD COLUMN     "trailerPosterAssetId" TEXT;

-- AlterTable
ALTER TABLE "ShowcaseItem" ADD COLUMN     "captionAr" TEXT,
ADD COLUMN     "isInScene" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "titleAr" TEXT;

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "isCardPaymentOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "isInstapayOn" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "replyTime" "ReplyTime";

-- CreateTable
CREATE TABLE "ClientLogo" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "assetId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientLogo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClientLogo_position_idx" ON "ClientLogo"("position");

-- CreateIndex
CREATE INDEX "ClientLogo_assetId_idx" ON "ClientLogo"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "HomeContent_trailerPosterAssetId_key" ON "HomeContent"("trailerPosterAssetId");

-- CreateIndex
CREATE INDEX "ShowcaseItem_isInScene_idx" ON "ShowcaseItem"("isInScene");

-- AddForeignKey
ALTER TABLE "HomeContent" ADD CONSTRAINT "HomeContent_trailerPosterAssetId_fkey" FOREIGN KEY ("trailerPosterAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientLogo" ADD CONSTRAINT "ClientLogo_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

