import { heroOf } from "@/lib/cards";
import { videoEmbed } from "@/lib/media";
import { cardColor, suitOfCard } from "@/lib/ui";
import type { Module, Status } from "@/lib/types";
import { Icon, StatusIcon } from "../Icon";
import { CardFrame } from "./CardFrame";
import { KindArt } from "./KindArt";
import { PlayArt, playableArt } from "./PlayArt";
import { faceMeta } from "@/lib/kinds";

/** The artwork window: the card's picture or video, or else a paper drawing of what is in it. */
function Art({ m, playable }: { m: Module; playable?: boolean }) {
  const meta = suitOfCard(m);
  const a = heroOf(m);
  if (playable && a && playableArt(a)) return <PlayArt key={a.id} a={a} cover={meta.cover} />;
  if (a?.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={a.url} alt="" draggable={false} className="h-full w-full object-cover" />;
  }
  if (a?.kind === "video") {
    return (
      <div className="relative h-full w-full bg-[#dfe6ec]">
        <video src={`${a.url}#t=1.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-[0_2px_8px_rgba(0,0,0,0.15)]">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.8v8.4L10 6z" fill="#1b1b1a" /></svg>
          </span>
        </span>
      </div>
    );
  }
  const yt = a?.kind === "link" ? videoEmbed(a.url)?.src.match(/embed\/([\w-]+)/)?.[1] : undefined;
  if (yt) {
    return (
      <div className="relative h-full w-full bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`} alt="" draggable={false} className="h-full w-full object-cover opacity-90" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-[0_2px_8px_rgba(0,0,0,0.15)]">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.8v8.4L10 6z" fill="#1b1b1a" /></svg>
          </span>
        </span>
      </div>
    );
  }
  // A recording, a file, a link or a meeting, or nothing at all: drawn in paper, from what is in the card.
  return <KindArt m={m} tint={meta.tint} bare />;
}
/** Whether a card's picture is its own (a photo, a video, something to play) and not our drawing. */
const ownPicture = (m: Module, playable?: boolean) => {
  const a = heroOf(m);
  return !!a && (a.kind === "image" || a.kind === "video" || (a.kind === "link" && /youtube/.test(videoEmbed(a.url)?.src ?? "")) || (!!playable && !!playableArt(a)));
};


/**
 * The face of a card, laid out like a playing card: a fine frame, the kind's mark in two opposite corners, its name and
 * the title centred, and the picture in the middle.
 */
export function CardFace({
  m, status, personal, badge, big = false, footer, due, playable = false,
}: {
  /** Let the card's video or recording play right on the face (the editor's preview). */
  playable?: boolean;
  m: Module; status?: Status; index?: number; total?: number; personal?: boolean; badge?: string; big?: boolean; footer?: React.ReactNode;
  /** Shown in the corner instead of the time when the card is due soon or late. */
  due?: { label: string; tone: "late" | "soon" | "later" | "plain" };
}) {
  const tag = badge ?? (m.choice ? (m.choice.recommended ? "Recommended path" : "Pick a path") : m.picked ? "Your path" : personal ? "For you" : undefined);
  const meta = suitOfCard(m);
  const kind = faceMeta(m);
  const foil = cardColor(m);
  const own = ownPicture(m, playable);
  return (
    <div className="@container relative flex h-full w-full flex-col overflow-hidden rounded-[14px] border border-line bg-white text-center select-none">
      {/* A holographic card shimmers faintly all over; a metal one has a soft sheen. */}
      {foil?.foil === "holo" && <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[12px] mix-blend-multiply" style={{ background: foil.cover, opacity: 0.3 }} />}
      {foil?.foil === "metal" && <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[12px]" style={{ background: "linear-gradient(155deg, transparent 38%, rgba(255,255,255,0.55) 48%, transparent 58%)" }} />}
      <CardFrame tint={meta.tint} gradient={foil?.frame} icon={kind.icon} inset={big ? 8 : 7} size={big ? 17 : 14} />
      {status === "done" && <span className="absolute z-[3] rounded-full bg-white p-[2px]" style={{ right: big ? 5 : 4, top: big ? 5 : 4 }}><StatusIcon status="done" size={big ? 18 : 15} /></span>}
      {/* the kind, then the title */}
      <div className={`relative truncate px-7 font-semibold uppercase tracking-[0.07em] ${big ? "pt-5 text-[11px]" : "pt-[15px] text-[9.5px]"}`} style={{ color: meta.tint }}>{kind.name}</div>
      <div className={`relative px-4 pt-1 font-semibold leading-[1.25] ${big ? "min-h-[46px] text-[17px]" : "min-h-[38px] text-[13.5px]"} ${footer ? "line-clamp-2" : "line-clamp-3"}`}>{m.title}</div>
      {/* artwork */}
      <div className={`relative mx-3.5 mt-1.5 min-h-0 flex-1 overflow-hidden rounded-[8px] transition-[filter] duration-500 ${own ? "border border-line/80" : ""} ${status === "done" ? "saturate-[0.35]" : ""}`}>
        <Art m={m} playable={playable} />
        {tag && <span className="pill absolute left-1/2 top-1.5 h-[18px] max-w-[92%] -translate-x-1/2 truncate px-1.5 text-[10px]">{tag}</span>}
      </div>
      {footer && <div className="relative flex items-center justify-center gap-1.5 px-7 pt-1 text-ink-3">{footer}</div>}
      {/* when it's due, if that's close or past: in the foot, between the corners */}
      <div className={`relative flex flex-none items-center justify-center ${big ? "h-[34px]" : "h-[28px]"}`}>
        {status !== "done" && due && due.tone !== "later" && (
          <span title={due.label} className={`whitespace-nowrap rounded-full px-1.5 py-[1px] text-[10px] font-medium ${due.tone === "late" ? "bg-bad/10 text-bad" : due.tone === "plain" ? "bg-black/[0.05] text-ink-2" : "bg-warn/10 text-warn"}`}>
            {due.label.replace("Due ", "").replace(/ days? late/, "d late")}
          </span>
        )}
      </div>
    </div>
  );
}

/** The back of a card: dark, with a fine lattice and the Questhand mark. */
export function CardBack({ locked = false }: { locked?: boolean }) {
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[14px] border border-[#2c2c29] bg-ink select-none">
      <div
        className="absolute inset-[6px] rounded-[10px] border border-white/15"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg, rgba(255,255,255,0.07) 0 1px, transparent 1px 9px), repeating-linear-gradient(-45deg, rgba(255,255,255,0.07) 0 1px, transparent 1px 9px)",
        }}
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
        <span className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-white/25 bg-ink">
          {locked ? <Icon name="lock" size={15} /> : <span className="h-3.5 w-3.5 rounded-[4px] bg-white/85" />}
        </span>
        <span className="text-[10px] font-medium uppercase tracking-[0.2em] text-white/55">{locked ? "Locked" : "Questhand"}</span>
      </div>
    </div>
  );
}
