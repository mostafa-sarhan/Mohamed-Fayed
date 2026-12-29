#!/usr/bin/env bash
# Asks for XPay's two live secrets, turns card payment on, and puts the
# settings back if the site does not start with them.
set -euo pipefail
domain="$1"
env=/etc/fayed/env

read -rsp "Live secret key (sk_live_...): " key && echo
read -rsp "Webhook secret (whsec_...): " hook && echo
case "$key" in sk_live_*) ;; *) echo "STOPPED: that is not a live key. Nothing changed." >&2; exit 1 ;; esac
case "$hook" in whsec_*) ;; *) echo "STOPPED: that is not a webhook secret. Nothing changed." >&2; exit 1 ;; esac

cp -p "$env" "$env.before"
{
  grep -v -e '^XPAY_' -e '^PUBLIC_SITE_URL=' "$env.before"
  printf 'XPAY_SECRET_KEY="%s"\nXPAY_WEBHOOK_SECRET="%s"\nPUBLIC_SITE_URL="https://%s"\n' "$key" "$hook" "$domain"
} >"$env"
systemctl restart fayed
for _ in $(seq 30); do
  if grep -q '"db":true' <<<"$(curl -fs -m 5 http://127.0.0.1:4000/api/health || true)"; then
    rm -f "$env.before"
    echo "Card payment is on."
    exit 0
  fi
  sleep 1
done
mv "$env.before" "$env"
systemctl restart fayed
echo "STOPPED: the site did not start with them, so the old settings are back." >&2
exit 1
