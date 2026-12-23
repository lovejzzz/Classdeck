// The arcade's sound: four voices of an old console (two pulses, a stepped triangle, shift-register noise), all made on the spot.
// The score is a function of time and of what has happened in the fight so far (its log), so any moment can be joined midway.
// 180 beats a minute: one sixteenth is exactly 5 frames of the game. Key of D minor; the win is in D major.
export const G0 = 1.55, S16 = 1 / 12, BAR = 16 * S16; const KNOW = .26; // a change in the fight is heard no sooner than this, so what is already queued never has to be taken back
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, midi = (s) => PC[s[0]] + (s[1] === "#" ? 1 : s[1] === "b" ? -1 : 0) + 12 * (+s.at(-1) + 1);
/** "D5 2 D6 4" → [[step, length, note] …], lengths in sixteenths. */
const line = (s) => { const a = s.split(" "), o = []; let p = 0; for (let i = 0; i < a.length; i += 2) { if (a[i] !== "-") o.push([p, +a[i + 1], midi(a[i])]); p += +a[i + 1]; } return o; };
const CH = Object.fromEntries(Object.entries({ Dm: "D3 D4 F4 A4 D5", F: "F3 C4 F4 A4 C5", G: "G3 D4 G4 B4 D5", Bb: "Bb2 D4 F4 Bb4 D5", C: "C3 C4 E4 G4 C5", Gm: "G3 D4 G4 Bb4 D5", A: "A2 C#4 E4 A4 C#5", Eb: "Eb3 Eb4 G4 Bb4 Eb5", Bo: "B2 D4 F4 B4 D5", A7: "A2 C#4 E4 G4 C#5", D: "D3 D4 F#4 A4 D5" }).map(([k, v]) => [k, v.split(" ").map(midi)]));
const bar = (c, l, b) => ({ c: c.split(" "), l: line(l), b: b && b.split(" ").map(midi) });
const MAIN = [ // an octave leap that falls back, then the same a fourth higher
  bar("Dm", "D5 2 D6 4 C6 2 A5 3 F5 3 G5 2"), bar("F", "A5 4 C6 2 A5 2 F5 3 G5 3 A5 2"), bar("G", "G5 2 G6 4 F6 2 D6 3 B5 3 D6 2"), bar("Bb C", "D6 3 C6 3 Bb5 2 C6 3 E6 3 G6 2"),
  bar("Dm", "F6 3 E6 3 D6 2 A5 4 D6 2 E6 2"), bar("F", "F6 3 C6 3 A5 2 C6 4 F6 2 G6 2"), bar("Gm", "G6 3 D6 3 Bb5 2 D6 4 F6 2 G6 2"), bar("A", "A6 4 G6 2 E6 2 C#6 2 E6 2 A5 4")];
const BOSS = [ // the floor creeps by half steps
  bar("Dm", "A5 6 Bb5 2 A5 4 F5 2 E5 2", "D3 D3 Eb3 D3 F3 D3 Eb3 D3"), bar("Eb", "G5 6 Bb5 2 Eb6 4 D6 2 Bb5 2", "Eb3 Eb3 Bb3 Eb3 G3 Eb3 Bb3 Eb3"),
  bar("Bo", "B5 3 D6 3 F6 2 G#6 4 F6 2 D6 2", "B2 B2 D3 B2 F3 B2 D3 B2"), bar("A7", "E6 3 C#6 3 A5 2 G5 2 A5 2 C#6 2 E6 2", "A2 A2 C#3 A2 E3 A2 G3 A2")];
