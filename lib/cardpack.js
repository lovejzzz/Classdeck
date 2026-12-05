// zoom-safe: draws into <body> (not zoomed), from the window and screen rects. (See lib/zoom.ts.)
// A card sent in a foil pack: a paper-and-spring model seen from above. The pack lies on the page, the strip and the
// card lift toward you. Nothing is keyframed except the card's flight to the avatar and the pack's way in and out:
// the tear, the tug, the slump, the crumple and the landing all come from the springs.
//
//   createCardPack({ root, back, front, card, mode: "send" | "receive", from, avatar, on })
//     root   the full-screen element that takes the pointer (receive)
//     back   a canvas under the card (shadows)       front  a canvas over the card (the foil)
//     card   the card's own element (drawn by React), moved here with a transform
//     on(e)  "landed" | "out" (pulled out of the pack) | "kept" (reached the avatar) | "sent" | "done" | "caption:<text>"
//   returns { send(), layout(), stop() }
//
// Plain JavaScript on purpose: it is a port of the prototype (card-pack-physics.html), kept close to it.

const PW = 220, SH = 40, BH = 280, CW = 170, CH = 238, TS = 2, NX = 17, SR = 5, BR = 20, F = 900, HANDZ = 48;
const L3 = (() => { const v = [-0.35, -0.5, 0.8], n = Math.hypot(...v); return v.map((x) => x / n); })();
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (t) => t * t * (3 - 2 * t);
const soft = (v, e) => sstep(clamp(v / e + 0.5, 0, 1));
export const PACK_CARD = { w: CW, h: CH };
const noop = (e) => void e;

function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = w * TS; c.height = h * TS; const g = c.getContext("2d"); g.scale(TS, TS); return [c, g]; }
function packShape(g, w, h) {
  g.beginPath(); g.moveTo(0, 6);
  for (let x = 0, i = 0; x <= w; x += 7.333, i++) g.lineTo(x, i % 2 ? 0 : 6);
  g.lineTo(w, h - 6);
  for (let x = w, i = 0; x >= 0; x -= 7.333, i++) g.lineTo(x, h - (i % 2 ? 0 : 6));
  g.closePath();
}
function textures(from, count) {
  const [packTex, g] = mkCanvas(PW, SH + BH), w = PW, h = SH + BH;
  packShape(g, w, h); g.save(); g.clip();
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, "#d6d1f6"); gr.addColorStop(0.33, "#f2d4e8"); gr.addColorStop(0.62, "#cfeee3"); gr.addColorStop(1, "#ccd9f8");
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const sh = g.createLinearGradient(0, h * 0.1, w, h * 0.55); sh.addColorStop(0.35, "rgba(255,255,255,0)"); sh.addColorStop(0.5, "rgba(255,255,255,.45)"); sh.addColorStop(0.65, "rgba(255,255,255,0)");
  g.fillStyle = sh; g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(60,50,120,.07)"; for (let y = 8; y < SH - 4; y += 3) g.fillRect(0, y, w, 1);
  for (let y = h - 14; y < h; y += 3) g.fillRect(0, y, w, 1);
  g.setLineDash([5, 4]); g.strokeStyle = "rgba(46,125,111,.75)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(4, SH); g.lineTo(w - 4, SH); g.stroke(); g.setLineDash([]);
  const cols = ["#5b8def", "#e8618c", "#f2a93b", "#3fae7a"];
  cols.forEach((c, i) => { g.save(); g.translate(w / 2 - 11 + (i % 2) * 15, SH + 58 + Math.floor(i / 2) * 15); g.rotate((i - 1.5) * 0.18); g.fillStyle = c; g.beginPath(); g.roundRect(-6, -6, 12, 12, 2.5); g.fill(); g.restore(); });
  g.textAlign = "center";
  g.fillStyle = "#3f3a7a"; g.font = "700 15px -apple-system,system-ui,sans-serif"; g.letterSpacing = "3px"; g.fillText("QUESTHAND", w / 2 + 2, SH + 112); g.letterSpacing = "0px";
  g.fillStyle = "#2e7d6f"; g.fillRect(0, SH + 134, w, 42); g.fillStyle = "#fff"; g.font = "700 15px -apple-system,system-ui,sans-serif"; g.fillText(count > 1 ? `${count} CARDS` : "1 CARD", w / 2, SH + 160);
  g.fillStyle = "#3f3a7a"; g.font = "600 12px -apple-system,system-ui,sans-serif";
  let line = from ? `from ${from}` : ""; while (g.measureText(line).width > w - 24 && line.length > 8) line = line.slice(0, -2) + "…";
  g.fillText(line, w / 2, SH + 222);
  g.restore();
  const [backTex, bg] = mkCanvas(PW, SH + BH);
  packShape(bg, w, h); bg.save(); bg.clip();
  const gb = bg.createLinearGradient(0, 0, w, h); gb.addColorStop(0, "#e9ecf1"); gb.addColorStop(0.5, "#c9cfd9"); gb.addColorStop(1, "#e2e6ec");
  bg.fillStyle = gb; bg.fillRect(0, 0, w, h); bg.fillStyle = "rgba(255,255,255,.35)"; for (let x = -h; x < w; x += 6) { bg.save(); bg.translate(x, 0); bg.rotate(0.6); bg.fillRect(0, 0, 1, h * 2); bg.restore(); }
  bg.restore();
  return { packTex, backTex };
}

