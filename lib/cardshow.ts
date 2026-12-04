// What a card can carry for students to try, live: a ready picture (lib/viz), a page of its own (a piece), or a 3D
// model. Cleaned wherever a card comes from (a save, an import, a copy): it's only ever drawn in a frame of its own
// that can't reach anything, and a ready picture is drawn again from its description, never from html it came with.
// (No server code here: cleaning runs wherever a card is read in.)
import { vizOf, vizPiece } from "./viz";
import type { Piece } from "./pieces";
import type { Model } from "./kiln";

export const CARD_PIECE_MAX = 30_000;
export const CARD_MODEL_MAX = 12_000;
const titleOf = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : undefined);

/** A card's piece as it may be stored, or nothing. Q.say (handing words to a teacher's reply box) has nowhere to go on a card. */
export function cardPiece(p: unknown): Piece | undefined {
  if (!p || typeof p !== "object") return undefined;
  const o = p as Record<string, unknown>;
  const title = titleOf(o.title);
  if (o.names) return undefined;
  if (o.viz) {
    const r = vizOf(o.viz, false);
    if (!r.viz) return undefined;
    const d = vizPiece(r.viz);
    return { ...d, ...(title ? { title } : {}) };
  }
  if (typeof o.html !== "string" || !o.html.trim() || o.html.length > CARD_PIECE_MAX || /\bQ\.say\b/.test(o.html)) return undefined;
  return { ...(title ? { title } : {}), html: o.html };
}

/** A card's 3D model as it may be stored, or nothing. */
export function cardModel(m: unknown): Model | undefined {
  if (!m || typeof m !== "object") return undefined;
  const o = m as Record<string, unknown>;
  if (typeof o.kiln !== "string" || !o.kiln.trim() || o.kiln.length > CARD_MODEL_MAX) return undefined;
  const title = titleOf(o.title);
  const shape = typeof o.shape === "string" ? o.shape.slice(0, 40) : undefined;
  const set = o.set && typeof o.set === "object" ? Object.fromEntries(Object.entries(o.set as Record<string, unknown>).filter(([k, x]) => /^\w{1,30}$/.test(k) && Number.isFinite(x)).slice(0, 12)) as Record<string, number> : undefined;
  return { ...(title ? { title } : {}), kiln: o.kiln, ...(shape ? { shape } : {}), ...(set && Object.keys(set).length ? { set } : {}) };
}

/** A card's piece or model, in a line (for an assistant reading the card): never its html. */
export function showLine(m: { piece?: Piece; model?: Model }): string | undefined {
  if (m.piece) return m.piece.viz ? `a ready picture: ${JSON.stringify(m.piece.viz).slice(0, 600)}` : `a page of its own: “${m.piece.title ?? "untitled"}”`;
  if (m.model) {
    const how = m.model.shape ? `the ready shape ${m.model.shape}${m.model.set && Object.keys(m.model.set).length ? `, starting at ${Object.entries(m.model.set).map(([k, v]) => `${k}=${v}`).join(", ")}` : ""}` : `its own Kiln program, ${m.model.kiln.length} characters`;
    return `a 3D model: “${m.model.title ?? m.model.shape ?? "untitled"}” (${how})`;
  }
  return undefined;
}
