#!/usr/bin/env bash
# Lets teachers make private Google files into cards: Google's file picker needs an API key (a browser key, limited
# to questhand.com) from the same Google Cloud project as "Sign in with Google". Asks for it (pasted; not shown),
# saves it in .env.local with the project's number (taken from GOOGLE_CLIENT_ID), and restarts the site.
# Run on the server as root:  bash /opt/questhand/deploy/set-google-picker.sh
set -euo pipefail
F=/opt/questhand/.env.local
cid=$(grep -E '^GOOGLE_CLIENT_ID=' "$F" | head -1 | cut -d= -f2- | tr -d '"')
[[ -n "$cid" ]] || { echo "There's no GOOGLE_CLIENT_ID in $F yet (Sign in with Google). Nothing was saved."; exit 1; }
app=${cid%%-*}
read -r -s -p "Google API key (hidden): " key; echo
key=$(printf %s "$key" | tr -d '[:space:]')
[[ "$key" =~ ^AIza[0-9A-Za-z_-]{30,}$ ]] || { echo "That doesn't look like a Google API key (it starts with AIza). Nothing was saved."; exit 1; }
tmp=$(mktemp)
grep -vE '^#? ?GOOGLE_API_KEY=|^#? ?GOOGLE_APP_ID=' "$F" > "$tmp" || true
printf 'GOOGLE_API_KEY=%s\nGOOGLE_APP_ID=%s\n' "$key" "$app" >> "$tmp"
install -m 600 -o questhand -g questhand "$tmp" "$F"; rm -f "$tmp"
systemctl restart questhand
echo "Saved (project $app), and the site restarted. A private Google file's \"Make it a card\" now asks Google to open it."
