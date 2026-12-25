"use client";
// Where a pack's opening is played (lib/openings/list.ts): the 3D stage, with the lesson's own pack and cards as its
// pictures. Nothing here is loaded until a pack with an opening is on the page.
import { coverPaper, isPackCover } from "@/lib/packcovers";
import { INKS } from "./covers.js";

type Effect = { id: string; dur: number; peak: number; cap?: number };
type Pose = { p: unknown; q: unknown; s: number };
export interface Game { live(t: number): boolean; aim(t: number, x: number, y: number): void; bomb(t: number): void; reset(): void; length(t: number): number }
type Tex = { dispose(): void; image: HTMLCanvasElement; wide?: boolean; floor?: boolean; fill?: number };
interface StageLike {
  canvas: HTMLCanvasElement; tex: Record<string, Tex>; meta: unknown; seed: number; corner: number; asp: number; game: Game | null; cards: unknown[]; cam: unknown;
  place: ((i: number) => Pose | null) | null;
  faces(): void; load(fx: Effect, cover: string, n: number): void; draw(t: number): void; resize(w: number, h: number, dpr: number): void; dispose(): void;
}

const LOAD: Record<string, () => Promise<{ default: unknown }>> = {
  forge: () => import("./fx-forge.js"), popup: () => import("./fx-popup.js"), arcade: () => import("./gx-arcade.js"), dragon: () => import("./gx-dragon.js"),
  bloom: () => import("./fx-bloom.js"), planet: () => import("./gx-planet.js"), freeze: () => import("./fx-freeze.js"), disco: () => import("./gx-disco.js"),
  birds: () => import("./fx-birds.js"), world: () => import("./fx-world.js"), mercury: () => import("./gx-mercury.js"), fireworks: () => import("./gx-fireworks.js"),
  kaleido: () => import("./fx-kaleido.js"), alive: () => import("./gx-alive.js"), summon: () => import("./gx-summon.js"), tunnel: () => import("./fx-tunnel.js"),
  newyear: () => import("./ny.js"), // (Not on the wheel: the New Year welcome plays it, components/newyear.)
};
const BIG_SPARKS = new Set(["alive", "dragon", "mercury", "summon", "fireworks", "planet", "disco", "arcade"]);
async function effectOf(id: string): Promise<Effect> {
  const f = (await LOAD[id]()).default as Effect;
  if (BIG_SPARKS.has(id)) f.cap = 160;
  return f;
}
const engine = () => import("./engine.js") as unknown as Promise<{ T: typeof import("three"); Stage: new (c: HTMLCanvasElement, tex: Record<string, Tex>, meta: unknown) => StageLike; pose: (x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number) => Pose }>;

/** Fetch an opening's code ahead of time (a sealed pack that uses it is on the page). */
export const fetchOpening = (id: string) => { if (LOAD[id] && canPlay()) void Promise.all([engine(), effectOf(id), import("html-to-image")]).catch(() => {}); };

