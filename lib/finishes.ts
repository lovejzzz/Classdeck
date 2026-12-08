// Live card finishes: the nine moving, lit materials in the colour picker after the holographic foils (chosen from the
// glitter-swatch pages, #72 #119 #155 #174 #210f #221a #226 #230b3 #235b). Each covers the whole card. `flakes` ones are
// drawn on a 2D canvas (square glitter, film, a figure of stars, a torch); `mat` ones by a lighting shader (glitter in
// a clear coat, opal fire, a night sky, ink in water, rain on a window). `face` says how the card's words and icon sit
// on it. Pure data: components/finish/engine.js draws them.

export type FinishKit = "tone" | "dichroic" | "glow" | "gallery" | "sky" | "atelier" | "credits" | "indie" | "holo" | "holofoil";
export type FinishFace = {
  /** Where the words sit: at the foot, in the middle, at the top (with a big icon), or on a slanted band. */
  words: "foot" | "middle" | "top" | "band";
  align: "center" | "left";
  /** The card's icon: on the material by itself, drawn huge in a corner, or none (the material is the picture). */
  icon: "plain" | "huge" | "none";
  kit: FinishKit;
  /** Light words on it (a dark material) or dark words (a light one). */
  dark: boolean;
};
export type FinishSpec = { base: string; tint: string; face: FinishFace; flakes?: Record<string, unknown>; mat?: Record<string, unknown>; /** A holo foil, by its number in engine.js HOLO_FS. */ holo?: number };

const BRIGHT = ["#ff4f9a", "#21c7f5", "#33d68a", "#ffd23a", "#9b6bff", "#ffffff", "#ff7a3d"];
const RISO = "radial-gradient(circle, rgba(255,72,160,.45) 1.5px, transparent 2px) 0 0/8px 8px, radial-gradient(circle, rgba(42,127,255,.4) 1.5px, transparent 2px) 3px 3px/8px 8px, #fdf6ea";
const flake = (o: Record<string, unknown>) => ({ cell: 6, density: .16, big: .35, fill: .8, rest: .75, glint: .6, shift: 1, pal: BRIGHT, ...o });

export const FINISHES: Record<string, FinishSpec> = {
  berry: {
    base: "linear-gradient(180deg, #e6a6d6, #c477b8)", tint: "#7a2a5e",
    face: { words: "top", align: "left", icon: "huge", kit: "tone", dark: false },
    flakes: flake({ pal: ["#f8d6ee", "#a8489a", "#d98ac8", "#7f2c72", "#ffffff"], shift: 0 }),
  },
  riso: {
    base: RISO, tint: "#2a5fd0",
    face: { words: "band", align: "left", icon: "plain", kit: "tone", dark: false },
    flakes: flake({ cell: 9, density: .05, big: .3, fill: .85, rest: .9, pal: ["#ff48a0", "#2a7fff", "#ffd23a"], glint: .3, shift: 0 }),
  },
  beetle: {
    base: "radial-gradient(70% 50% at 40% 30%, #1d3a2a, transparent 70%), #0a120e", tint: "#2fae7a",
    face: { words: "foot", align: "center", icon: "plain", kit: "dichroic", dark: true },
    flakes: flake({ cell: 2.5, density: .9, big: 0, fill: .9, rest: .12, mask: "lattice", pal: ["#6affb0", "#7a8aff", "#c080ff"], glint: 1, shift: 3,
      film: ["#2aff8a", "#1a6aff", "#a02aff", "#2aff8a"], filmA: .65, flash: [-.5, .3], grain: .3 }),
  },
  torch: {
    base: "linear-gradient(160deg, #2a1a40, #102040)", tint: "#ffd23a",
    face: { words: "foot", align: "left", icon: "none", kit: "glow", dark: true },
    flakes: flake({ cell: 3, density: .45, big: .2, fill: .9, rest: 6, pal: ["#ffd23a", "#ff7a3d", "#ff4f9a", "#21c7f5", "#ffffff"], glint: 1,
      figure: "world", figSize: .82, figY: .42, fx: "flashlight", noband: 1, nolines: 1 }),
  },
  opal: {
    base: "#121820", tint: "#9ac0d8",
    face: { words: "foot", align: "center", icon: "none", kit: "gallery", dark: true },
    mat: { kind: 9, A: "#141c26", P: [20, 0, 0, 0], Q: [0, 0, 0, 0] },
  },
  nightsky: {
    base: "#070a18", tint: "#c0c8e0",
    face: { words: "middle", align: "center", icon: "none", kit: "sky", dark: true },
    mat: { kind: 22, A: "#040714", B: "#0e1630", C: "#8a90b0", Q: [0, 0, 0, 0] },
  },
  diamond: {
    base: "#0a0a0e", tint: "#e0e4ec",
    face: { words: "foot", align: "center", icon: "none", kit: "atelier", dark: true },
    mat: { kind: 0, A: "#0b0b10", B: "#f4f6ff", C: "#606880", P: [9, .22, .5, 0], Q: [.5, 0, 0, 0] },
  },
  rain: {
    base: "linear-gradient(180deg, #8ea8c6 0%, #b8c4d0 45%, #3c4a5a 62%, #5a6a7c 100%)", tint: "#c8d4e8",
    face: { words: "foot", align: "center", icon: "none", kit: "credits", dark: true },
    mat: { kind: 50, Q: [0, 0, 3, 1] },
  },
  ink: {
    base: "#ece8e0", tint: "#1a2040",
    face: { words: "foot", align: "left", icon: "none", kit: "indie", dark: false },
    mat: { kind: 36, A: "#ece8e0", B: "#14182a", C: "#3a5aa0", Q: [0, 2, 0, 1] },
  },
};

