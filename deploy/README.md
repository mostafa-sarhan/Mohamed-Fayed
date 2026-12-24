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

| On the server | |
| --- | --- |
| `/etc/fayed/env` | The settings and every key |
| `/var/lib/fayed/storage` | The films and files |
| `/var/backups/fayed` | The database, nightly, two weeks |
| `/srv/fayed/current` | The version that is running |
| `journalctl -u fayed -n 100` | What the API has been saying |

`VIDEO_ENC_KEY` opens the films. Without it they cannot be played again, so
`backup-to-mac.sh` brings it along: keep that folder private.
