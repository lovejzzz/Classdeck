"use client";
// zoom-safe: slotAt divides by the canvas's screen size over its layout size, which includes the page's zoom. (See lib/zoom.ts.)
// A card called up out loud, at the place on the course map the teacher pointed at: a magic mirror opens there (a line of
// light that widens into an arched glass), and as the assistant works it fills: what's in the glass takes shape as fast
// as the card is really being made. When the card lands in the lesson, the mirror glides onto it, turns into it, and it
// flashes into being. If no card comes (it asks first, or couldn't), the mirror says so, or closes back into a line.
import { useEffect, useRef, useState, useSyncExternalStore, type Ref } from "react";
import { createPortal } from "react-dom";
import { AssistantFace } from "../AssistantFace";
import { createHolo, HX, HY } from "./holo.js";
import "./mirror.css";

const W = 230, H = Math.round((W * 7) / 5), TOP = 78;

/** An empty place in a lesson on the course map, found from a point on the screen (where the mouse is). */
export type MapSlot = { course: string; lesson: string; lessonTitle?: string; after?: string; afterTitle?: string; before?: string; beforeTitle?: string; x: number; y: number };

const canvas = () => document.querySelector<HTMLElement>("[data-map-inner]");
const courseHere = () => location.pathname.match(/^\/teach\/([\w-]+)\/?$/)?.[1];
const cardsIn = (lesson: string) => [...document.querySelectorAll<HTMLElement>(`[data-node-lesson="${CSS.escape(lesson)}"]`)];

/** The place under this point, if it's on the course map, in (or beside) a lesson, and not on a card or a button. */
export function slotAt(cx: number, cy: number): MapSlot | null {
  const inner = canvas(), course = courseHere();
  if (!inner || !course) return null;
  const el = document.elementFromPoint(cx, cy);
  if (!el || !inner.parentElement?.parentElement?.contains(el) || el.closest("[data-node], button, a, input, textarea, select, [role=menu], .pop")) return null;
  // The lesson whose band the point is level with (the band may end before the empty space to its right).
  const band = [...inner.querySelectorAll<HTMLElement>("[data-lesson-band]")].find((b) => { const r = b.getBoundingClientRect(); return cy >= r.top && cy <= r.bottom; });
  if (!band) return null;
  const lesson = band.dataset.lessonBand!;
  const box = inner.getBoundingClientRect(), zoom = box.width / (inner.offsetWidth || 1);
  const all = cardsIn(lesson), top = Math.min(...all.map((n) => n.offsetTop));
  const row = all.filter((n) => n.offsetTop - top < 8).sort((a, b) => a.offsetLeft - b.offsetLeft);
  const left = row.filter((n) => { const r = n.getBoundingClientRect(); return r.left + r.width / 2 < cx; });
  const after = left.at(-1), before = after ? undefined : row[0];
  return { course, lesson, lessonTitle: band.dataset.lessonTitle, after: after?.dataset.node, afterTitle: after?.dataset.nodeTitle, before: before?.dataset.node, beforeTitle: before?.dataset.nodeTitle,
    x: (cx - box.left) / zoom, y: (cy - box.top) / zoom };
}
/** The place, said in words (for "this" and "here"). */
export const slotWords = (s: MapSlot) => `an empty place on the course map, in the lesson “${s.lessonTitle ?? "?"}”${s.after ? `, just after the card “${s.afterTitle}”` : s.before ? `, before its first card “${s.beforeTitle}”` : " (it has no cards yet)"}`;

// ——— What's being called up: one at a time, for the whole page. ———
type Phase = "open" | "forming" | "waiting" | "arrived" | "closing";
type Step = { text: string; past?: string; kind?: string; done: boolean };
type Face = { emoji?: string; svg?: string; color: string };
type Summon = { key: number; slot: MapSlot; known: string[]; phase: Phase; caption?: string; started: number; formed?: number; who?: string; face?: Face; steps: Step[]; /** Several cards at once: follow-ups of a card's answers (from), or side by side in a row. */ fan?: { from?: string; n: number } };
let now: Summon | null = null;
const subs = new Set<() => void>();
// (On a computer trying it out: what's being called up now, to look at.)
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") (window as unknown as { qhMirrorNow: unknown }).qhMirrorNow = () => now;
const put = (s: Summon | null) => { now = s; subs.forEach((f) => f()); if (!s || s.phase === "closing") setFanRoom(null); };
const useSummon = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => now, () => null);
let keys = 0;

// ——— Room on the map for follow-ups being made: the map lays them out (as empty places) where they'll hang. ———
export type FanRoom = { from: string; n: number } | null;
let fanRoom: FanRoom = null;
const roomSubs = new Set<() => void>();
function setFanRoom(r: FanRoom) { if (r?.from !== fanRoom?.from || r?.n !== fanRoom?.n) { fanRoom = r; roomSubs.forEach((f) => f()); } }
/** For the course map: the follow-ups being made now, if any (it leaves their places empty under their card). */
export const useFanRoom = () => useSyncExternalStore((f) => { roomSubs.add(f); return () => roomSubs.delete(f); }, () => fanRoom, () => null);

