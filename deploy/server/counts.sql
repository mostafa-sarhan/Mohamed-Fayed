-- The six numbers that say whether Mohamed's work is still there.
--
-- Taken before a deploy and again after it, and compared. Nothing a deploy
-- does should move any of them, so any fall is worth stopping for and
-- saying out loud — these are modules, lessons, films, students, access and
-- money, in that order of how loudly they would be missed.
--
-- A rise is normal and not remarked on: a visitor can sign up while a
-- release is building.
--
-- One line each, `name|number`, in a shape the shell can read.

\pset tuples_only on
\pset format unaligned
\pset fieldsep '|'

SELECT 'modules', count(*) FROM "Module"
UNION ALL
SELECT 'lessons', count(*) FROM "Lesson"
UNION ALL
-- A film a student can actually watch: the asset is published, and a lesson
-- points at it. An asset nobody points at is not a film anyone would miss.
SELECT 'ready films', count(*)
  FROM "Lesson" l
  JOIN "Asset" a ON a."id" = l."videoAssetId"
 WHERE a."status" = 'READY'
UNION ALL
SELECT 'students', count(*) FROM "User" WHERE "role" = 'STUDENT'
UNION ALL
-- Access that is live now. A revoked enrolment is a deliberate act of the
-- owner's and is not lost work.
SELECT 'live enrolments', count(*) FROM "Enrollment" WHERE "revokedAt" IS NULL
UNION ALL
SELECT 'paid orders', count(*) FROM "Payment" WHERE "status" = 'PAID';
