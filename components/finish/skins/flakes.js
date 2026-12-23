// Square glitter on a 2D canvas (berry.js, beetle.js): loose flakes in a grid, each with a lean of its own that it glints at.
// At rest little of it shows; the pointer's trail and a steep lean bring it out, and two streaks sweep across while the card
// turns. The canvas is clear where there is no glitter: the card's own `base` shows through.
// zoom-safe: the pointer arrives as a fraction of the card; sizes are page pixels, and the caller sets the scale.
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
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

export class Flakes {
  constructor(f, seed) { this.f = f; this.seed = seed; this.rgb = f.pal.map(hex); }
  size(w, h) {
    const f = this.f, rand = rng(this.seed), out = [];
    const flake = (x, y, s, a) => ({ x, y, s, fx: rand() * 2.4 - 1.2, fy: rand() * 2.4 - 1.2, ph: rand() * 6.283, ci: (rand() * f.pal.length) | 0, a, sp: .7 + rand() * 1.6, th: .08 + rand() * .62 });
    for (let y = 0; y < h; y += f.cell) for (let x = 0; x < w; x += f.cell) {
      if (rand() > f.density) continue;
      if (f.mask === "lattice" && !lattice(x, y)) continue;
      out.push(flake(x, y, (rand() < f.big ? 2 : 1) * f.cell * f.fill, .45 + rand() * .55));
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
      const dx = fl.fx - L.x * 1.1, dy = fl.fy - L.y * 1.1, g = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / .45), glint = g * g * g * f.glint;
      let tr = 0; for (const p of trail) { const k = 1 - (now - p.t) / LIFE, px = fl.x - p.x, py = fl.y - p.y, e = Math.exp(-(px * px + py * py) / R2) * k * k; if (e > tr) tr = e; }
      const lit = tr > fl.th ? Math.min(1, (tr - fl.th) * 5) : 0, cover = amt > fl.th ? Math.min(1, (amt - fl.th) * 3.5) : 0;
      const tws = tw ? .5 + .5 * Math.sin(t * .0026 * fl.sp + fl.ph) : .6, on = Math.max(lit, cover);
      const a = fl.a * Math.min(1, rest * (.35 + 1.1 * tws) + on * (.6 + .4 * tws) + glint * Math.min(1, .15 + on + amt));
      if (a < .03) continue;
      let c = this.rgb[(fl.ci + shift + (lit > .5 ? 1 : 0)) % n]; if (glint * (on + .2) > .35) c = [255, 255, 255];
      ctx.globalAlpha = a; ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; ctx.fillRect(fl.x, fl.y, fl.s, fl.s);
    }
    ctx.globalAlpha = 1;
    if (f.grain) { ctx.globalAlpha = f.grain; ctx.fillStyle = grainPattern(ctx); ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
    { const k = Math.min(.42, .4 * amt * amt) * .7; if (k > .01) { ctx.globalAlpha = k; ctx.fillStyle = linesPattern(ctx); ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; } }
    // two white-and-rainbow streaks that sweep across while the card turns
    const bk = Math.min(1, amt * 1.2 + st.vel * 9) * .8;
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