let can: boolean | null = null;
/** Whether this device can show them: a real graphics chip with the buffers the light needs. Else the pack just tears. */
export function canPlay(): boolean {
  if (can !== null) return can;
  if (typeof document === "undefined") return false;
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  if (memory <= 2 || (navigator.hardwareConcurrency || 8) <= 2) return (can = false);
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    can = !!gl && !!(gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float")) && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096;
    // (A graphics chip played by the processor would take seconds for a frame.)
    const chip = gl?.getExtension("WEBGL_debug_renderer_info");
    if (can && chip && /swiftshader|llvmpipe|software|basic render/i.test(String(gl!.getParameter(chip.UNMASKED_RENDERER_WEBGL)))) can = false;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { can = false; }
  return can;
}

const GREY = "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#d9d8d2"/></svg>');

/** A card isn't whole the moment it's put on the page: its own type and its film's picture are fetched, and a live finish (components/finish/LiveFinish.tsx) starts and fades in. Waits for them, though not for long. */
async function drawn(faces: HTMLElement[]) {
  const live = faces.flatMap((f) => [...f.querySelectorAll("canvas")]).filter((c) => c.style.transition.includes("opacity"));
  const until = performance.now() + 1500, tick = () => new Promise((r) => setTimeout(r, 40));
  const films = faces.flatMap((f) => [...f.querySelectorAll("video")]);
  for (const f of faces) void f.offsetWidth; // (laid out, its type is asked for)
  await tick();
  while ((live.some((c) => c.style.opacity !== "1") || films.some((v) => (v.readyState < 2 || v.seeking) && !v.error) || document.fonts.status === "loading") && performance.now() < until) await tick();
  for (const c of live) c.style.transition = "none";
  if (live.length) { await tick(); await tick(); }
}

/** A picture of a piece of the page. html-to-image makes the letters a little smaller than they are (a whole number less
 *  a tenth): each piece carries its own size along, and gets it back. */
async function picture(el: HTMLElement, o: { pixelRatio: number; backgroundColor?: string } & Record<string, unknown>): Promise<HTMLCanvasElement> {
  const { toSvg } = await import("html-to-image"), all = [el, ...el.querySelectorAll<HTMLElement>("*")];
  for (const e of all) e.dataset.fs = String(parseFloat(getComputedStyle(e).fontSize));
  let url: string;
  try { url = await toSvg(el, o); } finally { for (const e of all) delete e.dataset.fs; }
  const cut = url.indexOf(",") + 1, svg = decodeURIComponent(url.slice(cut)).replace(/<[^<>]*\sdata-fs="([\d.]+)"[^<>]*>/g, (tag, px: string) => tag.replace(/([\s;"]font: [^;]*?|[\s;"]font-size: )[\d.]+px/g, `$1${px}px`));
  const img = new Image(); img.decoding = "async"; img.src = url.slice(0, cut) + encodeURIComponent(svg); await img.decode();
  const c = sheet(Math.round(el.offsetWidth * o.pixelRatio), Math.round(el.offsetHeight * o.pixelRatio)), g = c.getContext("2d")!;
  if (o.backgroundColor) { g.fillStyle = o.backgroundColor; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const sheet = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/** The page's fonts these pieces use, as styles that carry the files in them. Only those: the site knows dozens for cards'
 *  titles, and every picture carries what it's given. */
const files = new Map<string, Promise<string>>();
async function fontsOf(roots: Element[]): Promise<string> {
  const used = new Set<string>(), name = (s: string) => s.trim().replace(/^["']|["']$/g, "");
  for (const r of roots) for (const e of [r, ...r.querySelectorAll("*")]) if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) for (const f of getComputedStyle(e).fontFamily.split(",")) used.add(name(f));
  // (Loaded: the pieces of it, by the letters they hold, that the page has needed.)
  const key = (family: string, weight: string, style: string, range: string) => [name(family), weight, style, range.replace(/\s/g, "").toUpperCase()].join("|");
  const loaded = new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => key(f.family, f.weight, f.style, f.unicodeRange)));
  const out: Promise<string>[] = [];
  const walk = (rules: CSSRuleList, base: string) => { for (const rule of rules) {
    if (rule instanceof CSSFontFaceRule) {
      const st = rule.style, get = (k: string) => st.getPropertyValue(k), url = /url\(["']?([^"')]+)["']?\)/.exec(get("src"))?.[1];
      if (!url || !used.has(name(get("font-family"))) || !loaded.has(key(get("font-family"), get("font-weight") || "normal", get("font-style") || "normal", get("unicode-range") || "U+0-10FFFF"))) continue;
      const at = new URL(url, base).href;
      if (!files.has(at)) files.set(at, fetch(at).then((r) => r.blob()).then((b) => new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(b); })));
      out.push(files.get(at)!.then((data) => `@font-face{font-family:${get("font-family")};font-style:${get("font-style") || "normal"};font-weight:${get("font-weight") || "normal"};src:url(${data});${get("unicode-range") ? `unicode-range:${get("unicode-range")};` : ""}}`).catch(() => { files.delete(at); return ""; }));
    } else if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules, base);
  } };
  for (const sheet of document.styleSheets) try { walk(sheet.cssRules, sheet.href ?? location.href); } catch { /* another site's */ }
  return (await Promise.all(out)).join("");
}

export interface Show { opening: string; cover?: string; /** The pack and its first cards as they are on the page (hidden or not). */ pack: HTMLElement; faces: HTMLElement[]; tints: string[]; seed: string; w: number; h: number; corner: number; /** What the pictures are of: the same again, they're kept. */ look: string }

export class Theatre {
  readonly canvas = document.createElement("canvas");
  stage: StageLike | null = null;
  effect: Effect | null = null;
  private look = "";
  private css = "";
  private has: Set<string> = new Set();
  private E: Awaited<ReturnType<typeof engine>> | null = null;
  private gone = false;
  private turn = 0;

