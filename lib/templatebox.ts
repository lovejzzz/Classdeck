// zoom-safe: its stage is in <body> (not zoomed), placed from screen rects; a copy landing on a tile is laid out at the tile's own width and scaled to its screen size. (See lib/zoom.ts.)
// A template sent from one Library to another, as a rigid box with a drawer: one tab for each of the course's weeks,
// each card filed behind its week. Sender: the box comes, its drawer slides out, the template's cards rise off the
// course and drop into place together; Send pushes the drawer shut and the box goes. Reader: it sets down, they draw
// the drawer out, the cards go back to their places week by week, the drawer is pushed shut and the box goes in a
// puff of smoke; the course flies on to its tile in the Library.
//
// Plain DOM and CSS 3D (preserve-3d), no canvas. The course is the real TemplatePreview, rendered by React into
// `slot`; its little cards ([data-mini]) are measured and cloned, so what flies is what the Library shows.
// Times are in seconds from start; each step has its own start, set when it happens (a click, Send).

const cl = (x: number) => Math.max(0, Math.min(1, x));
const tw = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : cl((t - a) / (b - a)));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const eo = (k: number) => 1 - Math.pow(1 - k, 3), ei = (k: number) => k * k * k;
const eio = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const sine = (k: number) => 0.5 - Math.cos(Math.PI * k) / 2;
/** A damped wobble after a stop: 1 at the stop, settling to 0. */
const ring = (s: number, f = 2.2, d = 5.5) => (s <= 0 ? 0 : Math.exp(-d * s) * Math.cos(2 * Math.PI * f * s));

type V3 = [number, number, number];
type Pose = { x: number; y: number; z: number; ry: number; rx: number; rz: number; s: number };
const P = (p: V3, ry: number, rx: number, rz: number, s: number): Pose => ({ x: p[0], y: p[1], z: p[2], ry, rx, rz, s });
const mix = (a: Pose, b: Pose, k: number): Pose => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), ry: lerp(a.ry, b.ry, k), rx: lerp(a.rx, b.rx, k), rz: lerp(a.rz, b.rz, k), s: lerp(a.s, b.s, k) });
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const poseCss = (p: Pose) => `translate3d(${p.x}px,${p.y}px,${p.z}px) rotateY(${p.ry}deg) rotateX(${p.rx}deg) rotateZ(${p.rz}deg) scale(${p.s})`;

const RX = -22, RY = -30;
// Made on first use: DOMMatrix exists only in the browser (this module is also loaded on the server).
let rot: DOMMatrix | null = null;
const ROT = () => (rot ??= new DOMMatrix().rotateAxisAngleSelf(0, 1, 0, -RY).rotateAxisAngleSelf(1, 0, 0, -RX));
/** A point given in screen directions (right, down, toward you), in the turned world's coordinates. */
const V = (u: number, v: number, w = 0): V3 => { const p = ROT().transformPoint(new DOMPoint(u, v, w)); return [p.x, p.y, p.z]; };
let upV: V3 | null = null;
const UP = () => (upV ??= V(0, -1, 0));
const FACING = `rotateY(${-RY}deg) rotateX(${-RX}deg)`;

const GRAIN = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .11 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`;
const MAT = {
  wrap: `${GRAIN}, linear-gradient(135deg,#dad5ef 0%,#ecdbe6 34%,#d8ebe3 64%,#d6ddf2 100%)`,
  inside: `${GRAIN}, #f2ede1`,
  board: "repeating-linear-gradient(0deg,#cdbfa4 0 1px,#d9ceb7 1px 2.5px)",
  teal: `${GRAIN}, linear-gradient(160deg,#327f71,#2a6f63)`,
  tealIn: `${GRAIN}, #e9e3d4`,
};
const SHADE: Record<string, number> = { t: 1, f: 0.95, r: 0.84, l: 0.9, k: 0.8, u: 0.68 };
type Faces = Record<"f" | "k" | "l" | "r" | "t" | "u", HTMLElement>;

