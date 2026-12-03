/**
 * The tick when something is finished: a small card back turns over, and the green tick is on its other side (the same
 * move as a card being dealt). It plays once, as it's shown; `still` shows the tick without it (already finished).
 */
export function AllSetCheck({ size = 44, delay = 0.15, still = false, onGreen = false }: { size?: number; /** Seconds before it turns. */ delay?: number; still?: boolean; /** On a green button: a white disc with a green tick. */ onGreen?: boolean }) {
  const y = Math.round(size * 0.14), x = Math.max(1, Math.round(size * 0.05));
  return (
    <span className={`allset relative block flex-none ${still ? "allset-still" : ""}`} style={{ width: size, height: size, "--allset-dl": `${delay}s` } as React.CSSProperties} aria-hidden="true">
      <span className="allset-flip absolute [transform-style:preserve-3d]" style={{ inset: `-${y}px ${x}px` }}>
        <span className="allset-back absolute inset-0 rounded-[14%] bg-ink [backface-visibility:hidden]" />
        <span className="absolute inset-0 grid place-items-center [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <svg viewBox="0 0 44 44" width={size} height={size}>
            <circle cx="22" cy="22" r="22" fill={onGreen ? "#fff" : "#247b46"} />
            <path className="allset-tick" d="M13 22.5l6 6 12-12.5" fill="none" stroke={onGreen ? "#247b46" : "#fff"} strokeWidth={size < 20 ? 4.4 : 3.4} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </span>
    </span>
  );
}