/** A card is asked for at this place: the mirror opens. Its key, for what comes after. */
export function beginSummon(slot: MapSlot, who: string, face?: Face, known?: string[], fan?: Summon["fan"]): number {
  const key = ++keys;
  put({ key, slot, known: known ?? cardsIn(slot.lesson).map((n) => n.dataset.node!), phase: "open", started: Date.now(), who, face, steps: [], caption: `${who} is listening…`, ...(fan ? { fan } : {}) });
  setFanRoom(fan?.from ? { from: fan.from, n: fan.n } : null);
  seenNow(true);
  return key;
}
/** What the assistant is doing now (its live steps): the glass fills as it builds. */
export function summonLive(key: number, live: { steps?: Step[] } | null) {
  if (!now || now.key !== key || now.phase === "arrived" || now.phase === "closing") return;
  const step = live?.steps?.at(-1);
  const building = live?.steps?.some((x) => x.kind === "did" || /\b(add|mak|writ|build|draw)/i.test(x.text));
  // (More cards than were asked for at the pointed place: as many holograms, side by side.)
  // (How many: the cards in the call itself; its words, "Adding 3 cards", only when that isn't sent.)
  const many = Math.max(0, ...(live?.steps ?? []).map((x) => (x as Worked).on?.from ? 0 : (x as Worked).on?.count ?? Number(/^Adding (\d+) cards\b/.exec(x.text)?.[1] ?? 0)));
  if (many > (now.fan?.n ?? 1) && !now.fan?.from) put({ ...now, fan: { n: Math.min(6, many) } });
  put({ ...now, caption: step?.text ?? now.caption, steps: live?.steps?.length ? live.steps : now.steps, ...(building && now.phase === "open" ? { phase: "forming" as const, formed: Date.now() } : {}) });
}
/** Its answer is in: a card that was made lands any moment; one waiting for an OK waits; otherwise the mirror closes. */
export function summonAnswered(key: number, waitsForOk: boolean) {
  if (!now || now.key !== key || now.phase === "arrived") return;
  if (waitsForOk) return put({ ...now, phase: "waiting", caption: "Waiting for your OK, in the Inbox" });
  // (The course reaches the page a moment after the answer: a little longer before giving up on it.)
  setTimeout(() => { if (now?.key === key && now.phase !== "arrived") closeSummon(key); }, 6000);
}
/** Nothing's coming: the mirror closes back into a line of light. */
export function closeSummon(key?: number) {
  if (!now || (key !== undefined && now.key !== key) || now.phase === "arrived") return;
  const k = now.key;
  put({ ...now, phase: "closing" });
  setTimeout(() => { if (now?.key === k) put(null); }, 2300);
}

// ——— Cards she makes without a place pointed at (asked in writing, or out loud without pointing) ———
type Worked = { text: string; kind?: string; done: boolean; past?: string; on?: { course?: string; lesson?: string; card?: string; from?: string; count?: number } };
let mine: number | null = null;
/** A step that makes cards on the map: adding some (however she words it), or drawing some for them to look at. */
const makes = (x: Worked) => /^(Adding (\d+|a|an|one|two|three|four|five|six|some) (\w+ )?cards?\b|Drawing .+ for you to look at)/i.test(x.text) || (x.kind === "did" && (x.on?.count ?? 0) > 1);
const begun = new Set<string>();
/** A step, told apart from another with the same words ("Adding 1 card to Lesson 2", twice): by its place in her work. */
const stepKey = (steps: Worked[], x: Worked) => `${x.on?.lesson}|${steps.indexOf(x)}|${x.text}`;
/** Holograms that already have their first card's step (any more for that lesson are extra ones beside it). */
const covered = new Set<number>();
// The cards on the map when she started (she often adds one before her step saying so reaches the page).
let before: Map<string, string[]> | null = null;
const snapshot = () => { const m = new Map<string, string[]>(); document.querySelectorAll<HTMLElement>("[data-node-lesson]").forEach((n) => { const l = n.dataset.nodeLesson!; m.set(l, [...(m.get(l) ?? []), n.dataset.node!]); }); return m; };
if (typeof window !== "undefined") window.addEventListener("olive-starts", () => { before = snapshot(); });
/** The place at the end of a lesson on this map (where a card added to it goes). */
function slotAtEnd(course: string, lesson: string): MapSlot | null {
  const inner = canvas();
  if (!inner || courseHere() !== course) return null;
  const band = inner.querySelector<HTMLElement>(`[data-lesson-band="${CSS.escape(lesson)}"]`);
  if (!band) return null;
  const all = cardsIn(lesson), top = Math.min(...all.map((n) => n.offsetTop));
  const row = all.filter((n) => n.offsetTop - top < 8).sort((a, b) => a.offsetLeft - b.offsetLeft);
  const last = row.at(-1);
  return { course, lesson, lessonTitle: band.dataset.lessonTitle, after: last?.dataset.node, afterTitle: last?.dataset.nodeTitle,
    x: last ? last.offsetLeft + last.offsetWidth + 28 + W / 2 : band.offsetLeft + 24 + W / 2, y: band.offsetTop + TOP };
}
/** More cards for the lesson being built while it's still being built (one call each): more holograms beside it. Cards
 *  made elsewhere, or once it's landed, wait for it to finish and get their own. */
function growWith(steps: Worked[]) {
  if (!now || now.phase === "arrived" || now.phase === "closing") return;
  const fresh = steps.filter((x) => x.on?.lesson === now!.slot.lesson && makes(x) && !begun.has(stepKey(steps, x)));
  if (!fresh.length) return;
  fresh.forEach((x) => begun.add(stepKey(steps, x)));
  // (A hologram called up where they pointed: the first of these is its own card.)
  const more = fresh.slice(covered.has(now.key) ? 0 : 1).reduce((n, x) => n + (x.on?.count ?? 1), 0);
  covered.add(now.key);
  if (more > 0 && !now.fan?.from) put({ ...now, fan: { n: Math.min(6, (now.fan?.n ?? 1) + more) } });
}
/** Her work as it goes (any request): when she starts adding a card to a lesson on the map in front of you, the
 *  hologram opens at that lesson's end and builds it as she does, the same as a card called up at a pointed place. */
