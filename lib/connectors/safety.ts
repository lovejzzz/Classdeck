import dns from "dns/promises";
import https from "https";
import net from "net";
import { ConnectorError } from "./types";

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 10_000;

// Addresses the server must never fetch from: private networks, loopback, link-local, and IPv6 forms that
// wrap an IPv4 address (mapped, NAT64, 6to4, Teredo). Public IPv6 is only the global unicast range 2000::/3.
const blocked = new net.BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) blocked.addSubnet(a, n, "ipv4");
for (const [a, n] of [["2001::", 32], ["2001:db8::", 32], ["2002::", 16]] as const) blocked.addSubnet(a, n, "ipv6");
const globalV6 = new net.BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

function isPrivate(ip: string): boolean {
  if (net.isIPv4(ip)) return blocked.check(ip, "ipv4");
  if (!net.isIPv6(ip)) return true;
  return !globalV6.check(ip, "ipv6") || blocked.check(ip, "ipv6");
}

/** 自定义连接器只能访问公网的 https 地址，防止被用来探测服务器内网。 */
export async function assertPublicHttps(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConnectorError("bad_input", "That isn't a valid URL");
  }
  if (url.protocol !== "https:") throw new ConnectorError("forbidden", "Only https URLs are allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new ConnectorError("forbidden", "Private network addresses aren't allowed");
  }
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (addrs.length === 0 || addrs.some(isPrivate)) {
    throw new ConnectorError("forbidden", "Private network addresses aren't allowed");
  }
}

export async function fetchJson(
  url: string,
  opts: { headers?: Record<string, string>; custom?: boolean; form?: Record<string, string>; timeoutMs?: number } = {},
): Promise<unknown> {
  if (opts.custom) await assertPublicHttps(url);
  let res: Response;
  try {
    res = await fetch(url, {
      // Only built-in connectors may POST (e.g. grammar checking); custom manifests are GET-only.
      ...(opts.form && !opts.custom ? { method: "POST", body: new URLSearchParams(opts.form) } : {}),
      headers: { Accept: "application/json", "User-Agent": "questhand-prototype/0.1", ...opts.headers },
      redirect: opts.custom ? "error" : "follow",
      signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new ConnectorError("upstream", "Can't reach this service. Try again later.");
  }
  if (res.status === 404) throw new ConnectorError("not_found", "No results. Try different words.");
  if (res.status === 429) throw new ConnectorError("rate_limited", "This service is busy. Try again in a minute.");
  if (res.status === 401 || res.status === 403) throw new ConnectorError("not_configured", "The service refused the request (it may need a key, or it blocks server requests)");
  if (res.status >= 500) throw new ConnectorError("upstream", "This service is having trouble right now. Try again in a minute.");
  if (!res.ok) throw new ConnectorError("upstream", `The service returned an error (${res.status})`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new ConnectorError("upstream", "The response is too large");
  try {
    return JSON.parse(text);
  } catch {
    throw new ConnectorError("upstream", "The service didn't return JSON");
  }
}

/** The public addresses an https URL's host has (none private), or a refusal. */
async function publicAddresses(url: URL): Promise<{ address: string; family: number }[]> {
  if (url.protocol !== "https:") throw new ConnectorError("forbidden", "Only https addresses can be fetched");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new ConnectorError("forbidden", "Private network addresses aren't allowed");
  const addrs = net.isIP(host) ? [{ address: host, family: net.isIP(host) }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new ConnectorError("upstream", `Couldn't find ${host}`);
  if (addrs.some((a) => isPrivate(a.address))) throw new ConnectorError("forbidden", "Private network addresses aren't allowed");
  return addrs;
}

export type Got = { url: string; status: number; type: string; bytes: Buffer };

/**
 * Fetch something from the web for the server, whatever the address came from (a card, a teacher, an AI): https only,
 * every redirect hop checked, and each connection made to the address that was checked (the name isn't looked up a
 * second time, so it can't be switched to a private one in between). At most `maxBytes` are read: past that it fails,
 * or with `cut` the bytes so far are returned. Everything on the server that fetches a URL it was given goes through
 * this.
 */
export async function safeGet(raw: string, opts: { maxBytes?: number; cut?: boolean; timeoutMs?: number; accept?: string; userAgent?: string; stop?: (soFar: string) => boolean } = {}): Promise<Got> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new ConnectorError("bad_input", "That isn't a valid address"); }
  const max = opts.maxBytes ?? MAX_BYTES;
  const until = Date.now() + (opts.timeoutMs ?? 20_000);
  for (let hop = 0; hop < 5; hop++) {
    const [pin] = await publicAddresses(url);
    const left = until - Date.now();
    if (left <= 0) throw new ConnectorError("upstream", "That took too long");
    const got = await new Promise<Got | { to: string }>((done, fail) => {
      const host = url.hostname.replace(/^\[|\]$/g, "");
      const req = https.request({
        protocol: "https:", hostname: host, port: url.port || 443, path: url.pathname + url.search, method: "GET",
        ...(net.isIP(host) ? {} : { servername: host }),
        headers: { "User-Agent": opts.userAgent ?? "Mozilla/5.0 (compatible; Questhand/1.0; +https://questhand.com)", Accept: opts.accept ?? "*/*", "Accept-Encoding": "identity" },
        // The address checked above, not a new lookup.
        lookup: ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) => o?.all ? cb(null, [{ address: pin.address, family: pin.family }]) : cb(null, pin.address, pin.family)) as never,
        timeout: left,
      }, (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) { res.resume(); done({ to: new URL(res.headers.location, url).toString() }); return; }
        const chunks: Buffer[] = []; let n = 0; let text = "";
        const finish = () => done({ url: url.toString(), status, type: String(res.headers["content-type"] ?? ""), bytes: Buffer.concat(chunks) });
        res.on("data", (c: Buffer) => {
          n += c.length;
          if (n > max) {
            if (!opts.cut) { req.destroy(); fail(new ConnectorError("upstream", `That's over ${max >= 1_000_000 ? `${Math.round(max / 1_000_000)} MB` : `${Math.round(max / 1000)} KB`}`)); return; }
            chunks.push(c.subarray(0, c.length - (n - max))); req.destroy(); finish(); return;
          }
          chunks.push(c);
          if (opts.stop) { text += c.toString("utf8"); if (opts.stop(text)) { req.destroy(); finish(); } }
        });
        res.on("end", finish);
        res.on("error", () => fail(new ConnectorError("upstream", "The connection broke")));
      });
      req.on("timeout", () => { req.destroy(); fail(new ConnectorError("upstream", "That took too long")); });
      req.on("error", (e) => fail(e instanceof ConnectorError ? e : new ConnectorError("upstream", "Couldn't reach that address")));
      req.end();
    });
    if ("to" in got) { url = new URL(got.to); continue; }
    return got;
  }
  throw new ConnectorError("upstream", "Too many redirects");
}

/**
 * Fetch an HTML page for a link preview (safeGet: every hop checked, the checked address used), at most 512 KB, and
 * only as far as the end of its <head>.
 */
export async function fetchHtml(raw: string): Promise<{ url: string; html: string }> {
  const got = await safeGet(raw, { maxBytes: 512_000, cut: true, timeoutMs: 6000, accept: "text/html,application/xhtml+xml", stop: (t) => /<\/head>/i.test(t) });
  if (got.status < 200 || got.status >= 300) throw new ConnectorError("upstream", `That page returned an error (${got.status})`);
  return { url: got.url, html: got.bytes.toString("utf8") };
}
