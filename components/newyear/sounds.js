// The New Year pack's own sound, made here sample by sample (nothing to download): the foil torn open along the fuse, in two channels.
const TAU = Math.PI * 2;
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** A filter that can move while it runs (state-variable): low, band and high at once. */
const svf = (sr) => { let a = 0, b = 0; return (x, f, q) => { const g = Math.tan(Math.PI * Math.min(f, sr * .45) / sr), k = 1 / q, h = (x - (k + g) * a - b) / (1 + g * (g + k)), bp = a + g * h, lp = b + g * bp; a = bp + g * h; b = lp + g * bp; return [lp, bp, h]; }; };
const blank = (sr, s) => [new Float32Array(Math.round(sr * s)), new Float32Array(Math.round(sr * s))];
const pan = (p) => [Math.cos((p + 1) * Math.PI / 4), Math.sin((p + 1) * Math.PI / 4)];
/** Sharp little cracks: `rate(t)` a second, `loud(t)`, between two pitches; `side(t)` where. */
function cracks(out, sr, r, { from, to, rate, loud, lo, hi, side, len = .006 }) {
  for (let t = from; t < to;) { t += -Math.log(1 - r() * .9999) / Math.max(1, rate(t)); if (t >= to) break; const n = Math.round(sr * len * (.4 + 1.6 * r())), i0 = Math.round(t * sr), f = lo * (hi / lo) ** r(), v = loud(t) * (.15 + .85 * r() ** 3), F = svf(sr), P = pan(Math.max(-1, Math.min(1, side(t) + (r() - .5) * .5))); for (let i = 0; i < n * 3 && i0 + i < out[0].length; i++) { const y = F((r() * 2 - 1) * Math.exp(-i / n * 2.2), f, 1.6)[1] * v; out[0][i0 + i] += y * P[0]; out[1][i0 + i] += y * P[1]; } }
}
/** Nothing under what a small speaker can say, `push` for how dense it is, and an end without a click. */
const finish = (out, sr, peak, push = 1.3) => { let m = 0; for (const x of out) { const a = Math.exp(-TAU * 48 / sr); for (let k = 0; k < 2; k++) { let p = 0, y = 0; for (let i = 0; i < x.length; i++) { y = a * (y + x[i] - p); p = x[i]; x[i] = y; } } } for (const x of out) for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); const fade = Math.round(sr * .06); for (const x of out) for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] / m * push) / Math.tanh(push) * peak * Math.min(1, (x.length - i) / fade); return out; };

/** The top strip torn off from left to right: foil that gives way tooth by tooth, a fuse hissing along it, and the last bit snapping free. */
export function tear(sr) {
  const D = 1.12, out = blank(sr, 1.7), r = rng(11), A = svf(sr), B = svf(sr), H = svf(sr); let ph = 0, tooth = 1;
  const pull = (t) => { const k = t / D; return k < 0 || k > 1 ? 0 : (.35 + .65 * Math.sin(Math.min(1, k * 1.5) * Math.PI / 2)) * (.62 + .38 * Math.sin(k * 23 + 2 * Math.sin(k * 9))) * Math.min(1, k * 40); };
  for (let i = 0; i < out[0].length; i++) {
    const t = i / sr, k = Math.min(1, t / D), v = pull(t), P = pan(-.55 + 1.1 * k); ph += (95 + 130 * k) / sr; if (ph >= 1) { ph -= 1; tooth = .25 + .75 * r(); }
    const n = r() * 2 - 1, zip = Math.exp(-ph * 5.5) * tooth, rip = A(n, 2300 + 2400 * k, 1.1)[1] * zip * 1.5 + B(n, 6200, .8)[1] * zip * .7;
    const his = H(r() * 2 - 1, 7200, .7)[2] * .085 * Math.min(1, t * 9) * Math.exp(-Math.max(0, t - D) * 7) * (.75 + .25 * r());
    const y = rip * v + his; out[0][i] += y * P[0]; out[1][i] += y * P[1];
  }
  cracks(out, sr, r, { from: 0, to: D, rate: (t) => 90 + 170 * t, loud: () => 1.1, lo: 2600, hi: 9000, side: (t) => -.55 + 1.1 * t / D });
  cracks(out, sr, r, { from: D - .015, to: D + .03, rate: () => 900, loud: () => 2.6, lo: 1100, hi: 6000, side: () => .5, len: .012 });
  cracks(out, sr, r, { from: D, to: D + .4, rate: () => 60, loud: (t) => .7 * Math.exp(-(t - D) * 6), lo: 3000, hi: 9000, side: () => .4 });
  return finish(out, sr, .55, 4);
}