export function followWork(who: string, face: Face | undefined, on: boolean, steps: Worked[]) {
  if (mine !== null && (!now || now.key !== mine)) mine = null;
  if (mine !== null) {
    if (on) { growWith(steps); return summonLive(mine, { steps }); }
    // Her answer is in: drawn for you to look at first, it waits for your press; added, it lands.
    summonAnswered(mine, steps.some((x) => x.kind === "ask" && /^(Drawing|Asking you: add)/.test(x.text)));
    mine = null; begun.clear(); covered.clear(); before = null;
    return;
  }
  if (!on) { begun.clear(); covered.clear(); before = null; return; }
  before ??= snapshot();
  // (A hologram already making it, called up where they pointed: hers too, so none starts again once it lands.)
  if (summoning() || now) { growWith(steps); return; }
  const s = steps.find((x) => x.on?.lesson && x.on.course && makes(x) && !begun.has(stepKey(steps, x)));
  if (!s) return;
  // (One already done, while another was being built: its card is in, with nothing left to show being made.)
  if (s.done && covered.size) { begun.add(stepKey(steps, s)); return; }
  if (covered.size) before = snapshot();
  begun.add(stepKey(steps, s));
  const slot = slotAtEnd(s.on!.course!, s.on!.lesson!);
  if (!slot) return;
  // (Follow-ups of a card's answers: made together, under it, each wired to its answer.)
  const many = s.on!.count ?? Number(/^Adding (\d+) cards\b/.exec(s.text)?.[1] ?? 1);
  const fan = s.on!.from && (s.on!.count ?? 0) > 0 && document.querySelector(`[data-node="${CSS.escape(s.on!.from)}"]`) ? { from: s.on!.from, n: s.on!.count! } : many > 1 ? { n: Math.min(6, many) } : undefined;
  mine = beginSummon(slot, who, face, before?.get(slot.lesson) ?? [], fan);
  covered.add(mine);
  summonLive(mine, { steps });
}

/** A card is coming out of the pointed mirror (the mirror shows it, not the swap). */
export const summoning = () => !!now && now.phase !== "closing";

