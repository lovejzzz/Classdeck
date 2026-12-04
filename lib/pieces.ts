// A live piece: something an AI made to be used, not just read (a solid to turn around, a calculator, a graph that moves
// with a slider), sent with a message or with feedback. It is HTML with its own style and script, and it is only ever
// drawn in a frame of its own (components/LivePiece.tsx) that can't reach the site, the person's account or the
// internet. It is kept beside the words it came with, never inside them: text is never run.
import { runCode } from "./assistantcode";

export type Piece = { /** What it is, in a few words (shown above it). */ title?: string; html: string; /** A ready visualization (lib/viz): its description, which the html draws. */ viz?: import("./viz").Viz; /** It shows a class's students by name (a class chart): it stays in the teacher's conversation. */ names?: true };
export const PIECE_MAX = 30_000;

/** What a piece can use, as its writer is told. */
export const PIECE_HOW = `HTML with its own <style> and <script>, drawn in a white frame of its own (about 600px wide; it grows to fit what's in it, up to 700px tall). Rules, or it won't show:
  - Nothing from the internet: no <script src>, no CDN libraries, no web fonts, no pictures by address, no links. Draw with HTML, CSS, inline SVG and <canvas>. It can't see Questhand either: put every number and word it needs in its own code.
  - Plain scripts (no modules, no import, no top-level await). Find your elements by id. Keep it small and finished: under 150 lines, no placeholders, nothing left "to do".
  - It already looks like Questhand: text, <button> (class "primary" for the main one), <input>, <input type="range">, <select>, <table> are styled. Classes: row (things side by side), col, card, grid, muted, big (a big number). Colours: var(--accent), var(--ink), var(--muted), var(--line), var(--ok), var(--warn), var(--bad).
  - Ready for you, as Q:
    Q.scene3d("#box", { shapes: [{ type: "box", size: [2, 1, 1], at: [0, 0, 0], color: "#4b56a8", text: "optional name" }, { type: "sphere", r: 0.6, at: [2, 0, 0] }], spin: true, axes: false, height: 320 }): solids the reader turns by dragging. Types: box, sphere, cylinder (r, h), cone (r, h), pyramid (r, h, sides), plane (size [w, d]), mesh (vertices [[x, y, z]], faces [[0, 1, 2]]), line (from, to), point (at, text), label (at, text). Any shape takes at, color, opacity, rotate [x, y, z] in degrees; y is up. It returns { shapes, redraw(), set({ shapes, turn, tilt, spin }) }: change a shape and call redraw().
    Q.plot("#box", { x: [-5, 5], y: [-5, 5], fns: [{ f: (x) => x * x, label: "x²" }], points: [{ x: 1, y: 1, label: "(1, 1)" }], lines: [{ from: [0, 0], to: [2, 4], dash: true }], xLabel: "…", yLabel: "…", height: 300 }): a graph. It returns { set({ fns, points, lines, x, y }) }, to draw again when a slider moves.
    Q.bars("#box", { labels: ["A", "B"], values: [3, 5], unit: "%", height: 220 }): bars; returns { set({ values }) }.`;
/** In a conversation with a teacher only: a piece can hand its reader's choice back. */
export const PIECE_SAY = `    Q.say("…"): puts words in your teacher's reply box, as what they'd say next (they press send). For a piece they choose in: sliders or buttons for what they want, then one button that calls Q.say with their choice in plain words ("Make it 5 questions, harder, with one about equivalent fractions").`;

/** What was sent as a piece, read: the piece, or why it can't be shown (said to its writer, to put right). */
export function pieceOf(v: unknown): { piece?: Piece; problem?: string } {
  if (v == null || v === "" || v === false) return {};
  const o = (typeof v === "string" ? { html: v } : typeof v === "object" ? v : {}) as Record<string, unknown>;
  const raw = [o.html, o.code, o.content, o.body].find((x): x is string => typeof x === "string" && !!x.trim());
  if (!raw) return { problem: `A piece is {"title": "…", "html": "…"}: yours had no html.` };
  const html = raw.trim().replace(/^```(?:html)?\s*/i, "").replace(/\s*```$/, "");
  if (html.length > PIECE_MAX) return { problem: `It's too long (${html.length} characters; ${PIECE_MAX} at most). Make it smaller: less in it, simpler code.` };
  const outside = html.match(/<(?:script|img|image|iframe|embed|object|link|audio|video|source|use)\b[^>]*\s(?:src|href|data|xlink:href)\s*=\s*["']?\s*(?!data:|#|blob:)[^"'\s>]+/i)?.[0]
    ?? html.match(/@import\b[^;]{0,80}/i)?.[0]
    // (An address: with its scheme, or starting a quoted or bracketed value. A code comment like "//Math.PI" isn't one.)
    ?? html.match(/(?:https?:\/\/|(?<=["'(=]\s*)\/\/)(?!www\.w3\.org\/)[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s"'<)]*/i)?.[0];
  if (outside) return { problem: `It can't load or link to anything from the internet (found: ${outside.slice(0, 120)}). Draw it with HTML, CSS, SVG, canvas and Q, and put any link in your words instead.` };
  if (/<meta\b[^>]*http-equiv/i.test(html) || /<base\b/i.test(html)) return { problem: `No <meta http-equiv> or <base> in a piece: it stays where it is.` };
  if (/<script\b[^>]*type\s*=\s*["']?module/i.test(html)) return { problem: `Plain scripts only: no type="module".` };
  const title = typeof o.title === "string" && o.title.trim() ? o.title.trim().slice(0, 80) : undefined;
  return { piece: { ...(title ? { title } : {}), html } };
}

/** Its scripts, read through once where they can't do anything: a slip of the pen is said before anyone sees the piece. */
export async function pieceSlip(piece: Piece): Promise<string | undefined> {
  const scripts = [...piece.html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) => !/type\s*=\s*["']?(?:application\/json|text\/plain)/i.test(m[1])).map((m) => m[2]).filter((c) => c.trim());
  if (!scripts.length) return undefined;
  const r = await runCode(`for (let i = 0; i < input.length; i++) { try { new Function(input[i]); } catch (e) { return "script " + (i + 1) + ": " + (e && e.message || e); } } return "";`, scripts, {}, { ms: 4000 });
  // (If the check itself can't run, the piece isn't held back for it.)
  return r.ok && r.value ? `Its code has a mistake and won't run (${r.value.slice(0, 200)}).` : undefined;
}

/** A piece as its writer sent it, checked through: the piece, or what's wrong with it. */
export async function checkedPiece(v: unknown): Promise<{ piece?: Piece; problem?: string }> {
  const read = pieceOf(v);
  if (!read.piece) return read;
  const slip = await pieceSlip(read.piece);
  return slip ? { problem: slip } : read;
}