function div(cls: string, parent: HTMLElement, style?: Partial<CSSStyleDeclaration>) {
  const e = document.createElement("div");
  e.className = cls;
  if (style) Object.assign(e.style, style);
  parent.appendChild(e);
  return e;
}
/** A solid block: six faces, each with its own material. */
function block(parent: HTMLElement, [cx, cy, cz]: V3, [sx, sy, sz]: V3, m: Partial<Record<keyof Faces, string>>) {
  const g = div("tb-g", parent);
  const side = (k: keyof Faces, w: number, h: number, tf: string) =>
    div("tb-f", g, { width: w + "px", height: h + "px", left: -w / 2 + "px", top: -h / 2 + "px", transform: tf, background: m[k] ?? MAT.board, filter: `brightness(${SHADE[k]})` });
  const F = {
    f: side("f", sx, sy, `translate3d(${cx}px,${cy}px,${cz + sz / 2}px)`),
    k: side("k", sx, sy, `translate3d(${cx}px,${cy}px,${cz - sz / 2}px) rotateY(180deg)`),
    r: side("r", sz, sy, `translate3d(${cx + sx / 2}px,${cy}px,${cz}px) rotateY(90deg)`),
    l: side("l", sz, sy, `translate3d(${cx - sx / 2}px,${cy}px,${cz}px) rotateY(-90deg)`),
    t: side("t", sx, sz, `translate3d(${cx}px,${cy - sy / 2}px,${cz}px) rotateX(90deg)`),
    u: side("u", sx, sz, `translate3d(${cx}px,${cy + sy / 2}px,${cz}px) rotateX(-90deg)`),
  } as Faces;
  return F;
}

// The box, in its own units (px at scale 1).
const T = 7, W = 252, H = 104, D = 226;
const TW = W - 2 * T - 3, TH = H - 2 * T - 3, TD = D - 4, WALL = 5;
const FLOOR = TH / 2 - WALL;
const DZ = 176;            // how far the drawer stands out, open
const CS = 2.2;            // a card in the drawer, against its size on the course
const DIV_H = 54, TAB_H = 15, TAB_W = 68;
const FL = 0.8;            // one card's flight

export type BoxEvent = "ready" | "filed" | "opening" | "dealt" | "gone" | "sent" | "done";

