import { useId } from "react";

/** The mark's three cards, each with the trail it leaves as it flies out of the first one. The tab and phone icons and
 *  the emails' mark (app/icon.svg, favicon.ico, apple-icon.png, public/email/mark-cards.png) are drawn from the same
 *  shapes: change them together. */
const CARDS = [
  { from: "#7db4ff", to: "#2f6fd6", trail: "M28 108L44 34 88 46 52 116Z", x: 64, y: 36, w: 40, r: -14 },
  { from: "#f0a0c8", to: "#cf4f8f", trail: "M36 108L92 48 128 84 56 126Z", x: 116, y: 60, w: 44, r: 28 },
  { from: "#ffc07a", to: "#f0872e", trail: "M44 118L120 104 130 140 50 134Z", x: 126, y: 122, w: 40, r: 76 },
];

/** Questhand's mark: a green card, and three see-through cards flying out of it (a hand of four colours). size is its height in pixels. */
export function LogoMark({ size = 16, className = "" }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="11 2 150 150" aria-hidden="true" className={`inline-block flex-none ${className}`} style={{ isolation: "isolate" }}>
      <defs>
        {CARDS.map((c, i) => (
          <linearGradient key={i} id={`${id}-${i}`} gradientUnits="userSpaceOnUse" x1="20" y1="150" x2="140" y2="10">
            <stop offset="0" stopColor={c.to} /><stop offset="1" stopColor={c.from} />
          </linearGradient>
        ))}
        <linearGradient id={`${id}-g`} gradientUnits="userSpaceOnUse" x1="20" y1="150" x2="60" y2="90"><stop offset="0" stopColor="#2e9e6a" /><stop offset="1" stopColor="#7dd3a8" /></linearGradient>
      </defs>
      {CARDS.map((c, i) => <path key={i} d={c.trail} fill={`url(#${id}-${i})`} opacity={0.45} style={{ mixBlendMode: "multiply" }} />)}
      {CARDS.map((c, i) => <rect key={i} x={c.x - c.w / 2} y={c.y - c.w * 0.7} width={c.w} height={c.w * 1.4} rx={c.w * 0.17} transform={`rotate(${c.r} ${c.x} ${c.y})`} fill={`url(#${id}-${i})`} opacity={0.92} style={{ mixBlendMode: "multiply" }} />)}
      {/* The fourth card, the one they're dealt from: green, see-through like the others. */}
      <rect x={15} y={90.6} width={42} height={58.8} rx={7.1} fill={`url(#${id}-g)`} opacity={0.92} style={{ mixBlendMode: "multiply" }} />
    </svg>
  );
}

/** The mark and the name, set large and centred: the home page's title. */
export function Wordmark() {
  return (
    <div className="flex flex-col items-center gap-5">
      <LogoMark size={92} />
      <h1 className="text-[clamp(40px,8vw,64px)] font-semibold leading-none tracking-[-0.03em]">Questhand</h1>
    </div>
  );
}
