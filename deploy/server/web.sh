#!/usr/bin/env bash
# Points the web server at the current version. Usage: web.sh <domain>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
page=/srv/fayed/current/client/dist/index.html

# The one script written into the page itself is allowed by its fingerprint.
script="$(node -e '
  const html = require("fs").readFileSync(process.argv[1], "utf8");
  const found = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (found.length !== 1) throw new Error("expected one inline script, found " + found.length);
  process.stdout.write(require("crypto").createHash("sha256").update(found[0][1]).digest("base64"));
' "$page")"

sed -e "s|__DOMAIN__|$1|g" -e "s|__SCRIPT__|sha256-$script|" "$here/Caddyfile" >/etc/caddy/Caddyfile.new
caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.new >/dev/null 2>&1 ||
  { caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile.new; exit 1; }
mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
systemctl enable caddy >/dev/null 2>&1
systemctl reload-or-restart caddy