// ——— Whether its tab (the steps, over the card) is on screen: when it is, her face up top only says where she's at. ———
export type Seen = { seen: boolean; dir?: "up" | "down" | "left" | "right" };
let seen: Seen = { seen: true };
const seenSubs = new Set<() => void>();
let unseenSoon: ReturnType<typeof setTimeout> | undefined;
/** (Gone off screen: said a moment later, so scrolling past doesn't flicker; back on screen: at once.) */
function seenNow(on: boolean, dir?: Seen["dir"]) {
  clearTimeout(unseenSoon);
  const pub = (v: Seen) => { if (v.seen !== seen.seen || v.dir !== seen.dir) { seen = v; seenSubs.forEach((f) => f()); } };
  if (on) pub({ seen: true });
  else unseenSoon = setTimeout(() => pub({ seen: false, dir }), 300);
}
const quoted = (t: string) => [...t.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
/** The card she's at, for the tag under her face: its name and colour, whether what she's doing there shows on screen
 *  (if not, which way it is), and how to get back to it. */
export type WorkTag = { title: string; tint?: string; seen: boolean; dir?: Seen["dir"]; go?: (push: (url: string) => void) => void };

// (Working on a card that's already there: Presence says which, and whether her bubble on it is on screen.)
let cardWork: WorkTag | null = null, pending: WorkTag | null = null, cardSoon: ReturnType<typeof setTimeout> | undefined;
const cardSubs = new Set<() => void>();
export function setCardWork(w: WorkTag | null) {
  const same = (a: WorkTag | null, b: WorkTag | null) => a === b || (!!a && !!b && a.title === b.title && a.tint === b.tint && a.seen === b.seen && a.dir === b.dir);
  const pub = (v: WorkTag | null) => { if (!same(v, cardWork)) { cardWork = v; cardSubs.forEach((f) => f()); } };
  if (w && !w.seen && cardWork?.seen && cardWork.title === w.title) { if (!cardSoon) cardSoon = setTimeout(() => { cardSoon = undefined; pub(pending); }, 300); pending = w; return; }
  clearTimeout(cardSoon); cardSoon = undefined;
  pub(w);
}

/** Where she's at, for under her face: a card being made (its name, once a step says it) or one she's working on. */
export function useWorkTag(): WorkTag | null {
  const s = useSummon();
  const v = useSyncExternalStore((f) => { seenSubs.add(f); return () => seenSubs.delete(f); }, () => seen, () => seen);
  const c = useSyncExternalStore((f) => { cardSubs.add(f); return () => cardSubs.delete(f); }, () => cardWork, () => null);
  if (!s || s.phase === "closing" || s.phase === "arrived") return s ? null : c;
  const lesson = s.slot.lessonTitle;
  // (Not the teacher's own words, said back: "Heard you: “…”".)
  const named = s.steps.filter((x) => /^(Drawing|Drew|Chang\w+ the card|Chang\w+ the picture on|Mak\w+ a video for) “/.test(x.past ?? x.text)).flatMap((x) => quoted(x.past ?? x.text)).filter((q) => !q.endsWith("…")).filter((q) => q !== lesson && q !== s.slot.afterTitle && q !== s.slot.beforeTitle).at(-1);
  // (Its tab is only on the map: on another tab or page, it's not on screen.)
  const onMap = courseHere() === s.slot.course && !!canvas();
  return { title: named ?? (lesson ? `A new card in “${lesson}”` : "A new card"), seen: onMap && v.seen, dir: onMap ? v.dir : undefined, go: goToSummon };
}
/** Back to the card she's making: on the map, scrolled to it. */
export function goToSummon(go: (url: string) => void) {
  if (!now) return;
  const el = document.querySelector<HTMLElement>(".mirror");
  if (el && courseHere() === now.slot.course) el.scrollIntoView({ block: "center", inline: "center", behavior: still() ? "auto" : "smooth" });
  else go(`/teach/${now.slot.course}`);
}

/**
 * Where the card being made stands: in a real gap in its lesson's row, right after the card it follows (or where the
 * first card is, when it comes first), never over a card. The cards after it step aside to make that room.
 */
function placeOf(host: HTMLElement, s: Summon): { x: number; y: number; push: string[]; by: number } {
  const band = host.querySelector<HTMLElement>(`[data-lesson-band="${CSS.escape(s.slot.lesson)}"]`);
  const all = s.known.map((id) => host.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)).filter((n): n is HTMLElement => !!n);
  const top = all.length ? Math.min(...all.map((n) => n.offsetTop)) : (band?.offsetTop ?? s.slot.y - H / 2) + TOP;
  const row = all.filter((n) => n.offsetTop - top < 8).sort((a, b) => a.offsetLeft - b.offsetLeft);
  const minX = (band?.offsetLeft ?? 0) + 24;
  // (The card is already in the lesson, still hidden: its own place is the gap, and nothing needs to move.)
  const fresh = cardsIn(s.slot.lesson).filter((n) => !s.known.includes(n.dataset.node!)).sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft)[0];
  if (fresh) return { x: fresh.offsetLeft, y: fresh.offsetTop, push: [], by: 0 };
  // (The space between cards in the row, as the map lays them out.)
  const gap = row.length > 1 ? Math.max(16, Math.min(80, row[1].offsetLeft - row[0].offsetLeft - row[0].offsetWidth)) : 28;
  const after = s.slot.after ? row.find((n) => n.dataset.node === s.slot.after) : undefined;
  const before = !after && s.slot.before ? row.find((n) => n.dataset.node === s.slot.before) : undefined;
  const x = after ? after.offsetLeft + after.offsetWidth + gap : before ? before.offsetLeft : row.length && !s.slot.before ? row.at(-1)!.offsetLeft + row.at(-1)!.offsetWidth + gap : Math.max(minX, s.slot.x - W / 2);
  const push = row.filter((n) => n.offsetLeft >= x - 1).map((n) => n.dataset.node!);
  return { x, y: top, push, by: W + gap };
}
/** New cards kept out of sight till the light turns them real (by a rule: the map may draw them afresh meanwhile). */
function hideCards(ids: string[]) {
  let el = document.getElementById("mirror-hide");
  if (!el) { el = document.createElement("style"); el.id = "mirror-hide"; document.head.appendChild(el); }
  el.textContent = ids.map((id) => `[data-node="${CSS.escape(id)}"]{opacity:0!important}`).join("");
}
/** The cards after the gap, moved aside (by a rule, as the map may draw them afresh): "" puts them back. */
function makeRoom(ids: string[], by: number) {
  let el = document.getElementById("mirror-room");
  if (!el) { el = document.createElement("style"); el.id = "mirror-room"; document.head.appendChild(el); }
  const motion = still() ? "" : "transition:translate .45s cubic-bezier(.2,.7,.2,1);";
  el.textContent = ids.length ? `[data-node]{${motion}}` + ids.map((id) => `[data-node="${CSS.escape(id)}"]{translate:${by}px 0!important}`).join("") : "";
}

type Holo = { begin(lesson?: string): void; live(steps: Step[]): void; answered(ok: boolean): void; arrived(card: { title?: string; color?: string[] }): void; close(): void; size(w: number, h: number): void; destroy(): void };

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The mirror, drawn into the course map (so it moves and zooms with it). On every teacher page; shows only on the map. */
export function Mirror() {
  const s = useSummon();
  return s?.fan ? <MirrorFan key={s.key} s={s} /> : <MirrorOne />;
}

/**
 * Follow-up cards being made (one for each answer of a card): a hologram for each, all at once, where they'll hang
 * under the card, each wired from its answer. As the cards land, each hologram glides onto its own and turns into it.
 */
