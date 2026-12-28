# The server

One Ubuntu 26.04 machine holds the site, the API, the database and the films.
Caddy answers the web and keeps the certificate; systemd keeps the API up.
Every command here is run on the Mac, from the project folder.

| Command | What it does |
| --- | --- |
| `deploy/first-time.sh` | Once. Prepares the server, moves the course from the Mac, starts the site |
| `deploy/deploy.sh` | Puts the committed version up, and goes back by itself if it does not start |
| `deploy/owner-link.sh --reset` | A link for the owner to set a new password and phone |
| `deploy/card-keys.sh` | Asks for XPay's live key and webhook secret, and turns cards on |
| `deploy/backup-to-mac.sh` | Copies the database, the films and the keys to `~/Fayed-backup` |

Run on the server, as root, when the database rights need putting back:

| On the server | What it does |
| --- | --- |
| `bash /srv/fayed/current/deploy/server/db-roles.sh` | Splits the database into the role that owns the tables and the role the site connects as, and checks the result. Safe to run again |

| On the server | |
| --- | --- |
| `/etc/fayed/env` | The settings and every key |
| `/var/lib/fayed/storage` | The films and files |
| `/var/backups/fayed` | The database, nightly, two weeks |
| `/srv/fayed/current` | The version that is running |
| `journalctl -u fayed -n 100` | What the API has been saying |

`VIDEO_ENC_KEY` opens the films. Without it they cannot be played again, so
`backup-to-mac.sh` brings it along: keep that folder private.

## Two database roles

The site connects to Postgres as `fayed`, which may only `SELECT`, `INSERT`,
`UPDATE` and `DELETE` rows. It cannot create, drop, alter or empty a table,
and it owns nothing. The tables belong to `fayed_owner`, which exists so that
`prisma migrate deploy` has something to run as during a release and is used
for nothing else.

The site's own address is in `/etc/fayed/env` as `DATABASE_URL`, and its
password in `/etc/fayed/db-password`, both readable by the site. The owner's
password is in `/etc/fayed/db-owner-password`, `root:root` mode `600`: the
site cannot read it, and `db-roles.sh` stops if it can. There is no owner
address written down anywhere — `release.sh` runs as root, builds one from
that file for the length of the migration, and hands it to Prisma over a
pipe rather than on a command line, where `ps` would show it to every account
on the machine.

The point is that the API is the one thing on this machine the internet can
reach. A mistake in it reaches the database with the rights of its role, and
dropping a table is not among them.

Postgres listens on this machine only; `prepare.sh` sets that and stops if it
finds otherwise.

**Restoring a backup onto a new machine:** run `prepare.sh` first, so both
roles exist. The dumps name `fayed_owner` as the owner of every table, and
`pg_restore` on a machine without that role leaves the tables belonging to
whoever ran it. After any restore, run `db-roles.sh` — it puts the ownership
and the grants back and says whether they are right.
