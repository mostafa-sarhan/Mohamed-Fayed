-- What is actually true about the two roles, asked of Postgres rather than
-- assumed from the grants that were sent. Run as a superuser, against the
-- site's database, with the same -v app, -v owner and -v db as db-roles.sql.
-- Every row must say "ok"; `db-roles.sh` stops the deployment if one does not.
\pset tuples_only on
\pset format unaligned

select case when count(*) = 0 then 'ok' else 'NO' end
  || '   the site''s role owns nothing'
  || case when count(*) = 0 then '' else ' (' || count(*) || ' objects)' end
from pg_class c join pg_roles r on r.oid = c.relowner
where r.rolname = :'app';

select case when count(*) = 0 then 'ok' else 'NO' end
  || '   every table belongs to ' || :'owner'
from pg_tables where schemaname = 'public' and tableowner <> :'owner';

select case when not has_schema_privilege(:'app', 'public', 'create') then 'ok' else 'NO' end
  || '   it cannot create in the schema';

select case when not has_database_privilege(:'app', :'db', 'create') then 'ok' else 'NO' end
  || '   it cannot add a schema';

select case when has_database_privilege(:'app', :'db', 'connect') then 'ok' else 'NO' end
  || '   it can connect';

-- The three table-wide questions. Each answers in three ways, not two:
-- bool_and over no rows is null, and a database with no tables is a real and
-- expected state — it is what prepare.sh has in front of it on a new server,
-- before the first release runs the migrations. Reading that as a failure
-- would stop a first deployment; reading it as a pass would hide a grant that
-- never landed. So it says which of the two it is.
--
-- The migration ledger is left out of all three: it is the one table the site
-- is deliberately kept away from, and it has its own checks below.
select case
         when count(*) = 0 then 'ok   no tables yet: the migrations have not run'
         when bool_and(has_table_privilege(:'app', c.oid, 'select'))
           then 'ok   it can read every table of the site''s own'
         else 'NO   it cannot read every table of the site''s own'
       end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relname <> '_prisma_migrations';

select case
         when count(*) = 0 then 'ok   nothing to write to yet, for the same reason'
         when bool_and(has_table_privilege(:'app', c.oid, 'insert, update, delete'))
           then 'ok   it can write every table of the site''s own'
         else 'NO   it cannot write every table of the site''s own'
       end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relname <> '_prisma_migrations';

select case
         when count(*) = 0 then 'ok   nothing to truncate yet, for the same reason'
         when not bool_or(has_table_privilege(:'app', c.oid, 'truncate'))
           then 'ok   it cannot truncate anything'
         else 'NO   it can truncate something'
       end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r';

select case when coalesce(bool_and(has_sequence_privilege(:'app', c.oid, 'usage, select')), true)
            then 'ok' else 'NO' end
  || case when count(*) = 0 then '   no sequences yet' else '   it can use every sequence' end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'S';

select case when not rolsuper and not rolcreaterole and not rolcreatedb and not rolbypassrls
            then 'ok' else 'NO' end
  || '   it is an ordinary role: no superuser, no new roles, no new databases'
from pg_roles where rolname = :'app';

select case when not rolsuper and not rolcreaterole and not rolcreatedb and not rolbypassrls
            then 'ok' else 'NO' end || '   and so is ' || :'owner'
from pg_roles where rolname = :'owner';

-- The migration ledger can be read and not changed. "Not there yet" counts as
-- a pass on both: a server being prepared for the first time has not migrated.
select case when to_regclass('public._prisma_migrations') is null
              or not has_table_privilege(:'app', 'public._prisma_migrations',
                                         'insert, update, delete, truncate')
            then 'ok' else 'NO' end
  || '   it cannot change the migration history';

select case when to_regclass('public._prisma_migrations') is null
              or has_table_privilege(:'app', 'public._prisma_migrations', 'select')
            then 'ok' else 'NO' end
  || '   it can still read it, so putting an older version back works';

-- The default privileges really are recorded, so the next migration's tables
-- are readable without anybody remembering to grant them.
select case when count(*) = 2 then 'ok' else 'NO' end
  || '   new tables and sequences will be granted to it'
from pg_default_acl d
join pg_roles r on r.oid = d.defaclrole
join pg_namespace n on n.oid = d.defaclnamespace
where r.rolname = :'owner' and n.nspname = 'public'
  and array_to_string(d.defaclacl, ',') like '%' || :'app' || '=%';