function MirrorFan({ s }: { s: Summon }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [clock, tick] = useState(0);
  const [to, setTo] = useState<{ x: number; y: number; h: number }[] | null>(null);
  const n = s.fan!.n;
  const glass = useRef<(HTMLCanvasElement | null)[]>([]);
  const holos = useRef<Holo[]>([]);
  const landed = useRef<HTMLElement[]>([]);
  const tab = useRef<HTMLDivElement>(null);
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const firstIn = useRef<number | null>(null);
  const [plain, setPlain] = useState(() => typeof window !== "undefined" && still());
  useEffect(() => {
    const find = () => setHost(now && courseHere() === now.slot.course ? canvas() : null);
    find();
    const t = setInterval(() => { find(); tick(Date.now()); }, 400);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!host || plain) return;
    const made: Holo[] = [];
    for (let i = 0; i < n; i++) {
      const cv = glass.current[i];
      if (!cv) continue;
      const h = createHolo(cv, {
        solid: (ms: number) => {
          const node = landed.current[i];
          const el = node && (node.isConnected ? node : document.querySelector<HTMLElement>(`[data-node="${CSS.escape(node.dataset.node!)}"]`));
          if (i === 0) hideCards([]);
          el?.animate([{ clipPath: "inset(100% 0 0 0 round 14px)" }, { clipPath: "inset(0 0 0 0 round 14px)" }], { duration: ms, easing: "cubic-bezier(.45,0,.55,1)" });
        },
        after: () => { if (i === 0 && now?.key === s.key && now.phase === "arrived") { setTo(null); put(null); } },
      }) as Holo | null;
      if (!h) { made.forEach((x) => x.destroy()); setPlain(true); return; }
      h.begin(s.slot.lessonTitle);
      if (s.steps.length) h.live(s.steps);
      made.push(h);
    }
    holos.current = made;
    return () => { made.forEach((x) => x.destroy()); holos.current = []; };
  }, [host, plain]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!host) return;
    const zoom = host.getBoundingClientRect().width / (host.offsetWidth || 1);
    const k = Math.min(2.5, (devicePixelRatio || 1) * zoom);
    holos.current.forEach((h) => h.size(2 * HX * W * k, 2 * HY * W * k));
  });
  const steps = s.steps, phase = s.phase;
  useEffect(() => { holos.current.forEach((h) => h.live(steps)); }, [steps]);
  useEffect(() => { if (phase === "waiting") holos.current.forEach((h) => h.answered(true)); else if (phase === "closing") holos.current.forEach((h) => h.close()); }, [phase]);
  // The cards landing: each hologram to its own (in the order the map puts them, left to right).
  useEffect(() => {
    if (!host || s.phase === "arrived" || s.phase === "closing") return;
    const look = () => {
      const fresh = cardsIn(s.slot.lesson).filter((x) => !s.known.includes(x.dataset.node!)).sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft);
      if (!fresh.length || !now || now.key !== s.key) return;
      hideCards(fresh.map((x) => x.dataset.node!));
      // (They're in: the empty places they had go, so the map doesn't hold room for them twice; each hologram stands
      // where its card is, and goes on being built there.)
      setFanRoom(null);
      const at = fresh.slice(0, n).map((x) => ({ x: x.offsetLeft, y: x.offsetTop, h: x.offsetHeight }));
      setTo((was) => (was && was.length === at.length && was.every((p, i) => p.x === at[i].x && p.y === at[i].y && p.h === at[i].h) ? was : at));
      // (All of them in, and seen being built for a moment first.)
      firstIn.current ??= Date.now();
      const wait = Math.max(holos.current.length ? 3500 - (Date.now() - s.started) : 0, fresh.length < n && Date.now() - firstIn.current < 2500 ? 600 : 0);
      if (wait > 0) { clearTimeout(later.current); later.current = setTimeout(look, wait); return; }
      // (Fewer came than were being made: the holograms left over go out.)
      for (let i = fresh.length; i < n; i++) holos.current[i]?.close();
      put({ ...now, phase: "arrived" });
      const mine = fresh.slice(0, n);
      landed.current = mine;
      setTo(mine.map((x) => ({ x: x.offsetLeft, y: x.offsetTop, h: x.offsetHeight })));
      mine[0]?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: still() ? "auto" : "smooth" });
      const glide = still() ? 0 : 760;
      if (holos.current.length) {
        mine.forEach((x, i) => setTimeout(() => holos.current[i]?.arrived({ title: x.dataset.nodeTitle }), Math.max(0, glide - 350) + i * 120));
        setTimeout(() => { hideCards([]); if (now?.key === s.key) { setTo(null); put(null); } }, glide + 6000);
      } else {
        setTimeout(() => { hideCards([]); mine.forEach((x, i) => x.animate([{ opacity: 0, transform: "scale(.94)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: i * 120 })); }, glide);
        setTimeout(() => { setTo(null); if (now?.key === s.key) put(null); }, glide + 1200);
      }
    };
    look();
    const mo = new MutationObserver(look);
    mo.observe(host, { childList: true, subtree: true });
    return () => { mo.disconnect(); clearTimeout(later.current); };
  }, [host, s, n]);
  // Side by side in a row (not follow-ups): room made in the row for all of them while they're made.
  const from = s.fan!.from;
  const row = !from && host && s.phase !== "arrived" && s.phase !== "closing" && !to ? placeOf(host, s) : null;
  const inRow = !from && host && !to ? cardsIn(s.slot.lesson).some((x) => !s.known.includes(x.dataset.node!)) : false;
  const roomKey = row && !inRow ? `${row.push.join()}|${row.by * n}` : "";
  useEffect(() => {
    if (from) return;
    if (!roomKey) { makeRoom([], 0); return; }
    const [ids, by] = roomKey.split("|");
    makeRoom(ids ? ids.split(",") : [], Number(by));
  }, [roomKey, from]);
  useEffect(() => () => { hideCards([]); if (!from) makeRoom([], 0); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!host) return null;
  // Where they hang: follow-ups in a row under the card, as the map lays out the cards a card deals; others side by side
  // where they were asked for.
  const parent = from ? host.querySelector<HTMLElement>(`[data-node="${CSS.escape(from)}"]`) : null;
  if (from && !parent) return null;
  const base = row ?? (from ? null : placeOf(host, s));
  const box = host.getBoundingClientRect(), zoom = box.width / (host.offsetWidth || 1);
  // (The map's empty places for them; failing those, a row under the card.)
  const holes = [...host.querySelectorAll<HTMLElement>("[data-ghost-spot]")].sort((a, b) => Number(a.dataset.ghostSpot) - Number(b.dataset.ghostSpot));
  // (The cards may be in already, hidden: then their own places, from the first moment.)
  const inNow = to ? [] : cardsIn(s.slot.lesson).filter((x) => !s.known.includes(x.dataset.node!)).sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft);
  const spots = Array.from({ length: n }, (_, i) => to?.[i] ?? (inNow[i] ? { x: inNow[i].offsetLeft, y: inNow[i].offsetTop, h: inNow[i].offsetHeight } : holes[i] ? { x: holes[i].offsetLeft, y: holes[i].offsetTop, h: holes[i].offsetHeight } : parent ? { x: parent.offsetLeft + i * (W + 64), y: parent.offsetTop + parent.offsetHeight + 84, h: H } : { x: base!.x + i * base!.by, y: base!.y, h: H }));
  // Each answer's dot on the card, where its wire starts.
  const dots = !parent ? [] : [...parent.querySelectorAll<HTMLElement>("[aria-label^='Deal a card for answer']")].map((d) => { const r = d.getBoundingClientRect(); return { x: (r.left + r.width / 2 - box.left) / zoom, y: (r.top + r.height / 2 - box.top) / zoom }; });
  const t = Math.max(clock, s.started), age = (t - s.started) / 1000, built = s.formed ? Math.max(0, t - s.formed) / 1000 : 0;
  const p = s.phase === "arrived" ? 1 : s.phase === "closing" ? 0 : s.formed ? 0.45 + 0.47 * (1 - Math.exp(-built / 6)) : 0.12 + 0.33 * (1 - Math.exp(-age / 6));
  return createPortal(
    <>
      {parent && <svg className="mirror-wires" data-phase={s.phase} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, overflow: "visible", pointerEvents: "none", zIndex: 29 }}>
        {spots.map((sp, i) => {
          const d = dots[i] ?? { x: parent.offsetLeft + parent.offsetWidth, y: parent.offsetTop + parent.offsetHeight / 2 };
          const gx = sp.x + W / 2, gy = sp.y, mid = Math.max(d.y + 20, gy - 34);
          return <path key={i} d={`M${d.x},${d.y} H${d.x + 18} V${mid} H${gx} V${gy}`} />;
        })}
      </svg>}
      {spots.map((sp, i) => (
        <div key={i} className="mirror" data-holo={plain ? undefined : ""} data-phase={s.phase} style={{ left: sp.x, top: sp.y, width: W, height: sp.h, ["--p" as string]: p.toFixed(3), transitionDelay: `${i * 90}ms` }}>
          {!plain && <canvas ref={(el) => { glass.current[i] = el; }} className="mirror-holo" aria-hidden="true" style={{ left: -(HX - 0.5) * W, top: -(HY - 0.7) * W, width: 2 * HX * W, height: 2 * HY * W }} />}
          {plain && <span className="mirror-frame" aria-hidden="true"><span className="mirror-glass"><span className="mirror-card"><span className="mirror-card-art" /><i /><i /><i style={{ width: "48%" }} /></span></span></span>}
          {i === 0 && <MirrorTab ref={tab} s={s} p={p} />}
        </div>
      ))}
    </>,
    host,
  );
}

