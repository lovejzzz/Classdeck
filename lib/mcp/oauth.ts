// Connecting an AI app by signing in (OAuth 2.1, as MCP asks for): the teacher pastes one address (…/mcp) into
// Claude or ChatGPT, signs in to Questhand when the app sends them here, and says yes. The app then holds tokens that
// act as that teacher, and only for MCP; each app shows in Settings and can be disconnected there.
// - An app registers itself (dynamic client registration). Nothing is stored for that: its client id carries its name
//   and where it may be sent back to, signed with the server's secret, so it's known again after a restart.
// - A code lives five minutes, in memory, and only works once, with the PKCE verifier (S256) it was asked for with.
// - Access tokens last a day; a refresh token (90 days) gets new ones and is replaced each time. Both are kept only as hashes.
// The personal link (lib/mcp/token) still works, for apps that can't sign in.
import crypto from "crypto";
import { signed } from "../aifeedback";
import { db, save, type User } from "../store";

export type McpApp = { id: string; name: string; at: number; used?: number; access: string; accessUntil: number; refresh: string; refreshUntil: number };

const DAY = 86_400_000;
const ACCESS_MS = DAY, REFRESH_MS = 90 * DAY, CODE_MS = 5 * 60_000;
const hash = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
const token = (kind: string) => `${kind}_${crypto.randomBytes(32).toString("base64url")}`;

export const metaFor = (origin: string) => ({
  resource: { resource: `${origin}/mcp`, authorization_servers: [`${origin}/oauth`], scopes_supported: ["courses"], bearer_methods_supported: ["header"], resource_name: "Questhand" },
  server: {
    issuer: `${origin}/oauth`, authorization_endpoint: `${origin}/oauth/authorize`, token_endpoint: `${origin}/oauth/token`, registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"], scopes_supported: ["courses"],
  },
});

// ——— Apps ———

/** Where an app may be sent back to: its own https address, or this computer (an app on it). */
function okRedirect(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 500) return false;
  try {
    const x = new URL(u);
    if (x.hash) return false;
    if (x.protocol === "https:") return true;
    return x.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(x.hostname);
  } catch { return false; }
}

export class OAuthError extends Error { constructor(public code: string, message: string, public status = 400) { super(message); } }

/** An app registers: its client id is its name and addresses, signed. */
export function register(body: Record<string, unknown>) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!uris.length || uris.length > 5 || !uris.every(okRedirect)) throw new OAuthError("invalid_redirect_uri", "redirect_uris: one to five https addresses (or http on this computer)");
  const name = (typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim() : "An AI app").replace(/[<>]/g, "").slice(0, 60);
  const data = Buffer.from(JSON.stringify({ n: name, r: uris, t: Date.now() })).toString("base64url");
  const client_id = `qhc_${data}.${signed(data)}`;
  return { client_id, client_name: name, redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", client_id_issued_at: Math.floor(Date.now() / 1000) };
}

