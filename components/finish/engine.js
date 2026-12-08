// Draws a live card finish (lib/finishes.ts) on a canvas: square glitter on a 2D canvas, or a lit material from a shader.
// Ported from the glitter-swatch pages. Nothing here touches the page at import: the WebGL context, the drop sprite
// and the path sampler are made on first use, so a server render or a browser without WebGL simply gets the cover.
// zoom-safe: the pointer arrives as a fraction of the card (0–1) and becomes canvas pixels by the canvas's own size.

const dpr = () => Math.min(2, window.devicePixelRatio || 1);
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
// The icons a figure of stars can take (the app's own line icons)
const FIGURES = { world: ["M2.5 12.0a9.5 9.5 0 1 0 19.0 0a9.5 9.5 0 1 0 -19.0 0", "M2.5 12h19", "M12 2.5a14.5 14.5 0 0 1 0 19 14.5 14.5 0 0 1 0-19"] };

let SAMPLER = null;
function samplePath(d, step) {
  if (!SAMPLER) { SAMPLER = document.createElementNS("http://www.w3.org/2000/svg", "svg"); SAMPLER.style.cssText = "position:absolute;width:0;height:0;overflow:hidden"; document.body.appendChild(SAMPLER); }
  const el = document.createElementNS("http://www.w3.org/2000/svg", "path"); el.setAttribute("d", d); SAMPLER.appendChild(el);
  const L = el.getTotalLength(), n = Math.max(1, Math.round(L / step)), pts = [];
  for (let i = 0; i <= n; i++) { const q = el.getPointAtLength(L * i / n); pts.push([q.x, q.y]); }
  el.remove(); return pts;
}
let GRAIN = null, LINES = null;
function grainPattern(ctx) {
  if (!GRAIN) { const c = document.createElement("canvas"); c.width = c.height = 96; const x = c.getContext("2d"), d = x.createImageData(96, 96);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < .5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() * 60; }
    x.putImageData(d, 0, 0); GRAIN = c; }
  return ctx.createPattern(GRAIN, "repeat");
}
function linesPattern(ctx) {
  if (!LINES) { const c = document.createElement("canvas"); c.width = 6; c.height = 4; const x = c.getContext("2d"); x.fillStyle = "rgba(90,90,100,.5)"; x.fillRect(0, 0, 1.4, 4); LINES = c; }
  return ctx.createPattern(LINES, "repeat");
}
const lattice = (x, y) => ((x + y) / 13) % 1 < .22 || ((((x - y) / 13) % 1) + 1) % 1 < .22;