export function createTemplateBox(o: {
  stage: HTMLElement;
  mode: "send" | "receive";
  name: string;
  cards: number;
  from: string;
  reduce: boolean;
  on: (e: BoxEvent) => void;
}) {
  const { stage, mode } = o;
  const Dk = o.reduce ? 0.001 : 1; // every duration, shrunk to nothing when less movement is wanted
  const d = (x: number) => x * Dk;

  // ---- scene ----
  const scene = div("tb-scene", stage);
  const w3 = div("tb-g", scene);
  const world = div("tb-g", w3, { transform: `rotateX(${RX}deg) rotateY(${RY}deg)` });
  const panelG = div("tb-g", world);
  const slot = div("tb-panel", panelG); // React renders the course here
  const boxG = div("tb-g", world);
  const cardsG = div("tb-g", world);
  const shadow = div("tb-shadow", boxG);
  const puffs = div("tb-puffs", stage);

  // the sleeve: four thick walls, open at the front
  const sleeve = div("tb-g", boxG);
  const top = block(sleeve, [0, -H / 2 + T / 2, 0], [W, T, D], { t: MAT.wrap, u: MAT.inside });
  block(sleeve, [0, H / 2 - T / 2, 0], [W, T, D], { t: MAT.inside, u: MAT.wrap });
  block(sleeve, [W / 2 - T / 2, 0, 0], [T, H - 2 * T, D], { r: MAT.wrap, l: MAT.inside });
  block(sleeve, [-W / 2 + T / 2, 0, 0], [T, H - 2 * T, D], { l: MAT.wrap, r: MAT.inside });
  const label = div("tb-label", top.t);
  div("tb-q", label).textContent = "QUESTHAND";
  div("tb-band", label).textContent = `${o.name} · ${o.cards} ${o.cards === 1 ? "card" : "cards"}`;
  if (o.from) div("tb-from", label).textContent = `from ${o.from}`;
  // the drawer: a tray with a thumb notch in its front
  const drawer = div("tb-g", boxG);
  block(drawer, [0, TH / 2 - WALL / 2, 0], [TW, WALL, TD], { t: MAT.tealIn, u: MAT.teal });
  const front = block(drawer, [0, 0, TD / 2 - WALL / 2], [TW, TH, WALL], { f: MAT.teal, k: MAT.tealIn, u: MAT.teal });
  block(drawer, [0, 0, -TD / 2 + WALL / 2], [TW, TH, WALL], { f: MAT.tealIn, k: MAT.teal, u: MAT.teal });
  block(drawer, [TW / 2 - WALL / 2, 0, 0], [WALL, TH - 0.5, TD - 2 * WALL], { l: MAT.tealIn, r: MAT.teal, u: MAT.teal });
  block(drawer, [-TW / 2 + WALL / 2, 0, 0], [WALL, TH - 0.5, TD - 2 * WALL], { l: MAT.teal, r: MAT.tealIn, u: MAT.teal });
  div("tb-notch", front.f);

  // ---- the course and its cards (measured once React has drawn the course) ----
  type Card = { el: HTMLElement; mini: HTMLElement; ghost: HTMLElement; i: number; wk: number; u: number; v: number; dIn: number; tOut: number };
  let cards: Card[] = [];
  let divs: { el: HTMLElement; z: number }[] = [];
  let PW = 440, PH = 300, SP = 2.45, GAP = 6, FRONT = TD / 2 - WALL - 30;
  const zOf = (c: Card) => FRONT - (c.i * SP + c.wk * GAP) - 4;

  // where things stand on screen: the world's centre and scale, the course's and the box's places
  let k = 1, panelAt: V3 = V(-290, -10), boxAt: V3 = V(255, 30), cx = 0, cy = 0;
  function layout() {
    const vw = window.innerWidth, vh = window.innerHeight, narrow = vw < 760;
    if (narrow) {
      panelAt = V(0, -PH / 2 - 40); boxAt = V(0, 150);
      k = Math.max(0.4, Math.min(1, vw / 500, (mode === "send" ? vh * 0.62 : vh * 0.9) / (PH + 340)));
      cx = vw / 2; cy = mode === "send" ? vh * 0.36 : vh * 0.52;
    } else {
      panelAt = V(-290, -10); boxAt = V(255, 30);
      k = Math.max(0.4, Math.min(1, vw / 1160, (mode === "send" ? vh - 330 : vh - 120) / Math.max(PH + 40, 400)));
      cx = vw / 2; cy = mode === "send" ? 40 + (Math.max(PH + 40, 400) * k) / 2 : vh * 0.5;
    }
    w3.style.transform = `translate(${cx}px,${cy}px) scale(${k})`;
    scene.style.perspectiveOrigin = `${cx}px ${cy - 120 * k}px`;
  }
  /** Where the picker goes (sender): under the course and the box. */
  const below = () => cy + (Math.max(PH + 40, 400) * k) / 2 + 8;

  function measure() {
    const root = slot.firstElementChild as HTMLElement | null;
    if (!root) return;
    PW = slot.offsetWidth; PH = slot.offsetHeight;
    css(slot, { left: -PW / 2 + "px", top: -PH / 2 + "px" });
    const minis = [...slot.querySelectorAll<HTMLElement>("[data-mini]")].slice(0, 160);
    // which week each card is in: its row's week (the course's rows are lessons; a week may have several)
    const weeks: string[] = [];
    const weekOf = (m: HTMLElement) => { const w = m.closest<HTMLElement>("[data-row-week]")?.dataset.rowWeek ?? ""; if (!weeks.includes(w)) weeks.push(w); return weeks.indexOf(w); };
    const off = (e: HTMLElement) => { let x = 0, y = 0, n: HTMLElement | null = e; while (n && n !== slot) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; } return [x, y]; };
    const N = minis.length;
    cards = minis.map((mini, i) => {
      const [x, y] = off(mini);
      const el = div("tb-card", cardsG);
      const c = mini.cloneNode(true) as HTMLElement;
      c.removeAttribute("data-mini"); c.removeAttribute("title"); c.setAttribute("aria-hidden", "true");
      el.appendChild(c);
      const ghost = div("tb-ghost", slot, { left: x + "px", top: y + "px" });
      return { el, mini, ghost, i, wk: weekOf(mini), u: x + 9.5 - PW / 2, v: y + 13 - PH / 2, dIn: 0, tOut: 0 };
    });
    // room in the drawer: thinner spacing for a bigger course, so the last card still fits
    const nW = Math.max(1, weeks.length);
    const room = TD - 2 * WALL - 34;
    GAP = Math.min(6, Math.max(2.5, room * 0.25 / nW));
    SP = Math.min(2.45, Math.max(0.9, (room - GAP * nW) / Math.max(1, N)));
    FRONT = TD / 2 - WALL - 30;
    // a divider for each week, with its tab: the week's number and name, as the course has them
    divs = weeks.map((w, r) => {
      const first = cards.find((c) => c.wk === r);
      const el = div("tb-divider", drawer, { width: TW - 2 * WALL - 6 + "px", height: DIV_H + "px", left: -(TW - 2 * WALL - 6) / 2 + "px", top: -DIV_H / 2 + "px" });
      const tab = div("tb-tab", el, { top: -TAB_H + 1 + "px", left: 5 + (r % 3) * (TAB_W + 2) + "px", width: TAB_W + "px", height: TAB_H + "px", lineHeight: TAB_H + "px" });
      const num = (w.match(/(\d+)/) ?? [, String(r + 1)])[1];
      const name = w.replace(/^\s*(week|wk|unit|module)?\s*\d+\s*[·:.\-–]?\s*/i, "").trim() || w;
      const b = document.createElement("b"); b.textContent = num; tab.appendChild(b);
      tab.appendChild(document.createTextNode(name));
      return { el, z: first ? zOf(first) + 2.2 : FRONT };
    });
    // in: all at once, a little apart; out: week by week, front to back, in at most about four seconds
    const outA = Math.min(0.05, 2.6 / Math.max(1, N)), outB = Math.min(0.16, 1 / nW);
    cards.forEach((c) => { c.dIn = (((c.i * 7919) % 100) / 100) * 0.32 + c.wk * 0.02; c.tOut = c.i * outA + c.wk * outB; });
    if (mode === "receive") cards.forEach((c) => { c.mini.style.visibility = "hidden"; c.ghost.style.opacity = "1"; });
  }
  function css(e: HTMLElement, s: Partial<CSSStyleDeclaration>) { Object.assign(e.style, s); }

  // ---- times: when each step started (Infinity: not yet) ----
  const E = { arrive: 0, pull0: Infinity, in0: Infinity, push0: Infinity, fly0: Infinity, open0: Infinity, smoke0: Infinity, panelIn: Infinity, panelOut: Infinity };
  const fired = new Set<BoxEvent>();
  const fire = (e: BoxEvent) => { if (!fired.has(e)) { fired.add(e); o.on(e); } };
  let t0 = performance.now();
  const now = () => (performance.now() - t0) / 1000;
  const PULL = d(1.7), PUSH = d(1.15), DROP = d(1.05);
  const inEnd = () => E.in0 + Math.max(0, ...cards.map((c) => d(c.dIn))) + d(FL);
  const outStart = () => E.open0 + PULL + d(0.45);
  const outEnd = () => outStart() + Math.max(0, ...cards.map((c) => d(c.tOut))) + d(FL);

  /** The drawer: how far out (0 shut), and how much the cards in it lean (inertia). */
  function drawerAt(t: number) {
    const pullFrom = mode === "send" ? E.pull0 : E.open0;
    let dz = 0, lean = 0;
    if (t >= pullFrom) {
      const kk = tw(t, pullFrom, pullFrom + PULL);
      // a little resistance, then it glides out and slows to rest
      dz = DZ * (kk < 0.12 ? 0.02 * sine(kk / 0.12) : 0.02 + 0.98 * sine((kk - 0.12) / 0.88));
      lean = -Math.sin(Math.PI * Math.min(1, tw(t, pullFrom + 0.2 * Dk, pullFrom + 0.9 * Dk))) * 3 + ring(t - pullFrom - PULL, 1.6, 4.2) * 5 * (t > pullFrom + PULL ? 1 : 0);
    }
    if (t >= E.push0) {
      // pushed: slow to start (the hand takes the weight), steady, then a soft stop with the smallest rebound
      const kk = tw(t, E.push0, E.push0 + PUSH);
      const travel = 1 - (kk < 0.82 ? sine(kk / 0.82) * 0.985 : 0.985 + 0.015 * eo((kk - 0.82) / 0.18));
      const stop = t - E.push0 - PUSH;
      dz = Math.max(0, DZ * travel) + (stop > 0 ? ring(stop, 3.2, 7) * -2.2 : 0);
      // the cards lag as it starts, then carry on when it stops, and settle
      lean = (kk < 0.35 ? Math.sin((Math.PI * kk) / 0.35) * 4 : 0) - (stop > 0 ? ring(stop, 1.8, 4.5) * 9 : 0);
    }
    return { dz, lean };
  }
  const slotPose = (c: Card): Pose => P(add(panelAt, V(c.u, c.v, 1)), -RY, -RX, 0, 1);
  function inPose(c: Card, dz: number, lean: number): Pose {
    const a = (lean * Math.PI) / 180, ch = 26 * CS;
    return P(add(boxAt, [((c.i * 37) % 5) - 2, FLOOR - ch / 2 - 0.5 + ((1 - Math.cos(a)) * ch) / 2, zOf(c) + dz - (Math.sin(a) * ch) / 2]), 0, lean, ((c.i * 13) % 3) - 1, CS);
  }

  // smoke: soft puffs over the box, on screen
  const puffList = Array.from({ length: 16 }, (_, i) => {
    const e = div("tb-puff", puffs);
    const r = (n: number) => (((i + 1) * n * 9301 + 49297) % 233280) / 233280;
    return { e, fx: r(3), fy: r(7), dx: (r(11) - 0.5) * 120, dy: -40 - r(13) * 80, s0: 0.35 + r(17) * 0.3, s1: 1.3 + r(19) * 0.9, dl: r(23) * 0.35 };
  });
  let boxRect: DOMRect | null = null;
  const faceRect = () => {
    const rs = [top.t, front.f].map((e) => e.getBoundingClientRect());
    const l = Math.min(...rs.map((r) => r.left)), tp = Math.min(...rs.map((r) => r.top)), r = Math.max(...rs.map((x) => x.right)), b = Math.max(...rs.map((x) => x.bottom));
    return new DOMRect(l, tp, r - l, b - tp);
  };

  // ---- one frame ----
  let flyTo: { x: number; y: number } | null = null;
  function render(t: number) {
    const ds = drawerAt(t);
    // the box: where it is, and how it comes and goes
    let op = 1, by = 0, bx = 0, bs = 1, tilt = 0;
    if (mode === "send") {
      const a = tw(t, 0, d(0.6));
      op = tw(t, 0, d(0.3)); by = -26 * (1 - eo(a)); bs = lerp(0.92, 1, eo(a));
      if (t >= E.fly0) {
        const lift = sine(tw(t, E.fly0, E.fly0 + d(0.3))) * 10;
        const f = tw(t, E.fly0 + d(0.25), E.fly0 + d(0.95));
        const to = flyTo ?? { x: 700, y: -520 };
        by = -lift + to.y * ei(f); bx = to.x * ei(f); bs = lerp(1, 0.3, f); op = 1 - tw(t, E.fly0 + d(0.7), E.fly0 + d(0.95));
      }
    } else {
      const a = tw(t, 0, DROP);
      by = -420 * Math.pow(1 - a, 2.4); bs = lerp(0.9, 1, eo(a)); tilt = (1 - eo(a)) * 4; op = tw(t, 0, d(0.25));
      if (t >= E.smoke0) { const f = tw(t, E.smoke0 + d(0.2), E.smoke0 + d(0.8)); op = 1 - f; bs = lerp(1, 0.94, f); by = -8 * f; }
    }
    // a little squash when the drawer hits home, and when the box sets down
    const thud = t > E.push0 + PUSH ? ring(t - E.push0 - PUSH, 3, 9) : mode === "receive" && t > DROP && t < DROP + 1 ? ring(t - DROP, 3, 9) * 0.6 : 0;
    const off = V(bx / k / bs, by / bs, 0);
    boxG.style.setProperty("--tb-o", String(op));
    boxG.style.transform = `translate3d(${boxAt[0] + off[0]}px,${boxAt[1] + off[1]}px,${boxAt[2] + off[2]}px) rotateZ(${tilt}deg) scale3d(${bs * (1 + thud * 0.008)},${bs * (1 - thud * 0.012)},${bs})`;
    shadow.style.transform = `translateY(${H / 2 + 4}px) rotateX(90deg) scale(${mode === "receive" ? lerp(0.6, 1, eo(tw(t, 0, DROP))) : 1})`;
    shadow.style.opacity = String(op * (mode === "send" ? 1 - tw(t, E.fly0, E.fly0 + d(0.3)) : tw(t, d(0.3), DROP)));
    drawer.style.transform = `translateZ(${ds.dz}px)`;
    for (const dv of divs) dv.el.style.transform = `translateY(${FLOOR - DIV_H / 2 - 0.5}px) translateZ(${dv.z}px) rotateX(${ds.lean * 0.8}deg)`;

    // the course
    const pIn = tw(t, E.panelIn, E.panelIn + d(0.4)), pOut = tw(t, E.panelOut, E.panelOut + d(0.4));
    panelG.style.opacity = String(pIn * (1 - pOut));
    panelG.style.transform = `translate3d(${panelAt[0]}px,${panelAt[1]}px,${panelAt[2]}px) ${FACING}`;

    // the cards
    for (const c of cards) {
      const slotP = slotPose(c);
      let p: Pose, vis = 1, onCourse = false;
      if (mode === "send") {
        const a = E.in0 + d(c.dIn), kk = tw(t, a, a + d(FL));
        const inside = inPose(c, ds.dz, ds.lean);
        if (kk <= 0) { p = slotP; vis = 0; onCourse = true; }
        else if (kk >= 1) p = inside;
        else { p = mix(slotP, inside, kk < 0.5 ? 4 * kk * kk * kk : 1 - Math.pow(-2 * kk + 2, 2.2) / 2); const lift = Math.sin(Math.PI * kk) * 120; p.x += UP()[0] * lift; p.y += UP()[1] * lift; p.z += UP()[2] * lift; }
        if (t > E.push0 + PUSH + d(0.2)) vis = 0;
      } else {
        const from = inPose(c, ds.dz, ds.lean);
        const a = outStart() + d(c.tOut), kk = tw(t, a, a + d(FL));
        if (kk <= 0) p = from;
        else if (kk >= 1) { p = slotP; vis = 0; onCourse = true; }
        else {
          // straight up out of its row first, then on to its place
          const up = P([from.x + UP()[0] * 46, from.y + UP()[1] * 46, from.z + UP()[2] * 46], 0, 0, 0, CS);
          if (kk < 0.28) p = mix(from, up, eo(kk / 0.28));
          else { const q = (kk - 0.28) / 0.72; p = mix(up, slotP, eio(q)); const lift = Math.sin(Math.PI * q) * 50; p.x += UP()[0] * lift; p.y += UP()[1] * lift; p.z += UP()[2] * lift; }
        }
        if (t < DROP) vis = 0;
      }
      c.el.style.transform = poseCss(p);
      c.el.style.opacity = String(vis);
      // on the course, it's the course's own card that shows (with a dashed place while it's away)
      c.mini.style.visibility = onCourse ? "" : "hidden";
      c.ghost.style.opacity = onCourse ? "0" : "1";
    }

    // smoke
    if (t >= E.smoke0) {
      boxRect ??= faceRect();
      const r = boxRect;
      for (const pf of puffList) {
        const q = tw(t, E.smoke0 + d(pf.dl), E.smoke0 + d(pf.dl + 1.05));
        const x = r.left + r.width * (0.15 + pf.fx * 0.7) + pf.dx * eo(q), y = r.top + r.height * (0.25 + pf.fy * 0.6) + pf.dy * eo(q);
        pf.e.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${lerp(pf.s0, pf.s1, eo(q)) * k})`;
        pf.e.style.opacity = String(q <= 0 || q >= 1 ? 0 : (q < 0.25 ? q / 0.25 : 1 - (q - 0.25) / 0.75) * 0.9);
      }
    }

    // what's happened, for the page around it
    if (mode === "send") {
      if (t >= d(0.6)) fire("ready");
      if (t >= inEnd()) fire("filed");
      if (t >= E.push0 + PUSH) fire("sent");
      if (t >= E.fly0 + d(1)) fire("done");
    } else {
      if (t >= DROP) fire("ready");
      if (t >= outEnd()) {
        fire("dealt");
        if (E.push0 === Infinity) E.push0 = t + d(0.3);
      }
      if (E.smoke0 === Infinity && t >= E.push0 + PUSH + d(0.35)) E.smoke0 = t;
      if (t >= E.smoke0 + d(1.05)) fire("gone");
    }
  }

  let raf = 0, stopped = false;
  const loop = () => { if (stopped) return; render(now()); raf = requestAnimationFrame(loop); };
  const onResize = () => layout();

  return {
    /** Where React draws the course (a TemplatePreview). */
    slot,
    /** Sender: how far down the page the picker goes, under the course and the box. */
    below,
    /** The course is drawn: measure it, and begin. `fromEl`: the course as it shows on the page, to fly in from. */
    start(fromEl?: HTMLElement | null) {
      measure();
      layout();
      window.addEventListener("resize", onResize);
      t0 = performance.now();
      if (mode === "send") {
        E.pull0 = d(0.55); E.in0 = E.pull0 + PULL + d(0.1);
        // the course comes from where it was on the page
        E.panelIn = 0;
        if (fromEl && !o.reduce) {
          render(0.0001);
          panelG.style.opacity = "1";
          const target = slot.getBoundingClientRect();
          panelG.style.opacity = "0";
          const from = fromEl.getBoundingClientRect();
          E.panelIn = Infinity;
          void flyClone(from, target, 0.5).then(() => { E.panelIn = -1; });
        }
      } else {
        E.panelIn = DROP + d(0.1);
      }
      loop();
    },
    /** Reader: draw the drawer out (once it has set down). */
    open() {
      if (E.open0 !== Infinity) return;
      E.open0 = Math.max(now(), DROP);
      fire("opening");
    },
    /** Sender: it's sent; once the cards are in, push the drawer shut and send it off (toward `to`, on screen). */
    send(to?: DOMRect | null) {
      if (E.push0 !== Infinity) return;
      const t = now();
      E.push0 = Math.max(t, inEnd() + d(0.15));
      E.panelOut = E.push0 - d(0.1);
      E.fly0 = E.push0 + PUSH + d(0.45);
      if (to) {
        const b = faceRect();
        flyTo = { x: to.left + to.width / 2 - (b.left + b.width / 2), y: to.top + to.height / 2 - (b.top + b.height / 2) };
      }
    },
    /** Reader: the course flies on to its tile in the Library (`to`, drawn by `toEl`), or into the photo (`photo`) if it isn't there. */
    async land(to: DOMRect | null, photo: DOMRect | null, toEl?: HTMLElement | null) {
      const from = slot.getBoundingClientRect();
      panelG.style.visibility = "hidden";
      if (to) await flyClone(from, to, 0.75, true, false, toEl);
      else if (photo) await flyClone(from, new DOMRect(photo.left, photo.top, photo.width, (photo.width * from.height) / from.width), 0.6, false, true);
    },
    stop() { stopped = true; cancelAnimationFrame(raf); window.removeEventListener("resize", onResize); scene.remove(); puffs.remove(); },
  };

  /** The course drawn flat on the page, flown from one place to another (scaled by width; the extra rows folded away). */
  function flyClone(from: DOMRect, to: DOMRect, secs: number, fold = false, fade = false, toEl?: HTMLElement | null) {
    const c = (slot.firstElementChild as HTMLElement).cloneNode(true) as HTMLElement;
    c.querySelectorAll<HTMLElement>("[data-mini]").forEach((m) => (m.style.visibility = ""));
    const wrap = div("tb-flat", stage, { width: PW + "px" });
    wrap.appendChild(c);
    const s0 = from.width / PW, s1 = to.width / PW;
    const h1 = fold ? to.height / s1 : PH;
    const kf = [
      { transform: `translate(${from.left}px,${from.top}px) scale(${s0})`, clipPath: `inset(0 0 0 0 round 12px)`, opacity: 1 },
      { transform: `translate(${to.left}px,${to.top}px) scale(${s1})`, clipPath: `inset(0 0 ${Math.max(0, PH - h1)}px 0 round 12px)`, opacity: fade ? 0 : 1 },
    ];
    const timing = { duration: Math.max(1, secs * 1000 * Dk), easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" as const };
    const a = wrap.animate(toEl ? [{ ...kf[0], offset: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 0, offset: 0.85 }, { ...kf[1], opacity: 0, offset: 1 }] : kf, timing);
    // Landing on a tile: on the way it becomes the tile itself (its rows, its "and 5 more lessons"), so the swap is unseen.
    let b: Animation | null = null, tw: HTMLElement | null = null;
    if (toEl) {
      // Laid out at the tile's own width and scaled to its size on the screen: the page it's in may be zoomed for
      // bigger text (lib/zoom.ts), the stage isn't, so the copy's words wrap as the tile's do.
      const lw = toEl.offsetWidth || to.width;
      tw = div("tb-flat", stage, { width: lw + "px" });
      const tc = toEl.cloneNode(true) as HTMLElement;
      tc.style.visibility = "visible";
      tw.appendChild(tc);
      const k0 = from.width / lw;
      b = tw.animate([
        { transform: `translate(${from.left}px,${from.top}px) scale(${k0})`, opacity: 0, offset: 0 },
        { opacity: 0, offset: 0.35 },
        { opacity: 1, offset: 0.8 },
        { transform: `translate(${to.left}px,${to.top}px) scale(${to.width / lw})`, opacity: 1, offset: 1 },
      ], timing);
    }
    const end = () => { wrap.remove(); tw?.remove(); };
    return Promise.all([a.finished, b?.finished]).then(end, end);
  }
}
