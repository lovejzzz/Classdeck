/**
 * The tick when there's nothing left to play: a small card back turns over, and the green tick is on its other side
 * (the same move as a card being dealt). It plays once, as the page shows it.
 */
export function AllSetCheck({ size = 44 }: { size?: number }) {
  return (
    <span className="allset relative block flex-none" style={{ width: size, height: size }} aria-hidden="true">
      <span className="allset-flip absolute inset-y-[-6px] inset-x-[2px] [transform-style:preserve-3d]">
        <span className="allset-back absolute inset-0 rounded-[6px] bg-ink [backface-visibility:hidden]" />
        <span className="absolute inset-0 grid place-items-center [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <svg viewBox="0 0 44 44" width={size} height={size}>
            <circle cx="22" cy="22" r="22" fill="#247b46" />
            <path className="allset-tick" d="M13 22.5l6 6 12-12.5" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </span>
    </span>
  );
}