function MirrorOne() {
  const s = useSummon();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [clock, tick] = useState(0);
  const [to, setTo] = useState<{ x: number; y: number; h: number } | null>(null);
  const [flash, setFlash] = useState(false);
  const hidden = useRef<string[]>([]);
  const arrivedCards = useRef<HTMLElement[]>([]);
  // (Kept out of sight by a rule, not on the element: the map may draw the card afresh while it waits.)
  const hide = (ids: string[]) => {
    hidden.current = ids;
    let el = document.getElementById("mirror-hide");
    if (!el) { el = document.createElement("style"); el.id = "mirror-hide"; document.head.appendChild(el); }
    el.textContent = ids.map((id) => `[data-node="${CSS.escape(id)}"]{opacity:0!important}`).join("");
  };
  const unhide = () => { hidden.current = []; const el = document.getElementById("mirror-hide"); if (el) el.textContent = ""; };
  const later = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tab = useRef<HTMLDivElement>(null);
  const key = s?.key;
  // The hologram it's built in (WebGL); without it (an old browser, reduced motion), the plain mirror.
  const glass = useRef<HTMLCanvasElement>(null);
  const holo = useRef<Holo | null>(null);
  const [plain, setPlain] = useState(() => typeof window !== "undefined" && still());
  // The map, while this course's is on screen (it comes and goes with its tab).
  useEffect(() => {
    if (!key) return;
    const find = () => setHost(now && courseHere() === now.slot.course ? canvas() : null);
    find();
    const t = setInterval(() => { find(); tick(Date.now()); }, 400);
    return () => clearInterval(t);
  }, [key]);
  useEffect(() => {
    const cv = glass.current;
    if (!key || !host || !cv || holo.current) return;
    const h = createHolo(cv, {
      // The second beam starts up the card: the real one shows under it, from the bottom up.
      solid: (ms: number) => {
        unhide();
        arrivedCards.current.map((n) => (n.isConnected ? n : document.querySelector<HTMLElement>(`[data-node="${CSS.escape(n.dataset.node!)}"]`))).forEach((n) => n?.animate([{ clipPath: "inset(100% 0 0 0 round 14px)" }, { clipPath: "inset(0 0 0 0 round 14px)" }], { duration: ms, easing: "cubic-bezier(.45,0,.55,1)" }));
      },
      after: () => { if (now?.key === key && now.phase === "arrived") { setTo(null); put(null); } },
    }) as Holo | null;
    if (!h) { setPlain(true); return; }
    holo.current = h;
    h.begin(now?.slot.lessonTitle);
    if (now?.steps.length) h.live(now.steps);
    return () => { h.destroy(); holo.current = null; };
  }, [key, host]);
  // Its size: sharp at the map's zoom.
  useEffect(() => {
    const h = holo.current;
    if (!h || !host) return;
    const zoom = host.getBoundingClientRect().width / (host.offsetWidth || 1);
    const k = Math.min(2.5, (devicePixelRatio || 1) * zoom);
    h.size(2 * HX * W * k, 2 * HY * W * k);
  });
  // What it hears: her steps as they come, her answer, nothing coming.
  const steps = s?.steps, phase = s?.phase;
  useEffect(() => { if (steps) holo.current?.live(steps); }, [steps]);
  useEffect(() => { if (phase === "waiting") holo.current?.answered(true); else if (phase === "closing") holo.current?.close(); }, [phase]);

  // The card arriving: seen the moment the map draws it (before it's painted, so it doesn't pop in under the mirror).
  useEffect(() => {
    if (!host || !s || s.phase === "arrived" || s.phase === "closing") return;
    const look = () => {
      const fresh = cardsIn(s.slot.lesson).filter((n) => !s.known.includes(n.dataset.node!));
      if (!fresh.length || !now || now.key !== s.key) return;
      const first = fresh.sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft)[0];
      if (!hidden.current.length) { hide(fresh.map((n) => n.dataset.node!)); makeRoom([], 0); }
      // (Made before it had been seen being built: built for a moment first, hidden till then.)
      const wait = holo.current ? 3500 - (Date.now() - s.started) : 0;
      if (wait > 0) { clearTimeout(later.current); later.current = setTimeout(look, wait); return; }
      // (The map now lays the cards out with it: the room made for it goes at once, so nothing moves twice.)
      makeRoom([], 0);
      put({ ...now, phase: "arrived" });
      setTo({ x: first.offsetLeft, y: first.offsetTop, h: first.offsetHeight });
      first.scrollIntoView({ block: "nearest", inline: "nearest", behavior: still() ? "auto" : "smooth" });
      const glide = still() ? 0 : 760;
      const h = holo.current;
      if (h) {
        // The hologram glides onto it, and turns into it (the real card shows as the second beam goes up).
        arrivedCards.current = fresh;
        const tint = [...first.querySelectorAll<HTMLElement>("div")].map((d) => getComputedStyle(d).backgroundColor).find((c) => c && !/^rgba?\(255, 255, 255|rgba\(0, 0, 0, 0\)|transparent/.test(c));
        setTimeout(() => h.arrived({ title: first.dataset.nodeTitle, color: tint ? [tint, tint] : undefined }), Math.max(0, glide - 350));
        setTimeout(() => { unhide(); if (now?.key === s.key) { setTo(null); put(null); } }, glide + 6000);
        return;
      }
      setTimeout(() => {
        setFlash(true);
        unhide();
        fresh.forEach((n, i) => n.animate(still() ? [{ opacity: 0 }, {}] : [
          { opacity: 0, filter: "blur(10px) brightness(2.6) saturate(.4)", transform: "scale(.94)" },
          { opacity: 1, filter: "blur(0) brightness(1.7) saturate(1.1)", transform: "scale(1.045)", offset: 0.45 },
          { filter: "none", transform: "none" },
        ], { duration: still() ? 300 : 1100, delay: i * 140, easing: "cubic-bezier(.2,.7,.2,1)" }));
      }, glide);
      setTimeout(() => { setFlash(false); setTo(null); if (now?.key === s.key) put(null); }, glide + 1900);
    };
    look();
    const mo = new MutationObserver(look);
    mo.observe(host, { childList: true, subtree: true });
    return () => { mo.disconnect(); clearTimeout(later.current); };
  }, [host, s]);
  // Its tab on screen or not (half of it, under the page's header): for her face up top.
  const shown = !!(s && host);
  useEffect(() => {
    const el = tab.current;
    if (!shown || !el) return;
    const top = Math.round(document.querySelector("header")?.getBoundingClientRect().bottom ?? 0);
    const io = new IntersectionObserver(([e]) => {
      if (e.intersectionRatio >= 0.5) return seenNow(true);
      const r = e.boundingClientRect, h = innerHeight, w = innerWidth;
      seenNow(false, r.bottom < top + h * 0.1 ? "up" : r.top > h * 0.9 ? "down" : r.right < w / 2 ? "left" : r.left > w / 2 ? "right" : r.top < h / 2 ? "up" : "down");
    }, { rootMargin: `-${top}px 0px 0px 0px`, threshold: [0, 0.25, 0.5, 0.75, 1] });
    io.observe(el);
    return () => { io.disconnect(); seenNow(false); };
  }, [shown, key]);
  // Room for it in the row, while it's being made (once it lands, the map lays the cards out with it in its place).
  const making = !!(s && host && s.phase !== "arrived" && s.phase !== "closing");
  const room = s && host && making ? placeOf(host, s) : null;
  const roomKey = room ? `${room.push.join()}|${room.by}` : "";
  useEffect(() => {
    if (!roomKey) { makeRoom([], 0); return; }
    const [ids, by] = roomKey.split("|");
    makeRoom(ids ? ids.split(",") : [], Number(by));
  }, [roomKey]);
  // Leaving before it's done: nothing is left hidden or moved aside.
  useEffect(() => () => { unhide(); makeRoom([], 0); }, []);
  if (!s || !host) return null;

  // Where it stands: in the gap made for it in the lesson's row; then on the card it became.
  const place = room ?? placeOf(host, s);
  const at = to ?? { x: place.x, y: place.y, h: H };
  // How far it's come: a little while it reads and thinks; most of the way while it builds; whole when it lands.
  const t = Math.max(clock, s.started), age = (t - s.started) / 1000, built = s.formed ? Math.max(0, t - s.formed) / 1000 : 0;
  const p = s.phase === "arrived" ? 1 : s.phase === "closing" ? 0 : s.formed ? 0.45 + 0.47 * (1 - Math.exp(-built / 6)) : 0.12 + 0.33 * (1 - Math.exp(-age / 6));
  return createPortal(
    <div className="mirror" data-holo={plain ? undefined : ""} data-phase={s.phase} data-flash={flash || undefined} aria-live="polite"
      style={{ left: at.x, top: at.y, width: W, height: at.h, ["--p" as string]: p.toFixed(3) }}>
      {!plain && <canvas ref={glass} className="mirror-holo" aria-hidden="true"
        style={{ left: -(HX - 0.5) * W, top: -(HY - 0.7) * W, width: 2 * HX * W, height: 2 * HY * W }} />}
      {plain && <>
        <span className="mirror-halo" aria-hidden="true" />
        <span className="mirror-frame" aria-hidden="true">
          <span className="mirror-rim" />
          <span className="mirror-glass">
            <span className="mirror-swirl" />
            <span className="mirror-blob mirror-blob-a" /><span className="mirror-blob mirror-blob-b" />
            <span className="mirror-ripple" /><span className="mirror-ripple" style={{ animationDelay: "1.1s" }} /><span className="mirror-ripple" style={{ animationDelay: "2.2s" }} />
            {/* The card taking shape in the glass. */}
            <span className="mirror-card"><span className="mirror-card-art" /><i /><i /><i style={{ width: "48%" }} /><i style={{ width: "70%" }} /></span>
            <span className="mirror-sheen" />
          </span>
          {Array.from({ length: 16 }, (_, i) => <span key={i} className="mirror-mote" style={{ ["--mx" as string]: `${(i * 37) % 100}%`, ["--md" as string]: `${(i * 0.43) % 3.2}s`, ["--ms" as string]: `${2.4 + ((i * 7) % 5) * 0.35}s` }} />)}
        </span>
        {flash && <span className="mirror-burst" aria-hidden="true"><span className="mirror-bloom" /><span className="mirror-ring" /><span className="mirror-glint" />
          {Array.from({ length: 14 }, (_, i) => <span key={i} className="mirror-spark" style={{ ["--a" as string]: `${i * (360 / 14) + (i % 2) * 9}deg`, ["--r" as string]: `${120 + (i % 4) * 34}px` }} />)}</span>}
      </>}
      <MirrorTab ref={tab} s={s} p={p} />
    </div>,
    host,
  );
}

