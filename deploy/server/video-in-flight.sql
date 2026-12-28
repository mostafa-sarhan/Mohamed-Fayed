-- Is anybody's video in the middle of something right now?
--
-- Asked before a deploy, because a restart in the wrong second costs
-- Mohamed an upload he has been feeding for an hour, and because a film
-- being prepared is forty minutes of a machine's work. Neither is lost by
-- a restart — the upload resumes and the job goes back in the queue — but
-- "it recovers" is not a reason to interrupt it on purpose.
--
-- One line per thing in flight, in a shape the shell can read:
--     kind | what it is | how far | how long it has been like that
--
-- Read as the postgres role over SSH rather than fetched from the site.
-- The site would have to publish lesson titles and upload progress to
-- somebody with no reason to see them, and the deploy is already on the
-- machine with a root shell: there is no need to open a door for it.

\pset tuples_only on
\pset format unaligned
\pset fieldsep '|'

-- "40 minutes", not "00:40:00". The owner reads these lines at the moment a
-- deploy has just refused to run, and that is not the moment to be reading
-- a clock face. Rounded to one unit on purpose: he needs to know whether to
-- wait or to come back after dinner, not the seconds.
-- The clock these timestamps are on.
--
-- Prisma stores every DateTime as `timestamp without time zone` holding UTC.
-- `now()` is this machine's wall clock, which on the server is Cairo. So
-- `now() - "updatedAt"` is two hours too big, and an upload being fed this
-- second reads as two hours old — past the grace period, invisible to this
-- query, and cut off by the deploy that was asking in order not to cut it
-- off. Caught by running it against a real database rather than against one
-- seeded with `now()` on both sides, where the two errors cancel.
CREATE OR REPLACE FUNCTION pg_temp.utc_now() RETURNS timestamp AS $utc$
  SELECT (now() AT TIME ZONE 'utc')
$utc$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION pg_temp.in_words(gap interval) RETURNS text AS $fn$
  SELECT CASE
    WHEN gap < interval '1 minute' THEN
      greatest(1, extract(epoch FROM gap)::int)::text || ' seconds'
    WHEN gap < interval '1 hour' THEN
      (extract(epoch FROM gap)::int / 60)::text || ' minutes'
    WHEN gap < interval '2 hours' THEN '1 hour'
    ELSE (extract(epoch FROM gap)::int / 3600)::text || ' hours'
  END
$fn$ LANGUAGE sql IMMUTABLE;

-- Uploading. An upload nobody has touched for an hour is abandoned, and
-- abandoning one is exactly what the browser does when it is closed. It
-- does not stand in the way of a deploy; it is swept seven days later.
SELECT
  'uploading' AS kind,
  coalesce(nullif(l."title", ''), u."originalName") AS which,
  CASE WHEN u."totalBytes" > 0
       THEN round(100.0 * u."receivedBytes" / u."totalBytes")::text || '%'
       ELSE '0%' END AS far,
  'last byte ' || pg_temp.in_words(pg_temp.utc_now() - u."updatedAt") || ' ago' AS since
FROM "VideoUpload" u
JOIN "Lesson" l ON l."id" = u."lessonId"
WHERE u."updatedAt" > pg_temp.utc_now() - interval '1 hour'

UNION ALL

-- Waiting and being prepared. No grace period on either: a queued job is
-- work that has not started, and a running job whose worker died is put
-- back in the queue and finishes. Both are somebody's film.
SELECT
  CASE WHEN j."status" = 'RUNNING' THEN 'preparing' ELSE 'waiting' END,
  coalesce(nullif(l."title", ''),
           CASE WHEN j."kind" = 'LESSON' THEN '(a lesson)' ELSE '(a home page film)' END),
  j."progress"::text || '%',
  CASE WHEN j."status" = 'RUNNING'
       THEN 'started '
            || pg_temp.in_words(pg_temp.utc_now() - coalesce(j."claimedAt", j."createdAt"))
            || ' ago'
       ELSE 'in the queue ' || pg_temp.in_words(pg_temp.utc_now() - j."createdAt") END
FROM "VideoJob" j
LEFT JOIN "Lesson" l ON l."id" = j."lessonId"
WHERE j."status" IN ('QUEUED', 'RUNNING');
