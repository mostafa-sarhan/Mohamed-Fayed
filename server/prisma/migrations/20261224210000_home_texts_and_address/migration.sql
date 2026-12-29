-- The texts the editor could not reach, and the address.
--
-- Additive only: every column is nullable with no default, so an existing
-- row is untouched and the page keeps falling back to its built-in copy
-- until the owner saves something of his own.

ALTER TABLE "HomeContent"
  ADD COLUMN "galleryLead"          TEXT,
  ADD COLUMN "galleryLeadAr"        TEXT,
  ADD COLUMN "audienceOneHeading"   TEXT,
  ADD COLUMN "audienceOneBody"      TEXT,
  ADD COLUMN "audienceOneHeadingAr" TEXT,
  ADD COLUMN "audienceOneBodyAr"    TEXT,
  ADD COLUMN "audienceTwoHeading"   TEXT,
  ADD COLUMN "audienceTwoBody"      TEXT,
  ADD COLUMN "audienceTwoHeadingAr" TEXT,
  ADD COLUMN "audienceTwoBodyAr"    TEXT,
  ADD COLUMN "numberOneValue"       INTEGER,
  ADD COLUMN "numberOneSuffix"      TEXT,
  ADD COLUMN "numberOneLabel"       TEXT,
  ADD COLUMN "numberOneLabelAr"     TEXT,
  ADD COLUMN "numberTwoValue"       INTEGER,
  ADD COLUMN "numberTwoSuffix"      TEXT,
  ADD COLUMN "numberTwoLabel"       TEXT,
  ADD COLUMN "numberTwoLabelAr"     TEXT;

ALTER TABLE "SiteSettings"
  ADD COLUMN "addressEn" TEXT,
  ADD COLUMN "addressAr" TEXT;
