-- Splits the database into a role that owns the tables and a role the site
-- connects as. Run as a superuser, against the site's database, with
--   -v app=fayed -v owner=fayed_owner -v db=fayed
-- Safe to run again: it ends in the same state whether it has run before or
-- not, so it is part of preparing a server, part of importing data, and the
-- thing to run by hand if the rights ever look wrong.
--
-- Why, when only this API reaches Postgres and row-level security would be
-- beside the point: the API is the one thing on this machine the internet can
-- reach, and everything a mistake in it can reach, it reaches with the rights
-- of its database role. While that role owns every table, a query it was
-- tricked into running can DROP them, ALTER them, hang a trigger off them, or
-- rewrite the migration history. The site does none of those in normal
-- running — it selects, inserts, updates and deletes rows — so none of them
-- needs to be within its reach.

-- Everything the app role owns today — tables, sequences, indexes, and the
-- database itself — moves across. Where this has already run there is
-- nothing left to move and these three lines do nothing.
reassign owned by :"app" to :"owner";
alter database :"db" owner to :"owner";
alter schema public owner to :"owner";

-- Nothing a migration has not been told to grant. PUBLIC is every role that
-- will ever exist on this cluster, so what it may do here is worth pinning
-- down even with a single tenant.
revoke all on schema public from public;
revoke all on schema public from :"app";
revoke all on database :"db" from public;

-- Connecting is all the database itself allows. CREATE on a database is the
-- right to add schemas to it, which is the way around a locked-down public.
grant connect on database :"db" to :"app";

-- The schema can be used but not added to.
grant usage on schema public to :"app";

-- The four verbs the site actually uses, and no fifth.
--
-- TRUNCATE is left out on purpose: it needs no WHERE and no scan, so one of
-- those emptying a table is instant and total, where the same damage by
-- DELETE is a statement somebody had to mean. Nothing in the server's code
-- truncates; the test suite does, through its own role on its own database.
grant select, insert, update, delete on all tables in schema public to :"app";
grant usage, select on all sequences in schema public to :"app";

-- The same, automatically, for whatever the next migration creates. Without
-- this a new table would be invisible to the site until somebody remembered
-- to grant it — a release that builds, starts, passes its health check, and
-- then fails on the first query to touch it.
alter default privileges for role :"owner" in schema public
  grant select, insert, update, delete on tables to :"app";
alter default privileges for role :"owner" in schema public
  grant usage, select on sequences to :"app";

-- The migration ledger is readable and not writable.
--
-- Rows removed from `_prisma_migrations` do more damage than a dropped
-- table: the next release re-runs a migration that has already been applied,
-- which fails partway and leaves a schema matching neither version. That is
-- not a guess — it happened during the rehearsal of this change, when the
-- site's role still had DELETE on it.
--
-- Writing is taken away; reading is left. Nothing in the server's code reads
-- the ledger either, but `prisma migrate deploy` with nothing left to apply
-- does, and that is what runs when an older version is put back: the
-- release.sh of a version from before this change migrates as the site's
-- role, and a rollback must not fail on the way home. Reading it tells a
-- reader only which migrations have run, which is in the repository anyway.
--
-- The grant above hands this table out with all the others, and the default
-- privileges hand it out again each time a fresh database is migrated, so it
-- is narrowed here — and again at the end of every migration, in release.sh.
--
-- Written this way, rather than as a DO block, because psql does not
-- substitute its variables inside a dollar-quoted body: :'app' there arrives
-- at the server as the four characters it is written with. The guard is for
-- a server being prepared for the first time, where the migrations have not
-- run yet and there is no such table to revoke on.
select format('revoke insert, update, delete, truncate on table public.%I from %I',
              '_prisma_migrations', :'app')
where to_regclass('public._prisma_migrations') is not null
\gexec
