#!/usr/bin/env bash
# Watches questhand.com from outside (through Cloudflare, the way users reach it) and, when it's slow or failing while the
# site itself answers fine on this machine, rolls the Cloudflare tunnel over without a gap: a second connector comes up
# first, then the main one restarts, then the second goes. Run by tunnel-watchdog.timer every few minutes.
#   bash tunnel-watchdog.sh          check, and roll only if needed
#   bash tunnel-watchdog.sh --roll   roll now (to test it)
# Writes what it does to the journal: journalctl -t qh-tunnel-watchdog
set -u
URL=https://questhand.com/
STATE=/run/qh-tunnel-watchdog
SLOW=5        # seconds: slower than this counts as slow
COOLDOWN=900  # seconds between rolls
mkdir -p "$STATE"
log() { logger -t qh-tunnel-watchdog "$*"; echo "$*"; }

# Slow or failing through Cloudflare: no answer within 8 s, not a 200, or slower than $SLOW.
slow() {
  local out code secs
  out=$(curl -s -o /dev/null -w '%{http_code} %{time_total}' --max-time 8 "$URL?wd=$(date +%s%N)") || return 0
  code=${out% *}; secs=${out#* }
  [ "$code" != 200 ] && return 0
  awk -v s="$secs" -v m="$SLOW" 'BEGIN { exit !(s > m) }'
}
# The site itself, on this machine.
here() { curl -fs -o /dev/null --max-time 3 http://127.0.0.1:3000/; }

registered() { # unit, since
  journalctl -u "$1" --since "$2" -q --no-pager 2>/dev/null | grep -q 'Registered tunnel connection'
}

roll() {
  local t0
  t0=$(date '+%Y-%m-%d %H:%M:%S')
  # 1. A second connector for the same tunnel, so there's always a way in.
  systemctl stop cloudflared-roll 2>/dev/null
  systemd-run --quiet --unit=cloudflared-roll --collect \
    /usr/bin/cloudflared --no-autoupdate --config /etc/cloudflared/config.yml tunnel run
  for _ in $(seq 1 30); do registered cloudflared-roll "$t0" && break; sleep 1; done
  if ! registered cloudflared-roll "$t0"; then
    log "the second connector didn't connect: restarting the main one anyway"
  fi
  # 2. The main connector, fresh (systemd waits until it's connected again).
  systemctl restart cloudflared
  sleep 3
  # 3. The second one goes.
  systemctl stop cloudflared-roll
}

if [ "${1:-}" = "--roll" ]; then
  log "rolling the tunnel (asked for)"
  roll
  if slow; then log "rolled: still slow through Cloudflare"; else log "rolled: fast again"; fi
  exit 0
fi

slow || exit 0
# Twice, 20 s apart, so one slow moment doesn't count.
sleep 20
slow || exit 0
if ! here; then log "slow through Cloudflare, and down on this machine too: not the tunnel, nothing rolled"; exit 0; fi
last=$(cat "$STATE/last" 2>/dev/null || echo 0); now=$(date +%s)
if [ $((now - last)) -lt $COOLDOWN ]; then log "slow through Cloudflare, but rolled $((now - last)) s ago: waiting"; exit 0; fi
echo "$now" > "$STATE/last"
log "slow through Cloudflare, fine on this machine: rolling the tunnel"
roll
if slow; then log "rolled: still slow through Cloudflare"; else log "rolled: fast again"; fi
