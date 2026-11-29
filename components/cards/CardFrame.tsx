import { Icon } from "../Icon";

/**
 * What makes a card look like a playing card: a fine frame inside its edge, in the card's colour, broken at two opposite
 * corners by the mark of its kind (the second upside down, as on a real card). A metal, holographic or group card's frame
 * is a gradient instead. Put in a positioned card; it never takes a click.
 */
export function CardFrame({ tint, gradient, icon, inset = 7, radius = 10, size = 14, width, paper = "#fff" }: {
  tint: string; gradient?: string; icon: string; inset?: number; radius?: number; size?: number;
  /** How thick the frame is. */
  width?: number;
  /** What's behind the corners (it breaks the frame there). */
  paper?: string;
}) {
  const at = inset - 1;
  const mark = { color: tint, background: paper, padding: Math.max(1, Math.round(size / 6)), borderRadius: Math.round(size / 3) };
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2]">
      <span className={`absolute ${gradient ? "card-frame-gradient" : ""}`}
        style={{ inset, borderRadius: radius, ...(gradient ? { padding: width ?? 2, background: gradient } : { border: `${width ?? 1}px solid ${tint}66` }) }} />
      <span className="absolute flex" style={{ ...mark, left: at, top: at }}><Icon name={icon} size={size} strokeWidth={2} /></span>
      <span className="absolute flex rotate-180" style={{ ...mark, right: at, bottom: at }}><Icon name={icon} size={size} strokeWidth={2} /></span>
    </span>
  );
}
