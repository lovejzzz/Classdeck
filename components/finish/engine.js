// Draws a live card finish (lib/finishes.ts) on a canvas: a foil or material (skins/<id>.js, drawn by skins/kit.js), or a
// collector card's picture (scenes/, drawn by scenes/gl.js). Nothing here touches the page at import: the WebGL canvas is
// made on first use, so a server render or a browser without WebGL simply gets the cover.
// zoom-safe: the pointer arrives as a fraction of the card (0–1) and becomes canvas pixels by the canvas's own size.

import { sceneGL } from "./scenes/gl.js";
import { Flakes } from "./skins/flakes.js";
import { skinGL } from "./skins/kit.js";
const dpr = () => Math.min(2, window.devicePixelRatio || 1);

/**
 * Starts a finish on a canvas. Returns null when it can't be drawn here (no WebGL): the caller keeps the cover.
 * draw(t, { tilt, vel, ptr, reduced, scale }) paints one frame: tilt about −.6….6, ptr a fraction of the card or null, scale how
 * big a page pixel is on the screen (a map zoomed out needs fewer). It says { ok: drawn, cover: something sits on the
 * pointer, calm: nothing in it is still easing, so the same lean and pointer would give the same picture }.
 * `card` names the card itself, so every view of it shares one life (the same cat on the map and in its window).
 * @param {string} [card]
 * @param {any} picture a skin (skins/), or a collector card's own (scenes/): a shader, or a built scene
 */
export function createFinish(canvas, spec, seed = 7, picture = "", card) {
  const ctx = canvas.getContext("2d"); if (!ctx || !picture) return null;
  const scene = spec.scene ? sceneGL() : null, flakes = picture.flakes ? new Flakes(picture.flakes, seed) : null, kit = scene || flakes ? null : skinGL(); if (!scene && !kit && !flakes) return null;
  const key = card ? spec.scene + ":" + card : undefined;
  let w = 0, h = 0, W = 0, H = 0, trail = [], near = 0, at = { x: .5, y: .5 }, lastT = 0;
  const fit = (scale, fine) => {
    const laid = Number(canvas.dataset.laid) || 1, nw = canvas.clientWidth / laid, nh = canvas.clientHeight / laid; if (!nw || !nh) return false;
    const d = scene ? dpr() * fine : Math.min(3, (window.devicePixelRatio || 1) * scale, 1400 / nh), nW = Math.max(1, Math.round(nw * d)), nH = Math.max(1, Math.round(nh * d));
    if (flakes && (nw !== w || nh !== h)) flakes.size(nw, nh);
    w = nw; h = nh; if (nW !== W || nH !== H) { W = canvas.width = nW; H = canvas.height = nH; }
    return true;
  };
  return {
    draw(t, s) {
      if (!fit(s.scale || 1, s.fine || 1)) return { ok: false, cover: false, calm: false };
      const light = s.tilt, dt = Math.min(6, lastT ? (t - lastT) / 16.7 : 1); lastT = t;
      // Where the pointer was stays put while its presence fades, so nothing on the card snaps away when it leaves.
      if (s.ptr) { const k = s.reduced || near < .02 ? 1 : 1 - Math.pow(.72, dt); at = { x: at.x + (s.ptr.x - at.x) * k, y: at.y + (s.ptr.y - at.y) * k }; }
      const goal = s.ptr ? 1 : 0; near = s.reduced ? goal : near + (goal - near) * (1 - Math.pow(.9, dt)); if (Math.abs(goal - near) < .004) near = goal;
      const calm = near === goal && (!s.ptr || Math.abs(at.x - s.ptr.x) + Math.abs(at.y - s.ptr.y) < .0015), time = s.reduced ? 0 : t * .001;
      if (kit) return { ok: kit.draw(ctx, w, h, W, H, picture, { tilt: light, ptr: at, near, time: s.reduced ? 20 : time, seed }), cover: false, calm };
      const now = performance.now(), amt = Math.max(0, Math.min(1, Math.hypot(light.x, light.y * 1.2) * 1.05 - .22));
      if (s.ptr) {
        const x = s.ptr.x * w, y = s.ptr.y * h, last = trail[trail.length - 1];
        if (last && Math.hypot(last.x - x, last.y - y) < 5) last.t = now; else { trail.push({ x, y, t: now }); if (trail.length > 48) trail.shift(); }
      }
      trail = trail.filter((p) => now - p.t < 1100);
      if (flakes) { ctx.setTransform(W / w, 0, 0, H / h, 0, 0); ctx.clearRect(0, 0, w, h); flakes.draw(ctx, w, h, t, { light, amt, vel: s.vel || 0, trail: s.reduced ? trail.slice(s.ptr ? -1 : trail.length) : trail, now, reduced: !!s.reduced }); return { ok: true, cover: false, calm: calm && (s.reduced || !trail.length) }; }
      const day = new Date(Date.now() - (s.late || 0)), clock = day.getHours() + day.getMinutes() / 60 + (day.getSeconds() + day.getMilliseconds() / 1000) / 3600;
      // (Asked for each time: a lost WebGL context comes back as a new one. A mouse button held down is a drag, not a hand on the card.)
      const said = sceneGL()?.draw(ctx, w, h, dpr() * (s.fine || 1), spec.scene, picture, { card: key, clock, sure: !!s.sure, raw: s.down && picture.mind ? null : s.ptr, cursor: s.cursor || null, tilt: light, ptr: at, near, time, amt, seed, trail: s.reduced ? [] : trail.slice(-8).map((q) => [q.x, q.y, Math.max(0, 1 - (now - q.t) / 1100)]) });
      return { ok: !!said, cover: !!(said && said.cover), did: (said && said.did) || null, due: said?.due ?? null, part: said?.part ?? null, calm: false };
    },
  };
}
