"use client";

/** The map's shapes: a card with room cut out of its edge for each node, its diamonds, and the signposts weeks and
 *  lessons are named on (each end's point is a node: left, where students come from; right, where they go next). */

/** Half as wide as a notch is at the card's edge. */
export const NOTCH = 13;

/** A diamond-shaped bite, its corners a little rounded, going round clockwise: into the right edge, or the top. */
const bite = (x: number, y: number, n: number, side: "r" | "t") => side === "r"
  ? `L${x} ${y - n - 2}Q${x} ${y - n} ${x - 1.5} ${y - n + 1.5}L${x - n + 2.5} ${y - 2.5}Q${x - n} ${y} ${x - n + 2.5} ${y + 2.5}L${x - 1.5} ${y + n - 1.5}Q${x} ${y + n} ${x} ${y + n + 2}`
  : `L${x - n - 2} ${y}Q${x - n} ${y} ${x - n + 1.5} ${y + 1.5}L${x - 2.5} ${y + n - 2.5}Q${x} ${y + n} ${x + 2.5} ${y + n - 2.5}L${x + n - 1.5} ${y + 1.5}Q${x + n} ${y} ${x + n + 2} ${y}`;

/** A card's outline: notches in its right edge at these heights, and (`top`: how big) one in the middle of its top. */
export function outline(w: number, h: number, r: number, right: number[], top = 0) {
  const ys = [...new Set(right)].filter((y) => y > r + NOTCH && y < h - r - NOTCH).sort((a, b) => a - b).filter((y, i, l) => !i || y - l[i - 1] >= NOTCH * 2 + 4);
  return `M${r} 0${top ? bite(w / 2, 0, top, "t") : ""}L${w - r} 0Q${w} 0 ${w} ${r}${ys.map((y) => bite(w, y, NOTCH, "r")).join("")}L${w} ${h - r}Q${w} ${h} ${w - r} ${h}L${r} ${h}Q0 ${h} 0 ${h - r}L0 ${r}Q0 0 ${r} 0Z`;
}

/** The card itself (under what's on it): its paper and its edge, with the notches. */
export function CardPaper({ w, h, right, top, edge, dashed, className = "" }: { w: number; h: number; right: number[]; top: number; edge: string; dashed?: boolean; className?: string }) {
  const d = outline(w, h, 18, right, top);
  return (
    <span aria-hidden="true" className="pointer-events-none absolute -inset-px -z-10">
      <span className={`absolute inset-0 ${className || "bg-white"}`} style={{ clipPath: `path("${d}")` }} />
      <svg width={w} height={h} className="absolute inset-0 overflow-visible"><path d={d} fill="none" stroke={edge} strokeWidth={1} strokeDasharray={dashed ? "5 4" : undefined} className="transition-[stroke] duration-200" /></svg>
    </span>
  );
}

/** A diamond node, `size` across its side. */
export function Diamond({ size, fill, edge, className = "", style }: { size: number; fill: string; edge: string; className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden="true" className={`block rotate-45 rounded-[3px] border-2 ${className}`} style={{ width: size, height: size, background: fill, borderColor: edge, ...style }} />;
}

/** How tall a name's signpost is. */
export const signH = (kind: "week" | "lesson", far: boolean) => (kind === "week" ? (far ? 56 : 40) : far ? 46 : 32);

/** A point of a signpost, drawn in its own box (H/2 wide): inset, so the post's white shows round it. */
export function SignPoint({ h, side, fill, opacity }: { h: number; side: "l" | "r"; fill: string; opacity?: number }) {
  const w = h / 2, i = h * 0.1;
  return (
    <svg width={w} height={h} aria-hidden="true" className="sign-point pointer-events-none absolute inset-0" style={{ color: fill, opacity, transform: side === "r" ? "scaleX(-1)" : undefined }}>
      <path d={`M${i + 4} ${h / 2}L${w - 2} ${i + 5.5}V${h - i - 5.5}Z`} fill="currentColor" stroke="currentColor" strokeWidth={4} strokeLinejoin="round" />
    </svg>
  );
}

export function SignPost({ w, h, edge }: { w: number; h: number; edge: string }) {
  const k = h / 2, c = 3;
  return (
    <svg width={w} height={h} aria-hidden="true" className="sign-post pointer-events-none absolute inset-0 overflow-visible">
      <path d={`M${c * 0.5 + 1} ${k - c * 0.7}L${k - c} ${c * 0.8}Q${k} 0 ${k + c} 0H${w - k - c}Q${w - k} 0 ${w - k + c} ${c * 0.8}L${w - c * 0.5 - 1} ${k - c * 0.7}Q${w} ${k} ${w - c * 0.5 - 1} ${k + c * 0.7}L${w - k + c} ${h - c * 0.8}Q${w - k} ${h} ${w - k - c} ${h}H${k + c}Q${k} ${h} ${k - c} ${h - c * 0.8}L${c * 0.5 + 1} ${k + c * 0.7}Q0 ${k} ${c * 0.5 + 1} ${k - c * 0.7}Z`} fill="#fff" stroke={edge} strokeWidth={1} />
    </svg>
  );
}