const ARP = [1, 2, 3, 4, 3, 2, 1, 2, 3, 4, 3, 2, 3, 4, 3, 2];
/** Bars of the theme before the boss turns nasty: three at least, eight at most, always on a bar line. */
const turn = (g) => { const r = g.log.find((e) => e[1] === "rage" && e[2] === 1), k = r ? Math.ceil((r[0] + KNOW - G0) / BAR - 1e-6) : 8; return Math.max(3, Math.min(8, k)); };
const where = (g, n) => { const k = Math.floor(n / 16), m = turn(g); return k < m ? { b: MAIN[k % 8], k, boss: false, next: m - k === 1 } : { b: BOSS[(k - m) % 4], k: k - m, boss: true, next: false }; };
const chordAt = (g, t) => { if (g.dead && t >= g.dead) return CH.D; const n = Math.max(0, Math.floor((t - G0) / S16 + 1e-6)), { b } = where(g, n); return CH[b.c[b.c.length > 1 && n % 16 >= 8 ? 1 : 0]]; };
// One sound: v = voice (p pulse, t triangle, n noise), d = how long, g = how loud, w = pulse width, m = note, to = the note it slides to, r/to = noise pitch, s = level it falls to, vib, pan, say = who plays it.
const kick = (t, g = .32) => ({ t, v: "t", m: 52, to: 28, d: .11, g, s: .3, say: "kick" }), snare = (t, g = .27) => ({ t, v: "n", r: .62, to: .4, d: .11, g, s: .08, say: "snare" }), hat = (t, g = .08, d = .03) => ({ t, v: "n", r: 1.6, d, g, s: .1, say: "hat" }), crash = (t, g = .18) => ({ t, v: "n", r: 1.1, to: .7, d: .7, g, s: .02, say: "crash" });
const lead = (t, d, m, g = .115, w = .25) => ({ t, v: "p", m, d: d * .94, g: g * (m > 84 ? .8 : 1), w, s: .62, vib: d > .2, say: "lead", echo: 1 }), arp = (t, m, g = .05, w = .125) => ({ t, v: "p", m, d: S16 * .8, g, w, s: .5, pan: -.25, say: "arp" }), bass = (t, d, m, g = .23) => ({ t, v: "t", m, d: d * .9, g, s: .85, say: "bass" });
/** Before the fight: six steps up as the pack rises, the tube lights (.72), a run into the first bar. */
const intro = () => { const o = [], a = "D4 F4 A4 D5 F5 A5".split(" ").map(midi), at = (n) => G0 - 16 * S16 + n * S16; a.forEach((m, i) => o.push({ ...arp(at(i), m, .04 + i * .008, .25), pan: 0 })); o.push(bass(at(0), .46, 50, .16)); o.push({ t: .70, v: "n", r: .5, to: 2.2, d: .22, g: .20, s: .02, say: "tube" }, { t: .70, v: "p", m: 45, to: 93, d: .10, g: .05, w: .5, s: .3, say: "tube" });
  for (const [n, m] of [[8, 69], [10, 69], [12, 69], [13, 71], [14, 73], [15, 76]]) o.push({ ...lead(at(n), n < 12 ? .13 : S16, m, .10), echo: 0 }); o.push(bass(at(8), .3, 45, .24), bass(at(12), .3, 45, .24), kick(at(8))); for (let i = 12; i < 16; i++) o.push(snare(at(i), .09 + (i - 12) * .055)); return o; };