/** Who an app is, from its client id (or nobody, if it wasn't signed here). */
export function clientOf(id: unknown): { name: string; redirects: string[] } | null {
  if (typeof id !== "string" || id.length > 4000) return null;
  const m = id.match(/^qhc_([\w-]+)\.([\w-]+)$/);
  if (!m) return null;
  const a = Buffer.from(signed(m[1])), b = Buffer.from(m[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const j = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8")); return { name: String(j.n), redirects: j.r as string[] }; } catch { return null; }
}

/** What an authorize request asks for, checked: anything wrong with the app or its address is said here, never sent to it. */
export function readAsk(q: URLSearchParams) {
  const client = clientOf(q.get("client_id"));
  if (!client) throw new OAuthError("invalid_client", "This app isn't registered with Questhand. Remove Questhand from the app and add it again.");
  const redirect = q.get("redirect_uri") ?? (client.redirects.length === 1 ? client.redirects[0] : "");
  if (!client.redirects.includes(redirect)) throw new OAuthError("invalid_request", "The app asked to be sent back somewhere it didn't register.");
  if (q.get("response_type") !== "code") throw new OAuthError("unsupported_response_type", "Only response_type=code.");
  const challenge = q.get("code_challenge") ?? "";
  if (q.get("code_challenge_method") !== "S256" || !/^[\w-]{43,128}$/.test(challenge)) throw new OAuthError("invalid_request", "The app must use PKCE (S256).");
  return { clientId: q.get("client_id")!, name: client.name, redirect, challenge, state: q.get("state") ?? undefined };
}

// ——— Codes ———

type Code = { userId: string; clientId: string; redirect: string; challenge: string; until: number };
// (One for the whole server: the consent page and the token address may each load this file on their own.)
const codes = ((globalThis as unknown as { __oauthCodes?: Map<string, Code> }).__oauthCodes ??= new Map<string, Code>());

/** The teacher said yes: a code for the app, and where to send them back with it. */
export function approve(user: User, ask: ReturnType<typeof readAsk>): string {
  for (const [k, v] of codes) if (v.until < Date.now()) codes.delete(k);
  const code = token("qhk");
  codes.set(hash(code), { userId: user.id, clientId: ask.clientId, redirect: ask.redirect, challenge: ask.challenge, until: Date.now() + CODE_MS });
  const back = new URL(ask.redirect);
  back.searchParams.set("code", code);
  if (ask.state) back.searchParams.set("state", ask.state);
  return back.toString();
}
export function decline(ask: ReturnType<typeof readAsk>): string {
  const back = new URL(ask.redirect);
  back.searchParams.set("error", "access_denied");
  if (ask.state) back.searchParams.set("state", ask.state);
  return back.toString();
}

// ——— Tokens ———

function issue(user: User, app: McpApp) {
  const access = token("qha"), refresh = token("qhr");
  Object.assign(app, { access: hash(access), accessUntil: Date.now() + ACCESS_MS, refresh: hash(refresh), refreshUntil: Date.now() + REFRESH_MS });
  save();
  return { access_token: access, token_type: "Bearer", expires_in: Math.floor(ACCESS_MS / 1000), refresh_token: refresh, scope: "courses" };
}

/** The token endpoint: a code (with its verifier) or a refresh token, for new tokens. */
export function exchange(form: URLSearchParams) {
  const grant = form.get("grant_type");
  if (grant === "authorization_code") {
    const key = hash(form.get("code") ?? "");
    const c = codes.get(key);
    codes.delete(key);
    if (!c || c.until < Date.now()) throw new OAuthError("invalid_grant", "That code is used or out of date: sign in again.");
    if (form.get("client_id") && form.get("client_id") !== c.clientId) throw new OAuthError("invalid_grant", "That code is for another app.");
    if (form.get("redirect_uri") && form.get("redirect_uri") !== c.redirect) throw new OAuthError("invalid_grant", "redirect_uri doesn't match.");
    const verifier = form.get("code_verifier") ?? "";
    if (crypto.createHash("sha256").update(verifier).digest("base64url") !== c.challenge) throw new OAuthError("invalid_grant", "code_verifier doesn't match.");
    const user = db().users[c.userId];
    if (!user) throw new OAuthError("invalid_grant", "That account is gone.");
    const app: McpApp = { id: crypto.randomBytes(6).toString("hex"), name: clientOf(c.clientId)?.name ?? "An AI app", at: Date.now(), access: "", accessUntil: 0, refresh: "", refreshUntil: 0 };
    // At most ten apps: the oldest goes.
    user.mcpApps = [...(user.mcpApps ?? []), app].slice(-10);
    return issue(user, app);
  }
  if (grant === "refresh_token") {
    const h = hash(form.get("refresh_token") ?? "");
    for (const u of Object.values(db().users)) {
      const app = u.mcpApps?.find((x) => x.refresh === h);
      if (!app) continue;
      if (app.refreshUntil < Date.now()) throw new OAuthError("invalid_grant", "Signed in too long ago: sign in again.");
      return issue(u, app);
    }
    throw new OAuthError("invalid_grant", "That refresh token doesn't work any more: sign in again.");
  }
  throw new OAuthError("unsupported_grant_type", "grant_type: authorization_code or refresh_token.");
}

/** Whose access token this is (or nobody's). */
/** The name of the app an access token belongs to ("Claude"), to say who did something. */
export function appOfAccess(u: User, t: string | null | undefined): string | undefined {
  if (!t || !/^qha_[\w-]{40,60}$/.test(t)) return undefined;
  const h = hash(t);
  return u.mcpApps?.find((x) => x.access === h)?.name;
}

export function userOfAccess(t: string | null | undefined): User | null {
  if (!t || !/^qha_[\w-]{40,60}$/.test(t)) return null;
  const h = hash(t);
  for (const u of Object.values(db().users)) {
    const app = u.mcpApps?.find((x) => x.access === h);
    if (!app) continue;
    if (app.accessUntil < Date.now()) return null;
    if (!app.used || Date.now() - app.used > 3600_000) { app.used = Date.now(); save(); }
    return u;
  }
  return null;
}

/** An app gives a token back (it signed out): it's let go. */
export function revoke(t: string | null) {
  if (!t) return;
  const h = hash(t);
  for (const u of Object.values(db().users)) {
    const n = u.mcpApps?.length ?? 0;
    u.mcpApps = u.mcpApps?.filter((x) => x.access !== h && x.refresh !== h);
    if ((u.mcpApps?.length ?? 0) !== n) { save(); return; }
  }
}

/** The apps a teacher let in, for Settings (no tokens). */
export const appsOf = (u: User) => (u.mcpApps ?? []).filter((a) => a.refreshUntil > Date.now()).map((a) => ({ id: a.id, name: a.name, at: a.at, used: a.used ?? null }));
export function disconnect(u: User, id: string) {
  u.mcpApps = u.mcpApps?.filter((a) => a.id !== id);
  save();
}
