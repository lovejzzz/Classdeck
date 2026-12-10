/** "1:20" → 80, "95" → 95, "" → undefined. */
export function parseTime(s: string): number | undefined {
  const t = s.trim();
  if (!t) return undefined;
  const parts = t.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

export function fmtTime(s?: number) {
  if (s === undefined) return "";
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

/** If a link is a YouTube or Vimeo video, the embeddable player URL for it (with the segment applied). */
export function videoEmbed(url: string, start?: number, end?: number): { provider: string; src: string } | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.slice(1);
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      id = u.searchParams.get("v") ?? (u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/)?.[1] ?? "");
      if (start === undefined && u.searchParams.get("t")) start = parseInt(u.searchParams.get("t")!, 10) || undefined;
    }
    if (id && /^[\w-]{6,20}$/.test(id)) {
      // enablejsapi: so the page can turn it down before it closes (see quietly).
      const q = new URLSearchParams({ rel: "0", modestbranding: "1", enablejsapi: "1" });
      if (start) q.set("start", String(start));
      if (end) q.set("end", String(end));
      return { provider: "YouTube", src: `https://www.youtube-nocookie.com/embed/${id}?${q}` };
    }
    if (host === "vimeo.com" && /^\/\d+/.test(u.pathname)) {
      const vid = u.pathname.match(/^\/(\d+)/)![1];
      return { provider: "Vimeo", src: `https://player.vimeo.com/video/${vid}${start ? `#t=${start}s` : ""}` };
    }
  } catch {}
  return null;
}

/** A player address with one more setting, before any #fragment (a Vimeo start time is one): "?" or "&" as it needs. */
export function withParam(src: string, param: string) {
  const [base, hash] = src.split("#");
  return `${base}${base.includes("?") ? "&" : "?"}${param}${hash !== undefined ? `#${hash}` : ""}`;
}

/**
 * Fades a playing video or sound out, then pauses it. Stopping sound at once (pausing, or taking the player off the page)
 * cuts the wave mid-swing, which is heard as a click or pop; a short fade doesn't. Where a browser won't set the volume
 * (iPhone), it just pauses.
 */
export const FADE_MS = 320;
export function fadeOut(el: HTMLMediaElement, ms = FADE_MS): boolean {
  if (el.paused || el.muted || el.volume === 0 || (el as HTMLMediaElement & { _fading?: boolean })._fading) { el.pause(); return false; }
  const f = el as HTMLMediaElement & { _fading?: boolean };
  f._fading = true;
  const from = el.volume, t0 = performance.now();
  // A smooth curve (half a cosine), so the sound eases away rather than dropping in steps.
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms);
    try { el.volume = from * (0.5 + 0.5 * Math.cos(Math.PI * k)); } catch {}
    if (k < 1 && !el.paused) { requestAnimationFrame(step); return; }
    el.pause();
    try { el.volume = from; } catch {}
    f._fading = false;
  };
  requestAnimationFrame(step);
  return true;
}

/**
 * Turns down every video and sound inside this element (an embedded YouTube or Vimeo player too) as it closes. Returns
 * how long that takes (0 when nothing was playing): the element has to stay on the page until then, because taking a
 * playing video off the page stops it at once, which pops.
 */
export function quietly(root: HTMLElement | null, ms = FADE_MS): number {
  if (!root) return 0;
  let any = false;
  root.querySelectorAll("video, audio").forEach((m) => { if (fadeOut(m as HTMLMediaElement, ms)) any = true; });
  root.querySelectorAll("iframe").forEach((f) => {
    const w = f.contentWindow;
    if (!w) return;
    const yt = /youtube/.test(f.src), vimeo = /vimeo/.test(f.src);
    if (!yt && !vimeo) return;
    any = true;
    const send = (msg: object) => { try { w.postMessage(JSON.stringify(msg), "*"); } catch {} };
    const steps = 12;
    for (let i = 1; i <= steps; i++) setTimeout(() => {
      const v = 0.5 + 0.5 * Math.cos(Math.PI * (i / steps));
      if (yt) send({ event: "command", func: "setVolume", args: [Math.round(v * 100)] });
      else send({ method: "setVolume", value: v });
      if (i === steps) send(yt ? { event: "command", func: "pauseVideo", args: [] } : { method: "pause" });
    }, (ms / steps) * i);
  });
  return any ? ms + 40 : 0;
}

/**
 * A recording made in a browser (webm) often carries no length, so a player shows 0:00 and can't seek. Ask the
 * browser to find its end once (it reads the file to get there), then go back to the start.
 */
export function knowLength(el: HTMLMediaElement) {
  if (el.duration !== Infinity) return;
  const back = () => {
    if (!Number.isFinite(el.duration)) return;
    el.removeEventListener("durationchange", back);
    el.currentTime = 0;
  };
  el.addEventListener("durationchange", back);
  el.currentTime = 1e101;
}

/** A link to a video meeting (Zoom, Google Meet, Teams, Webex, Whereby): the service's name, so it shows as Join. */
export function meetingOf(url: string): string | undefined {
  let host = "";
  try { host = new URL(url).hostname.replace(/^www\./, ""); } catch { return undefined; }
  if (host === "zoom.us" || host.endsWith(".zoom.us") || host === "zoom.com" || host.endsWith(".zoom.com")) return "Zoom";
  if (host === "meet.google.com") return "Google Meet";
  if (host === "teams.microsoft.com" || host === "teams.live.com") return "Microsoft Teams";
  if (host.endsWith(".webex.com")) return "Webex";
  if (host === "whereby.com") return "Whereby";
  return undefined;
}

