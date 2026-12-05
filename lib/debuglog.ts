// zoom-safe: only writes down where things were pressed. (See lib/zoom.ts.)
/**
 * The log that goes with a debug recording (DebugRecorder): from the moment Record is pressed, everything that happens
 * on the page, stamped with the time into the video, so the two can be read side by side. What the console says,
 * errors, every request to the server (what was asked and what came back), where the page went, what was clicked and
 * pressed, and Olive: her call, every word either side says, the steps she works through. Kept only in this tab, and
 * only while recording; it's downloaded with the video, never sent anywhere. Passwords and keys are blanked out.
 */
let t0 = 0, lines: string[] = [], off: (() => void) | null = null, began = "";

export const dlogging = () => !!off;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");
function stamp() {
  const ms = Math.max(0, Math.round(performance.now() - t0));
  return `${pad(Math.floor(ms / 60000))}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

/** Secrets never go in the file: values of keys, tokens, passwords; anything shaped like an API key. */
export function redact(s: string) {
  return s
    .replace(/("(?:[a-z_]*key|token|password|secret|code|otp|authorization)"\s*:\s*)"[^"]*"/gi, '$1"***"')
    .replace(/\b(sk|pk|rk|AIza)[-_A-Za-z0-9]{12,}/g, "***");
}
const cut = (s: string, n = 1500) => (s.length > n ? `${s.slice(0, n)}… (${s.length} chars)` : s);
function show(v: unknown): string {
  if (typeof v === "string") return v;
  if (v instanceof Error) return `${v.name}: ${v.message}${v.stack ? `\n    ${v.stack.split("\n").slice(1, 6).join("\n    ")}` : ""}`;
  try { return JSON.stringify(v); } catch { return String(v); }
}

/** One line in the log (a no-op when nothing is being recorded). */
export function dlog(kind: string, ...what: unknown[]) {
  if (!off) return;
  lines.push(`[${stamp()}] ${kind.padEnd(9)} ${redact(cut(what.map(show).join(" "), 4000)).replace(/\n/g, "\n" + " ".repeat(22))}`);
}

/** A short, readable name for what was clicked: its role and words, never what's typed in it. */
function nameOf(el: Element | null): string {
  if (!el) return "?";
  const hit = el.closest("button, a, [role=button], [role=menuitem], [role=tab], input, textarea, select, [contenteditable=true], [data-node], label") ?? el;
  const tag = hit.tagName.toLowerCase();
  const label = hit.getAttribute("aria-label") || hit.getAttribute("data-tip") || hit.getAttribute("title") || (hit instanceof HTMLInputElement || hit instanceof HTMLTextAreaElement ? hit.placeholder || hit.name : "") || (hit.textContent ?? "").replace(/\s+/g, " ").trim();
  const href = hit instanceof HTMLAnchorElement ? ` → ${hit.getAttribute("href")}` : "";
  return `${tag}${hit.id ? `#${hit.id}` : ""} “${cut(label, 70)}”${href}`;
}

export function startLog() {
  stopLog();
  t0 = performance.now();
  lines = [];
  const undo: (() => void)[] = [];
  off = () => undo.splice(0).reverse().forEach((f) => f());

  // The console, as it is (it still prints there too).
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    const was = console[level];
    console[level] = (...a: unknown[]) => { dlog(`console.${level === "log" ? "log" : level}`, ...a); was.apply(console, a); };
    undo.push(() => { console[level] = was; });
  }
  // Errors nothing caught.
  const err = (e: ErrorEvent) => dlog("ERROR", e.error ?? e.message, e.filename ? `(${e.filename}:${e.lineno}:${e.colno})` : "");
  const rej = (e: PromiseRejectionEvent) => dlog("ERROR", "unhandled promise:", e.reason);
  window.addEventListener("error", err);
  window.addEventListener("unhandledrejection", rej);
  undo.push(() => { window.removeEventListener("error", err); window.removeEventListener("unhandledrejection", rej); });

  // Requests to the server: what was asked, how it went, and what came back (Olive's once-a-second "what are you
  // doing now" checks are left out: the steps they bring show as olive lines instead).
  const fetchWas = window.fetch;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const quiet = /[?&]live=/.test(url) || /\/_next\//.test(url);
    const path = url.replace(location.origin, "");
    const t = performance.now();
    if (!quiet) dlog("→ fetch", method, path, typeof init?.body === "string" ? cut(init.body) : init?.body ? `(${init.body.constructor?.name ?? "body"})` : "");
    // (A request still out after 5 seconds is noted, the quiet ones too: that's where a stall shows.)
    const slow = setTimeout(() => dlog("… waiting", method, path, "5s and no answer yet"), 5000);
    try {
      const r = await fetchWas(input, init);
      clearTimeout(slow);
      if (quiet && performance.now() - t > 5000) dlog("← fetch", r.status, method, path, `${Math.round(performance.now() - t)}ms (slow)`);
      if (!quiet) {
        const ms = Math.round(performance.now() - t), type = r.headers.get("content-type") ?? "";
        if (/json|text|ndjson|event-stream/.test(type)) {
          // (Read from a copy, so the page gets its answer as always; a stream is logged once it has all come.)
          r.clone().text().then((b) => dlog("← fetch", r.status, method, path, `${ms}ms`, cut(b))).catch(() => dlog("← fetch", r.status, method, path, `${ms}ms`));
        } else dlog("← fetch", r.status, method, path, `${ms}ms`, type);
      }
      return r;
    } catch (e) {
      clearTimeout(slow);
      dlog("← fetch", "FAILED", method, path, e);
      throw e;
    }
  };
  undo.push(() => { window.fetch = fetchWas; });

  // Where the page went.
  const push = history.pushState, replace = history.replaceState;
  history.pushState = function (...a: Parameters<History["pushState"]>) { const r = push.apply(this, a); dlog("page", location.pathname + location.search); return r; };
  history.replaceState = function (...a: Parameters<History["replaceState"]>) { const was = location.href; const r = replace.apply(this, a); if (location.href !== was) dlog("page", "(replaced)", location.pathname + location.search); return r; };
  const pop = () => dlog("page", "(back/forward)", location.pathname + location.search);
  window.addEventListener("popstate", pop);
  undo.push(() => { history.pushState = push; history.replaceState = replace; window.removeEventListener("popstate", pop); });

  // What was clicked and pressed (keys that do things; typing is noted once per box, never what was typed).
  let typingIn: Element | null = null;
  const click = (e: MouseEvent) => { typingIn = null; dlog("click", nameOf(e.target as Element), `at ${e.clientX},${e.clientY}`); };
  const key = (e: KeyboardEvent) => {
    const t = e.target as Element;
    const field = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t as HTMLElement).isContentEditable;
    const named = e.key.length > 1 || e.metaKey || e.ctrlKey || e.altKey;
    if (named && !["Shift", "Meta", "Control", "Alt", "CapsLock"].includes(e.key)) dlog("key", `${e.metaKey ? "⌘" : ""}${e.ctrlKey ? "⌃" : ""}${e.altKey ? "⌥" : ""}${e.shiftKey ? "⇧" : ""}${e.key}`, field ? `in ${nameOf(t)}` : "");
    else if (field && typingIn !== t) { typingIn = t; dlog("typing", `in ${nameOf(t)}`); }
  };
  const vis = () => dlog("tab", document.visibilityState);
  window.addEventListener("click", click, true);
  window.addEventListener("keydown", key, true);
  document.addEventListener("visibilitychange", vis);
  undo.push(() => { window.removeEventListener("click", click, true); window.removeEventListener("keydown", key, true); document.removeEventListener("visibilitychange", vis); });

  began = location.href;
  dlog("start", location.href);
}

/** Stops logging; the whole log as text, with a header about the page and the browser. */
export function stopLog(version = ""): string {
  if (!off) return "";
  dlog("stop");
  off();
  off = null;
  let prefs = "";
  try { prefs = localStorage.getItem("qh-a11y") ?? ""; } catch {}
  const head = [
    `Questhand debug log${version ? ` · v${version}` : ""}`,
    `Recorded ${new Date(Date.now() - (performance.now() - t0)).toString()}`,
    `Page ${began}${location.href !== began ? ` (ended on ${location.href})` : ""}`,
    `Browser ${navigator.userAgent}`,
    `Window ${innerWidth}×${innerHeight} at ${devicePixelRatio}x · theme ${document.documentElement.dataset.theme ?? "?"} · prefs ${prefs || "default"}`,
    `Times are minutes:seconds into the video.`,
    "",
  ];
  const out = head.concat(lines).join("\n") + "\n";
  lines = [];
  return out;
}
