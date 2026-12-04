import { OwlLens, type OwlMood } from "./OwlLens";

type Face = { emoji?: string; svg?: string; color: string };
/** The owl (Olive's own face, until it draws itself another): it's alive, in its room behind a lens. */
export const isOwl = (face: Face) => !face.svg && face.emoji === "🦉";

/**
 * An AI assistant's face, in a circle: the owl in its room; or the picture it drew itself (shown as an image, so
 * nothing in it can run) or an emoji, on its colour. With a mood it's alive (the owl acts it out; another face waves).
 */
export function AssistantFace({ face, size = 28, className = "", mood }: { face: Face; size?: number; className?: string; /** What it's up to, where its face is alive. Left out: it sits still. */ mood?: OwlMood }) {
  if (isOwl(face)) return <OwlLens color={face.color} size={size} mood={mood} className={className} />;
  return (
    <span aria-hidden="true" className={`inline-grid flex-none place-items-center overflow-hidden rounded-full ${mood === "wave" ? "assistant-hello" : ""} ${className}`}
      style={{ width: size, height: size, background: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${face.color} 45%, white), ${face.color})`, fontSize: Math.round(size * 0.52) }}>
      {face.svg
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={`data:image/svg+xml;utf8,${encodeURIComponent(face.svg)}`} alt="" className="h-full w-full object-cover" draggable={false} />
        : face.emoji ?? "✦"}
    </span>
  );
}
