// The geometry of a pop-up book that can really be folded. Two pages meet in a spine; h is half the angle between them.
// Everything is worked out in the frame between the pages: x across, y up out of the spine (halfway between the pages), z toward the reader.
//   right page runs along ( sin h, cos h, 0 ),  left page along ( −sin h, cos h, 0 ).
// Every pose is a turn and a shift, never a stretch, so a sheet keeps its size and shape whatever the opening.
import { T, V } from "./engine.js";
export const BETA = 80 * Math.PI / 180, SB = Math.sin(BETA), CB = Math.cos(BETA);
export const fold = (open) => { const h = open / 2; return { open, h, s: Math.sin(h), c: Math.cos(h), t: 0, door: 0 }; };
const e1 = V(), e2 = V(), e3 = V(), o = V(), C = V();
const set = (M) => { e3.crossVectors(e1, e2); return M.makeBasis(e1, e2, e3).setPosition(o); };
/** The V-fold. Its foot is glued to the page along a line at BETA to the spine; the crease over the spine stands square to both feet,
 *  which is what makes it lie flat when shut and upright when open. All V-folds share BETA, so on each page they stay parallel: they cannot meet.
 *  z: where the foot meets the spine; v: height up the sheet; flat = 1: a strap instead, lying along the page's direction, from this sheet forward. */
export const vee = (side, z, v = 0, flat = 0) => (k, M) => {
  e1.set(SB * k.s, side * SB * k.c, -side * CB); C.set(0, CB, k.c * SB).normalize(); o.set(0, 0, z).addScaledVector(C, v);
  if (flat) e2.set(0, 0, 1).addScaledVector(e1, side * CB).divideScalar(SB); else e2.copy(C); return set(M); };
/** A strap's outline: from x0 to x1 along the sheet, d forward. A leaning parallelogram, because the feet run at BETA and the strap runs along the spine. */
export const strap = (side, x0, x1, d) => [[x0, 0], [x1, 0], [x1 - side * d * CB, d * SB], [x0 - side * d * CB, d * SB]];
/** The box over the spine. Its sides are glued to the pages at a from the spine and stay parallel to each other; its front is creased in the middle and folds out. */
export const boxFront = (side, a, z) => (k, M) => { e1.set(k.s, 0, -side * k.c); e2.set(0, 1, 0); o.set(0, a * k.c, z + a * k.c); return set(M); };
export const boxSide = (side, a) => (k, M) => { e1.set(0, 0, 1); e2.set(0, 1, 0); o.set(side * a * k.s, a * k.c, 0); return set(M); };
/** Its roof: two slopes of length r, hinged on the walls and on each other. r = a gives a flat roof when open. */
export const boxRoof = (side, a, H, r) => (k, M) => { const w = a * k.s; e1.set(0, 0, 1); e2.set(-side * w / r, Math.sqrt(Math.max(0, r * r - w * w)) / r, 0); o.set(side * w, a * k.c + H, 0); return set(M); };
/** An outline cut in two at the spine: [[-1, left], [1, right]]. */
export const halves = (poly) => [-1, 1].map((sd) => { const out = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = p[0] * sd, b = q[0] * sd; if (a >= -1e-9) out.push(p); if ((a < -1e-9 && b > 1e-9) || (a > 1e-9 && b < -1e-9)) { const f = a / (a - b); out.push([0, p[1] + (q[1] - p[1]) * f]); } }); return [sd, out]; });