/** The Google files a card can show in place (Sheets, a Form, Docs, Slides, a file on Drive). */
export type GoogleKind = "sheet" | "form" | "doc" | "slides" | "drive";
export const GOOGLE_NAME: Record<GoogleKind, string> = { sheet: "Google Sheets", form: "Google Form", doc: "Google Docs", slides: "Google Slides", drive: "Google Drive" };
/** Each kind's colour, as Google draws it. */
export const GOOGLE_TINT: Record<GoogleKind, string> = { sheet: "#188038", form: "#673ab7", doc: "#1a73e8", slides: "#e2a300", drive: "#5f6368" };

/**
 * If a link is a Google file a card can embed, what to put in the frame: a sheet to type in (Google's own page, its
 * menus hidden), a form to fill in, a document, slides or a Drive file to read. `copy` is Google's "make a copy" link
 * (a sheet or a document each student fills in on their own). Folders and anything else: null (the link card as before).
 */
export function googleEmbed(url: string): { kind: GoogleKind; src: string; open: string; copy?: string; editable: boolean; /** Google's whole editor (menus, toolbar, formula bar), for full screen. */ full?: string } | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return null;
    const host = u.hostname;
    const path = u.pathname;
    if (host === "docs.google.com") {
      // A school's own Google ("/a/school.org/") comes before the file's kind.
      const p = path.replace(/^\/a\/[^/]+/, "");
      const sheet = p.match(/^\/spreadsheets\/d\/([\w-]{20,})/);
      if (sheet && sheet[1] !== "e") {
        const id = sheet[1];
        // The tab it was on: #gid=… (or ?gid=…).
        const gid = /gid=(\d+)/.exec(u.hash)?.[1] ?? u.searchParams.get("gid") ?? undefined;
        const base = `https://docs.google.com/spreadsheets/d/${id}`;
        return { kind: "sheet", src: `${base}/edit?rm=minimal${gid ? `#gid=${gid}` : ""}`, open: `${base}/edit${gid ? `#gid=${gid}` : ""}`, full: `${base}/edit${gid ? `#gid=${gid}` : ""}`, copy: `${base}/copy`, editable: true };
      }
      // A sheet published to the web: read only.
      const pub = p.match(/^\/spreadsheets\/d\/e\/([\w-]{20,})/);
      if (pub) return { kind: "sheet", src: `https://docs.google.com/spreadsheets/d/e/${pub[1]}/pubhtml?widget=true&headers=false`, open: url, editable: false };
      const form = p.match(/^\/forms\/d\/(e\/)?([\w-]{20,})/);
      if (form) {
        const base = `https://docs.google.com/forms/d/${form[1] ?? ""}${form[2]}`;
        return { kind: "form", src: `${base}/viewform?embedded=true`, open: `${base}/viewform`, editable: true };
      }
      const doc = p.match(/^\/document\/d\/([\w-]{20,})/);
      if (doc && doc[1] !== "e") {
        const base = `https://docs.google.com/document/d/${doc[1]}`;
        return { kind: "doc", src: `${base}/preview`, open: `${base}/edit`, copy: `${base}/copy`, editable: false };
      }
      const slides = p.match(/^\/presentation\/d\/([\w-]{20,})/);
      if (slides && slides[1] !== "e") {
        const base = `https://docs.google.com/presentation/d/${slides[1]}`;
        return { kind: "slides", src: `${base}/embed?start=false&loop=false`, open: `${base}/edit`, editable: false };
      }
      return null;
    }
    if (host === "drive.google.com") {
      const file = path.match(/^\/file\/d\/([\w-]{20,})/) ?? (path === "/open" && u.searchParams.get("id") ? [null, u.searchParams.get("id")!] : null);
      if (file?.[1]) return { kind: "drive", src: `https://drive.google.com/file/d/${file[1]}/preview`, open: `https://drive.google.com/file/d/${file[1]}/view`, editable: false };
    }
  } catch {}
  return null;
}

/** The id in a Google file's link (to tell a template from a copy of it). */
export const googleFileId = (url: string) => /\/d\/(?:e\/)?([\w-]{20,})/.exec(url)?.[1];

/**
 * A student's own copy of a Google file a card hands out ("each student their own copy"): the newest Google file of the
 * same kind in their work that isn't the template itself. (Which file it was copied from, Google doesn't say.)
 */
export function ownCopyIn<T extends { id: string; kind: string; url: string }>(template: { url: string; each?: boolean }, work: T[]): T | undefined {
  const g = googleEmbed(template.url);
  if (!template.each || !g?.copy) return undefined;
  return [...work].reverse().find((w) => w.kind === "link" && googleEmbed(w.url)?.kind === g.kind && googleFileId(w.url) !== googleFileId(template.url));
}

/** A card's files as students see them: a Google file made into the card (Make it a card) isn't one of them any more. */
export const shownFiles = <A extends { id: string }>(m: { attachments?: A[]; madeFrom?: { att: string }[] }): A[] => (m.attachments ?? []).filter((a) => !m.madeFrom?.some((x) => x.att === a.id));