// Holo foils: the nine picked from holo-card-presets.html (`kind` is its number there, less one), each in the "HOLO card"
// layout: the icon large in the middle, the title in heavy type, a rule, and the kind in spaced capitals. Their words
// default to what reads on each: black ink with a pale halo on the light and busy ones, near-white on the dark ones,
// printed foil on plain black.
export const HOLO_FOILS: { id: string; kind: number; name: string; base: string; tint: string; /** Light words (a dark foil). */ dark?: boolean; /** The words printed in foil (on plain black). */ foil?: boolean }[] = [
  { id: "h-rainbow", kind: 1, name: "Rainbow foil", base: "linear-gradient(120deg,#ffc9e3,#cbd8ff 30%,#c4f6e8 55%,#fff1bd 78%,#f1cdff)", tint: "#5a54b0" },
  { id: "h-glitter", kind: 2, name: "Glitter foil", base: "radial-gradient(circle at 30% 30%,#fff 0 3%,transparent 4%) 0 0/9px 9px,#cdc3cc", tint: "#6a5a68" },
  { id: "h-pearl", kind: 3, name: "Pearl", base: "radial-gradient(circle at 35% 30%,#fff,#efe9e3 45%,#dcd3e4)", tint: "#7a6a80" },
  { id: "h-oil", kind: 4, name: "Oil slick", base: "linear-gradient(160deg,#1a1320,#2e5c50 40%,#1a1320 60%,#5e2c60)", tint: "#9ad8c0", dark: true },
  { id: "h-silk", kind: 5, name: "Silk foil", base: "linear-gradient(130deg,#e9ecf2,#c8cbd6 30%,#f6e8f0 50%,#cfe0ee 70%,#eef0f4)", tint: "#5a6070" },
  { id: "h-black", kind: 6, name: "Black foil", base: "radial-gradient(circle at 35% 30%,#2a2a2e,#0d0d0f 60%)", tint: "#c8b8f0", dark: true, foil: true },
  { id: "h-aurora", kind: 11, name: "Aurora foil", base: "linear-gradient(180deg,#0b0b12 20%,#7a2bd9 38%,#22c1e0 50%,#e8e24a 62%,#e0452a 74%,#0b0b12 90%)", tint: "#e0d0ff", dark: true },
  { id: "h-rays", kind: 12, name: "Ray foil", base: "repeating-conic-gradient(from 0deg at 50% 36%,#d8c8f0 0 6deg,#c6e6f2 6deg 12deg,#f0d6e0 12deg 18deg)", tint: "#5a5490" },
  { id: "h-vivid", kind: 15, name: "Vivid foil", base: "linear-gradient(135deg,#ff6d9f,#ffc06d 25%,#f0ff6d 45%,#6dffb5 62%,#6dc8ff 80%,#b96dff)", tint: "#5a2a70" },
];
HOLO_FOILS.forEach((h) => {
  FINISHES[h.id] = { base: h.base, tint: h.tint, holo: h.kind, face: { words: "foot", align: "center", icon: "plain", kit: h.foil ? "holofoil" : "holo", dark: !!h.dark } };
});