// —— square glitter on a 2D canvas ——
class Flakes {
  constructor(f, seed) { this.f = f; this.seed = seed; this.rgb = f.pal.map(hex); }
  size(w, h) {
    const f = this.f, rand = rng(this.seed), out = [];
    const flake = (x, y, s, a) => ({ x, y, s, fx: rand() * 2.4 - 1.2, fy: rand() * 2.4 - 1.2, ph: rand() * 6.283, ci: (rand() * f.pal.length) | 0, a, sp: .7 + rand() * 1.6, th: .08 + rand() * .62, on: 0 });
    for (let y = 0; y < h; y += f.cell) for (let x = 0; x < w; x += f.cell) {
      if (rand() > f.density) continue;
      if (f.mask === "lattice" && !lattice(x, y)) continue;
      out.push(flake(x, y, (rand() < f.big ? 2 : 1) * f.cell * f.fill, .45 + rand() * .55));
    }
    this.pairs = [];
    if (f.figure) {
      const sc = Math.min(w, h) * (f.figSize || .62) / 24, ox = w * .5 - 12 * sc, oy = h * (f.figY || .4) - 12 * sc;
      for (const d of FIGURES[f.figure]) { let prev = -1; for (const [px, py] of samplePath(d, 2.4)) { out.push({ ...flake(ox + px * sc - 2, oy + py * sc - 2, rand() < .2 ? 6 : 4, .8 + rand() * .2), th: .02 + rand() * .2 }); if (prev >= 0) this.pairs.push([prev, out.length - 1]); prev = out.length - 1; } }
    }
    this.flakes = out;
  }
  draw(ctx, w, h, t, st) {
    const f = this.f, L = st.light, tw = !st.reduced, n = this.rgb.length, amt = st.amt, now = st.now, LIFE = 1100, trail = st.trail;
    const R = Math.max(w, h) * .17, R2 = R * R;
    if (f.film) {
      let k = f.filmA ?? .35;
      if (f.flash) { const fx = L.x - f.flash[0], fy = L.y - f.flash[1]; k *= Math.max(.05, Math.exp(-(fx * fx + fy * fy) / .22)); } else k *= .55 + .45 * Math.min(1, amt * 1.4 + .15);
      const ang = 2.25, ux = Math.cos(ang), uy = Math.sin(ang), d = Math.hypot(w, h), off = (L.x * .55 + L.y * .3) * d;
      const g = ctx.createLinearGradient(w / 2 - ux * d + ux * off, h / 2 - uy * d + uy * off, w / 2 + ux * d + ux * off, h / 2 + uy * d + uy * off);
      const cs = f.film, nn = cs.length * 3; for (let i = 0; i <= nn; i++) g.addColorStop(i / nn, cs[i % cs.length]);
      ctx.globalAlpha = k; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1;
    }
    // At rest a card shows little of its glitter; the pointer's trail and a steep tilt bring it out
    const rest = f.rest * .16, shift = f.shift ? Math.floor((L.x * 1.3 + L.y * .9) * 2.2 + 20) : 0;
    for (const fl of this.flakes) {
      fl.on = 0;
      const dx = fl.fx - L.x * 1.1, dy = fl.fy - L.y * 1.1, g = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / .45), glint = g * g * g * f.glint;
      let tr = 0; for (const p of trail) { const k = 1 - (now - p.t) / LIFE, px = fl.x - p.x, py = fl.y - p.y, e = Math.exp(-(px * px + py * py) / R2) * k * k; if (e > tr) tr = e; }
      const lit = tr > fl.th ? Math.min(1, (tr - fl.th) * 5) : 0, cover = amt > fl.th ? Math.min(1, (amt - fl.th) * 3.5) : 0;
      const tws = tw ? .5 + .5 * Math.sin(t * .0026 * fl.sp + fl.ph) : .6, on = Math.max(lit, cover);
      const a = fl.a * Math.min(1, rest * (.35 + 1.1 * tws) + on * (.6 + .4 * tws) + glint * Math.min(1, .15 + on + amt));
      if (a < .03) continue;
      fl.on = a;
      let c = this.rgb[(fl.ci + shift + (lit > .5 ? 1 : 0)) % n]; if (glint * (on + .2) > .35) c = [255, 255, 255];
      ctx.globalAlpha = a; ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; ctx.fillRect(fl.x, fl.y, fl.s, fl.s);
    }
    ctx.globalAlpha = 1;
    if (this.pairs.length) {
      ctx.lineWidth = .45; ctx.strokeStyle = "#ffffff";
      for (const [i, j] of this.pairs) { const A = this.flakes[i], B = this.flakes[j], al = Math.min(A.on, B.on); if (al < .12) continue; ctx.globalAlpha = al * .55; ctx.beginPath(); ctx.moveTo(A.x + A.s / 2, A.y + A.s / 2); ctx.lineTo(B.x + B.s / 2, B.y + B.s / 2); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }
    // a torch: the card is dark except round the pointer (or where the tilt points)
    if (f.fx === "flashlight") {
      const lp = trail[trail.length - 1], P = lp && now - lp.t < 250 ? lp : null;
      const px = P ? P.x : w * (.5 + L.x * .45), py = P ? P.y : h * (.42 + L.y * .45), Rr = Math.max(w, h) * .2;
      const g = ctx.createRadialGradient(px, py, Rr * .15, px, py, Rr); g.addColorStop(0, "rgba(3,4,10,0)"); g.addColorStop(.65, "rgba(3,4,10,.5)"); g.addColorStop(1, "rgba(3,4,10,.97)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    if (f.grain) { ctx.globalAlpha = f.grain; ctx.fillStyle = grainPattern(ctx); ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
    if (!f.nolines) { const k = Math.min(.42, .4 * amt * amt) * .7; if (k > .01) { ctx.globalAlpha = k; ctx.fillStyle = linesPattern(ctx); ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; } }
    // two white-and-rainbow streaks that sweep across while the card turns
    const bk = f.noband ? 0 : Math.min(1, amt * 1.2 + st.vel * 9) * .8;
    if (bk > .02) {
      const pos = .5 + L.x * .8 - L.y * .3, ang = 1.98, ux = Math.cos(ang), uy = Math.sin(ang), d = Math.hypot(w, h);
      for (const [o, wd, kk] of [[0, .3, 1], [.24, .12, .7]]) {
        const cx = w * (pos + o), cy = h * .5, g = ctx.createLinearGradient(cx - ux * d * wd, cy - uy * d * wd, cx + ux * d * wd, cy + uy * d * wd), k = bk * kk;
        g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(.3, `rgba(150,215,255,${.35 * k})`); g.addColorStop(.44, `rgba(255,255,255,${.9 * k})`);
        g.addColorStop(.52, `rgba(255,236,150,${.5 * k})`); g.addColorStop(.6, `rgba(255,160,205,${.45 * k})`); g.addColorStop(.68, `rgba(190,165,255,${.32 * k})`); g.addColorStop(.8, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
    }
  }
}

// —— rain on a window, simulated (sizes as real rain: mist, beads, and a drop runs once it is about 3 mm across) ——
let SPRITE = null;
function dropSprite() {
  if (SPRITE) return SPRITE;
  const N = 64, c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d"), d = x.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + .5) / N * 2 - 1, v = (j + .5) / N * 2 - 1, r2 = u * u + v * v, k = (j * N + i) * 4; if (r2 >= 1) continue;
    d.data[k] = Math.round((u * .5 + .5) * 255); d.data[k + 1] = Math.round((v * .5 + .5) * 255); d.data[k + 2] = Math.round(Math.sqrt(1 - r2) * 255); d.data[k + 3] = Math.round(Math.min(1, (1 - r2) * 1.6) * 255);
  }
  x.putImageData(d, 0, 0); return (SPRITE = c);
}
function noise1(x) { const i = Math.floor(x), f = x - i, a = Math.sin(i * 127.1) * 43758.5453 % 1, b = Math.sin((i + 1) * 127.1) * 43758.5453 % 1; const u = f * f * (3 - 2 * f); return Math.abs(a + (b - a) * u); }
class RainSim {
  constructor(w, h, seed) {
    this.w = w; this.h = h; this.k = 2; this.r = rng(seed); this.drops = []; this.sp = dropSprite();
    this.map = document.createElement("canvas"); this.map.width = Math.round(w * this.k); this.map.height = Math.round(h * this.k); this.mx = this.map.getContext("2d");
    this.mist = document.createElement("canvas"); this.mist.width = this.map.width; this.mist.height = this.map.height; this.ms = this.mist.getContext("2d");
    for (let i = 0; i < w * h / 9; i++) this.mistDrop();
    for (let i = 0; i < 260; i++) this.add(this.r() * w, this.r() * h, .5 + Math.pow(this.r(), 2.8) * 2.2);
    this.prev = { x: 0, y: 0 }; this.wob = { x: 0, y: 0, vx: 0, vy: 0 };
  }
  mistDrop() { const r = (.18 + Math.pow(this.r(), 2) * .5) * this.k; this.ms.drawImage(this.sp, this.r() * this.map.width - r, this.r() * this.map.height - r, r * 2, r * 2.1); }
  add(x, y, r) { this.drops.push({ x, y, r, vx: 0, vy: 0, run: false, snag: 0, seed: this.r() * 100, dist: 0 }); }
  step(tilt, dt) {
    const R = this.r, w = this.w, h = this.h, SLIDE = 2.4, MAX = 4.6, k = this.k;
    const jx = tilt.x - this.prev.x, jy = tilt.y - this.prev.y; this.prev = { x: tilt.x, y: tilt.y };
    const wb = this.wob; wb.vx += -jx * 2 - wb.x * .18; wb.vy += -jy * 2 - wb.y * .18; wb.vx *= .8; wb.vy *= .8; wb.x += wb.vx * dt; wb.y += wb.vy * dt;
    const jolt = Math.hypot(jx, jy);
    for (let n = 0; n < 4; n++) if (R() < .6 * dt) {
      const x = R() * w, y = R() * h, r = .45 + Math.pow(R(), 3) * 1.3; let joined = false;
      for (const d of this.drops) if (Math.abs(d.y - y) < d.r + r && Math.hypot(d.x - x, d.y - y) < d.r + r * .8) { d.r = Math.min(MAX, Math.hypot(d.r, r)); joined = true; break; }
      if (!joined) this.add(x, y, r);
    }
    if (R() < .8 * dt) this.mistDrop();
    const g = .045 * (1 + tilt.y * .15);
    for (const d of this.drops) {
      if (!d.run) { if (d.r > SLIDE && (R() < .004 * dt * (d.r - SLIDE + .6) || (jolt > .2 && d.r > SLIDE * .85 && R() < .35))) { d.run = true; d.vy = .25; } continue; }
      if (d.snag > 0) { d.snag -= dt; d.vy *= .7; continue; }
      d.vy = Math.min(d.vy + g * dt * (d.r / SLIDE), 1.1 + d.r * .35);
      if (R() < .03 * dt) d.snag = 3 + R() * 12;
      d.vx = (noise1(d.seed + d.y * .06) - .5) * .8 * d.vy - jx * 3;
      const ox = d.x, oy = d.y; d.x += d.vx * dt; d.y += d.vy * dt; d.dist += Math.hypot(d.x - ox, d.y - oy);
      this.ms.globalCompositeOperation = "destination-out"; this.ms.beginPath(); this.ms.lineCap = "round"; this.ms.lineWidth = d.r * 1.3 * k;
      this.ms.moveTo(ox * k, oy * k); this.ms.lineTo(d.x * k, d.y * k + .01); this.ms.stroke(); this.ms.globalCompositeOperation = "source-over";
      if (d.dist > 7 + R() * 12) { d.dist = 0; const rb = Math.min(.9, d.r * (.13 + R() * .12)); this.add(d.x + (R() - .5), d.y - d.r * 1.3, rb); d.r = Math.sqrt(Math.max(.5, d.r * d.r - rb * rb)); }
      if (d.r < 1.4) { d.run = false; d.vy = 0; }
    }
    for (const d of this.drops) if (d.run && !d.gone) for (const e of this.drops) if (e !== d && !e.gone && Math.abs(e.y - d.y) < d.r + e.r && Math.hypot(e.x - d.x, e.y - d.y) < (d.r + e.r) * .85) {
      if (e.r > d.r && !e.run) continue; d.r = Math.min(MAX, Math.hypot(d.r, e.r)); e.gone = true;
    }
    this.drops = this.drops.filter((d) => !d.gone && d.y - d.r < h + 4);
    if (this.drops.length > 700) { const out = new Set(this.drops.filter((d) => !d.run).sort((a, b) => a.r - b.r).slice(0, this.drops.length - 700)); this.drops = this.drops.filter((d) => !out.has(d)); }
  }
  draw() {
    const x = this.mx, wb = this.wob, k = this.k; x.clearRect(0, 0, this.map.width, this.map.height); x.drawImage(this.mist, 0, 0);
    for (const d of this.drops) {
      const sy = d.run ? 1 + Math.min(.9, d.vy * .45) : 1.08, sx = d.run ? 1 / Math.sqrt(sy) : .97;
      const qx = d.run ? 0 : wb.x * d.r * .05, qy = d.run ? 0 : wb.y * d.r * .05, rw = d.r * sx * k, rh = d.r * sy * k;
      x.drawImage(this.sp, (d.x + qx) * k - rw, (d.y + qy) * k - rh * (d.run ? 1.35 : .92), rw * 2, rh * 2);
    }
  }
}

// —— the lit materials: one WebGL canvas draws every surface in turn and is copied onto it ——
const FS = `
precision highp float;
varying vec2 vUv;
uniform vec2 uRes; uniform vec2 uTilt; uniform vec3 uPtr; uniform float uTime, uAmt;
uniform int uKind; uniform vec3 uA, uB, uC, uD; uniform vec4 uP, uQ; uniform vec3 uTrail[8]; uniform sampler2D uWater;
vec3 V;
float sq(float x){ return x * x; }
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p){ float n = hash(p); return vec2(n, hash(p + n + 17.1)); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
vec3 voro(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 8., d2 = 8.; vec2 id = vec2(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec2 g = vec2(float(x), float(y)); vec2 r = g + hash2(i + g) - f; float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; id = i + g; } else if (d < d2) d2 = d; }
  return vec3(sqrt(d1), hash(id), sqrt(d2) - sqrt(d1)); }
vec3 film(float t){ return .5 + .5 * cos(6.2832 * (t + vec3(0., .33, .67))); }
float soft(vec2 q, vec2 s){ vec2 d = abs(q) - s; return 1. - smoothstep(0., .05, max(d.x, d.y)); }
vec3 env(vec3 R){
  vec2 q = vec2(R.x, -R.y) / max(R.z, .2); vec2 t = uTilt * vec2(.5, -.5);
  float a = soft(q - vec2(-.1, .17) - t, vec2(.17, .075));
  float b = soft(q - vec2(.21, -.04) - t, vec2(.018, .26)) * .7;
  float sky = .2 + .22 * smoothstep(-.5, .5, q.y + t.y);
  return vec3(sky) + vec3(1., .97, .92) * a * 1.7 + vec3(.92, .96, 1.) * b * 1.3;
}
float trailE(vec2 px){ float e = 0.; for (int i = 0; i < 8; i++){ vec3 t = uTrail[i]; vec2 d = px - t.xy; e = max(e, t.z * exp(-dot(d, d) / 1600.)); } return e; }
float ptrSpec(vec2 px, vec3 N, float sh){ if (uPtr.z <= 0.) return 0.; vec3 Lp = normalize(vec3(uPtr.xy - px, 70.)); vec3 H = normalize(Lp + V); return pow(max(dot(N, H), 0.), sh) * uPtr.z; }
float fres(vec3 N, float f0){ return f0 + (1. - f0) * pow(1. - max(dot(N, V), 0.), 5.); }
vec4 glitter(vec2 px, float cell, float dens, float spread, vec3 tint, float seed){
  vec2 g = px / cell; vec2 id = floor(g); vec2 f = fract(g) - .5;
  if (hash(id + seed) > dens) return vec4(0.);
  vec2 o = (hash2(id + seed * 1.7) - .5) * .35; float r = .2 + .18 * hash(id + 3.1 + seed);
  float an = hash(id + 9.) * 6.28; vec2 q = mat2(cos(an), -sin(an), sin(an), cos(an)) * (f - o); vec2 aq = abs(q);
  float hd = max(aq.x * .866 + aq.y * .5, aq.y);
  float m = 1. - smoothstep(r * .8, r, hd);
  vec3 n = normalize(vec3((hash2(id + 5.3 + seed) - .5) * spread, 1.));
  float e = env(reflect(-V, n)).r;
  float lit = smoothstep(.85, 1.7, e) * 1.8 + ptrSpec(px, n, 260.) * 3. + trailE(px) * step(.62, hash(id + 7.7)) * 2.;
  float glow = exp(-hd * hd / (r * r * 3.2)) * clamp(lit, 0., 1.5) * .55;
  if (m <= 0. && glow < .02) return vec4(0.);
  vec3 c = tint * (.08 + .22 * hash(id + 2.2)) * (1. - .3 * hd / r);
  c += mix(tint, vec3(1., .98, .95), .65 + .25 * (1. - hd / r)) * clamp(lit, 0., 1.6);
  vec3 halo = mix(tint, vec3(1.), .5) * glow;
  return vec4(c * m + halo * (1. - m), max(m, glow));
}
// the world behind the rain: a mountain lake (uQ.z == 3)
vec3 scene(vec2 p, float rs){
  vec2 uv = p / uRes; float hz = .6; vec2 q = uv; if (uv.y > hz) q.y = 2. * hz - uv.y;
  vec3 c = mix(vec3(.52, .66, .82), vec3(.86, .88, .9), smoothstep(0., hz, q.y)); float so = .01 + .02 * rs;
  float m1 = hz - .22 + .12 * fbm(vec2(q.x * 3., 1.)), m2 = hz - .1 + .06 * fbm(vec2(q.x * 5., 3.));
  c = mix(c, vec3(.42, .5, .62), smoothstep(m1 - so, m1 + so, q.y)); c = mix(c, vec3(.19, .25, .29), smoothstep(m2 - so, m2 + so, q.y));
  c = mix(c, vec3(.95), smoothstep(m1 + .015, m1 - .01, q.y) * smoothstep(m1 - .06, m1, q.y) * .5);
  return uv.y > hz ? c * .72 + vec3(.02, .04, .06) : c;
}
void main(){
  vec2 px = vUv * uRes;
  V = normalize(vec3((uRes * .5 - px) / 620., 1.));
  vec3 col = uA; vec3 N = vec3(0., 0., 1.); float coat = 0.;
  if (uKind == 0) {                         // glitter suspended in a clear coat, in two layers
    col = uA * (.8 + .3 * fbm(px * .01));
    vec4 g2 = glitter(px + 37., uP.x * .62, uP.y, uP.z, uC, 2.); col = mix(col, g2.rgb * .55 + col * .45, g2.a * uQ.x);
    vec4 g1 = glitter(px, uP.x, uP.y, uP.z, uB, 1.); col = mix(col, g1.rgb, g1.a);
    coat = uP.w;
  } else if (uKind == 9) {                  // opal: patches of fire that switch on and off as it turns
    vec3 v = voro(px / uP.x + fbm(px * .02) * .8); vec2 lt = uTilt * vec2(1., -1.) * 2. + (px / uRes - .5);
    float play = pow(max(cos(v.y * 18.8 + lt.x * 4. + lt.y * 3.), 0.), 5.);
    vec3 c = film(v.y * 3. + lt.x * .6) * 1.15; float rim = smoothstep(0., .15, v.z);
    col = mix(uA * (.9 + .12 * fbm(px * .02)), mix(c, vec3(dot(c, vec3(.33))), .2) * .85, play * .55 * rim);
  } else if (uKind == 22) {                 // a night sky: the Milky Way and stars that twinkle, brighter near the pointer
    vec2 uv = px / uRes; col = mix(uA, uB, uv.y);
    float bd = uv.x * .8 - uv.y * .6 + .12 + (fbm(px * .008) - .5) * .35; float band = exp(-bd * bd / .018);
    col += uC * band * (.4 + .9 * fbm(px * .02)) * .55 - vec3(.02) * band * smoothstep(.55, .7, fbm(px * .05));
    for (int k = 0; k < 2; k++) {
      float sc = k == 0 ? 6. : 2.5; vec2 g = px / sc; vec2 id = floor(g); vec2 f = fract(g) - .5; float hs = hash(id + float(k) * 7.);
      float lim = k == 0 ? .94 : .985;
      if (hs > lim) { float tw = .55 + .45 * sin(uTime * (1. + hs * 3.) + hs * 40.); float near = uPtr.z > 0. ? exp(-dot(px - uPtr.xy, px - uPtr.xy) / 3000.) : 0.;
        col += vec3(1., .96, .9) * exp(-dot(f, f) * (k == 0 ? 40. : 9.)) * tw * (hs - lim) / (1. - lim) * (1.3 + near * 2.); }
    }
  } else if (uKind == 36) {                 // ink blooming in milky water; the pointer drops more in
    vec2 p = px * .007; vec2 q = vec2(fbm(p + vec2(0., uTime * .05)), fbm(p + vec2(5.2, 1.3) - uTime * .04));
    float ink = smoothstep(.38, .8, fbm(p * .9 + 3. * q - vec2(0., uTime * .015)));
    float edge = smoothstep(.3, .45, ink) * (1. - smoothstep(.45, .7, ink));
    col = mix(uA * (.96 + .06 * fbm(px * .02)), uB, ink * .92) + uC * edge * .18;
    if (uPtr.z > 0.) { float dd = length(px - uPtr.xy); col = mix(col, uB, exp(-dd * dd / 900.) * .5); }
  } else if (uKind == 50) {                 // rain on a window, from the simulated water map
    vec2 uv = px / uRes; vec4 w = texture2D(uWater, uv);
    float a = smoothstep(.22, .32, w.a);
    vec2 n = (w.rg - .5) * 2.; float th = w.b;
    vec3 Nw = normalize(vec3(n * 1.15, max(th, .12)));
    vec3 bgc = scene(px, 1.) * .93;
    vec3 inside = scene(px - n * (7. + th * 13.) - vec2(0., 3.) * th, .42) * 1.05;
    inside *= 1. - pow(1. - Nw.z, 1.6) * .72;
    inside += vec3(1.) * pow(max(dot(Nw, normalize(vec3(-.3, -.55, .78))), 0.), 90.) * .85;
    inside += vec3(1.) * pow(max(dot(Nw, normalize(vec3(.4, .6, .7))), 0.), 30.) * .06;
    col = mix(bgc, inside, a);
    col = mix(col, col * .9 + vec3(.01), smoothstep(.05, .2, w.a) * (1. - a) * .5);
  }
  if (coat > 0.) col += env(reflect(-V, N)) * (fres(N, .04) * 2.5 + .1) * coat + ptrSpec(px, N, 400.) * coat * .6;
  if (uQ.w > 0.) { vec2 uv = px / uRes; col *= 1. - .38 * pow(length((uv - .5) * vec2(1.1, .9)) * 1.25, 2.2); col += (hash(px + fract(uTime * 7.) * 91.) - .5) * .045 * uQ.w; }
  col = pow(max(col, 0.), vec3(1. / 1.05));
  gl_FragColor = vec4(col, 1.);
}`;
let GLR;
function glr() {
  if (GLR !== undefined) return GLR;
  try {
    const cv = document.createElement("canvas"); cv.width = 560; cv.height = 760;
    const gl = cv.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false });
    if (!gl) return (GLR = null);
    const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, "attribute vec2 a; varying vec2 vUv; void main(){ vUv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }"));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const al = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(al); gl.vertexAttribPointer(al, 2, gl.FLOAT, false, 0, 0);
    const U = {}; for (const n of ["uRes", "uTilt", "uPtr", "uTime", "uAmt", "uKind", "uA", "uB", "uC", "uD", "uP", "uQ", "uTrail", "uWater"]) U[n] = gl.getUniformLocation(pr, n);
    const water = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, water);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
    GLR = {
      draw(ctx, w, h, t, st, m, rain) {
        const d = dpr(), W = Math.round(w * d), H = Math.round(h * d);
        if (W > cv.width || H > cv.height) { cv.width = Math.max(W, cv.width); cv.height = Math.max(H, cv.height); }
        gl.viewport(0, 0, W, H);
        gl.uniform2f(U.uRes, w, h); gl.uniform2f(U.uTilt, st.light.x, st.light.y); gl.uniform1f(U.uTime, t * .001); gl.uniform1f(U.uAmt, st.amt);
        const lp = st.trail[st.trail.length - 1], P = lp && st.now - lp.t < 250 ? lp : null;
        gl.uniform3f(U.uPtr, P ? P.x : 0, P ? P.y : 0, P ? 1 : 0);
        gl.uniform1i(U.uKind, m.kind);
        if (rain) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, water); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rain.map); gl.uniform1i(U.uWater, 0); }
        for (const k of ["A", "B", "C", "D"]) gl.uniform3fv(U["u" + k], rgb(m[k] || "#808080"));
        gl.uniform4fv(U.uP, m.P || [6, .5, 1, 0]); gl.uniform4fv(U.uQ, m.Q || [1, 0, 0, 0]);
        const tr = new Float32Array(24); st.trail.slice(-8).forEach((p, i) => { tr[i * 3] = p.x; tr[i * 3 + 1] = p.y; tr[i * 3 + 2] = Math.max(0, 1 - (st.now - p.t) / 1100); });
        gl.uniform3fv(U.uTrail, tr);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H);
      },
    };
  } catch { GLR = null; }
  return GLR;
}