/** Everything the band plays from t0 up to t1. */
function band(g, t0, t1) {
  const o = [], end = g.dead || 1e9; if (t0 < G0) o.push(...intro().filter((e) => e.t >= t0 && e.t < t1));
  for (let n = Math.max(0, Math.ceil((t0 - G0) / S16 - 1e-6)); G0 + n * S16 < Math.min(t1, end) - 1e-9; n++) {
    const t = G0 + n * S16, i = n % 16, { b, k, boss, next } = where(g, n), c = CH[b.c[b.c.length > 1 && i >= 8 ? 1 : 0]], hot = boss && g.log.some((e) => e[1] === "rage" && e[2] === 2 && e[0] + KNOW < t - (i % 4) * S16), q = b.l.find((x) => x[0] === i), full = !boss && k % 8 >= 4;
    if (q) { o.push(lead(t, q[1] * S16, q[2], .115, boss ? .5 : full ? .5 : .25)); if (full || hot) { let h = 0; for (const x of c.slice(1)) for (const y of [x, x + 12]) if (y <= q[2] - 3 && y > h) h = y; o.push({ ...lead(t, q[1] * S16, h, .05, .25), echo: 0, pan: -.2, say: "second" }); } }
    if (!full && !(hot && q)) o.push(arp(t, c[ARP[i]], i % 4 ? .058 : .072, boss ? .25 : .125));
    if (b.b) { if (i % 2 === 0) o.push(bass(t, S16 * 2, b.b[i / 2])); } else { const r = c[0], p = { 0: [2, 0], 2: [1, 12], 3: [1, 0], 4: [2, 12], 6: [2, 0], 8: [2, 0], 10: [1, 12], 11: [1, 0], 12: [2, 12], 14: [2, 7] }[i]; if (p) o.push(bass(t, S16 * p[0], r + p[1])); }
    const fill = (next || (!boss && k % 8 === 7)) && i >= 12; if ((boss ? [0, 3, 6, 8, 11, 14] : [0, 6, 8, 10]).includes(i)) o.push(kick(t)); if (fill) o.push(snare(t, .14 + (i - 12) * .045)); else if (i === 4 || i === 12) o.push(snare(t)); if (!fill && (hot || i % 2 === 0)) o.push(hat(t, i % 4 === 2 ? .10 : .065, i === 14 ? .09 : .03)); if (i === 0 && (k === 0 || (!boss && k === 4))) o.push(crash(t));
    if (i % 2 === 0) o.push({ t, v: "p", m: c[0] + (c[0] < 52 ? 48 : 36), to: c[0] + 24, d: .05, g: .04, w: .125, s: .2, pan: .15, say: "shot" }); // the ship's gun ticks along in time, and in tune
  }
  if (g.dead) o.push(...win(g).filter((e) => e.t >= t0 && e.t < t1)); return o;
}
/** When card i is home (it eases in: the eye has it down a little before the pose is final). */
export const landAt = (X, n, i) => X + 2.73 + i * Math.min(.07, .5 / n) + .78;
/** The win: under the falling cards, ten beats, stretched so that the last chord is the last card. */
function win(g) {
  const X = g.dead, n = g.n0, o = [], a = X + .38, z = landAt(X, n, n - 1), q = (z - a) / 10, at = (b) => a + b * q, L = (b, d, m, m2) => { o.push(lead(at(b), d * q, midi(m), .12, .5)); if (m2) o.push({ ...lead(at(b), d * q, midi(m2), .055, .25), echo: 0, pan: -.2, say: "second" }); };
  L(0, .5, "A4", "F#4"); L(.5, .5, "D5", "A4"); L(1, .5, "F#5", "D5"); L(1.5, .5, "A5", "F#5"); L(2, 1.5, "B5", "G5"); L(3.5, .5, "A5", "D5"); L(4, 1, "G5", "D5"); L(5, 1, "D6", "B5"); L(6, 1, "D6", "Bb5"); L(7, 1, "F6", "D6"); L(8, 1, "E6", "C#6");
  const B = [[0, "D3"], [1, "D3"], [2, "G3"], [2.75, "G3"], [3, "D3"], [3.5, "G3"], [4, "G3"], [4.75, "G3"], [5, "D3"], [5.5, "G3"], [6, "Bb2"], [6.75, "Bb2"], [7, "F3"], [7.5, "Bb2"], [8, "A2"], [8.75, "A2"], [9, "E3"], [9.5, "A2"]]; B.forEach(([b, m], i) => o.push(bass(at(b), ((B[i + 1]?.[0] ?? 10) - b) * q, midi(m), .24)));
  for (let b = 0; b < 10; b++) { o.push(b % 2 ? snare(at(b), .22) : kick(at(b), .3), hat(at(b + .5), .09)); } for (let i = 1; i < 4; i++) o.push(snare(at(9 + i / 4), .09 + i * .045)); o.push(crash(at(2), .15));
  const up = "A4 C#5 E5 G5 A5 C#6 E6 G6 A6 C#7 E7".split(" ").map(midi); for (let i = 0; i < n - 1; i++) o.push({ t: landAt(X, n, i), v: "p", m: up[n > 6 ? i : i + 3], d: .11, g: .07, w: .25, s: .3, say: "land" }); // each card lands on a note of its own
  for (const [m, g1, w, v] of [["D3", .27, 0, "t"], ["F#6", .10, .5, "p"], ["D6", .06, .25, "p"], ["A5", .05, .25, "p"]]) o.push({ t: z, v, m: midi(m), d: .62, g: g1, w, s: .12, vib: m === "F#6", key: 1, say: "last" }); o.push({ ...kick(z, .36), key: 1 }, { ...crash(z, .18), key: 1 });
  // What falls and what leaves: the cards ring once on the ground, the ship pulls away.
  for (let i = 0; i < n; i++) o.push({ t: X + 1.02 + i * Math.min(.05, .4 / n), v: "p", m: [79, 83, 86, 91][i % 4], d: .07, g: .045, w: .125, s: .2, pan: (i / n - .4) * .8, say: "coin" }); o.push({ t: X + .88, v: "n", r: .25, to: 1.4, d: .5, g: .05, s: .1, at: .12, say: "away" }); return o;
}
/** What one thing that happened in the fight sounds like; `x` = where, -1…1. */
function effect(g, [t, k, a, x = 0]) {
  const c = chordAt(g, t), pan = Math.max(-.6, Math.min(.6, x * .6)), P = (dt, m, to, d, v, w = .25, s = .2) => ({ t: t + dt, v: "p", m, to, d, g: v, w, s, pan, say: k }), Z = (dt, r, to, d, v, s = .03) => ({ t: t + dt, v: "n", r, to, d, g: v, s, pan, say: k });
  if (k === "hit") return [Z(0, .5, .3, .04, .08), P(0, c[1], c[1] - 12, .04, .045, .5)];
  if (k === "mini") return [Z(0, .5, .12, .20, .18), P(0, c[3] + 12, c[1], .12, .04)];
  if (k === "pod") return [Z(0, .4, .05, .50, .34), Z(.10, .3, .06, .30, .20), { ...P(0, 50, 26, .28, .22), v: "t" }, P(0, c[4] + 12, c[1], .22, .05)];
  if (k === "drop") return [c[3], c[4], c[3] + 12].map((m, i) => P(i * .05, m, 0, .06, .03, .5));
  if (k === "pow") return [c[1], c[2], c[3], c[4], c[2] + 12, c[3] + 12, c[4] + 12].map((m, i) => P(i * .042, m + 12, 0, i === 6 ? .2 : .055, .06, .5));
  if (k === "hurt") return [Z(0, .35, .08, .22, .22), P(0, c[3] + 12, c[1] - 12, .28, .085, .5)];
  if (k === "bomb") return [Z(0, 1.4, .04, .85, .40), { ...P(0, 62, 26, .55, .32), v: "t" }, P(0, c[4] + 24, c[1], .45, .06, .5), P(.07, c[3] + 24, c[1], .40, .04, .25)];
  if (k === "warn") return [0, 1, 2, 3, 4, 5].map((i) => P(i * .125, i % 2 ? 81 : 86, 0, .075, .075, .125, .7));
  if (k === "beam") return [Z(0, .10, .22, .68, .10, .5), { ...P(0, 38, 37, .68, .06, .125, .7), buzz: 1 }];
  if (k === "wake") return [P(0, 86, 62, .09, .07), Z(.09, .5, .12, .16, .10), P(.09, 50, 38, .16, .05, .5)];
  if (k === "dead") return [Z(0, .7, .03, 1.15, .60), Z(.12, .4, .05, .5, .26), Z(.27, .5, .05, .45, .20), { ...P(0, 57, 24, .70, .44), v: "t" }, P(0, 74, 38, .34, .06, .5)];
  return [];
}
/** The voices, on any audio context: live, or offline for a test. */
export class Rack {
  constructor(x) {
    this.x = x; const wave = (f) => { const N = 48, re = new Float32Array(N), im = new Float32Array(N); for (let n = 1; n < N; n++) [re[n], im[n]] = f(n); return x.createPeriodicWave(re, im, { disableNormalization: true }); };
    this.w = Object.fromEntries([.125, .25, .5].map((d) => [d, wave((n) => { const k = 2 / (n * Math.PI), a = 6.28318 * n * d; return [k * Math.sin(a), k * (1 - Math.cos(a))]; })]));
    const st = Array.from({ length: 32 }, (_, i) => (i < 16 ? 15 - i : i - 16) / 7.5 - 1); this.tri = wave((n) => { let a = 0, b = 0; st.forEach((v, i) => { a += v * Math.cos(6.28318 * n * i / 32) / 16; b += v * Math.sin(6.28318 * n * i / 32) / 16; }); const h = Math.sin(Math.PI * n / 32) / (Math.PI * n / 32); return [a * h, b * h]; }); // 32 steps of 4 bits
    const L = 32767, b = this.noise = x.createBuffer(1, L, 44100), d = b.getChannelData(0); let r = 1; for (let i = 0; i < L; i++) { const f = (r ^ (r >> 1)) & 1; r = (r >> 1) | (f << 14); d[i] = (r & 1 ? .5 : -.5); }
    const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const v = i / 512 - 1, a = Math.abs(v); c[i] = Math.sign(v) * (a < .4 ? a : .4 + .26 * Math.tanh((a - .4) / .26)); } this.curve = c; // never louder than .66 (-3.6 dB)
  }
  /** A fresh desk: band and effects apart, so that either can be cut. */
  open(rate = 1, out = this.x.destination) { const x = this.x, D = { v: [], rate, last: {} }, m = D.out = x.createGain(), hp = x.createBiquadFilter(), lp = x.createBiquadFilter(), s = x.createWaveShaper(); hp.type = "highpass"; hp.frequency.value = 45; lp.type = "lowpass"; lp.Q.value = .4; lp.frequency.value = rate < .8 ? 1500 : 13000; s.curve = this.curve; m.gain.value = rate < .8 ? .36 : .54; m.connect(hp).connect(lp).connect(s).connect(out);
    const e = D.echo = x.createDelay(.6), f = x.createGain(), w = x.createGain(); e.delayTime.value = 3 * S16; f.gain.value = .28; w.gain.value = .24; e.connect(f).connect(e); e.connect(w).connect(m); D.all = [m, hp, lp, s, e, f, w]; D.band = this.bus(D); D.sfx = this.bus(D); return D; }
  bus(D) { const b = this.x.createGain(); b.connect(D.out); return b; }
  play(D, e, when, grp = "band") {
    const x = this.x, R = D.rate, slow = R < .8, fast = R > 1.5, now = x.currentTime; if (fast && !e.key) { if (/arp|hat|second|shot|coin|snare/.test(e.say) || when - (D.last[e.say] ?? -9) < .075) return; D.last[e.say] = when; }
    let d = e.key ? e.d : Math.max(.03, fast ? Math.max(.06, e.d / R) : slow ? Math.min(e.d / R, grp === "band" ? 9 : e.d * 1.8) : e.d); if (when < now) { d -= now - when; when = now; } if (d < .015) return;
    const g = x.createGain(), a = Math.min(e.at || .003, d * .4), P = slow ? .749 : 1, hz = (m) => 440 * 2 ** ((m - 69) / 12) * P; let o; // slow motion: a fourth lower and muffled
    if (e.v === "n") { o = x.createBufferSource(); o.buffer = this.noise; o.loop = true; o.playbackRate.setValueAtTime(e.r * P, when); if (e.to) o.playbackRate.exponentialRampToValueAtTime(e.to * P, when + d); }
    else { o = x.createOscillator(); o.setPeriodicWave(e.v === "t" ? this.tri : this.w[e.w]); o.frequency.setValueAtTime(hz(e.m), when); if (e.to) o.frequency.exponentialRampToValueAtTime(hz(e.to), when + (e.say === "kick" ? .06 : d)); const wob = e.buzz ? [23, 60, 0] : e.vib && d > .2 ? [5.6, 16, .12] : null; if (wob) { const n = Math.max(8, Math.ceil(d * 90)), c = new Float32Array(n); for (let i = 0; i < n; i++) { const u = i / (n - 1) * d; c[i] = Math.sin(6.2832 * wob[0] * u) * wob[1] * Math.min(1, Math.max(0, u - wob[2]) * 9); } o.detune.setValueCurveAtTime(c, when, d); } }
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(e.g, when + a); g.gain.linearRampToValueAtTime(e.g * e.s, when + d - Math.min(.006, d * .2)); g.gain.linearRampToValueAtTime(0, when + d);
    const all = [o, g]; o.connect(g); let last = g; if (e.pan) { last = x.createStereoPanner(); last.pan.value = e.pan; g.connect(last); all.push(last); } last.connect(D[grp]); if (e.echo && !fast) last.connect(D.echo); o.start(when, e.v === "n" ? (when * 7.31) % .5 : 0); o.stop(when + d + .01); const v = { o, grp }; D.v.push(v); o.onended = () => { all.forEach((q) => q.disconnect()); const i = D.v.indexOf(v); if (i >= 0) D.v.splice(i, 1); };
  }
  /** Silence one side (or all) without a click, and let its nodes go. */
  cut(D, grp, f = .012) { const n = this.x.currentTime, b = grp ? D[grp] : D.out; b.gain.setValueAtTime(b.gain.value, n); b.gain.linearRampToValueAtTime(0, n + f); for (const v of D.v) if (!grp || v.grp === grp) v.o.stop(n + f + .004); if (grp) { D[grp] = this.bus(D); setTimeout(() => b.disconnect(), 60); } else setTimeout(() => D.all.concat(D.band, D.sfx).forEach((q) => q.disconnect()), 60); }
}
/** The whole of a finished fight, in order: for a test. */
export const score = (g) => [...band(g, 0, 1e4).map((e) => ({ ...e, grp: "band" })), ...g.log.flatMap((e) => effect(g, e)).map((e) => ({ ...e, grp: "sfx" }))].sort((a, b) => a.t - b.t);
let ctx = null, rack = null, sleep = 0; // one context for the page, made at the first click
/** The player for one game. `fight(t)` → { log, dead, n0 } as it stands at t. The page calls wake() in the click, tick() every frame, stop() when it is over. */
export function chip(fight) {
  let D = null, tail = null, A = 0, T = 0, cur = 0, seen = 0, dead = false, asked = 0; const AHEAD = .14;
  const wake = () => { try { ctx ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "interactive" }); rack ||= new Rack(ctx); clearTimeout(sleep); sleep = 0; if (ctx.state !== "running") ctx.resume().catch(() => {}); } catch { ctx = null; } };
  const rest = (ms) => { clearTimeout(sleep); sleep = setTimeout(() => { sleep = 0; ctx?.suspend().catch(() => {}); }, ms); };
  const hush = () => { if (D) rack.cut(D); else if (sleep || ctx?.state !== "running") return; D = null; if (!tail) rest(80); }, stop = () => { if (tail) rack.cut(tail); tail = null; hush(); };
  const start = (t, rate) => { if (D) rack.cut(D); clearTimeout(sleep); sleep = 0; D = rack.open(rate); T = t; A = ctx.currentTime + .004; cur = t; seen = t < .12 ? -1 : t; const g = fight(t); dead = !!g.dead && t >= g.dead; for (const e of band(g, t - .8, t)) if (e.t + e.d > t + .06 && e.d > .15) rack.play(D, { ...e, d: e.t + e.d - t, at: .02 }, A); }; // long notes are joined midway
  return { wake, stop,
    tick(t, on, rate) {
      if (!on || document.hidden) { if (D && t > 1 && !document.hidden) { const g = fight(t); if (g.dead && t >= g.dead + 4.39) { const d = tail = D; D = null; rest(800); setTimeout(() => { if (tail === d) { rack.cut(d); tail = null; } }, 700); return; } } return hush(); } // the last chord may ring out
      if (ctx?.state !== "running") { if (D) rack.cut(D); D = null; if (performance.now() - asked > 250) { asked = performance.now(); wake(); } return; } const now = ctx.currentTime; if (!D) start(t, rate); else { const off = (now - A) + (T - t) / rate; if (D.rate !== rate || Math.abs(off) > .09) start(t, rate); else A += off * .04; }
      const g = fight(t); if (!dead && g.dead && t >= g.dead) { dead = true; rack.cut(D, "band"); cur = Math.max(t, cur); }
      for (const e of g.log) if (e[0] > seen && e[0] <= t && t - e[0] < .12) { if (e[1] === "bomb" || e[1] === "dead") rack.cut(D, "sfx"); for (const s of effect(g, e)) rack.play(D, s, now + .004 + (s.t - e[0]) / rate, "sfx"); } seen = t;
      const lag = Math.min(.08, ctx.outputLatency || 0), to = (now - A) * rate + T + (AHEAD + lag) * rate; if (to > cur) { for (const e of band(g, cur, to)) { const w = A + (e.t - T) / rate - lag; if (w > now - .03) rack.play(D, e, w); } cur = to; }
    } };
}
