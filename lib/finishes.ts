// Live card finishes: the moving, lit materials in the colour picker after the soft washes. Each covers the whole card; its
// `face` says how the card's words and icon sit on it, and its picture is a small shader of its own
// (components/finish/skins/<id>.js, or scenes/ for a collector card). `base` is how it looks where it can't be drawn.
// Pure data: components/finish/engine.js draws them.

import { COLLECTOR } from "./collector";

export type FinishKit = "tone" | "dichroic" | "glow" | "gallery" | "sky" | "atelier" | "credits" | "indie" | "holo" | "holofoil" | "art";
export type FinishFace = {
  /** Where the words sit: at the foot, in the middle, at the top (with a big icon), or on a slanted band. */
  words: "foot" | "middle" | "top" | "band";
  align: "center" | "left";
  /** The card's icon: on the material by itself, drawn huge in a corner, or none (the material is the picture). */
  icon: "plain" | "huge" | "none";
  kit: FinishKit;
  /** Light words on it (a dark material) or dark words (a light one). */
  dark: boolean;
  /** Kit "art": the card's own type. Sizes are times the card's title size; `font` is a name in components/fonts FAMILY. */
  type?: { title: FinishType; kind: FinishType; icon?: { color: string; filter?: string } };
};
export type FinishType = { font: string; size: number; [css: string]: string | number };
export type FinishSpec = { base: string; tint: string; face: FinishFace; /** On the map, its words get a frosted panel (the holo foils). */ panel?: boolean; /** A collector card: its picture is components/finish/scenes/<scene>.js. */ scene?: string };

export const FINISHES: Record<string, FinishSpec> = {
  berry: {
    base: "linear-gradient(180deg, #e6a6d6, #c477b8)", tint: "#7a2a5e",
    face: { words: "top", align: "left", icon: "huge", kit: "tone", dark: false },
  },
  riso: {
    base: "linear-gradient(#f4d6a9, #f4e2be, #e4dbcf, #cbc5d7)", tint: "#2a5fd0",
    face: { words: "band", align: "left", icon: "plain", kit: "tone", dark: false },
  },
  beetle: {
    base: "radial-gradient(70% 50% at 40% 30%, #1d3a2a, transparent 70%), #0a120e", tint: "#2fae7a",
    face: { words: "foot", align: "center", icon: "plain", kit: "dichroic", dark: true },
  },
  torch: {
    base: "linear-gradient(#352d2c, #211e24, #12121e, #0b0d1b)", tint: "#ffd23a",
    face: { words: "foot", align: "left", icon: "none", kit: "glow", dark: true },
  },
  opal: {
    base: "linear-gradient(#3d5653, #303f44, #202932, #131b23)", tint: "#9ac0d8",
    face: { words: "foot", align: "center", icon: "none", kit: "gallery", dark: true },
  },
  nightsky: {
    base: "linear-gradient(#42434e, #2c3344, #202b3c, #212d3a)", tint: "#c0c8e0",
    face: { words: "middle", align: "center", icon: "none", kit: "sky", dark: true },
  },
  diamond: {
    base: "linear-gradient(#222327, #1b1b1e, #151518, #121215)", tint: "#e0e4ec",
    face: { words: "foot", align: "center", icon: "none", kit: "atelier", dark: true },
  },
  rain: {
    base: "linear-gradient(#737d8a, #5d6877, #495565, #3f4b5a)", tint: "#c8d4e8",
    face: { words: "foot", align: "center", icon: "none", kit: "credits", dark: true },
  },
  ink: {
    base: "#ece8e0", tint: "#1a2040",
    face: { words: "foot", align: "left", icon: "none", kit: "indie", dark: false },
  },
};

// Holo foils: the nine picked from holo-card-presets.html each in the "HOLO card"
// layout: the icon large in the middle, the title in heavy type, a rule, and the kind in spaced capitals. Their words
// default to what reads on each: black ink with a pale halo on the light and busy ones, near-white on the dark ones,
// printed foil on plain black.
export const HOLO_FOILS: { id: string; name: string; base: string; tint: string; /** Light words (a dark foil). */ dark?: boolean; /** The words printed in foil (on plain black). */ foil?: boolean }[] = [
  { id: "h-rainbow", name: "Rainbow foil", base: "linear-gradient(115deg, #f3dff0, #ffd9a8 28%, #e9ef9a 42%, #9beee0 58%, #bcd8ff 72%, #e9eaee)", tint: "#5a54b0" },
  { id: "h-glitter", name: "Glitter foil", base: "linear-gradient(#cbccce, #d0d1d3, #d2d2d5, #d0d0d3)", tint: "#6a5a68" },
  { id: "h-pearl", name: "Pearl", base: "linear-gradient(#e7dfdd, #ece0df, #ede4e1, #e8eae3)", tint: "#7a6a80" },
  { id: "h-oil", name: "Oil slick", base: "linear-gradient(#4e6076, #333e50, #1c2431, #131924)", tint: "#9ad8c0", dark: true },
  { id: "h-silk", name: "Silk foil", base: "linear-gradient(#dad3de, #e1dde5, #e6e5eb, #e9e8ec)", tint: "#5a6070" },
  { id: "h-black", name: "Black foil", base: "radial-gradient(circle at 35% 30%,#2a2a2e,#0d0d0f 60%)", tint: "#c8b8f0", dark: true, foil: true },
  { id: "h-aurora", name: "Aurora foil", base: "linear-gradient(#374d62, #223d49, #10252d, #080c19)", tint: "#e0d0ff", dark: true },
  { id: "h-rays", name: "Ray foil", base: "linear-gradient(#dbdbe5, #dadbe2, #dadce2, #d9dfe5)", tint: "#5a5490" },
  { id: "h-vivid", name: "Vivid foil", base: "linear-gradient(#e697c8, #e192d0, #e898d1, #f8a6ca)", tint: "#5a2a70" },
];
HOLO_FOILS.forEach((h) => {
  FINISHES[h.id] = { base: h.base, tint: h.tint, panel: true, face: { words: "foot", align: "center", icon: "plain", kit: h.foil ? "holofoil" : "holo", dark: !!h.dark } };
});

// Collector cards: ten cards that are each a window on something alive. The data is in collector.ts; each picture is a
// scene of its own (components/finish/scenes), loaded when worn.
COLLECTOR.forEach((c) => {
  FINISHES[c.id] = { base: c.base, tint: c.tint, scene: c.scene, face: { ...c.face, kit: "art" } };
});

// The three soft foils (Aurora, Nebula, Prism) are only behind the card's picture: the rest of the card is the usual white one.
export const HALF_FOILS: Record<string, { base: string; scene?: undefined }> = { aurora: { base: "linear-gradient(#d0c3ef, #cdc8ef, #c5d2ef, #c1d7ef)" }, nebula: { base: "linear-gradient(#dec7ed, #ddc7ee, #dcc6ee, #dbc5ee)" }, prism: { base: "linear-gradient(#e3e1ec, #e2e0eb, #e0dee9, #dfdce8)" } };

/** A foil's or a material's picture where it stays still: the whole card (a mini card), or a round piece of it (its colour in the picker). */
export const skinPicture = (id: string, dot = false) => `url(/skins/${id}${dot ? "-dot" : ""}.webp) center / cover no-repeat`;