/** @param {{ root: HTMLElement, back: HTMLCanvasElement, front: HTMLCanvasElement, card: HTMLElement, mode: "send" | "receive", from?: string, count?: number, avatar?: (() => DOMRect | null) | null, on?: (e: string) => void }} o */
export function createCardPack(o) {
  const { root, back, front, card, mode, from = "", count = 1, avatar = null, on = noop } = o;
  const SEND = mode === "send";
  const bctx = back.getContext("2d"), fctx = front.getContext("2d");
  let ctx = fctx;
  const { packTex, backTex } = textures(from, count);
  const rnd = ((s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296))(7);
  let W = 0, H = 0, DPR = 1, S, A = 1, raf = 0, stopped = false, lastCap = null;

  function size() {
    DPR = window.devicePixelRatio || 1; W = window.innerWidth; H = window.innerHeight;
    for (const cv of [back, front]) { cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + "px"; cv.style.height = H + "px"; }
  }

  // ---------- the card inside: the foil takes its shape ----------
  const LY_IN = () => 14 + CH / 2 - BH / 2;
  const LY_BOTTOM = BH / 2 - 16 - CH / 2;
  function cardMask(hx, hy, lx, ly) {
    const x = hx - S.C.x - lx, y = hy - (S.top + SH + BH / 2) - ly, yl = hy - (S.top + SH + BH / 2);
    if (yl < -BH / 2 + 3) return 0;
    return soft(CW / 2 - Math.abs(x), 7) * soft(CH / 2 - Math.abs(y), 7);
  }
  function pillow(hx, hy) { const u = (hx - S.left) / PW, v = (hy - S.top - SH) / BH; return Math.max(0, Math.sin(Math.PI * u)) ** 0.7 * Math.max(0, Math.sin(Math.PI * v)) ** 0.5; }
  function zIn(hx, hy, lx, ly, puff) { return 0.6 + puff * 2.4 * pillow(hx, hy) + 4.4 * cardMask(hx, hy, lx, ly); }
  function bodyFrame() {
    const B = S.body; let x = 0, y = 0, z = 0, n = 0; for (const row of B) for (const p of row) { x += p.x; y += p.y; z += p.z; n++; }
    const a = B[0][0], b = B[0][NX - 1], c = B[BR - 1][0], d = B[BR - 1][NX - 1];
    return { x: x / n, y: y / n, z: z / n, ang: Math.atan2(b.y - a.y + d.y - c.y, b.x - a.x + d.x - c.x) };
  }
  // It arrives as one piece of paper: in from the top right, dropping onto the page, no bounce.
  const ARR = { dx: 520, dy: -430, z0: 150, a0: 0.45, T: 50 };
  function arrivalPose(p, t) {
    const u = clamp(t / (ARR.T + 12), 0, 1), e = (1 - u) ** 3, ang = ARR.a0 * e, cx = S.C.x, cy = S.C.y;
    const x = p.hx - cx, y = p.hy - cy, z = t < ARR.T ? ARR.z0 * (1 - (t / ARR.T) ** 2) : 0;
    return [cx + x * Math.cos(ang) - y * Math.sin(ang) + ARR.dx * e, cy + x * Math.sin(ang) + y * Math.cos(ang) + ARR.dy * e, p.hz + z];
  }

  // ---------- scene ----------
  function reset() {
    size();
    const C = { x: W / 2, y: Math.round(SEND ? Math.max(H / 2 + 24, 160 + (SH + BH) / 2) : H / 2 + 24) }, left = C.x - PW / 2, top = C.y - (SH + BH) / 2;
    S = { C, left, top, f: 0, parts: [], links: [], strip: [], body: [], perf: [], torn: false, collapse: 0, fade: 1, outro: -1,
      card: { st: "in", x: C.x, y: 0, z: 3, vx: 0, vy: 0, vz: 0, ang: 0, va: 0, lift: 0, liftV: 0, still: 0, glow: 0 },
      grab: null, ptr: { x: C.x + 330, y: C.y + 250, down: false } };
    const P = (x, y, z, kind, c, r) => { const p = { x, y, z, px: x, py: y, pz: z, ax: x, ay: y, az: z, k: 0.035, g: 0, damp: 0.86, u: (x - left) * TS, v: (y - top) * TS, kind, col: c, row: r, pin: false, s: [0, 0], shade: rnd() * 2 - 1 }; S.parts.push(p); return p; };
    for (let r = 0; r < SR; r++) { const row = []; for (let c = 0; c < NX; c++) row.push(P(left + (c * PW) / (NX - 1), top + (r * SH) / (SR - 1), 0.6, "strip", c, r)); S.strip.push(row); }
    for (let r = 0; r < BR; r++) { const row = []; for (let c = 0; c < NX; c++) { const u = c / (NX - 1), v = r / (BR - 1); const x = left + u * PW, y = top + SH + v * BH; row.push(P(x, y, zIn(x, y, 0, LY_IN(), 1), "body", c, r)); } S.body.push(row); }
    const link = (a, b, s) => { const L = { a, b, s, len: Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), broken: false }; L.len0 = L.len; S.links.push(L); return L; };
    const grid = (G, s1, s2, s3) => { const R = G.length; for (let r = 0; r < R; r++) for (let c = 0; c < NX; c++) {
      if (c + 1 < NX) link(G[r][c], G[r][c + 1], s1); if (r + 1 < R) link(G[r][c], G[r + 1][c], s1);
      if (c + 1 < NX && r + 1 < R) { link(G[r][c], G[r + 1][c + 1], s2); link(G[r][c + 1], G[r + 1][c], s2); }
      if (c + 2 < NX) link(G[r][c], G[r][c + 2], s3); if (r + 2 < R) link(G[r][c], G[r + 2][c], s3); } };
    grid(S.strip, 1, 0.95, 0.55); grid(S.body, 1, 0.9, 0.5);
    for (let c = 0; c < NX; c++) { const L = link(S.strip[SR - 1][c], S.body[0][c], 0.35); L.perf = true; S.perf.push(L); }
    for (const p of S.parts) { p.hx = p.ax; p.hy = p.ay; p.hz = p.az; }
    if (!SEND) for (const p of S.parts) { const q = arrivalPose(p, 0); p.x = p.px = q[0]; p.y = p.py = q[1]; p.z = p.pz = q[2]; }
    S.sendAt = -1;
    if (SEND) {
      // The empty pack waits below the screen, flat; its strip stands open like a flap. The card waits in the composer.
      for (const p of S.parts) { p.y += 560; p.py = p.y; if (p.kind === "body") p.z = p.pz = 0.6; }
      S.card.x = C.x; S.card.y = Y0(); S.card.z = 1; S.landT = undefined; S.cardDrop = S.cardIn = S.thrown = false; S.sheenAt = 0;
    }
  }

  // ---------- sending ----------
  const HOVER = () => S.top + SH - 26 - CH / 2;
  const Y0 = () => Math.max(CH / 2 + 20, HOVER());
  function sendStep() {
    const s = S, c = s.card, T = s.sendAt < 0 ? -1 : s.f - s.sendAt, t = T - (s.landT ?? 1e9);
    const rise = 1 - (1 - clamp((T - 4) / 50, 0, 1)) ** 3, puff = sstep(clamp(t / 24, 0, 1)), close = sstep(clamp((t - 20) / 16, 0, 1)), lift = sstep(clamp((t - 74) / 28, 0, 1));
    const pinch = Math.sin(Math.PI * close) * 0.06;
    if (!s.thrown) for (const p of s.body.flat()) {
      const tilt = lift * 0.07, dx = p.hx - s.C.x, dy = p.hy - s.C.y, mouth = p.row === 0 ? 7 : p.row === 1 ? 3 : 0;
      p.ax = s.C.x + dx * Math.cos(tilt) - dy * Math.sin(tilt) - (p.row <= 1 ? dx * pinch : 0);
      p.ay = s.C.y + dx * Math.sin(tilt) + dy * Math.cos(tilt) + (1 - rise) * 560 - lift * 26;
      p.az = (c.lx === undefined ? 0.6 : zIn(p.hx, p.hy, c.lx, c.ly, puff)) + lift * 70 + mouth * (1 - close); p.k = 0.16; p.damp = 0.8;
    }
    // The top: open, its front lip bent up; then pinched shut and pressed along, left to right.
    if (!s.thrown) for (const p of s.strip.flat()) {
      const b = s.body[0][p.col], d = SH - (p.row * SH) / (SR - 1), th = (40 * Math.PI) / 180 * (1 - close);
      p.ax = b.x; p.ay = b.y - d * Math.cos(th); p.az = b.z + 0.2 + d * Math.sin(th); p.k = t < 36 ? 0.35 : 0.5; p.damp = 0.7; p.g = 0;
      if (t === 36 + p.col) { p.pz += 2.4; if (p.row === 0) s.body[0][p.col].pz += 1.2; }
    }
    if (t === 36) s.sheenAt = s.f;
    if (t === 102) { // tossed away: it keeps its shape and spins a little on the way out
      s.thrown = true; let cx = 0, cy = 0; for (const p of s.parts) { cx += p.x; cy += p.y; } cx /= s.parts.length; cy /= s.parts.length;
      for (const L of s.links) { L.len = Math.hypot(L.a.x - L.b.x, L.a.y - L.b.y, L.a.z - L.b.z); L.s = 0.7; }
      for (const p of s.parts) { p.k = 0; p.g = 0; p.damp = 1; const vx = 17 - (p.y - cy) * 0.025, vy = -12 + (p.x - cx) * 0.025, vz = 4; p.px = p.x - vx; p.py = p.y - vy; p.pz = p.z - vz; }
    }
    if (t === 130) on("sent");
    if (t === 160) on("done");
    // The card: held over the open pack, let go, it drops in and lands at the bottom.
    if (T < 0) { c.x = s.C.x; c.y = Y0(); c.z = 1; }
    else if (!s.cardDrop) {
      const e = 1 - (1 - clamp(T / 40, 0, 1)) ** 3; c.x = s.C.x; c.y = lerp(Y0(), HOVER(), e); c.z = lerp(1, 24, sstep(clamp(T / 20, 0, 1)));
      if (T === 60) { // let go: from now on the card lives in the pack's own frame
        const fr = bodyFrame(), dx = c.x - fr.x, dy = c.y - fr.y, ca = Math.cos(-fr.ang), sa = Math.sin(-fr.ang);
        c.lx = dx * ca - dy * sa; c.ly = dx * sa + dy * ca; c.ly0 = c.ly; c.lvy = 0; s.cardDrop = true;
      }
    }
  }
  // After the paper has moved: the card falls inside the pack, hits the bottom seam, and from then on is carried by it.
  function sendCard() {
    const s = S, c = s.card; if (!s.cardDrop) return;
    c.lvy += 0.75; c.ly += c.lvy;
    if (c.ly >= LY_BOTTOM) {
      const v = c.lvy; c.ly = LY_BOTTOM;
      if (v > 1.2) {
        // The hit: the bottom seam is punched down under the card and springs back; the whole pack jolts.
        for (const p of s.body.flat()) {
          const under = soft(CW / 2 + 14 - Math.abs(p.hx - s.C.x - c.lx), 22), low = clamp((p.row - (BR - 11)) / 10, 0, 1);
          p.py -= v * (0.1 + 1.15 * under * low * low); p.pz -= v * 0.12 * under * low;
        }
        if (!s.cardIn) { s.cardIn = true; s.landT = s.f - s.sendAt; }
        c.lvy = -v * 0.16;
      } else c.lvy = 0;
    }
    const fr = bodyFrame(), ca = Math.cos(fr.ang), sa = Math.sin(fr.ang);
    c.x = fr.x + c.lx * ca - c.ly * sa; c.y = fr.y + c.lx * sa + c.ly * ca; c.ang = fr.ang;
    c.z = lerp(24, fr.z, clamp((c.ly - c.ly0) / (LY_BOTTOM - c.ly0), 0, 1));
    c.hidden = c.ly - CH / 2 > -BH / 2 + 2;
  }

  // ---------- input ----------
  function cardLocal(x, y) { const c = S.card, [sx, sy, m] = proj(c.x, c.y, c.z), dx = x - sx, dy = y - sy, a = -c.ang; return [(dx * Math.cos(a) - dy * Math.sin(a)) / m, (dx * Math.sin(a) + dy * Math.cos(a)) / m]; }
  function topEdgeY() { let s = 0; for (const p of S.body[0]) s += p.s[1]; return s / NX; }
  function down(x, y) {
    const s = S, c = s.card; s.ptr = { x, y, down: true }; if (SEND || s.f < 70 || s.outro >= 0) return;
    const [lx, ly] = cardLocal(x, y), onCard = Math.abs(lx) < CW / 2 && Math.abs(ly) < CH / 2;
    if (c.st === "in" && onCard && y < topEdgeY() - 2) { s.grab = { type: "cardIn", x0: x, y0: y, lift0: c.lift }; return; }
    if (c.st === "in" && s.torn && inPack(x, y)) { s.grab = { type: "pack", x0: x, y0: y }; return; }
    if (c.st === "rest" && onCard) { s.grab = { type: "maybe", x0: x, y0: y }; return; }
    let best = null, bd = 28;
    if (!s.ball) for (const row of s.strip) for (const p of row) { const d = Math.hypot(p.s[0] - x, p.s[1] - y); if (d < bd) { bd = d; best = p; } }
    if (best) { best.pin = true; best.gx = best.x - x; best.gy = best.y - y; best.hz = best.z; s.grab = { type: "strip", p: best, t: 0 }; }
  }
  function move(x, y) {
    const s = S; s.ptr.x = x; s.ptr.y = y; const g = s.grab;
    if (g && g.type === "maybe" && Math.hypot(x - g.x0, y - g.y0) > 6) { s.card.st = "held"; s.grab = { type: "card", ox: s.card.x - g.x0, oy: s.card.y - g.y0 }; s.card.glow = 0; }
  }
  function up() {
    const s = S, g = s.grab; s.ptr.down = false; if (!g) return;
    if (g.type === "strip") g.p.pin = false;
    if (g.type === "card") { s.card.st = "free"; s.card.still = 0; }
    if (g.type === "maybe") keep();
    // A click (no drag) on the card or the pack pulls the card out by itself.
    if ((g.type === "cardIn" || g.type === "pack") && s.card.st === "in" && Math.hypot(s.ptr.x - g.x0, s.ptr.y - g.y0) < 6) s.card.auto = { v: 0 };
    s.grab = null;
  }
  function inPack(x, y) { const o = outline(S.body).map((p) => p.s), xs = o.map((p) => p[0]), ys = o.map((p) => p[1]); return x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys); }
  function keep() {
    const c = S.card, [sx, sy, m] = proj(c.x, c.y, c.z), av = avatar?.();
    const x1 = av ? av.left + av.width / 2 : W - 40, y1 = av ? av.top + av.height / 2 : 30;
    c.st = "fly"; c.glow = 0; c.fly = { t: 0, x0: sx, y0: sy, m0: m, a0: c.ang, x1, y1 };
  }

  // ---------- physics ----------
  function proj(x, y, z) { const m = F / (F - z); return [S.C.x + (x - S.C.x) * m, S.C.y + (y - S.C.y) * m, m]; }
  function padZ(x, y) { const s = S; if (s.ball) return 0; if (x < s.left - 4 || x > s.left + PW + 4 || y < s.top + SH - 4 || y > s.top + SH + BH + 4) return 0; return lerp(7, 2, s.collapse); }
  function step() {
    const s = S, c = s.card; s.f++;
    c.prev = { x: c.x, y: c.y, z: c.z, ang: c.ang, ft: c.fly ? c.fly.t : 0 };
    if (SEND) sendStep();
    if (!SEND && s.f === 64) on("landed");
    if (!SEND && s.f > 70 && c.st === "in" && !s.ball) for (const p of s.body.flat()) p.az = zIn(p.hx, p.hy, 0, LY_IN() - c.lift, 1);
    if (!SEND && s.f === 71) for (const p of s.body.flat()) { p.k = 0.12; p.damp = 0.7; }
    // The strip: columns still joined at the perforation hold their place; torn ones are free paper with weight.
    if (!SEND && s.outro < 0 && !s.ball) for (const row of s.strip) for (const p of row) {
      if (!s.perf[p.col].broken) { p.k = s.f < 70 ? 0.035 : 0.5; p.damp = s.f < 70 ? 0.86 : 0.6; p.g = 0; }
      else { p.k = 0; p.g = 0.32; p.damp = 0.975; }
    }
    const flap = !SEND && s.f > 70 && !s.perf.some((L) => L.broken) && !(s.grab && s.grab.type === "strip");
    if (flap) {
      // A dog-ear: the corner turned back along a diagonal fold, showing its silver back, and a breeze works at it.
      const t = s.f / 60, inn = Math.min(1, (s.f - 70) / 24), D = 46;
      const gust = Math.max(0, Math.sin(t * 1.7) + 0.45 * Math.sin(t * 4.3 + 1)) / 1.45;
      for (const p of s.strip.flat()) {
        const k = (D - (p.hx - s.left + p.hy - s.top)) / Math.SQRT2; if (k <= 0) continue;
        const th = inn * (0.45 + gust * (1.25 + 0.35 * Math.sin(t * 17 - k * 0.12) + 0.15 * Math.sin(t * 31 - k * 0.2)));
        const n = -Math.SQRT1_2, fx = p.hx - n * k, fy = p.hy - n * k;
        p.ax = fx + n * k * Math.cos(th); p.ay = fy + n * k * Math.cos(th); p.az = p.hz + k * Math.sin(th); p.k = 0.85;
      }
    }
    if (!SEND && s.f <= 70) for (const p of s.parts) { const q = arrivalPose(p, s.f); p.ax = q[0]; p.ay = q[1]; p.az = q[2]; p.k = 0.6; p.damp = 0.5; p.g = 0; }
    if (s.grab && s.grab.type === "strip") s.grab.t = Math.min(1, s.grab.t + 0.08);
    for (const p of s.parts) {
      if (p.pin) { p.px = p.x; p.py = p.y; p.pz = p.z; p.x = s.ptr.x + p.gx; p.y = s.ptr.y + p.gy; p.z = lerp(p.hz, HANDZ, sstep(s.grab.t)); continue; }
      const vx = (p.x - p.px) * p.damp, vy = (p.y - p.py) * p.damp, vz = (p.z - p.pz) * p.damp;
      p.px = p.x; p.py = p.y; p.pz = p.z; p.x += vx; p.y += vy; p.z += vz - p.g;
      if (p.k) { p.x += (p.ax - p.x) * p.k; p.y += (p.ay - p.y) * p.k; p.z += (p.az - p.z) * p.k; }
    }
    for (let it = 0; it < 8; it++) for (const L of s.links) {
      if (L.broken) continue; const a = L.a, b = L.b, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
      if (d < 1e-4) continue; const wa = a.pin ? 0 : 1, wb = b.pin ? 0 : 1, w = wa + wb; if (!w) continue;
      const k = ((d - L.len) / d) * L.s / w; a.x += dx * k * wa; a.y += dy * k * wa; a.z += dz * k * wa; b.x -= dx * k * wb; b.y -= dy * k * wb; b.z -= dz * k * wb;
    }
    // Paper rests on the pack or the page; it slides a little, then stops.
    for (const p of s.parts) { if (p.k > 0.2) continue; const fz = p.kind === "strip" && !s.ball ? padZ(p.x, p.y) + 0.6 : 0, fr = s.ball ? 0.96 : 0.55; if (p.z < fz) { p.z = fz; p.pz = p.z; p.px = p.x - (p.x - p.px) * fr; p.py = p.y - (p.y - p.py) * fr; } }
    // The tear: a column lets go when the paper beside it is pulled far enough from where it was.
    if (!SEND && s.f > 70 && !s.torn) {
      for (const L of s.perf) if (!L.broken) {
        let disp = 0; for (let r = 0; r < SR; r++) { const p = s.strip[r][L.a.col]; if (flap && p.hx - s.left + p.hy - s.top < 70) continue; disp = Math.max(disp, Math.hypot(p.x - p.ax, p.y - p.ay, p.z - p.az)); }
        if (disp > 3.2) { L.broken = true; const b = s.body[0][L.a.col]; b.pz -= 1.8; b.py += 0.8; }
      }
      if (s.perf.every((L) => L.broken)) s.torn = true;
    }
    cardStep();
    if (s.ball) ballStep();
    if (s.outro >= 0 && s.f - s.outro === 24) on("done");
  }
  function cardStep() {
    const s = S, c = s.card;
    if (SEND) { sendCard(); return; }
    let cx = 0, ty = 0; for (const p of s.body[0]) { cx += p.x; ty += p.y; } cx /= NX; ty /= NX;
    if (c.st === "in") {
      const g = s.grab && s.grab.type === "cardIn" ? s.grab : null;
      if (c.auto) c.auto.v = Math.min(15, c.auto.v + 0.8);
      if (g || c.auto) {
        // Friction: the card follows the hand (or a click's pull), but not all the way, and the pack is dragged along a little.
        const want = c.auto ? c.lift + c.auto.v * 2.2 : Math.max(0, g.lift0 + (g.y0 - s.ptr.y)), dl = (want - c.lift) * (c.lift < 60 ? 0.16 : 0.3);
        c.lift += dl; c.liftV = 0;
        for (let r = 0; r < 3; r++) for (const p of s.body[r]) if (Math.abs(p.x - cx) < CW / 2 + 6) { p.y -= dl * (0.35 - r * 0.1); p.z += Math.abs(dl) * 0.12; }
        if (c.lift > CH + 16) {
          c.x = cx; c.y = ty + 14 + CH / 2 - c.lift;
          if (c.auto) { c.st = "auto"; c.vx = 0; c.vy = -c.auto.v * 0.6; c.auto = null; s.grab = null; }
          else { c.st = "held"; s.grab = { type: "card", ox: c.x - s.ptr.x, oy: c.y - s.ptr.y }; }
          startBall(); on("out");
        }
      } else { c.liftV += ((s.torn ? 30 : 0) - c.lift) * 0.1; c.liftV *= 0.74; c.lift += c.liftV; }
      if (c.st === "in") {
        c.x = cx; c.y = ty + 14 + CH / 2 - c.lift; c.z = 3;
        const a = s.body[0][0], b = s.body[0][NX - 1]; c.ang = Math.atan2(b.y - a.y, b.x - a.x);
      }
    } else if (c.st === "held") {
      const tx = s.ptr.x + s.grab.ox, ty2 = s.ptr.y + s.grab.oy;
      c.vx = (tx - c.x) * 0.45; c.vy = (ty2 - c.y) * 0.45; c.x += c.vx; c.y += c.vy; c.z += (HANDZ - c.z) * 0.18; c.vz = 0;
      c.va += (clamp(-c.vx * 0.006, -0.16, 0.16) - c.ang) * 0.12; c.va *= 0.8; c.ang += c.va;
    } else if (c.st === "auto") {
      // Pulled out by a click: it rises toward you, drifts back over where the pack was, and is let go.
      c.vx += (s.C.x - c.x) * 0.012; c.vy += (s.C.y - 10 - c.y) * 0.012; c.vx *= 0.88; c.vy *= 0.88; c.x += c.vx; c.y += c.vy;
      c.z += (HANDZ - c.z) * 0.12; c.va += -c.ang * 0.1; c.va *= 0.8; c.ang += c.va;
      if (Math.hypot(s.C.x - c.x, s.C.y - 10 - c.y) < 6 && Math.hypot(c.vx, c.vy) < 0.8) { c.st = "free"; c.vz = 0; c.still = 0; }
    } else if (c.st === "free" || c.st === "rest") {
      c.vz -= 0.55; c.x += c.vx; c.y += c.vy; c.z += c.vz; c.vx *= 0.985; c.vy *= 0.985; c.ang += c.va; c.va *= 0.97;
      c.x = clamp(c.x, CW / 2, W - CW / 2); c.y = clamp(c.y, CH / 2, H - CH / 2);
      const fz = padZ(c.x, c.y) + 1;
      if (c.z <= fz) {
        if (c.vz < -2) { for (const p of s.body.flat()) if (Math.abs(p.x - c.x) < CW / 2 && Math.abs(p.y - c.y) < CH / 2) p.pz += c.vz * 0.12; c.vz *= -0.22; }
        else c.vz = 0;
        c.z = fz; c.vx *= 0.72; c.vy *= 0.72; c.va *= 0.6;
      }
      const moving = Math.hypot(c.vx, c.vy, c.vz) + Math.abs(c.va) * 50;
      c.still = moving < 0.25 ? c.still + 1 : 0;
      if (c.st === "free" && c.still > 14) c.st = "rest";
      c.glow = c.st === "rest" ? Math.min(1, c.glow + 0.04) : 0;
    } else if (c.st === "fly") {
      const f = c.fly; f.t = Math.min(1, f.t + 1 / 38);
      if (f.t >= 1) { c.st = "gone"; on("kept"); s.outro = s.f; }
    }
  }
  function startBall() {
    // The empty pack is crumpled behind the card: the corners and edges fold in first, then it is squeezed, in a few
    // uneven pushes, into a ball; hidden there, it is gone. A strip thrown out of sight stays gone.
    const s = S; if (s.ball) return; s.ball = { at: s.f };
    const cy = s.top + SH + BH / 2, maxd = Math.hypot(PW / 2, (SH + BH) / 2);
    const sp = s.strip.flat(), sx = sp.reduce((m, p) => m + p.x, 0) / sp.length, sy = sp.reduce((m, p) => m + p.y, 0) / sp.length;
    s.stripGone = sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40;
    for (const p of s.parts) {
      if (s.stripGone && p.kind === "strip") { p.k = 0; continue; }
      const a = rnd() * Math.PI * 2, b = Math.acos(2 * rnd() - 1), r = 14 + rnd() * 20;
      p.ox = r * Math.sin(b) * Math.cos(a); p.oy = r * Math.sin(b) * Math.sin(a); p.oz = 16 + r * Math.cos(b);
      p.sx = p.x; p.sy = p.y; p.sz = p.z;
      const d = Math.hypot(p.hx - s.C.x, p.hy - cy) / maxd;
      p.delay = (1 - d) * 22 + rnd() * 9;
      p.kx = rnd() - 0.5; p.ky = rnd() - 0.5; p.kz = rnd();
      p.k = 0.26; p.damp = 0.74; p.g = 0; p.pin = false;
    }
    for (const L of s.links) { L.s = 0.05; if (L.perf) L.broken = true; }
  }
  function ballStep() {
    const s = S, c = s.card, t = s.f - s.ball.at; let sum = 0;
    for (const p of s.parts) {
      if (s.stripGone && p.kind === "strip") continue;
      const raw = clamp((t - p.delay) / 46, 0, 1), e = sstep(clamp(raw * 1.2, 0, 1)) * 0.55 + sstep(clamp(raw * 1.6 - 0.45, 0, 1)) * 0.3 + sstep(clamp(raw * 2.2 - 1.2, 0, 1)) * 0.15;
      const wr = Math.sin(Math.PI * Math.min(1, e * 1.15)) * 9;
      p.ax = lerp(p.sx, c.x + p.ox, e) + p.kx * wr; p.ay = lerp(p.sy, c.y + p.oy, e) + p.ky * wr; p.az = lerp(p.sz, p.oz, e) + p.kz * wr;
      sum += e;
    }
    s.collapse = sum / s.parts.length;
    if (t > 78) s.fade = Math.max(0, s.fade - 0.08);
  }

  // ---------- drawing ----------
  function texTri(img, a, b, c) {
    const [x0, y0] = a.s, [x1, y1] = b.s, [x2, y2] = c.s, u0 = a.u, v0 = a.v, u1 = b.u, v1 = b.v, u2 = c.u, v2 = c.v;
    const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0); if (Math.abs(det) < 1e-6) return;
    const A2 = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / det, B = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / det;
    const C = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / det, D = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / det;
    ctx.transform(A2, B, C, D, x0 - A2 * u0 - C * v0, y0 - B * u0 - D * v0);
    const umin = Math.max(0, Math.min(u0, u1, u2) - 2), vmin = Math.max(0, Math.min(v0, v1, v2) - 2), umax = Math.min(img.width, Math.max(u0, u1, u2) + 2), vmax = Math.min(img.height, Math.max(v0, v1, v2) + 2);
    if (umax > umin && vmax > vmin) ctx.drawImage(img, umin, vmin, umax - umin, vmax - vmin, umin, vmin, umax - umin, vmax - vmin);
  }
  function tri(a, b, c) {
    const cross = (b.s[0] - a.s[0]) * (c.s[1] - a.s[1]) - (b.s[1] - a.s[1]) * (c.s[0] - a.s[0]), isFront = cross > 0;
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    let nx = -(uy * vz - uz * vy), ny = -(uz * vx - ux * vz), nz = ux * vy - uy * vx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const lit = nx * L3[0] + ny * -L3[1] + nz * L3[2], base = L3[2];
    const gx = (a.s[0] + b.s[0] + c.s[0]) / 3, gy = (a.s[1] + b.s[1] + c.s[1]) / 3;
    ctx.save(); ctx.beginPath();
    for (const p of [a, b, c]) { const dx = p.s[0] - gx, dy = p.s[1] - gy, d = Math.hypot(dx, dy) || 1; ctx.lineTo(p.s[0] + (dx / d) * 0.7, p.s[1] + (dy / d) * 0.7); }
    ctx.closePath(); ctx.clip();
    texTri(isFront ? packTex : backTex, a, b, c);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const crumple = a.kind === "body" ? S.collapse * a.shade * 0.07 : 0, d = (lit - base) * (a.kind === "body" ? 0.8 + S.collapse * 0.2 : 0.8) + crumple;
    ctx.fillStyle = d < 0 ? `rgba(30,25,50,${Math.min(0.55, -d * 1.3)})` : `rgba(255,255,255,${Math.min(0.6, d * 1.8)})`;
    ctx.fillRect(gx - 60, gy - 60, 120, 120);
    ctx.restore();
  }
  function mesh(G) { for (let r = 0; r < G.length - 1; r++) for (let c = 0; c < NX - 1; c++) { const A1 = G[r][c], B = G[r][c + 1], C = G[r + 1][c], D = G[r + 1][c + 1]; tri(A1, B, D); tri(A1, D, C); } }
  function outline(G) { const R = G.length, pts = []; for (let c = 0; c < NX; c++) pts.push(G[0][c]); for (let r = 1; r < R; r++) pts.push(G[r][NX - 1]); for (let c = NX - 2; c >= 0; c--) pts.push(G[R - 1][c]); for (let r = R - 2; r > 0; r--) pts.push(G[r][0]); return pts; }
  function shadowOf(pts, blur, alpha) {
    ctx.save(); ctx.filter = `blur(${blur}px)`; ctx.fillStyle = `rgba(30,28,24,${alpha})`; ctx.beginPath();
    for (const p of pts) { const [x, y] = proj(p.ix + p.iz * 0.35 + 2, p.iy + p.iz * 0.55 + 4, 0); ctx.lineTo(x, y); } ctx.closePath(); ctx.fill(); ctx.restore();
  }
  // The card is the page's own element: placed, turned and scaled here; its shadow is drawn under it.
  function placeCard(under) {
    const c = S.card, el = card;
    if (c.st === "gone" || c.hidden) { el.style.visibility = "hidden"; return; }
    el.style.visibility = "visible";
    el.style.zIndex = under ? "1" : "3";
    const pv = c.prev || c, cx = lerp(pv.x, c.x, A), cy = lerp(pv.y, c.y, A), cz = lerp(pv.z, c.z, A);
    let x, y, m, a = lerp(pv.ang, c.ang, A);
    if (c.st === "fly") { const f = c.fly, t = lerp(pv.ft || 0, f.t, A), e = t * t * (3 - 2 * t); x = lerp(f.x0, f.x1, e); y = lerp(f.y0, f.y1, e) - Math.sin(Math.PI * t) * 90; m = lerp(f.m0, 0.12, e * e); a = lerp(f.a0, 0, e); }
    else {
      [x, y, m] = proj(cx, cy, cz);
      ctx = under ? bctx : fctx;
      ctx.save(); ctx.filter = `blur(${3 + cz * 0.25}px)`; ctx.fillStyle = `rgba(30,28,24,${0.26 - cz * 0.002})`;
      const [sx, sy] = proj(cx + cz * 0.35 + 1.5, cy + cz * 0.55 + 3, 0); ctx.translate(sx, sy); ctx.rotate(a); ctx.scale(m, m); ctx.beginPath(); ctx.roundRect(-CW / 2, -CH / 2, CW, CH, 14); ctx.fill(); ctx.restore();
    }
    el.style.transform = `translate(${x - CW / 2}px,${y - CH / 2}px) rotate(${a}rad) scale(${m})`;
    const p = 0.5 + 0.5 * Math.sin(S.f * 0.12);
    el.style.boxShadow = c.glow > 0 ? `0 0 0 ${3 + p * 2}px rgba(91,141,239,${c.glow * (0.35 + 0.45 * p)})` : "none";
  }
  function caption() {
    const s = S, c = s.card;
    if (SEND) return "";
    return s.f < 70 ? "" : !s.torn && !s.perf.some((L) => L.broken) ? "Tear the top off" : !s.torn ? "Keep pulling: it tears where you pull" : c.st === "in" ? "Click the card or the pack, or pull it out" : c.st === "held" ? "Put it down anywhere" : c.st === "rest" ? "Click the card to keep it" : "";
  }
  function draw(a = 1) {
    const s = S; A = a;
    for (const g of [bctx, fctx]) { g.setTransform(DPR, 0, 0, DPR, 0, 0); g.clearRect(0, 0, W, H); }
    for (const p of s.parts) { p.ix = lerp(p.px, p.x, a); p.iy = lerp(p.py, p.y, a); p.iz = lerp(p.pz, p.z, a); p.s = proj(p.ix, p.iy, p.iz); }
    ctx = bctx; ctx.globalAlpha = s.fade;
    if (!s.ball) shadowOf(outline(s.body), 9, 0.22);
    const stripLift = s.strip.flat().reduce((m, p) => Math.max(m, p.z), 0);
    if (stripLift > 1.5 && !s.ball) shadowOf(outline(s.strip), 3 + stripLift * 0.12, 0.18);
    ctx.globalAlpha = 1;
    const under = s.card.st === "in";
    if (under) placeCard(true);
    ctx = fctx; ctx.globalAlpha = s.fade;
    if (s.fade > 0) { mesh(s.body); if (!s.stripGone) mesh(s.strip); }
    if (s.sheenAt && s.f - s.sheenAt < 34) { // the seal catches the light as it is pressed
      const t = (s.f - s.sheenAt) / 34, x = lerp(s.left - 120, s.left + PW + 120, t);
      ctx.save(); ctx.globalCompositeOperation = "source-atop"; const g = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
      g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)"); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (!under) placeCard(false);
    const cap = caption(); if (cap !== lastCap) { lastCap = cap; on("caption:" + cap); }
  }

  // ---------- run ----------
  const onDown = (e) => { if (e.button > 0 || e.target.closest?.("button,a,input,textarea")) return; root.setPointerCapture?.(e.pointerId); down(e.clientX, e.clientY); };
  const onMove = (e) => {
    move(e.clientX, e.clientY); if (SEND) return;
    const c = S.card, [lx, ly] = cardLocal(e.clientX, e.clientY), onC = Math.abs(lx) < CW / 2 && Math.abs(ly) < CH / 2;
    const nearStrip = !S.torn && !S.ball && S.strip.flat().some((p) => Math.hypot(p.s[0] - e.clientX, p.s[1] - e.clientY) < 28);
    const onPack = c.st === "in" && S.torn && inPack(e.clientX, e.clientY);
    root.style.cursor = S.grab ? "grabbing" : onC && c.st === "rest" ? "pointer" : (onC && c.st === "in" && e.clientY < topEdgeY()) || nearStrip ? "grab" : onPack ? "pointer" : "";
  };
  const onUp = () => up();
  const onResize = () => size();
  if (!SEND) { root.addEventListener("pointerdown", onDown); root.addEventListener("pointermove", onMove); root.addEventListener("pointerup", onUp); root.addEventListener("pointercancel", onUp); }
  window.addEventListener("resize", onResize);
  reset();
  let last = performance.now(), acc = 0;
  const loop = (now) => {
    if (stopped) return;
    acc += Math.min(100, now - last); last = now;
    while (acc >= 1000 / 60) { step(); acc -= 1000 / 60; }
    draw(); raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return {
    /** Sending: the card is let go over the open pack. */
    send() { if (S.sendAt < 0) S.sendAt = S.f; },
    /** Where the card waits before it's sent (its centre and size), to lay the composer out under it. */
    layout() { return { x: S.C.x, y: Y0(), w: CW, h: CH }; },
    stop() {
      stopped = true; cancelAnimationFrame(raf); window.removeEventListener("resize", onResize);
      root.removeEventListener("pointerdown", onDown); root.removeEventListener("pointermove", onMove); root.removeEventListener("pointerup", onUp); root.removeEventListener("pointercancel", onUp);
    },
  };
}
