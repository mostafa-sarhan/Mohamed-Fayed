-- The encoding queue learns to carry a home film as well as a lesson.
--
-- Additive, with one relaxation. Nothing is dropped and nothing is renamed:
-- a new enum, a new column with a default that matches every existing row,
-- and a NOT NULL relaxed on "lessonId" so a home film — which has no lesson
-- — can be queued. Every row that exists keeps its lesson and its meaning.

CREATE TYPE "VideoJobKind" AS ENUM ('LESSON', 'HOME_FILM', 'HOME_TRAILER');

ALTER TABLE "VideoJob"
  ADD COLUMN "kind" "VideoJobKind" NOT NULL DEFAULT 'LESSON';

ALTER TABLE "VideoJob"
  ALTER COLUMN "lessonId" DROP NOT NULL;

-- A lesson job must still name its lesson; only a home one may lack one.
-- The constraint is what keeps "nullable" from meaning "optional". Written
-- against LESSON rather than listing the home kinds, so a third home kind
-- added later is covered without touching this.
ALTER TABLE "VideoJob"
  ADD CONSTRAINT "VideoJob_lesson_present"
  CHECK (("kind" = 'LESSON') = ("lessonId" IS NOT NULL));
