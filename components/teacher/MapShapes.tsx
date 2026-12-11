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
export function CardPaper({ w, h, right, top, edge, dashed, className = "", fill, children }: { w: number; h: number; right: number[]; top: number; edge: string; dashed?: boolean; className?: string;
  /** A card wearing a live finish: the material fills the paper's own outline (no white showing round its corners). */
  fill?: string; children?: React.ReactNode }) {
  const d = outline(w, h, 18, right, top);
  return (
    <span aria-hidden="true" className="pointer-events-none absolute -inset-px -z-10">
      <span className={`absolute inset-0 overflow-hidden ${fill ? "" : className || "bg-white"}`} style={{ clipPath: `path("${d}")`, background: fill }}>{children}</span>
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

/** The Shelf's signpost: square, not pointed (it isn't a lesson of the timetable). With `point`, a line comes into it, or
 *  one held over it could: its left end grows the point a lesson has there. */
export function ShelfPost({ w, h, edge, point, fill = "#fff" }: { w: number; h: number; edge: string; point?: boolean; fill?: string }) {
  const k = h / 2, c = 3, r = 7;
  const left = point
    ? `L${k + c} ${h}Q${k} ${h} ${k - c} ${h - c * 0.8}L${c * 0.5 + 1} ${k + c * 0.7}Q0 ${k} ${c * 0.5 + 1} ${k - c * 0.7}L${k - c} ${c * 0.8}Q${k} 0 ${k + c} 0`
    : `L${r} ${h}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0`;
  return (
    <svg width={w} height={h} aria-hidden="true" className="sign-post pointer-events-none absolute inset-0 overflow-visible">
      <path d={`M${point ? k + c : r} 0H${w - r}Q${w} 0 ${w} ${r}V${h - r}Q${w} ${h} ${w - r} ${h}${left}Z`} fill={fill} stroke={edge} strokeWidth={1} style={{ transition: "d .25s ease" }} />
    </svg>
  );
}

/** A lesson's pile: cards face down, the top one lifting when pointed at. A press takes a new card from it. On its corner a
 *  round "+" that turns over when the pile is pointed at (a lavender "+" on its back) as the cards fan out a little; a
 *  press deals the top card out of the pile (.pile-deal) as the menu opens. No word: the "+" and the deal say it. */
export function CardPile() {
  const back = (k: number) => (
    <svg key={k} width="62" height="84" viewBox="0 0 62 84" fill="none">
      <rect x="1" y="1" width="60" height="82" rx="10" fill="#2c2f52" stroke="#fff" strokeWidth="2" />
      <rect x="8" y="8" width="46" height="68" rx="5" stroke="#6c74b8" />
      <rect x="24" y="35" width="14" height="14" rx="2" fill="#6c74b8" transform="rotate(45 31 42)" />
    </svg>
  );
  const plus = <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5V13.5M2.5 8H13.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>;
  return (
    <>
      <span className="pile-cards" aria-hidden="true">
        {[0, 1, 2].map(back)}
        <span className="pile-fly">{back(3)}</span>
      </span>
      <span className="pile-coin" aria-hidden="true"><span className="pile-flip"><b>{plus}</b><b>{plus}</b></span></span>
    </>
  );
}

/** A signpost that adds a lesson. With a week to add too, it's cut in two: left half a lesson, right half a week. */
export function AddSign({ id, x, y, far, lesson, week, onLesson, onWeek }: { id: string; x: number; y: number; far: boolean; lesson: string; week: string; onLesson: () => void; onWeek?: () => void }) {
  const half = (which: "lesson" | "week", d: string, left: number, w: number, label: string, go: () => void) => (
    <button {...{ [`data-add-${which}`]: id }} aria-label={label} title={label} onPointerDown={(e) => e.stopPropagation()} onClick={go} className="add-half" style={{ left, width: w }}>
      <svg width={w} height="40" aria-hidden="true"><path d={d} /></svg>
      <span style={{ [which === "lesson" ? "paddingLeft" : "paddingRight"]: 6 }}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6H11M6 1V11" /></svg>{which === "lesson" ? "Lesson" : "Week"}
      </span>
    </button>
  );
  return (
    <div className="add-sign absolute" style={{ left: x, top: y, scale: far ? 1.4 : undefined }}>
      {!onWeek ? half("lesson", "M22 .7H104Q106 .7 107.4 2.4L124.2 18.4Q125.4 20 124.2 21.6L107.4 37.6Q106 39.3 104 39.3H22Q20 39.3 18.6 37.6L1.8 21.6Q.6 20 1.8 18.4L18.6 2.4Q20 .7 22 .7Z", 0, 126, lesson, onLesson)
        : <>{half("lesson", "M22 .7H121.5L105.5 39.3H22Q20 39.3 18.6 37.6L1.8 21.6Q.6 20 1.8 18.4L18.6 2.4Q20 .7 22 .7Z", 0, 122, lesson, onLesson)}{half("week", "M16.5 .7H96Q98 .7 99.4 2.4L116.2 18.4Q117.4 20 116.2 21.6L99.4 37.6Q98 39.3 96 39.3H.5Z", 112, 118, week, onWeek)}</>}
    </div>
  );
}