  constructor() {
    this.canvas.setAttribute("aria-hidden", "true");
    Object.assign(this.canvas.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%", opacity: "0", zIndex: "50" });
  }

  /** Makes everything ready, up to its first frame. False: it can't be shown well here. */
  async ready(o: Show): Promise<boolean> {
    // (Asked again meanwhile, as when the wheel is turned on: only the last one goes on the stage.)
    const turn = ++this.turn, late = () => this.gone || turn !== this.turn;
    const [E, fx] = await Promise.all([engine(), effectOf(o.opening)]);
    if (late()) return false;
    this.E = E;
    const id = isPackCover(o.cover) ? o.cover! : "plain", n = Math.min(12, o.faces.length);
    const text = (c: HTMLCanvasElement) => { const t = new E.T.CanvasTexture(c); t.colorSpace = E.T.SRGBColorSpace; t.anisotropy = 8; return t as unknown as Tex; };
    const packPic = (el: HTMLElement, px: number) => picture(el, { ...base, pixelRatio: px / el.offsetWidth, style: { filter: "none", transform: "none", margin: "0" } });
    const same = this.look === o.look, old = this.stage?.tex ?? {}, has = new Set(same ? this.has : []);
    const tex: Record<string, Tex> = same ? { ...old } : {};
    if (!same) await drawn(o.faces.slice(0, n));
    if (late()) return false;
    const css = same ? this.css : await fontsOf([o.pack, ...o.faces]).catch(() => "");
    const base = { fontEmbedCSS: css, imagePlaceholder: GREY, cacheBust: false };
    if (!same) {
      const jobs: Promise<void>[] = [packPic(o.pack, 784).then((c) => { tex[id] = text(c); })];
      const faces: HTMLCanvasElement[] = [];
      for (let i = 0; i < n; i++) {
        const el = o.faces[i];
        jobs.push(picture(el, { ...base, pixelRatio: 540 / el.offsetWidth, backgroundColor: "#ffffff", style: { opacity: "1", transform: "none", left: "0", top: "0", margin: "0" } }).then((c) => { faces[i] = c; }, () => {
          const c = faces[i] = sheet(540, 756), g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, 540, 756); g.fillStyle = o.tints[i] ?? "#4b56a8"; g.fillRect(0, 0, 540, 378);
        }));
      }
      await Promise.all(jobs);
      for (let i = 0; i < 12; i++) tex["card" + i] = text(faces[i % n]);
      const b = sheet(180, 252), g = b.getContext("2d")!;
      g.fillStyle = "#1f2350"; g.fillRect(0, 0, 180, 252); g.strokeStyle = "#5a62a8"; g.lineWidth = 1.5; g.beginPath(); g.roundRect(10, 10, 160, 232, 7); g.stroke();
      g.translate(90, 126); g.rotate(Math.PI / 4); g.fillStyle = "#7d86d0"; g.beginPath(); g.roundRect(-19, -19, 38, 38, 3); g.fill();
      tex.back = text(b);
    }
    if ((o.opening === "kaleido" || o.opening === "dragon" || o.opening === "world") && !has.has(o.opening)) {
      await inks(o.pack, id, o.opening === "world", packPic, (k, c) => { tex[k] = text(c); if (/-\d$/.test(k)) reach(tex[k], c); });
      has.add(o.opening);
    }
    if (late()) { for (const k in tex) if (tex[k] !== old[k]) tex[k].dispose(); return false; }
    let layers = 0; while (tex[`${id}-${layers}`]) layers++;
    const pal = (INKS as Record<string, string[]>)[id] ?? INKS.plain, tint = (i: number) => (/^#[0-9a-f]{6}$/i.test(o.tints[i % o.tints.length] ?? "") ? o.tints[i % o.tints.length] : "#4b56a8");
    const meta = { covers: [{ id, paper: coverPaper(id) ?? "#f3f1ec", layers, pal, name: id }], cards: Array.from({ length: 12 }, (_, i) => tint(i)) };
    if (!this.stage) this.stage = new E.Stage(this.canvas, tex, meta);
    else {
      this.stage.tex = tex; this.stage.meta = meta; this.stage.faces();
      if (!same) for (const k in old) old[k].dispose();
    }
    this.look = o.look; this.css = css; this.has = has;
    const S = this.stage;
    S.corner = o.corner; S.seed = seedOf(o.seed); S.place = null; this.effect = fx;
    // How long a frame takes here, at its busiest: a slower chip gets a coarser picture, one much too slow the plain tear.
    for (const dpr of [Math.min(2, window.devicePixelRatio || 1), 1]) {
      S.resize(o.w, o.h, dpr); S.load(fx, id, n);
      this.frame(fx.peak); this.frame(fx.dur * .75);
      let ms = Math.min(this.frame(fx.peak + .05), this.frame(fx.peak + .1));
      if (ms < 24) break;
      if (dpr === 1) {
        // (It may only have been busy with something else: looked at again before it's called too slow.)
        for (let i = 0; i < 3 && ms > 60; i++) { await new Promise((r) => setTimeout(r, 350)); if (late()) return false; ms = Math.min(this.frame(fx.peak + .05), this.frame(fx.peak + .1)); }
        if (ms > 60) return false;
        break;
      }
    }
    S.draw(0);
    return !this.gone;
  }

  /** Draws a moment and waits for it: its cost in ms. */
  private frame(t: number) {
    const t0 = performance.now(), gl = this.canvas.getContext("webgl2");
    this.stage!.draw(t);
    gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return performance.now() - t0;
  }

  /** The page's own cards, where the opening's land: rects in the theatre's own pixels. */
  landOn(rects: (() => (DOMRect | null)[]) | null, w: number, h: number) {
    const S = this.stage, E = this.E;
    if (!S || !E) return;
    if (!rects) { S.place = null; return; }
    let at = rects(), last = 0;
    const k = 10 / h;
    S.place = (i) => {
      const now = performance.now(); if (now - last > 8) { at = rects(); last = now; }
      const r = at[i]; return r ? E.pose((r.left + r.width / 2 - w / 2) * k, -(r.top + r.height / 2 - h / 2) * k, 0, 0, 0, 0, r.width * k) : null;
    };
  }

  dispose() { if (this.gone) return; this.gone = true; this.stage?.dispose(); this.stage = null; this.canvas.remove(); }
}

/** A lesson's own number, for the openings that make something new for each pack. */
const seedOf = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 1e6 + 1; };

