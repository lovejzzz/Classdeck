/**
 * An AI assistant's face: the picture it drew itself (shown as an image, so nothing in it can run), or an emoji, on its
 * colour, in a circle.
 */
export function AssistantFace({ face, size = 28, className = "" }: { face: { emoji?: string; svg?: string; color: string }; size?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-grid flex-none place-items-center overflow-hidden rounded-full ${className}`}
      style={{ width: size, height: size, background: `radial-gradient(circle at 35% 30%, color-mix(in srgb, ${face.color} 45%, white), ${face.color})`, fontSize: Math.round(size * 0.52) }}>
      {face.svg
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={`data:image/svg+xml;utf8,${encodeURIComponent(face.svg)}`} alt="" className="h-full w-full object-cover" draggable={false} />
        : face.emoji ?? "✦"}
    </span>
  );
}