/**
 * Starts a finish on a canvas. Returns null when it can't be drawn here (no WebGL for a lit material): the caller keeps
 * the cover. draw(t, { tilt, vel, ptr, reduced }) paints one frame: tilt in −1…1, ptr a fraction of the card or null.
 */
export function createFinish(canvas, spec, seed = 7) {
  const ctx = canvas.getContext("2d"); if (!ctx) return null;
  if (spec.mat && !glr()) return null;
  let w = 0, h = 0, flakes = null, rain = null, trail = [];
  const fit = () => {
    const nw = canvas.clientWidth, nh = canvas.clientHeight; if (!nw || !nh) return false;
    if (nw === w && nh === h) return true;
    w = nw; h = nh; const d = dpr(); canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    if (spec.flakes) { flakes = new Flakes(spec.flakes, seed); flakes.size(w, h); }
    if (spec.mat && spec.mat.kind === 50) rain = new RainSim(w, h, seed * 31 + 4242);
    return true;
  };
  let lastT = 0;
  return {
    draw(t, s) {
      if (!fit()) return;
      const now = performance.now();
      if (s.ptr) {
        const x = s.ptr.x * w, y = s.ptr.y * h, last = trail[trail.length - 1];
        if (last && Math.hypot(last.x - x, last.y - y) < 5) last.t = now; else { trail.push({ x, y, t: now }); if (trail.length > 48) trail.shift(); }
      }
      trail = trail.filter((p) => now - p.t < 1100);
      const light = s.tilt, amt = Math.max(0, Math.min(1, Math.hypot(light.x, light.y * 1.2) * 1.05 - .22));
      const st = { light, amt, vel: s.vel || 0, trail, now, reduced: !!s.reduced };
      if (flakes) { const d = dpr(); ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h); flakes.draw(ctx, w, h, t, st); }
      else {
        if (rain) { const dt = Math.min(3, lastT ? (t - lastT) / 16.7 : 1); if (!s.reduced) rain.step(light, dt); rain.draw(); }
        GLR.draw(ctx, w, h, t, st, spec.mat, rain);
      }
      lastT = t;
    },
  };
}
