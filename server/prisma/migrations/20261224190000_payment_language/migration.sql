-- The language the student was reading when they paid, so the receipt is in
-- it. Additive: one new column with a default, so every row already here gets
-- the site's primary language and nothing has to be backfilled.
ALTER TABLE "Payment" ADD COLUMN "lang" TEXT NOT NULL DEFAULT 'ar';
