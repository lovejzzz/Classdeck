# The Cloudflare tunnel on the server

`/etc/cloudflared/config.yml` (on the server, not in this repo) has, besides the tunnel and its ingress rules:

- `protocol: http2` — QUIC stalled uploads (0.5.39).
- `region: us` — the tunnel's connections go to Cloudflare's US data centres only. Without it, some connected to the
  Moscow edge (dme05) and requests through them hung for 6–14 s or failed (2026-12-10). Users are in the US anyway.
- `grace-period: 2s` — a restart drops the old connections after 2 s instead of 30 (requests sent to a stopping
  connector hung until it exited).

`tunnel-watchdog.timer` checks https://questhand.com/ from the server every 3 minutes, through Cloudflare. Slow (over
5 s) or failing twice, 20 s apart, while the site answers fine on the server: it starts a second connector, restarts
the main one, then stops the second, so there's no gap (70 of 70 requests answered during a test roll). At most once
per 15 minutes. Log: `journalctl -t qh-tunnel-watchdog`. Roll by hand: `bash /opt/questhand/deploy/tunnel-watchdog.sh --roll`.

Copies of the config before each change: `config.yml.before-http2`, `config.yml.before-grace`, `config.yml.before-region`.
