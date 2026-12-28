-- One request for one lesson's film key. Adds only: a new table, its indexes
-- and its foreign keys. Nothing existing is altered, so the version before
-- this one runs against the result unchanged.
CREATE TABLE "VideoKeyRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoKeyRequest_pkey" PRIMARY KEY ("id")
);

-- One student's recent requests, which is the only question asked of it.
CREATE INDEX "VideoKeyRequest_userId_createdAt_idx" ON "VideoKeyRequest"("userId", "createdAt");

-- And the 90-day sweep's own pass over everybody.
CREATE INDEX "VideoKeyRequest_createdAt_idx" ON "VideoKeyRequest"("createdAt");

ALTER TABLE "VideoKeyRequest" ADD CONSTRAINT "VideoKeyRequest_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VideoKeyRequest" ADD CONSTRAINT "VideoKeyRequest_lessonId_fkey"
    FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
