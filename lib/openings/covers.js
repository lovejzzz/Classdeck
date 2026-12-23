// What an opening needs to know about each pack cover (lib/packcovers.js) besides its picture: four inks (its dark, two
// strong colours, its light) for the light and sparks, and for 入画 the country it is most like.
export const INKS = {
  plain: ["#1a1612", "#e8a05c", "#8f7ad8", "#fff1dc"],
  "night-peaks": ["#0b1026", "#7f93e0", "#46589c", "#f3ead2"],
  waves: ["#04222f", "#5fc0c4", "#2f7a91", "#d8f3ee"],
  dunes: ["#2a120a", "#e2a05a", "#c2672f", "#ffe6bd"],
  pines: ["#0d2418", "#7fb08e", "#2f6b48", "#e6f0e4"],
  comet: ["#080c1e", "#63c7cf", "#4a67b8", "#f2ecd8"],
  "ringed-planet": ["#120a2c", "#f08a55", "#f1c56a", "#a58cff"],
  beacon: ["#071a30", "#ecd05a", "#d8553c", "#fbf0c8"],
  "open-door": ["#10131f", "#f1c56a", "#7182cf", "#fff0c0"],
  "lit-window": ["#10172a", "#f0c65c", "#5b78c4", "#fff0bd"],
  "moon-stairs": ["#121a38", "#dc7650", "#5c74c8", "#f7eccb"],
  labyrinth: ["#231a30", "#d9583c", "#7a5a9c", "#f7ead2"],
  spiral: ["#1f1a18", "#dc4b34", "#d9a024", "#f9f0dc"],
  target: ["#17130f", "#f0552f", "#4a80e0", "#f5c04a"],
  rays: ["#2e130a", "#e65f36", "#f0a63c", "#fff0b8"],
  checker: ["#15120f", "#e04a30", "#b08a5a", "#f8eedb"],
  bauhaus: ["#16130f", "#e0442c", "#3a66cc", "#f3c02c"],
  arches: ["#30140a", "#d9683e", "#b0442a", "#fbe8c6"],
  bridge: ["#0f2438", "#62a3b8", "#3a6a94", "#f3ecd8"],
  island: ["#071c2c", "#3f93a6", "#24607c", "#f7eac6"],
  clouds: ["#1c2850", "#f0a0b6", "#86a4e0", "#fbf0da"],
  "snow-peaks": ["#10243c", "#86aad4", "#416a9c", "#eef5fa"],
  aurora: ["#05131a", "#58e0a0", "#a46ad8", "#c8ffe8"],
  fields: ["#1d2a0c", "#a8b83e", "#6c8f2c", "#f6e9b0"],
  river: ["#0c2830", "#3f98b8", "#93b456", "#f0d684"],
  "city-lights": ["#090d20", "#f2d66a", "#5a78e0", "#fff3b8"],
  balloon: ["#1a2140", "#e0483e", "#7fae74", "#f0f5f6"],
  "paper-boat": ["#0a2a40", "#4a9cc4", "#2a648c", "#f3ecd8"],
  kite: ["#1e1a34", "#e2552c", "#3f74cc", "#f5c64e"],
  constellation: ["#0a1030", "#e2bf66", "#5a70c8", "#fbf0cc"],
  launch: ["#141c3c", "#e2503a", "#f0a63c", "#d8dcec"],
  compass: ["#2a180c", "#cf4f34", "#b08444", "#f8eccc"],
  hourglass: ["#1c1712", "#e0a03c", "#c4704a", "#f9eed8"],
  "open-book": ["#1e1430", "#8a5cc0", "#e8a83a", "#f8ecd4"],
  lightbulb: ["#0f1012", "#f0cc48", "#e08a34", "#fbf6e2"],
  "big-tree": ["#12280f", "#6cb04c", "#e04c34", "#f4ecc8"],
  blooms: ["#143020", "#f0923a", "#dc4c86", "#fbe8c0"],
  "falling-leaves": ["#32100a", "#e2622c", "#f0a838", "#fbe8c4"],
  flock: ["#241434", "#f0843c", "#cc4e54", "#fde6bc"],
  "whale-moon": ["#081e34", "#3f9ca0", "#2a6484", "#f3ecd2"],
  "two-inks": ["#101a40", "#e8483a", "#3a62cc", "#f7efdc"],
  "opal-star": ["#1c1630", "#ff9ab4", "#8fe0c0", "#ffe2a0"],
  "opal-ringed-planet": ["#141c30", "#7fdcdc", "#a79cff", "#b8f4cc"],
  "opal-feather": ["#1e1630", "#ff9cb0", "#c49aff", "#ffdca4"],
  "opal-bloom": ["#201628", "#ff94b4", "#c69cff", "#ffe0a4"],
  "opal-key": ["#1c1630", "#b490ff", "#ff94b8", "#ffd8b0"],
  "opal-compass": ["#121a34", "#8cb4ff", "#b49aff", "#b4f0dc"],
  "opal-butterfly": ["#1c1630", "#c496ff", "#ff9cbc", "#a4ccff"],
  "opal-snowflake": ["#101a34", "#8cbcff", "#ae9cff", "#b0f0e0"],
  "opal-dove": ["#1c1830", "#ff9cb4", "#90dcc4", "#ffe6a8"],
  "opal-gem": ["#1c1630", "#ff8fb8", "#a78bff", "#a0e0ff"],
};
/** The cover each is most like, for the country it opens onto. */
const KIN = {
  "night-peaks": "aurora", comet: "ringed-planet", constellation: "ringed-planet", beacon: "waves", island: "waves", "whale-moon": "waves", bridge: "waves", "paper-boat": "waves", river: "waves",
  pines: "aurora", "snow-peaks": "aurora", "lit-window": "city-lights", "moon-stairs": "open-door", labyrinth: "open-door", lightbulb: "city-lights", arches: "dunes", flock: "dunes", hourglass: "dunes", compass: "dunes",
  spiral: "target", rays: "target", checker: "target", bauhaus: "target", kite: "target", "two-inks": "target", balloon: "plain", launch: "target", clouds: "plain", fields: "plain", "open-book": "plain", "big-tree": "plain", blooms: "plain", "falling-leaves": "plain",
};
export const kin = (id) => KIN[id] || (id.startsWith("opal-") ? "opal-gem" : id);

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), lum = (c) => (c[0] * .3 + c[1] * .59 + c[2] * .11) / 255, hex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
/** A country in another cover's inks: every colour goes to the place on the new cover's own scale, dark to light, that is as light as it was. */
export function recolour(world, cover) {
  const paper = rgb(cover.paper), day = lum(paper) > .45, stops = [...cover.pal.map(rgb), day ? paper : rgb(cover.pal[3]), [255, 252, 244]].map((c) => [lum(c), c]).sort((a, b) => a[0] - b[0]);
  const night = lum(rgb(world.sky[1])) < .35, to = (h) => { const was = rgb(h); let l = lum(was); if (day && night) l = .28 + l * .72; else if (!day && !night) l = l * .62; if (l <= stops[0][0]) return hex(stops[0][1].map((v) => v * (.45 + .55 * l / Math.max(.001, stops[0][0])))); for (let i = 1; i < stops.length; i++) if (l <= stops[i][0]) { const [a, A] = stops[i - 1], [b, B] = stops[i], k = (l - a) / Math.max(.001, b - a); return hex(A.map((v, j) => v + (B[j] - v) * k)); } return hex(stops.at(-1)[1]); };
  const walk = (x) => (typeof x === "string" ? (/^#[0-9a-f]{6}$/i.test(x) ? to(x) : x) : Array.isArray(x) ? x.map(walk) : x), out = {}; for (const k in world) out[k] = walk(world[k]);
  if (day && night) { delete out.stars; delete out.veil; }
  return out;
}
