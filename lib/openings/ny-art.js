// The New Year pack's print: a year in lines of gold over a burst, stamped on red foil. Drawn here (no fonts for the
// year, no pictures to fetch), as masks for the 3D pack, as points for its firework, and flat for where 3D can't be shown.
const W = 1024, H = 1452, TOP = 104;
/** @returns {[HTMLCanvasElement, CanvasRenderingContext2D]} */
const sheet = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d", { willReadFrequently: true })]; };

// One figure as a single line, in a box w × h around (0, 0).
const FIGURE = {
  0: (g, w, h) => { const r = w / 2; g.moveTo(-r, 0); g.lineTo(-r, -h / 2 + r); g.arc(0, -h / 2 + r, r, Math.PI, 0); g.lineTo(r, h / 2 - r); g.arc(0, h / 2 - r, r, 0, Math.PI); g.closePath(); },
  2: (g, w, h) => { const r = w / 2; g.moveTo(-r, -h / 2 + r * 1.15); g.lineTo(-r, -h / 2 + r); g.arc(0, -h / 2 + r, r, Math.PI, 0); g.bezierCurveTo(r, h * .06, -r, h * .12, -r, h / 2); g.lineTo(r * 1.32, h / 2); },
  7: (g, w, h) => { const r = w / 2; g.moveTo(-r * 1.3, -h / 2); g.lineTo(r, -h / 2); g.bezierCurveTo(r, -h * .1, -r * .3, h * .02, -r * .3, h / 2 + w * .31); },
};
/** Lines side by side along a figure: gold, gap, gold… from the outside in. */
function lined(g, digit, x, y, w, h, thick, n) {
  const step = thick / (2 * n - 1);
  g.save(); g.translate(x, y); g.lineJoin = "round"; g.lineCap = "butt";
  for (let i = 0; i < n; i++) for (const gold of [true, false]) {
    const lw = thick - (i * 4 + (gold ? 0 : 2)) * step; if (lw <= 0) break;
    g.globalCompositeOperation = gold ? "source-over" : "destination-out"; g.lineWidth = lw; g.beginPath(); FIGURE[digit](g, w, h); g.stroke();
  }
  g.restore();
}
function halo(g, digit, x, y, w, h, lw) { g.save(); g.translate(x, y); g.globalCompositeOperation = "destination-out"; g.lineJoin = "round"; g.lineCap = "square"; g.lineWidth = lw; g.beginPath(); FIGURE[digit](g, w, h); g.stroke(); g.restore(); }

/** A burst: strokes that thicken as they fly, a spark at the end of each. */
function burst(g, cx, cy, r0, R, n, k = 1) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + .02, long = i % 2 ? 1 : i % 4 ? .86 : .72, r1 = r0 + (R - r0) * long, c = Math.cos(a), s = Math.sin(a);
    for (let j = 0, r = r0; r < r1; j++) {
      const f = (r - r0) / (R - r0), len = (10 + 44 * f) * k, w = (1.2 + 3.4 * f) * k;
      g.beginPath(); g.moveTo(cx + c * r - s * w * .3, cy + s * r + c * w * .3); g.lineTo(cx + c * (r + len) - s * w, cy + s * (r + len) + c * w); g.lineTo(cx + c * (r + len) + s * w, cy + s * (r + len) - c * w); g.lineTo(cx + c * r + s * w * .3, cy + s * r - c * w * .3); g.fill();
      r += len + (9 + 8 * f) * k;
    }
    g.beginPath(); g.arc(cx + c * (r1 + 24 * k), cy + s * (r1 + 24 * k), (i % 2 ? 6.5 : 4.5) * k, 0, 7); g.fill();
  }
}

