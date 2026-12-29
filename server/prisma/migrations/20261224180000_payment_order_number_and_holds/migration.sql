-- Our own order number, a checkout session, a hold, and a flag for the owner.
--
-- Additive only: four new nullable or defaulted columns on an existing table,
-- and one new table. Nothing is dropped and nothing is renamed, so this is
-- safe to apply to a database with payments already in it. SERIAL fills the
-- existing rows as it is added.
ALTER TABLE "Payment" ADD COLUMN     "holdsUntil" TIMESTAMP(3),
ADD COLUMN     "needsReview" TEXT,
ADD COLUMN     "orderNumber" SERIAL NOT NULL,
ADD COLUMN     "sessionId" TEXT;

-- Four figures from the start, so it reads as an order number rather than as
-- a count of how many people have bought the course.
--
-- The sequence's declared START is moved, not just its current value. That
-- distinction matters: `TRUNCATE ... RESTART IDENTITY` returns a sequence to
-- the number it was declared with, so setting only the current value would
-- leave the four figures true until the first time anything truncated the
-- table — which the test suite does between every test. Declaring it makes
-- it a property of the database instead of a statement that ran once.
--
-- Any rows already here have taken 1, 2, 3…, so the restart goes past them
-- as well as past 1000, and no number is ever handed out twice.
DO $$
DECLARE
  seq text := pg_get_serial_sequence('"Payment"', 'orderNumber');
  next_value bigint := GREATEST(1000, COALESCE((SELECT MAX("orderNumber") FROM "Payment"), 0) + 1);
BEGIN
  EXECUTE format('ALTER SEQUENCE %s START WITH %s RESTART WITH %s', seq, next_value, next_value);
END
$$;

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "livemode" BOOLEAN NOT NULL,
    "paymentId" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WebhookEvent_provider_receivedAt_idx" ON "WebhookEvent"("provider", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderNumber_key" ON "Payment"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_sessionId_key" ON "Payment"("sessionId");

-- CreateIndex
CREATE INDEX "Payment_status_holdsUntil_idx" ON "Payment"("status", "holdsUntil");