/** Its tab, on top of it: her face and name, how far it's come, and her last three steps rolling up. */
function MirrorTab({ s, p, ref }: { s: Summon; p: number; ref: Ref<HTMLDivElement> }) {
  // (Once it's landed, everything she did is done.)
  const over = s.phase === "arrived";
  const rows: { k: string; text: string; done: boolean }[] = s.steps.map((x, i) => ({ k: `${i}`, text: x.done || over ? (x.past ?? x.text) : x.text, done: x.done || over }));
  if (!rows.length) rows.push({ k: "c", text: s.caption ?? "Listening…", done: false });
  if (s.phase === "waiting") rows.push({ k: "w", text: "Waiting for your OK, in the Inbox", done: false });
  if (s.phase === "arrived") rows.push({ k: "a", text: "Here it is", done: true });
  const cells = Math.round(p * 5);
  return (
    <div ref={ref} className="mirror-tab" role="status">
      <div className="mirror-tab-head">
        {s.face && <span className="mirror-tab-face"><AssistantFace face={s.face} size={16} mood="working" /></span>}
        <b>{s.who}</b>
        <span className="mirror-tab-bar" aria-label={`${Math.round(p * 100)}%`}>{"▮".repeat(cells)}{"▯".repeat(5 - cells)} {Math.round(p * 100)}%</span>
      </div>
      <div className="mirror-tab-rows">
        {rows.slice(-3).map((r) => <div key={r.k + r.text} className={r.done ? "mirror-tab-done" : "mirror-tab-now"}>{r.done ? "✓ " : "› "}{r.text}</div>)}
      </div>
    </div>
  );
}

// (On a computer running Questhand to try it out: a mirror by hand, e.g. qhMirror.begin(qhMirror.slotAt(x, y), "Olive").)
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") (window as unknown as { qhMirror: unknown }).qhMirror = { begin: beginSummon, live: summonLive, answered: summonAnswered, close: closeSummon, slotAt, card: setCardWork };