const YEAR = [["2", 296, 452], ["0", 730, 452], ["2", 296, 1010], ["7", 736, 1010]];
/** What is stamped in gold, white on nothing. */
function gold(font) {
  const [c, g] = sheet(W, H); g.fillStyle = g.strokeStyle = "#fff";
  burst(g, 512, 731, 40, 830, 96);
  for (const [d, x, y] of YEAR) halo(g, d, x, y, 236, 372, 196);
  g.clearRect(0, 0, W, TOP + 26); g.clearRect(0, 1300, W, H);
  for (const [d, x, y] of YEAR) lined(g, d, x, y, 236, 372, 152, 5);
  // The seal along the top is its fuse: a twisted cord.
  g.fillStyle = "#fff";
  for (let x = -20; x < W + 20; x += 17) { g.save(); g.translate(x, 60); g.rotate(-.62); g.beginPath(); g.ellipse(0, 0, 6.2, 15, 0, 0, 7); g.fill(); g.restore(); }
  g.fillRect(0, TOP + 8, W, 3);
  g.textAlign = "center"; g.textBaseline = "alphabetic"; g.font = `46px ${font}`; g.letterSpacing = "13px"; g.fillText("HAPPY NEW YEAR", 518, 1386);
  return c;
}
/** The pack's outline, toothed at its ends. */
function outline(g) { const n = 28, a = 15; g.beginPath(); for (let i = 0; i <= n; i++) g.lineTo((i / n) * W, i % 2 ? a : 1); for (let i = n; i >= 0; i--) g.lineTo((i / n) * W, i % 2 ? H - a : H - 1); g.closePath(); }

/** { shape: the pack's outline; art: gold in red, its raised edge in green }. */
export function packSheets(font) {
  const [shape, s] = sheet(W, H); s.fillStyle = "#fff"; outline(s); s.fill();
  const m = gold(font), [soft, b] = sheet(W, H); b.filter = "blur(3.2px)"; b.drawImage(m, 0, 0);
  const [art, g] = sheet(W, H), out = g.createImageData(W, H), A = m.getContext("2d").getImageData(0, 0, W, H).data, B = b.getImageData(0, 0, W, H).data;
  for (let i = 0; i < out.data.length; i += 4) { out.data[i] = A[i + 3]; out.data[i + 1] = B[i + 3]; out.data[i + 3] = 255; }
  g.putImageData(out, 0, 0);
  return { shape, art };
}
/** The pack flat, in colour. @param {string} font @returns {HTMLCanvasElement} */
export function flatPack(font) {
  const [c, g] = sheet(W, H), red = g.createLinearGradient(0, 0, W, H); red.addColorStop(0, "#c3202a"); red.addColorStop(.5, "#a01019"); red.addColorStop(1, "#7a0912");
  g.fillStyle = red; outline(g); g.fill();
  const m = gold(font), k = m.getContext("2d"), y = k.createLinearGradient(0, 0, W, H); [[0, "#f8e0a0"], [.3, "#d9a13f"], [.5, "#fbe9b6"], [.75, "#c98a2c"], [1, "#f1cf85"]].forEach(([a, q]) => y.addColorStop(a, q));
  k.globalCompositeOperation = "source-in"; k.fillStyle = y; k.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-atop"; g.drawImage(m, 0, 0);
  return c;
}
/** Points along the year, written in one line, or in two (`tall`, for a phone): n of [x, y, digit, how near the middle of the line], x about −1…1. */
export function yearPoints(n, rnd, tall = false) {
  const w = tall ? 452 : 900, h = tall ? 500 : 260, [, g] = sheet(w, h); g.strokeStyle = "#fff"; const out = new Float32Array(n * 4), at = [];
  [..."2027"].forEach((d, i) => lined(g, d, 118 + (tall ? i % 2 : i) * (tall ? 212 : 221), 126 + (tall && i > 1 ? 246 : 0), 112, 168, 50, 3));
  const px = g.getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 120) at.push([x, y]);
  for (let i = 0; i < n; i++) { const [x, y] = at[Math.floor(rnd() * at.length)]; out.set([(x + rnd() - w / 2) / (w / 2), -(y + rnd() - h / 2) / (w / 2), Math.floor(x / 225), rnd()], i * 4); }
  return out;
}
