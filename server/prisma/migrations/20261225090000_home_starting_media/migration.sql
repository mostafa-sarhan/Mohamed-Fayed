-- The home page's own starting films and client marks become rows.
--
-- The site ships with seven films and eight marks that live beside the page,
-- not in the uploads folder. The owner has to be able to hide one, rename it,
-- move it or replace it, so a row may now be of one of those instead of an
-- upload: "builtIn" says which.
--
-- Additive, with one relaxation: "assetId" may be empty, and only for a row
-- that names a starting file. Every row that exists keeps its upload.

ALTER TABLE "ShowcaseItem" ADD COLUMN "builtIn" TEXT;
ALTER TABLE "ShowcaseItem" ALTER COLUMN "assetId" DROP NOT NULL;
ALTER TABLE "ShowcaseItem"
  ADD CONSTRAINT "ShowcaseItem_one_file" CHECK (("assetId" IS NULL) <> ("builtIn" IS NULL));

ALTER TABLE "ClientLogo" ADD COLUMN "builtIn" TEXT;
ALTER TABLE "ClientLogo" ALTER COLUMN "assetId" DROP NOT NULL;
ALTER TABLE "ClientLogo"
  ADD CONSTRAINT "ClientLogo_one_file" CHECK (("assetId" IS NULL) <> ("builtIn" IS NULL));
