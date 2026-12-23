import { typed } from "./typeStyle";
import { FaceEdit, FaceWords } from "./FaceWords";
import { artPosition, heroOf } from "@/lib/cards";
import { videoEmbed } from "@/lib/media";
import { cardColor, suitOfCard } from "@/lib/ui";
import type { Module, Status } from "@/lib/types";
import { Icon, StatusIcon } from "../Icon";
import { IconSheet } from "./CardFrame";
import { PlayArt, playableArt } from "./PlayArt";
import { faceLabel, faceMeta } from "@/lib/kinds";
import { FinishCard, finishOf, kitType, seedOf } from "../finish/FinishFace";
import { LiveFinish } from "../finish/LiveFinish";

/** The artwork window: the card's picture or video, or else a small paper card printed with its kind's icon. */
/** How much smaller a long title is set on a live finish (1 for a short one, down to about two thirds). */
const fitTitle = (t: string, most = 16) => { const n = t.trim().length; return n <= most ? 1 : Math.max(0.64, Math.sqrt(most / n)); };

export function Art({ m, playable, big, pick, sheet }: { m: Module; playable?: boolean; big?: boolean; /** The editor: its tile is pressed to change its picture. */ pick?: { open: boolean; onToggle: () => void }; /** The paper card's height, drawn small (a bundle's list of its cards). */ sheet?: number }) {
  const meta = suitOfCard(m);
  const a = heroOf(m);
  if (playable && a && playableArt(a)) return <PlayArt key={a.id} a={a} cover={meta.cover} />;
  if (a?.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={a.url} alt="" draggable={false} data-art-img className="h-full w-full object-cover" style={{ objectPosition: artPosition(m) }} />;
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
  return (
    <span className="flex h-full w-full items-center justify-center pt-1">
      {pick ? (
        <button type="button" onClick={pick.onToggle} aria-label="Change the picture" aria-expanded={pick.open} title="Change the picture" className="art-pick rounded-[6px]">
          <IconSheet m={m} tint={meta.tint} h={sheet ?? (big ? 92 : 64)} />
        </button>
      ) : <IconSheet m={m} tint={meta.tint} h={sheet ?? (big ? 92 : 64)} />}
    </span>
  );
}

/**
 * The face of a card, laid out like a playing card: its upper half a block of its colour with the picture on it, its
 * lower half white with the kind and title centred (as on the teacher's map: no frame inside its edge).
 */
export function CardFace({
  m, status, personal, badge, big = false, footer, due, playable = false, edit, group,
}: {
  /** A card group: its cards' colours (it wears them, as on the map) and how many there are. */
  group?: { tints: string[]; count: number };
  /** The editor's preview: the word above the title and the title are typed straight onto the card (one click). */
  edit?: { onLabel: (label: string) => void; onTitle: (title: string) => void; /** Its picture tile: pressed, the pictures open under the card. */ pick?: { open: boolean; onToggle: () => void };
    /** Typing in the title or the word above it: its type's tools open (under the card). */ onType?: (part: "title" | "kind") => void;
    /** Which of its letters are picked out (null: none), so the tools style just those. */ onSelect?: (part: "title" | "kind", sel: { from: number; to: number } | null) => void };
  /** (Kept for callers: the corners no longer carry the icon.) */
  mark?: boolean;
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
  const pill = status !== "done" && due && due.tone !== "later" ? due : undefined;
  // A group with no colour of its own wears its cards' colours, and says how many it holds (as on the map).
  const blend = group && !foil && group.tints.length ? `linear-gradient(90deg, ${[...group.tints, group.tints[group.tints.length - 1]].join(", ")})` : undefined;
  const ink = blend ? group!.tints[0] : meta.tint;
  const word = group && !m.look?.label ? `${group.count} ${group.count === 1 ? "card" : "cards"}` : undefined;
  // A live finish covers the whole card: its words and icon sit on the material, in the finish's own type.
  const live = foil?.foil === "live" ? finishOf(foil.id) : undefined;
  // In the editor: the word above the title and the title typed straight on the card, showing letters set in a type of
  // their own (lib/cardtype runs); emptied, or set back to its kind, the word is its kind again.
  const kindEdit = (className: string, style: React.CSSProperties) => edit && (
    <FaceEdit part="kind" text={m.look?.label ?? word ?? kind.name} t={m.look?.type?.kind} max={40} label="The word above the title" placeholder={kind.name}
      onText={(v) => edit.onLabel(!v.trim() || v.toLowerCase() === kind.name.toLowerCase() ? "" : v)} onFocus={() => edit.onType?.("kind")} onSelect={(sel) => edit.onSelect?.("kind", sel)}
      className={className} style={style} />
  );
  const titleEdit = (className: string, style: React.CSSProperties) => edit && (
    <FaceEdit part="title" text={m.title} t={m.look?.type?.title} max={200} label="Title, on the card" placeholder="Title"
      onText={edit.onTitle} onFocus={() => edit.onType?.("title")} onSelect={(sel) => edit.onSelect?.("title", sel)} className={className} style={style} />
  );
  if (live && foil) {
    // (A collector card's words keep to the calm foot its picture has for them.)
    const base = live.scene ? (big ? 12.6 : 11) : big ? 17 : 13.5, own = kitType(live.face.kit, live.face.dark, live.tint, "title", base, live.face.type);
    // (The teacher's own type over the finish's, lib/cardtype.)
    const kindStyle = typed(kitType(live.face.kit, live.face.dark, live.tint, "kind", base, live.face.type), m.look?.type?.kind), titleStyle = typed({ ...own, fontSize: Number(own.fontSize) * fitTitle(m.title, live.scene ? 12 : 16) }, m.look?.type?.title);
    const kindCase = kindStyle.textTransform ? "" : "uppercase";
    const words = edit ? (
      <>
        {kindEdit(`face-edit w-full rounded-md bg-transparent px-1 py-0.5 outline-none ${kindCase} ${live.face.align === "left" ? "text-left" : "text-center"}`, { ...kindStyle, "--ph": kindStyle.color } as React.CSSProperties)}
        {titleEdit(`face-edit w-full rounded-md bg-transparent px-1 py-0.5 leading-[1.1] outline-none ${live.face.align === "left" ? "text-left" : "text-center"}`, titleStyle)}
      </>
    ) : (
      <>
        <div className={`max-w-full truncate ${kindCase}`} style={kindStyle}><FaceWords text={word ?? faceLabel(m)} t={m.look?.type?.kind} /></div>
        {/* (A finish's title runs up to twice the usual size: a longer one is set smaller, and gets a line more, so
            “If your clothes catch fire” isn't cut to “IF YOUR CLOTHES”.) */}
        <div className={`max-w-full pt-0.5 leading-[1.1] ${footer || pill ? "line-clamp-3" : "line-clamp-4"}`} style={titleStyle}><FaceWords text={m.title} t={m.look?.type?.title} /></div>
      </>
    );
    const extras = (
      <>
        {tag && <span className="pill absolute left-1/2 top-[7%] z-[3] h-[18px] max-w-[80%] -translate-x-1/2 truncate px-1.5 text-[10px]">{tag}</span>}
        {status === "done" && <span className="absolute z-[3] rounded-full bg-white p-[2px]" style={{ right: big ? 5 : 4, top: big ? 5 : 4 }}><StatusIcon status="done" size={big ? 18 : 15} /></span>}
        {(footer || pill) && (
          <div className="absolute inset-x-0 bottom-[3%] z-[3] flex flex-col items-center gap-1">
            {footer && <div className="flex items-center justify-center gap-1.5 px-7" style={{ color: live.face.dark ? "rgba(243,239,230,.75)" : undefined }}>{footer}</div>}
            {pill && <span title={pill.label} className={`whitespace-nowrap rounded-full bg-white/90 px-1.5 py-[1px] text-[10px] font-medium leading-[16px] ${pill.tone === "late" ? "text-bad" : pill.tone === "plain" ? "text-ink-2" : "text-warn"}`}>{pill.label.replace(/^(?:Due|Meeting) /, "").replace(/ days? late/, "d late")}</span>}
          </div>
        )}
      </>
    );
    return <FinishCard id={foil.id} m={m} words={words} extras={extras} iconSize={big ? 44 : 30} pick={edit?.pick} />;
  }
  // The usual card's words, in the teacher's own type if they set one.
  const plainKind = typed({ color: ink, fontSize: big ? 11 : 9.5 }, m.look?.type?.kind), plainTitle = typed({ fontSize: big ? 17 : 13.5 }, m.look?.type?.title);
  return (
    <div data-finish-host={foil?.foil === "holo" ? "" : undefined} className="@container relative flex h-full w-full flex-col overflow-hidden rounded-[14px] bg-white text-center select-none shadow-[inset_0_0_0_1px_rgba(20,20,18,0.09)]">
      {/* the picture, on the card's colour (or its metal or foil) */}
      <div className={`relative h-1/2 flex-none overflow-hidden transition-[filter] duration-500 ${foil?.foil === "holo" ? "isolate" : ""} ${status === "done" ? "saturate-[0.55]" : ""}`} style={{ background: foil?.foil ? foil.cover : blend ?? meta.tint }}>
        {foil?.foil === "holo" && <LiveFinish id={foil.id} seed={seedOf(m)} className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />}
        <Art m={m} playable={playable} big={big} pick={edit?.pick} />
        {tag && <span className="pill absolute bottom-1.5 left-1/2 z-[3] h-[18px] max-w-[80%] -translate-x-1/2 truncate px-1.5 text-[10px]">{tag}</span>}
      </div>
      {status === "done" && <span className="absolute z-[3] rounded-full bg-white p-[2px]" style={{ right: big ? 5 : 4, top: big ? 5 : 4 }}><StatusIcon status="done" size={big ? 18 : 15} /></span>}
      {/* the kind, then the title */}
      {edit ? (
        <>
          {/* It says what the card says (its kind until changed); emptied, or set back to its kind, it's its kind again. */}
          {kindEdit(`face-edit relative mx-2.5 mt-1.5 w-[calc(100%-1.25rem)] rounded-md bg-transparent px-1.5 py-0.5 text-center font-semibold uppercase tracking-[0.07em] outline-none ${big ? "text-[11px]" : "text-[9.5px]"}`, { ...plainKind, "--ph": plainKind.color } as React.CSSProperties)}
          {titleEdit(`face-edit relative mx-2.5 w-[calc(100%-1.25rem)] rounded-md bg-transparent px-1.5 py-0.5 text-center font-semibold leading-[1.25] text-ink outline-none ${big ? "min-h-[46px] text-[17px]" : "min-h-[38px] text-[13.5px]"}`, plainTitle)}
        </>
      ) : (
        <>
          <div className={`relative truncate px-4 font-semibold uppercase tracking-[0.07em] ${big ? "pt-3 text-[11px]" : "pt-2.5 text-[9.5px]"}`} style={plainKind}><FaceWords text={word ?? faceLabel(m)} t={m.look?.type?.kind} /></div>
          <div className={`relative px-4 pt-0.5 font-semibold leading-[1.25] ${big ? "text-[17px]" : "text-[13.5px]"} ${footer || pill ? "line-clamp-2" : "line-clamp-3"}`} style={plainTitle}><FaceWords text={m.title} t={m.look?.type?.title} /></div>
        </>
      )}
      <div className="flex-1" />
      {footer && <div className="relative flex items-center justify-center gap-1.5 px-7 text-ink-3">{footer}</div>}
      {/* when it's due, if that's close or past: in the foot, left of the corner */}
      <div className={`relative flex flex-none items-center justify-center ${pill ? (big ? "h-[40px] pb-[12px]" : "h-[34px] pb-[10px]") : big ? "h-[30px]" : "h-[22px]"}`}>
        {pill && (
          <span title={pill.label} className={`whitespace-nowrap rounded-full px-1.5 py-[1px] text-[10px] font-medium leading-[16px] ${pill.tone === "late" ? "bg-bad/10 text-bad" : pill.tone === "plain" ? "bg-black/[0.05] text-ink-2" : "bg-warn/10 text-warn"}`}>
            {pill.label.replace(/^(?:Due|Meeting) /, "").replace(/ days? late/, "d late")}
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
        <span className="text-[10px] font-medium leading-[16px] uppercase tracking-[0.2em] text-white/55">{locked ? "Locked" : "Questhand"}</span>
      </div>
    </div>
  );
}
