-- CreateTable
CREATE TABLE "DeviceRemoval" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "via" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeviceRemoval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeviceRemoval_userId_createdAt_idx" ON "DeviceRemoval"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "DeviceRemoval" ADD CONSTRAINT "DeviceRemoval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Carry the single timestamp's meaning into the new table, once.
--
-- Without this every account signed up for a free reset on the morning this
-- deploys: the window is counted from rows, the table starts empty, and a
-- student who changed a device yesterday would read as having changed none.
-- One row per account still inside its seven days keeps the state it already
-- had, and the other two of the three are a deliberate loosening.
--
-- `sessionId` is not known here: the old column never recorded which session
-- went. "unknown" is honest and this table's only reader counts rows.
INSERT INTO "DeviceRemoval" ("id", "userId", "sessionId", "via", "createdAt")
SELECT
  'bf_' || "id",
  "id",
  'unknown',
  'backfill',
  "lastDeviceRemovalAt"
FROM "User"
WHERE "lastDeviceRemovalAt" IS NOT NULL
  AND "lastDeviceRemovalAt" > NOW() - INTERVAL '7 days';
