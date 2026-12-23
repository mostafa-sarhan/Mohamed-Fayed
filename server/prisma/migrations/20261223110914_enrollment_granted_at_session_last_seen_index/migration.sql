-- "When access was last given", which for every enrolment that exists today
-- is when the row was made: nothing has been granted twice yet. Added with a
-- default so the column can be NOT NULL, then backfilled from each row's own
-- createdAt, because the default would otherwise stamp them all with the
-- moment this migration ran.
ALTER TABLE "Enrollment" ADD COLUMN "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "Enrollment" SET "grantedAt" = "createdAt";

-- The flagged query asks which devices were *used* in the window, so it reads
-- lastSeenAt. A session created a year ago and opened this morning is a
-- device in use; createdAt said it was not.
DROP INDEX "Session_createdAt_idx";
CREATE INDEX "Session_lastSeenAt_idx" ON "Session"("lastSeenAt");