/** Whether an ink runs off both sides of the cover, stands on its foot, and how much of it there is (the picture goes on past the pack where it does). */
function reach(t: Tex, from: HTMLCanvasElement) {
  const c = sheet(40, 56), g = c.getContext("2d")!; g.drawImage(from, 0, 0, 40, 56);
  const d = g.getImageData(0, 0, 40, 56).data, a = (x: number, y: number) => d[(y * 40 + x) * 4 + 3];
  let l = 0, r = 0, foot = 0, all = 0;
  for (let y = 0; y < 56; y++) { l += +(a(1, y) > 40); r += +(a(38, y) > 40); for (let x = 0; x < 40; x++) all += a(x, y) / 255; }
  for (let x = 0; x < 40; x++) foot += +(a(x, 53) > 40);
  t.wide = l > 2 && r > 2; t.floor = foot > 24; t.fill = all / 2240;
}

/** The cover without its words, and (`each`) every ink of it alone on nothing, the words last. */
async function inks(pack: HTMLElement, id: string, each: boolean, pic: (el: HTMLElement, px: number) => Promise<HTMLCanvasElement>, keep: (key: string, c: HTMLCanvasElement) => void) {
  const k = pack.cloneNode(true) as HTMLElement, host = pack.parentElement!, box = document.createElement("div");
  Object.assign(box.style, { position: "absolute", left: "0", top: "0", opacity: "0", pointerEvents: "none" });
  box.append(k); host.append(box);
  try {
    const svg = k.querySelector(".lp-body svg.L"), body = k.querySelector(".lp-body")!;
    let all: Element[];
    if (svg) { const top = [...svg.children].filter((e) => e.tagName !== "defs"); all = [...(top.length === 1 ? top[0] : svg).children].filter((e) => e.tagName !== "defs"); }
    else all = [...body.querySelectorAll(":scope > .absolute")];
    const words = all.filter((e) => e.tagName === "text" || !!e.textContent?.trim()), art = all.filter((e) => !words.includes(e)).map((e) => [e]);
    while (art.length > 6) art.splice(-2, 2, [...art.at(-2)!, ...art.at(-1)!]);
    const show = (on: Element[]) => all.forEach((e) => { (e as HTMLElement).style.visibility = on.includes(e) ? "visible" : "hidden"; });
    const still = k.querySelector<HTMLElement>(".lp-stripclip"); if (still) still.style.display = "none";
    k.querySelectorAll<HTMLElement>(".lp-ridge").forEach((e) => { e.style.display = "none"; });
    const flat = body as HTMLElement; flat.style.clipPath = "none";
    show(all.filter((e) => !words.includes(e)));
    const paper = getComputedStyle(flat).backgroundColor, a = await pic(k, 510), g = a.getContext("2d")!;
    g.globalCompositeOperation = "destination-over"; g.fillStyle = id === "plain" ? "#f3f1ec" : paper; g.fillRect(0, 0, a.width, a.height);
    keep(id + "-art", a);
    if (!each) return;
    flat.classList.remove("lp-paper"); flat.style.background = "none"; flat.style.setProperty("--n", "0");
    k.querySelectorAll<HTMLElement>("div.L").forEach((e) => { if (!all.includes(e)) e.style.display = "none"; });
    const sets = [...art, ...(words.length ? [words] : [])];
    for (let i = 0; i < sets.length; i++) { show(sets[i]); const c = await pic(k, 510); keep(`${id}-${i}`, c); }
  } finally { box.remove(); }
}
