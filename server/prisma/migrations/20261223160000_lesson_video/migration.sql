-- Lesson video: resumable uploads and a transcoding queue.
--
-- Additive only. Every new column is nullable or has a default, every new
-- table is new, and nothing existing is dropped or retyped: an older build
-- of the server keeps working against this schema, which is what makes it
-- safe to apply before the deploy rather than during it.

-- Asset gains what a video needs and a file does not.
ALTER TABLE "Asset" ADD COLUMN "videoKeySealed" TEXT;
ALTER TABLE "Asset" ADD COLUMN "posterKey" TEXT;
ALTER TABLE "Asset" ADD COLUMN "variants" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TYPE "VideoJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'DONE', 'FAILED');

CREATE TABLE "VideoUpload" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "totalBytes" BIGINT NOT NULL,
    "receivedBytes" BIGINT NOT NULL DEFAULT 0,
    "lastModifiedMs" BIGINT,
    "writing" BOOLEAN NOT NULL DEFAULT false,
    "writingSince" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoUpload_pkey" PRIMARY KEY ("id")
);

-- One live upload per lesson, enforced by the database rather than by a
-- check-then-insert that two requests can both pass.
CREATE UNIQUE INDEX "VideoUpload_lessonId_key" ON "VideoUpload"("lessonId");
CREATE UNIQUE INDEX "VideoUpload_assetId_key" ON "VideoUpload"("assetId");
CREATE INDEX "VideoUpload_expiresAt_idx" ON "VideoUpload"("expiresAt");

ALTER TABLE "VideoUpload" ADD CONSTRAINT "VideoUpload_lessonId_fkey"
    FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VideoUpload" ADD CONSTRAINT "VideoUpload_assetId_fkey"
    FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "VideoJob" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "status" "VideoJobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT,
    "claimedBy" TEXT,
    "claimedAt" TIMESTAMP(3),
    "heartbeatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "VideoJob_assetId_key" ON "VideoJob"("assetId");
CREATE INDEX "VideoJob_status_createdAt_idx" ON "VideoJob"("status", "createdAt");
CREATE INDEX "VideoJob_lessonId_idx" ON "VideoJob"("lessonId");

ALTER TABLE "VideoJob" ADD CONSTRAINT "VideoJob_assetId_fkey"
    FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
