"use client";
// zoom-safe: drawn into <body> (not zoomed); the card's tilt and picture drag use the pointer as a fraction of the card. (See lib/zoom.ts.)

import { EDITOR_EASE, EDITOR_MS } from "@/lib/editorslot";
import { CardTypeDrawer } from "./CardTypeDrawer";
import { Lingering } from "../Lingering";
import { cleanTypes } from "@/lib/cardtype";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { held, pressedOlive } from "@/lib/hold";
import { createPortal } from "react-dom";
import { CARD_ICONS, CARD_SIZE, formatSize, heroOf, hostOf } from "@/lib/cards";
import { Corners, LookPanel, LookTrigger, MiniCover, MiniTrigger, SaveStar, ShareCorner } from "./CardLookMenu";
import { audienceStudents, groupByRef, groupsOf, studentsOf, uid } from "@/lib/profile";
import { fmtTime, GOOGLE_NAME, googleEmbed, googleFileId, meetingOf, parseTime, videoEmbed } from "@/lib/media";
import { GoogleCheck } from "./GoogleCheck";
import { applyConverted, undoConverted, type Reply } from "@/lib/gapply";
import { flipSound } from "@/lib/sfx";
import { pickFile, pickerSetup } from "@/lib/gpicker";
import { GoogleIcon, GoogleOverlay } from "../cards/GoogleFrame";
import { useAiSetup } from "./AiSettings";
import { DueCalendar } from "./DueCalendar";
import { useShortcuts } from "@/lib/shortcuts";
import { toast } from "@/lib/toast";
import { ask } from "../Confirm";
import { Clearable } from "../Clearable";
import { clearOlder, olderSettings } from "@/lib/cardmodel";
import { MathPreview } from "../MathText";
import { RichBodyEditor } from "./RichBodyEditor";
import { plainText } from "@/lib/markdown";
import { ANSWER_FORMS, FAMILIES, addToGroup, kindMeta, asKind, faceMeta, familyOf, isPoll, kindOf, newCard, type CardKind } from "@/lib/kinds";
import type { Attachment, CardGrade, Course, CourseState, Lesson, Module, ProgressMap, Question, Skill, Student } from "@/lib/types";
import { reviewsCard, waitingCount } from "./CardFeedback";
import { CardWork } from "./work/CardWork";
import { anonFollowUps } from "@/lib/anonpoll";
import { choicesWaiting } from "./work/ChoicesWork";
import { RichText } from "@/components/RichText";
import { StartedNote } from "@/components/cards/StartedNote";
import { asked, gradedOf, hasKey, isVote } from "@/lib/grading";
import { WordMenu } from "./WordMenu";
import { cardIconOf, faceOf, openAnswers } from "@/lib/kinds";
import { PeerFeedback } from "./PeerFeedback";
import { AiAssistant, assistantOn, useAssistants } from "./AiAssistant";
import { AssistantFace, isOwl } from "../AssistantFace";
import { GroupingPicker, SignupGroups } from "./Groupings";
import { bandLabel, bandsOf, canBranch, deals, parentOf, topOf, SCORE, scoreCount, scored, forAll, slotOf, targetsOf, triesFor, flowsOf, unitsIn, wiresOf } from "@/lib/branching";
import { retriable, triesSaid } from "@/lib/retries";
import { TriesWheel } from "./TriesWheel";
import { CardFace } from "../cards/CardFace";
import { AudioPlayer } from "../cards/Media";
import { MediaLift } from "../cards/MediaLift";
import { ImageEditor } from "../ImageEditor";
import { op, uploadFile } from "@/lib/client";
import { useDropGuard } from "@/lib/filedrop";
import { playableArt } from "../cards/PlayArt";
import { Avatar, Icon } from "../Icon";
import { AttachMenu } from "../AttachMenu";
import { GroupRail } from "./GroupRail";
import { BundlePreview, bundlePages } from "./BundlePreview";
import "./rail.css";

/** Where the bundle's cards were (in the Cards tab, or tucked away) when an editor last changed: the next one starts there. */
/** Where the bundle's card rail is: on or not, whether an open editor shows it now (`live`), and when that last changed. */
const railSince = { on: false, live: false, at: 0 };
/** The card edited last in each bundle: its Cards tab opens on it again. */
const lastCardIn = new Map<string, string>();
import { KindPick, copyOfSaved } from "./KindPick";
import { cardColor, suitOfCard } from "@/lib/ui";
import { useLibrary } from "./NewCardFan";
import { DEFAULT_GROUPING, groupingOf, groupingsOf, signupGroupId, signupGroupingId } from "@/lib/shared";
import { CardShow } from "../CardShow";
import { dropShown, pickShown, showVersion, versionsOf } from "@/lib/versions";
import { MiniFace } from "./MiniCard";

/** Yes or no, remembered in this browser. */
function useKept(key: string): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } });
  return [on, (v) => { setOn(v); try { localStorage.setItem(key, v ? "1" : ""); } catch { /* only for now */ } }];
}

/** A card preview that tilts toward the pointer, so teachers see exactly what students will hold. */
/** A card with nothing of its own yet: its first title (or none), no words, no files, and only blank questions. */
export function blankCard(m: Module): boolean {
  if (m.type === "group") return false;
  if (m.title.trim() && !/^(New [\w ]+ card|If “.*”)$/i.test(m.title.trim())) return false;
  if ((m.body ?? "").replace(/<[^>]+>|\{[^}]*\}/g, "").trim()) return false;
  if (m.attachments?.length || m.start?.trim() || m.piece || m.model) return false;
  return !(m.questions ?? []).some((q) => q.text.trim() || q.options.some((o) => o.trim() && !/^Option \d+$/i.test(o.trim())));
}

/** A kind's own picture that looks like one of the pictures to pick from (so it isn't offered twice). */
const TWIN: Record<string, string> = { read: "edu-book" };

export function TiltPreview({ m, group, onLook, onTitle, onSave, onShare, saved, mini = false, onMini, lookBelow = false }: { /** In Saved cards already (the Library): the star is filled, whatever the card says. */ saved?: boolean; /** Send it to someone (the Library): a button in its bottom-right corner. */ onShare?: () => unknown; /** Its picture and colour are edited in a box the page keeps open under it: no ⋮ on the card. */ lookBelow?: boolean; m: Module; /** A card group's cards: it wears their colours. */ group?: Module[]; onLook?: (look: Module["look"]) => void; /** Typing the title straight onto the card. */ onTitle?: (title: string) => void; onSave?: () => unknown; /** Folded away: small, at the side. */ mini?: boolean; onMini?: () => void }) {
  const library = useLibrary();
  const looks = group && !cardColor(m) ? { tints: group.map((c) => suitOfCard(c).tint), count: group.length } : group ? { tints: [], count: group.length } : undefined;
  const tint = looks?.tints[0] ?? suitOfCard(m).tint;
  const ref = useRef<HTMLDivElement>(null);
  const { w, h } = CARD_SIZE.deck;
  // A card whose video or recording plays here holds still, so its controls are easy to hit.
  const still = playableArt(heroOf(m));
  const [menu, setMenu] = useState(false);
  // Typing its title or the word above it: their type's drawer opens under the card, and stays until a press elsewhere
  // (on anything but those words and the drawer), or Esc.
  const [typing, setTyping] = useState<"title" | "kind" | null>(null);
  // The letters picked out in those words (the box sets just them).
  const [picked, setPicked] = useState<{ part: "title" | "kind"; from: number; to: number } | null>(null);
  useEffect(() => {
    if (!typing) return;
    const away = (e: PointerEvent) => { const t = e.target as HTMLElement; if (!t.closest?.(".face-edit, [data-type-drawer]")) setTyping(null); };

    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setTyping(null); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc, true); };
  }, [typing]);
  // The pictures for its tile, open under the card (pressing the tile); a press elsewhere or Esc closes them.
  const [icons, setIcons] = useState(false);
  // "What students see", under the card while the pointer is on it. Pressing anything on the card clears it away
  // (they're working on it, they know); a press anywhere else brings it back for the next time the pointer comes.
  const [hushed, setHushed] = useState(false);
  useEffect(() => {
    if (!hushed) return;
    const away = (e: PointerEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) setHushed(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [hushed]);
  // (Both open, and the colour menu under the card rather than beside it: the pictures go under the menu.)
  const [belowMenu, setBelowMenu] = useState(0);
  useLayoutEffect(() => {
    const measure = () => { const el = icons && menu ? ref.current?.parentElement?.querySelector<HTMLElement>('[role=menu][aria-label="Card picture and colour"]') : null; setBelowMenu(el?.style.top ? el.offsetHeight + 12 : 0); };
    measure();
    // (The menu decides where it goes as it opens: measured again once it has.)
    const f = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(f);
  }, [icons, menu]);
  useEffect(() => {
    if (!icons) return;
    const away = (e: PointerEvent) => { if (!ref.current?.parentElement?.contains(e.target as Node)) setIcons(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setIcons(false); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc, true); };
  }, [icons]);
  // Pressing and dragging the picture moves it in the art window (a tall picture in the wide window shows its best part).
  const moving = useRef(false);
  const movePicture = (e: React.PointerEvent) => {
    const img = (e.target as HTMLElement).closest<HTMLImageElement>("img[data-art-img]");
    if (!onLook || mini || !img || e.button !== 0 || !img.naturalWidth) return;
    const box = img.getBoundingClientRect();
    const k = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const spareX = img.naturalWidth * k - box.width, spareY = img.naturalHeight * k - box.height;
    if (spareX < 1 && spareY < 1) return;
    e.preventDefault();
    moving.current = true;
    if (ref.current) ref.current.style.transform = "";
    const start = { x: e.clientX, y: e.clientY, pos: m.look?.pos ?? { x: 50, y: 50 } };
    let pos = start.pos;
    const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v * 10) / 10));
    const move = (ev: PointerEvent) => {
      // The picture follows the pointer: dragging down shows more of its top.
      pos = { x: spareX < 1 ? 50 : clamp(start.pos.x - ((ev.clientX - start.x) / spareX) * 100), y: spareY < 1 ? 50 : clamp(start.pos.y - ((ev.clientY - start.y) / spareY) * 100) };
      img.style.objectPosition = `${pos.x}% ${pos.y}%`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      moving.current = false;
      if (pos !== start.pos) onLook({ ...m.look, pos });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  return (
    <div
      className={`group/look relative z-10 mx-auto [perspective:900px] ${onLook && !mini ? "[&_img[data-art-img]]:cursor-grab [&_img[data-art-img]]:active:cursor-grabbing" : ""}`}
      style={{ width: w, height: h }}
      onPointerDown={(e) => { if (ref.current?.contains(e.target as Node)) setHushed(true); movePicture(e); }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        // (Only over the card itself: its colours, letters and pictures open beside it and are part of this box too.)
        if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) { if (ref.current && !moving.current) ref.current.style.transform = ""; return; }
        // (Not while its words are being typed: the card holds still.)
        if (still || mini || icons || typing || moving.current || ref.current?.contains(document.activeElement)) return;
        if (ref.current) ref.current.style.transform = `rotateX(${-y * 18}deg) rotateY(${x * 18}deg) translateY(-6px) scale(1.03)`;
      }}
      onPointerLeave={() => {
        if (ref.current) ref.current.style.transform = "";
      }}
    >
      <div ref={ref} data-face-flip className="relative z-[2] h-full w-full rounded-[14px] shadow-[0_18px_36px_-16px_rgba(20,20,18,0.35)] transition-transform duration-300 ease-[var(--ease-spring)]">
        <CardFace m={m} index={0} playable mark={!onMini} group={looks}
          edit={onLook && onTitle && !mini ? { onTitle, onLabel: (label) => onLook({ ...m.look, label: label || undefined }),
            pick: { open: icons, onToggle: () => { if (ref.current) ref.current.style.transform = ""; setTyping(null); setIcons((v) => !v); } },
            onType: (part) => { if (ref.current) ref.current.style.transform = ""; setIcons(false); setMenu(false); setTyping(part); },
            onSelect: (part, sel) => setPicked(sel && sel.to > sel.from ? { part, ...sel } : null) } : undefined} />
        {onMini && !mini && <MiniTrigger tint={tint} onMini={() => { setMenu(false); onMini(); }} />}
        {/* The ⋮ and the star are on the card, so they tilt with it. */}
        {onSave && !mini && <SaveStar saved={saved ?? (!!m.collected && library.some((c) => c.id === m.collected))} onSave={onSave} tint={tint} />}
        {onShare && !mini && <ShareCorner onShare={onShare} tint={tint} />}
        {onLook && !mini && !lookBelow && <LookTrigger tint={tint} open={menu} onToggle={() => setMenu((v) => !v)} />}
      </div>
      {/* (Both boxes, put away, clear like mist rather than vanish.) */}
      <Lingering value={onLook && !mini && !icons && !menu && typing}>{(typing) => onLook && (
        <CardTypeDrawer part={typing} type={m.look?.type?.[typing]} host={() => ref.current}
          text={typing === "title" ? m.title : m.look?.label ?? (looks ? `${looks.count} ${looks.count === 1 ? "card" : "cards"}` : faceMeta(m).name)}
          sel={picked?.part === typing ? picked : null}
          onType={(next) => {
            // (Kept as the server keeps it: set back to the card's own, nothing is left, so the card isn't changed.)
            const type = cleanTypes({ ...m.look?.type, [typing]: next });
            const { type: _was, ...rest } = m.look ?? {};
            void _was;
            onLook(type ? { ...rest, type } : Object.keys(rest).length ? rest : undefined);
          }} />
      )}</Lingering>
      {mini && <MiniCover tint={tint} onBig={() => { if (ref.current) ref.current.style.transform = ""; onMini?.(); }} />}
      {onLook && !mini && (
        // (Comes up softly with the pointer; pressed away, it sinks and blurs.)
        <span aria-hidden="true" className={`pointer-events-none absolute left-0 right-0 top-[calc(100%+16px)] text-center text-[10.5px] font-semibold uppercase leading-4 tracking-[0.08em] text-ink-3 ${hushed || menu || icons || typing
          ? "translate-y-1.5 opacity-0 blur-[4px] transition-[opacity,translate,filter] duration-700 ease-out"
          : "-translate-y-1 opacity-0 transition-[opacity,translate,filter] duration-[250ms] ease-out group-hover/look:translate-y-0 group-hover/look:opacity-100"}`}>What students see</span>
      )}
      <Lingering value={onLook && menu && !mini}>{() => onLook && <LookPanel m={m} onLook={onLook} onClose={() => setMenu(false)} />}</Lingering>
      {onLook && icons && !mini && (
        // The card's own picture first (picked until another is), then the others.
        <div data-mist role="listbox" aria-label="Pictures" style={{ width: w, height: h, ...(belowMenu ? { top: `calc(100% + 14px + ${belowMenu}px)` } : {}) }} className="icon-pick absolute left-1/2 top-[calc(100%+14px)] z-30 flex -translate-x-1/2 rounded-[14px] bg-white p-2.5 shadow-[0_12px_30px_-12px_rgba(20,20,18,0.35),inset_0_0_0_1px_#e6e5e0]">
          <span aria-hidden="true" className="absolute -top-[6px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 bg-white shadow-[-1px_-1px_0_#e6e5e0]" />
          <div className="relative grid flex-1 grid-cols-3 grid-rows-4 gap-2">
            {[[faceMeta(m).icon, faceMeta(m).name] as [string, string], ...CARD_ICONS.filter(([id]) => id !== TWIN[faceMeta(m).icon])].map(([id, name], i) => {
              const on = cardIconOf(m) === id;
              return (
                <button key={id} type="button" role="option" aria-selected={on} title={name} aria-label={name}
                  onClick={() => onLook({ ...m.look, icon: i === 0 ? undefined : id })}
                  className={`press grid place-items-center rounded-[11px] transition-[background-color,color,transform] duration-150 ${on ? "bg-white shadow-[inset_0_0_0_2px_currentColor]" : "bg-lane text-ink-2 hover:-translate-y-px hover:bg-[#f4ebe2]"}`}
                  style={on ? { color: tint } : undefined}>
                  <Icon name={id} size={24} />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** How the students who have a Page write it. */
const WRITERS = [["each", "On their own"], ["group", "In groups"], ["class", "Together"]] as const;

/**
 * The cards an answer deals: a line under the answer, each card a small copy of its real face with its title, an arrow
 * before it. A click on a card opens it. The arrow, pointed at, turns into scissors that cut the wire; a card cut since
 * students last got this one stays, grey, until Update, and its arrow turns into glue that puts the wire back.
 */
function Dealt({ ids, was = [], cardOf, onGo, onTree, onUnlink, onGlue }: { ids: string[]; was?: string[]; cardOf: (id: string) => Module | undefined; onGo?: (id: string) => void; onTree?: () => void; onUnlink?: (id: string) => void; onGlue?: (id: string) => void }) {
  const cut = new Set(was.filter((id) => !ids.includes(id) && cardOf(id)));
  // In the order students had them, the new ones after.
  const shown = [...was.filter((id) => ids.includes(id) || cut.has(id)), ...ids.filter((id) => !was.includes(id))];
  if (!shown.length) return null;
  const { w: W, h: H } = CARD_SIZE.deck, w = 20, k = w / W;
  return (
    <div className="mb-1 ml-6 mt-1 flex flex-wrap items-center gap-x-1 gap-y-1" data-dealt>
      {shown.map((id) => {
        const c = cardOf(id), gone = cut.has(id);
        const title = c?.title || "Untitled card";
        const act = gone ? onGlue : onUnlink;
        return (
          <span key={id} data-dealt-card data-cut={gone ? "" : undefined} className="inline-flex items-center">
            {act ? (
              <button type="button" onClick={() => act(id)} data-wire={gone ? "glue" : "cut"}
                aria-label={gone ? `Put back “${title}”` : `Unlink “${title}”`}
                title={gone ? "Glue it back: students who pick this get this card again" : "Cut: students who pick this no longer get this card"}
                className={`press group/wire grid h-7 w-7 flex-none place-items-center rounded-full text-ink-3 ${gone ? "hover:bg-lane hover:text-ink" : "hover:bg-[#fbeeed] hover:text-bad"}`}>
                <span aria-hidden="true" className="text-[14px] leading-none group-hover/wire:hidden">↳</span>
                <span className="hidden group-hover/wire:block"><Icon name={gone ? "glue" : "scissors"} size={gone ? 14 : 13} /></span>
              </button>
            ) : <span aria-hidden="true" className="grid h-7 w-7 place-items-center text-[14px] leading-none text-ink-3">↳</span>}
            <button type="button" onClick={(e) => { e.preventDefault(); if (onGo) onGo(id); else onTree?.(); }}
              title={gone ? `Cut: “${title}” goes on Hold when you update this card, unless you glue it back.` : `Students who pick this get “${title}”. Click to open it.`}
              className={`press group flex h-9 max-w-[260px] items-center gap-2 rounded-[10px] pl-1 pr-3 text-left transition-[opacity,filter] duration-200 hover:bg-lane ${gone ? "opacity-40 grayscale" : ""}`}>
              <span className="relative block flex-none overflow-hidden rounded-[3px] shadow-[0_1px_3px_-1px_rgba(20,20,18,0.4),0_0_0_1px_rgba(20,20,18,0.06)]" style={{ width: w, height: Math.round(H * k) }}>
                {c && <span className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${k})` }}><CardFace m={c} /></span>}
              </span>
              <span className={`truncate text-[12.5px] text-ink-2 group-hover:text-ink ${gone ? "line-through decoration-ink-3/60" : ""}`}>{title}</span>
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A compact segmented control. */
function Seg({ value, options, onPick }: { value: string; options: [string, string][]; onPick: (v: string) => void }) {
  return (
    <div className="inline-flex w-fit rounded-lg bg-lane p-0.5">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onPick(v)} aria-pressed={value === v}
          className={`press h-7 rounded-md px-2.5 text-[12.5px] ${value === v ? "bg-white text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{label}</button>
      ))}
    </div>
  );
}

export function CardEditor({
  inZone = false, lesson, module: m, live, students, open, onChange, onClose, onDeal, onAround, unkeyed, onKeep, heldNow, holding, fresh, onDelete, onDeleteCard, onDuplicate, dupOff = false, onShelf, onMoveTo, onSaveToLibrary, onPrev, onNext, started = 0, progress, choices, me, onTree, onOpen, allCards, undoBar, onGo, initialView, onView, onBackCard, onForwardCard, backTitle, forwardTitle, course, onCourseChanged, library = false, onShare, onUnsave, dirty = false, onUpdate,
}: {
  /** A saved card, opened in the Library: no Hold or Deal (its changes are kept when it closes), and Share on the card. */
  library?: boolean;
  onShare?: () => unknown;
  /** (The Library) Its star, filled: pressed, it asks before taking the card out of Saved cards. */
  onUnsave?: () => unknown;
  /** (The Library) Changed and not kept yet: Update keeps it. */
  dirty?: boolean;
  onUpdate?: () => unknown;
  /** Delete another card (one in this group's hand): asks first, and offers Undo. */
  onDeleteCard?: (id: string) => void;
  /** The course, for the groups a card can use (Each group); and refreshing it after groups change. */
  course?: Course;
  onCourseChanged?: () => unknown;
  /** Shown at the top of the panel: where this card sits in the course's card tree. */
  neighbors?: React.ReactNode;
  /** The course's undo, redo and history, shown in the editor's top bar (they cover the card's changes too). */
  undoBar?: React.ReactNode;
  /** Open another card (in any lesson): the card an answer deals. */
  onGo?: (id: string) => void;
  /** Came here from an answer on another card: a way back to it. (Replaced by Back and Forward in the header.) */
  back?: { title: string; note: string; go: () => void };
  /** How this card was last left (its tab, what was open on Access), to come back to it as it was (Back). */
  initialView?: EditorView;
  onView?: (v: EditorView) => void;
  /** Back and forward between the cards opened from the editor (undefined: nowhere to go), with their titles. */
  onBackCard?: () => void;
  onForwardCard?: () => void;
  backTitle?: string;
  forwardTitle?: string;
  /** Every card in the course (a card tree can deal cards in later lessons). */
  allCards?: Module[];
  /** Open the lesson's card tree (to wire answers to follow-up cards). */
  onTree?: () => void;
  /** Switch the editor to another card in this lesson (one just added). */
  /** Open another card in this editor (a card of the same bundle, say), on a tab of its own if `view` says so. */
  onOpen?: (id: string, view?: EditorView) => void;
  onDuplicate: () => void;
  /** Its copies are in the map's holding area: Duplicate is greyed (pressed, it says why). */
  dupOff?: boolean;
  /** Onto the Shelf, or off it (back to its lesson). Unset: not offered (a card in a bundle, or on Hold). */
  onShelf?: () => void;
  /** Move to (the ⋯ menu): to the end of another lesson, without dragging it on the map. */
  onMoveTo?: (lessonId: string) => void;
  /** Keep a copy among the teacher's saved cards, to reuse in any course. */
  onSaveToLibrary?: () => unknown;
  onPrev?: () => void;
  onNext?: () => void;
  position?: { index: number; total: number; lesson: string };
  skills?: Skill[];
  /** How many students have already worked on this card (changing what comes back doesn't move their work). */
  started?: number;
  /** Everyone's progress, for the Feedback tab (work handed in on this card, to answer). */
  progress?: ProgressMap;
  /** The paths students chose (who has a card on a path). */
  choices?: Record<string, Record<string, string>>;
  /** Who's looking (their email) and the course's owner: for who gives feedback on this card. */
  me?: CourseState["me"];
  lesson: Lesson;
  module: Module;
  students: Student[];
  open: boolean;
  onChange: (lesson: Lesson) => void;
  /** Leaving (the ✕, a press outside, Esc): a card students don't have is held; changes to one they have are updated or discarded. */
  onClose: () => void;
  /** What's held reaches students. */
  onDeal: () => void;
  /** A card in The Zone (not in any lesson yet): its only button is Hold (keep the changes there and close); no Work. */
  inZone?: boolean;
  /** Deal was pressed but a right answer isn't marked: when, so Answers shows. */
  unkeyed?: number;
  /** Cards a Google file brought (Make it a card), put next to this one in a bundle; or taken away again. */
  onAround?: (add: Module[], remove: string[], name?: string, card?: Module) => void;
  /** Something of this card is held: students don't have it as it is here. */
  heldNow: boolean;
  /** The card as students have it now (undefined for a new card): what this window changed is shown against it. */
  live?: Module;
  /** Students don't have this card yet: it's held, then dealt. One they have is only ever updated. */
  fresh: boolean;
  /** Hold was chosen for it. */
  holding: boolean;
  /** Hold it: back to the map. */
  onKeep: () => unknown;
  onDelete: () => void;
}) {

  // Which part of the card is showing (kept from card to card), and the ··· menu.
  const [tabPicked, setTab] = useState<"details" | "answers" | "feedback" | "access">(() => initialView?.tab ?? (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("cardTab") === "work" ? "feedback" : "details"));
  // (A link that opened the card on Work: the address loses it, so the next card opens as usual.)
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.has("cardTab")) { u.searchParams.delete("cardTab"); window.history.replaceState(window.history.state, "", u); }
  }, []);
  const [more, setMore] = useState(false);
  // (The ⋯ menu showing the lessons to move the card to, in its place: Move to.)
  const [moving, setMoving] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreOpen = useRef(false);
  useEffect(() => { moreOpen.current = more; });
  useEffect(() => {
    if (!more) return;
    const away = (e: PointerEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMore(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [more]);
  useEffect(() => {
    // Escape closes the ··· menu first, then the editor.
    const onKey = (e: KeyboardEvent) => { if (e.key !== "Escape") return; if (moreOpen.current) setMore(false); else if (!held()) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useShortcuts([
    { keys: "mod+d", label: "Duplicate card", run: onDuplicate, enabled: open },
    { keys: "[", label: "Previous card", run: () => onPrev?.(), enabled: open && !!onPrev },
    { keys: "]", label: "Next card", run: () => onNext?.(), enabled: open && !!onNext },
  ]);
  const lessonRef = useRef(lesson);
  useEffect(() => { lessonRef.current = lesson; });
  /** Put a version of this card in place, in the latest copy of its lesson. */
  const put = (next: Module) => onChange({ ...lessonRef.current, modules: lessonRef.current.modules.map((x) => (x.id === next.id ? next : x)) });
  // Its other versions (dealing it deals the one shown, and the rest go: Deck).
  const versionsShown = !library && !!m.versions?.others.length;

  // Changes go through the course's own undo and history (in the bar above the map), like every other edit.
  const set = (patch: Partial<Module>) => put(patch.attachments ? videoTitled({ ...m, ...patch }) : { ...m, ...patch });
  const attachments = m.attachments ?? [];
  /** The card (and the file's row) turned over: the change is made while it's edge-on. With the flip's sound. */
  async function turnOver(apply: () => void) {
    flipSound();
    const els = [...document.querySelectorAll<HTMLElement>("[data-face-flip]")];
    if (!els.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
    await Promise.all(els.map((el) => el.animate([{ transform: "perspective(900px) rotateY(0deg)" }, { transform: "perspective(900px) rotateY(90deg)" }], { duration: 230, easing: "cubic-bezier(.5,0,.8,.4)", fill: "forwards" }).finished.catch(() => {})));
    apply();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    els.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    await Promise.all([...document.querySelectorAll<HTMLElement>("[data-face-flip]")].map((el) => el.animate([{ transform: "perspective(900px) rotateY(-90deg)" }, { transform: "perspective(900px) rotateY(0deg)" }], { duration: 440, easing: "cubic-bezier(.3,1.35,.5,1)" }).finished.catch(() => {})));
  }
  // Make it a card: the Google file turned into this card's own parts (and cards beside it), with the card turning over.
  const [making, setMaking] = useState<string | null>(null);
  async function makeCard(x: Attachment, on: boolean) {
    const commit = (card: Module, add: Module[], remove: string[], name?: string) => (add.length || remove.length ? onAround?.(add, remove, name, card) : put(card));
    if (!on) {
      const e = m.madeFrom?.find((y) => y.att === x.id);
      if (started > 0 && (e?.questions?.length || e?.cards?.length) && !(await ask({ title: "Turn it back into the Google file?", body: `${started === 1 ? "1 student has" : `${started} students have`} worked on this card. What they handed in stays saved, but ${e?.questions?.length ? "its questions" : "the cards it made"} go.`, confirm: "Turn it back" }))) return;
      await turnOver(() => { const u = undoConverted(m, x.id); commit(u.card, [], u.remove); if (u.kept) toast("What you changed in its text stays", { icon: "info", tone: "plain" }); });
      return;
    }
    setMaking(x.id);
    const send = (extra: object = {}) => fetch("/api/google-convert", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: x.url, name: x.name, each: x.each, ...extra }) }).then((y) => y.json()).catch(() => null);
    // Read as anyone with the link would; a private file, with the teacher's OK for it (Google's picker, on that file).
    let r = x.access === "signin" ? null : await send();
    if (!r?.ok && (x.access === "signin" || /Only people with access/.test(r?.error ?? "")) && (await pickerSetup())) {
      try {
        const g = googleEmbed(x.url);
        const got = await pickFile(/\/forms\/d\/e\//.test(x.url) ? undefined : googleFileId(x.url), g?.kind ?? "doc");
        if (!got) { setMaking(null); toast("Not opened. If Google’s window had no file in it, the file is in another Google account: sign in to Google with that one.", { icon: "info", tone: "plain" }); return; }
        const want = /\/forms\/d\/e\//.test(x.url) ? null : googleFileId(x.url);
        if (want && got.id !== want) { setMaking(null); toast("That’s a different file from the one on the card. Pick the one on the card.", { icon: "x", tone: "plain" }); return; }
        r = await send({ token: got.token, picked: got.id });
      } catch (e) {
        setMaking(null);
        if ((e as Error).message !== "denied") toast((e as Error).message || "Google didn’t let it open", { icon: "x", tone: "plain" });
        return;
      }
    }
    setMaking(null);
    if (!r?.ok) return void toast(r?.error ?? "Couldn’t make it a card. Try again.", { icon: "x", tone: "plain" });
    await turnOver(() => { const a = applyConverted(m, x, r as Reply); commit(a.card, a.add, [], a.name); });
    // Where it went: questions, or the page students start from, are on Answers.
    const here = m.madeFrom?.some((y) => y.att === x.id) ? null : (r as Reply);
    if ((here?.questions?.length || here?.start) && kindOf(m) !== "group") setTimeout(() => setTab("answers"), 450);
  }
  // In a card group: its saved cards, for "Add a card" at the end of the group's cards (GroupRail).
  const saved = useLibrary(m.type === "group" || parentOf(lesson.modules).has(m.id));
  // An attachment opened to check it: a video or picture grown big, or a recording playing under its row.
  const [viewing, setViewing] = useState<{ a: Attachment; from: DOMRect; open: boolean } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  // A picture being edited (crop, text, drawing on it); saving uploads the result in its place.
  const [editing, setEditing] = useState<Attachment | null>(null);
  async function saveEdited(x: Attachment, f: File) {
    setEditing(null);
    const r = await uploadFile(f);
    if (!r.ok) return toast(r.error, { icon: "x", tone: "bad" });
    set({ attachments: (lessonRef.current.modules.find((c) => c.id === m.id)?.attachments ?? attachments).map((y) => (y.id === x.id ? { ...y, url: r.url, size: r.size } : y)) });
    toast(`Saved ${x.name || "the picture"}`, { icon: "image" });
  }
  const playNow = useCallback((el: HTMLMediaElement | null) => { el?.play().catch(() => {}); }, []);
  const openAttachment = (x: Attachment, el: HTMLElement) => {
    if (x.kind === "audio") return setPlaying((p) => (p === x.id ? null : x.id));
    if (x.kind === "image" || x.kind === "video" || (x.kind === "link" && videoEmbed(x.url))) return setViewing({ a: x, from: el.getBoundingClientRect(), open: true });
    // A Google file: as students get it in the card.
    if (x.kind === "link" && googleEmbed(x.url)) return setGooglePeek(x);
    window.open(x.url, "_blank", "noopener");
  };
  const [googlePeek, setGooglePeek] = useState<Attachment | null>(null);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useDropGuard();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Deal, pressed elsewhere, shows what it's waiting for
  useEffect(() => { if (unkeyed) setTab("answers"); }, [unkeyed]);
  // Added to the card as it is by then: an upload takes a moment, and its words may have changed meanwhile.
  const addAttachment = (a: Omit<Attachment, "id">) => {
    const cur = lessonRef.current.modules.find((x) => x.id === m.id);
    if (!cur || !here.current) { toast(`The card was closed before ${a.name ?? "the file"} was ready`, { icon: "x", tone: "bad" }); return; }
    put(videoTitled({ ...cur, attachments: [...(cur.attachments ?? []), { ...a, id: uid("a-") }] }));
    toast(`Added ${a.name ?? a.kind}`, { icon: "upload" });
  };
  // Files dropped anywhere on the window go on the card (from Details, or from Answers).
  const [zone, setZone] = useState<HTMLElement | null>(null);
  // Closing: the window shrinks back into its card on the map, landing where the card will be as the map glides there
  // (CourseMap says where, "qh-card-home"), in the same time and curve, and fades only as it gets there. Without that
  // word (no card on the map to go to), it closes as it always did.
  const winEl = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = winEl.current;
    if (!el) return;
    if (open) { el.getAnimations().forEach((x) => { if (x.id === "card-home") x.cancel(); }); el.style.transition = ""; el.style.transformOrigin = ""; return; }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const r0 = el.getBoundingClientRect();
    if (!r0.width) return;
    const go = (e: Event) => {
      const h = (e as CustomEvent<{ x: number; y: number; w: number; h: number }>).detail;
      // (Its own transition would fight this: from here the animation alone draws it, from its top-left corner.)
      el.style.transition = "none";
      el.style.transformOrigin = "0 0";
      // As wide as the card, its top on the card's top.
      const k = h.w / r0.width, dx = h.x - r0.left, dy = h.y - r0.top;
      const a = el.animate([
        { transform: "none", opacity: 1, borderRadius: "16px" },
        { opacity: 1, offset: 0.45 },
        { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0, borderRadius: `${18 / k}px` },
      ], { duration: EDITOR_MS, easing: EDITOR_EASE, fill: "forwards" });
      a.id = "card-home";
    };
    window.addEventListener("qh-card-home", go, { once: true });
    const t = setTimeout(() => window.removeEventListener("qh-card-home", go), 250);
    return () => { clearTimeout(t); window.removeEventListener("qh-card-home", go); };
  }, [open, zone]);
  const a = m.audience;
  const chosen = studentsOf(a);
  const chosenGroups = groupsOf(a).filter((ref) => !course || groupByRef(course, ref));
  /** Some students: pick or unpick a student (by id) or a group (by "groupingId~groupId"). */
  const pickSome = (ids: string[], groups: string[]) => set({ audience: { kind: "student", studentId: ids[0] ?? "", studentIds: ids, groups: groups.length ? groups : undefined } });
  // The groups a card can go to: every grouping's groups that have someone in them.
  const pickableGroups = course ? groupingsOf(course).flatMap((gs) => gs.groups.filter((g) => g.studentIds.length).map((g) => ({ ref: `${gs.id}~${g.id}`, name: g.name, of: gs.name, n: g.studentIds.length }))) : [];
  const someLabel = (() => {
    const names = [...chosenGroups.map((ref) => groupByRef(course!, ref)!.group.name), ...chosen.map((id) => students.find((s) => s.id === id)?.name ?? "a student")];
    if (names.length <= 2) return names.join(" and ");
    return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  })();
  const reachIds = course ? audienceStudents(course, a).filter((id) => students.some((s) => s.id === id)) : chosen;
  const reach = reachIds.length;
  // Who a card for some groups reaches today, listed when asked (folded by default).
  const [showReach, setShowReach] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const kind = kindOf(m);
  const ai = useAiSetup();
  // The card's AI assistant (its own pick, or the teacher's first).
  const helper = assistantOn(useAssistants(), m);
  // A card with a meeting link on it: its due date is the meeting, with a time.
  const meeting = (m.attachments ?? []).map((x) => (x.kind === "link" ? meetingOf(x.url) : undefined)).find(Boolean);
  const older = olderSettings(m);
  // The answers (or score ranges) that deal this card, or the card group it's in: who gets it is set on the map.
  const everyCard = allCards ?? lesson.modules;
  const inGroup = everyCard.find((g) => g.type === "group" && g.members?.includes(m.id))?.id;
  const dealtBy = wiresOf(everyCard).filter((w) => w.to === m.id || (!!inGroup && w.to === inGroup)).map((w) => {
    const from = everyCard.find((c) => c.id === w.from);
    const title = `“${from?.title || "Untitled card"}”`;
    if (w.q === SCORE) return { from: w.from, label: `a score of ${w.score ? `${w.score.min}–${Math.min(100, w.score.max - 1)}%` : "a range"} on ${title}` };
    return { from: w.from, label: `answer ${String.fromCharCode(65 + w.option)} on ${title}` };
  });

  // The card's road through the card tree (Access): the answers or scores that deal it (where it comes from), and what
  // each of its own answers or score ranges deals (what's next), with the ones that deal nothing said too.
  const roadWires = wiresOf(everyCard);
  // A whole lesson or week an answer deals: shown by its name, like a card.
  const units = unitsIn(course?.weeks ?? []);
  const unitCards = [...units.values()].map((u): Module => ({ id: u.id, type: "read", kind: "content", title: u.title, body: "", audience: { kind: "all" }, tools: [] }));
  const cardOf = (id: string) => everyCard.find((c) => c.id === id) ?? unitCards.find((c) => c.id === id);
  // The lesson or week this card is in, when only some students get it.
  const gate = [...units.values()].find((u) => u.lessons.includes(lesson.id) && (u.off || [...roadWires, ...flowsOf(course?.weeks ?? [])].some((w) => w.to === u.id)));
  const comesFrom = roadWires.filter((w) => w.to === m.id || (!!inGroup && w.to === inGroup)).map((w) => {
    const src = cardOf(w.from);
    const q = src?.questions?.find((x) => x.id === w.q);
    const score = w.q === SCORE && w.score ? bandLabel(w.score) : undefined;
    return { from: w.from, title: src?.title || "Untitled card", cond: score ?? String.fromCharCode(65 + w.option), said: score ? undefined : q?.options[w.option]?.trim() || undefined,
      why: score ? `score ${score}` : `answer ${String.fromCharCode(65 + w.option)}${q?.options[w.option]?.trim() ? ` · ${q.options[w.option].trim()}` : ""}` };
  });
  const nextRows: { cond: string; to: string[]; said?: string }[] = (() => {
    const out = roadWires.filter((w) => w.from === m.id);
    if (scored(m) && m.bands?.length) {
      const bands = bandsOf(m);
      const rows = bands.map((b, i) => ({ cond: bandLabel(b), to: out.filter((w) => w.q === SCORE && w.option === i).map((w) => w.to) }));
      return bands[0].min > 0 ? [{ cond: bandLabel({ min: 0, max: bands[0].min }), to: [] }, ...rows] : rows;
    }
    const q = (m.questions ?? []).find((x) => canBranch(x) && (x.next ?? []).some((slot) => targetsOf(x, x.next!.indexOf(slot)).length));
    if (!q) return [];
    return q.options.map((o, i) => ({ cond: String.fromCharCode(65 + i), said: o.trim() || undefined, to: out.filter((w) => w.q === q.id && w.option === i).map((w) => w.to) }));
  })();
  const hasNext = nextRows.some((r) => r.to.length);
  // What's next as small cards: one per card an answer (or score range) deals, an empty one for those that deal nothing.
  const nextTiles = nextRows.flatMap((r, ri) => (r.to.length ? r.to.map((id) => ({ ri, r, id })) : [{ ri, r, id: "" }]));
  const tone = (ri: number) => ["#4b56a8", "#1f8a7a", "#c27a1e", "#b4466a", "#7552b8", "#2f7fb5"][ri % 6];
  // The small card opened in What's next ("row:card"); its details open below the row, like every step's settings.
  const [nextSel, setNextSel] = useState<string | null>(initialView?.nextSel ?? null);
  // Which "Comes from" card is open (several answers can deal this one).
  const [fromPeek, setFromPeek] = useState(initialView?.fromPeek ?? 0);

  // Access: which step's settings are open (one at a time). Who opens by itself when it needs picking; when the
  // settings close, they stay drawn until they've slid shut.
  const whoWarn = a.kind === "student" && !chosen.length && !chosenGroups.length;
  const [flowPicked, setFlowPicked] = useState<null | "who" | "when" | "peers" | "teachers" | "from" | "next" | "ai">(initialView?.flow ?? null);
  // Tell the course how this card is left, so Back can bring it back the same way.
  useEffect(() => { onView?.({ tab: tabPicked, flow: flowPicked, nextSel, fromPeek }); }, [onView, tabPicked, flowPicked, nextSel, fromPeek]);
  const flowOpen = whoWarn || a.kind === "branch" ? "who" : flowPicked;
  const [flowShownState, setFlowShown] = useState<null | "who" | "when" | "peers" | "teachers" | "from" | "next" | "ai">(initialView?.flow ?? null);
  const flowShown = flowOpen ?? flowShownState;
  const [flowSettled, setFlowSettled] = useState(!!initialView?.flow);
  // Another card: its Access starts closed.
  const [flowFor, setFlowFor] = useState(m.id);
  if (flowFor !== m.id) { setFlowFor(m.id); setFlowPicked(null); setFlowShown(null); setNextSel(null); }
  const toggleFlow = (k: "who" | "when" | "peers" | "teachers" | "from" | "next" | "ai") => {
    setFlowSettled(false);
    if (flowPicked === k) { setFlowShown(k); setFlowPicked(null); return; }
    setFlowPicked(k); setFlowShown(k);
    setTimeout(() => setFlowSettled(true), 320);
  };
  const whoSummary = a.kind === "branch" ? `The “${a.variant}” path`
    : a.kind === "student" ? (whoWarn ? "No one yet" : someLabel)
    : dealtBy.length ? (comesFrom.length === 1 ? (comesFrom[0].why.startsWith("score") ? `Who scored ${comesFrom[0].why.slice(6)}` : `Who answered ${comesFrom[0].why.slice(7, 8)}`) : `Dealt by ${comesFrom.length} answers`)
    : gate ? `Who gets ${gate.title.split(" · ")[0]}` : "Everyone";
  // Cards where students hand in something of their own (words, a recording, a worksheet, posts): AI feedback can read it.
  const workCard = kind === "answer" || kind === "discussion" || openAnswers(m);
  const page = kind === "answer";
  const writes = m.writers === "group" || m.writers === "class" ? m.writers : "each";
  // Classmates give feedback on each other's pages (a page the whole class writes is everyone's already).
  const peerOn = page && writes !== "class";
  // The Feedback tab is where work handed in on this card is answered: cards where each student hands in their own.
  // Anonymous votes, set in Answers beside Can skip. On a dealt card at once (who can see a vote mustn't wait for
  // Update), as the Work tab did; on a card not dealt yet, with the rest of it.
  // (An anonymous card's votes never reach this page, only that a student finished it: the server says no in any case.)
  const votedOn = !!progress && students.some((s) => progress[s.id]?.[m.id]?.status === "done" || asked(m).some((q) => isVote(m, q) && progress[s.id]?.[m.id]?.answers?.[q.id] !== undefined));
  const anonKept = !!live?.anonymous && votedOn;
  const setAnon = async (v: boolean) => {
    if (v === !!m.anonymous) return;
    if (v) {
      const dealsCards = asked(m).some((q) => isVote(m, q) && (q.next ?? []).some((x) => (Array.isArray(x) ? x.length : !!x)));
      if (!(await ask({ title: "Make the votes anonymous?", body: `No one sees who voted what, you included: only how many picked each choice.${votedOn ? " Votes already in are hidden too." : ""}${dealsCards ? " The cards its choices open still go out; you’ll see how many students got each, not who." : ""} Once someone votes, it can’t be turned back.`, confirm: "Make it anonymous" }))) return;
    }
    if (live && course) {
      const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "pollSettings", moduleId: m.id, anonymous: v || null });
      if (r.ok === false) return void toast(r.error ?? "Couldn’t save that", { icon: "x", tone: "plain" });
      // (The server puts it on any copy waiting on Hold too: nothing held for Update.)
      return void onCourseChanged?.();
    }
    set({ anonymous: v || undefined });
  };
  const feedbackTab = (peerOn || openAnswers(m)) && !!course && !!progress;
  // Once students have begun (not demo students, and not by only opening it), who writes it stays.
  const begunHere = page && !!me?.begun?.includes(m.id);
  // Groups to start from when the course has no Discussion groups: the ones made last.
  const someGroups = course && !course.groups?.length ? groupingsOf(course).at(-1)?.id : undefined;
  // In groups: who's in none of them (they write on their own), and groups only part of which has the card.
  const groupsOn = page && (writes === "group" || m.peersIn === "group") && course ? groupingOf(course, m)?.groups ?? [] : [];
  const haveIt = a.kind === "student" ? reachIds : students.map((s) => s.id);
  // A Page only some get (dealt by an answer, or for some students): its feedback can come from the whole class.
  const fewGetIt = page && writes !== "class" && (dealtBy.length > 0 || a.kind === "student");
  // Which classmates give feedback: no one, everyone who has the card, the whole class (on a card only some get), those
  // in their group, or some students (who have the card).
  const peersWho = !m.peers ? "none" : m.peersIn === "group" && writes === "each" ? "group" : m.peersIn === "some" ? "some" : m.peersAll && fewGetIt && m.peers === "comment" ? "class" : "all";
  const peersBy = (m.peersBy ?? []).filter((id) => haveIt.includes(id) && students.some((s) => s.id === id));
  const pickPeers = (who: "none" | "all" | "class" | "group" | "some") => {
    if (who === peersWho) return;
    set({
      peers: who === "none" ? undefined : who === "class" ? "comment" : m.peers ?? "comment",
      peersAll: who === "class" || undefined,
      peersIn: who === "group" || who === "some" ? who : undefined,
      peersBy: who === "some" ? m.peersBy ?? [] : undefined,
      ...(who === "none" ? { peersNow: undefined, peerReplies: undefined } : m.peers ? {} : { peersNow: true }),
      ...(who === "group" ? { grouping: m.grouping ?? someGroups } : {}),
    });
  };
  const groupless = groupsOn.length ? students.filter((s) => haveIt.includes(s.id) && !groupsOn.some((g) => g.studentIds.includes(s.id))) : [];
  const partly = groupsOn.filter((g) => { const n = g.studentIds.filter((id) => haveIt.includes(id)).length; return n > 0 && n < g.studentIds.filter((id) => students.some((s) => s.id === id)).length; });
  // The Grade tab: how the card is graded (any card students hand in or answer), and the work handed in to answer.
  // A card group is graded too: its score over its questions (a quiz of several cards).
  // (A text card an anonymous poll deals has a Work tab too: how many got it is all it shows.)
  const gradeTab = kind !== "content" || (!!course && anonFollowUps(course).has(m.id));
  // A discussion's posts so far (newest first): Details shows who has posted, Answers has the thread.
  const posts = faceOf(m) === "discussion" ? students.map((st) => ({ st, p: progress?.[st.id]?.[m.id] })).filter((x) => x.p?.status === "done").sort((a, b) => (b.p!.handedAt ?? 0) - (a.p!.handedAt ?? 0)) : [];
  const [pickKind, setPickKind] = useState(false);
  // A card in a bundle (opened where cards can be opened): its Access is the bundle's (see GroupRail and `road`).
  const inBundle = !!onOpen && !library && parentOf(lesson.modules).has(m.id);
  // How students answer has its own tab, Answers (a bundle's is its Cards); a text card has none.
  const tab = (tabPicked === "feedback" && !feedbackTab && !gradeTab) || (tabPicked === "answers" && (kind === "content" || (kind === "group" && inBundle))) || (tabPicked === "access" && inBundle) ? "details" : tabPicked;
  // The course's teachers who can give feedback: its owner, and teachers it's shared with who can edit.
  const teachers = [
    ...(me?.owner ? [{ email: me.owner.email.toLowerCase(), name: me.owner.name }] : []),
    ...(course?.people ?? []).filter((x) => x.role === "editor").map((x) => ({ email: x.email.toLowerCase(), name: x.email.split("@")[0] })),
  ];
  const mine = (e: string) => (me?.email && e === me.email.toLowerCase() ? "You" : teachers.find((t) => t.email === e)?.name ?? e);
  const reviewers = (m.reviewers ?? []).filter((e) => teachers.some((t) => t.email === e));
  // No teacher at all (only the AI or classmates, or no one); open answers always need a teacher to mark them.
  const noTeacher = m.teacherFeedback === false && !openAnswers(m);
  const teachersLabel = noTeacher ? "no one" : teachers.length <= 1 ? "you" : !reviewers.length ? "all" : reviewers.length === 1 ? mine(reviewers[0]) : `${reviewers.length} of ${teachers.length}`;
  const [mini, setMini] = useKept("editor-card-small"), [wide, setWide] = useKept("editor-wide");
  // Answers: the starting page as a student first sees it, instead of writing it.
  const [seeStartOf, setSeeStartOf] = useState<string | null>(null);
  const seeStart = seeStartOf === m.id;
  // In Saved cards (the star, and Save in the ⋯).
  const savedNow = useLibrary(open), starred = !!m.collected && savedNow.some((c) => c.id === m.collected);
  // The red dot is for the teachers who give feedback on this card.
  // Work waiting for this teacher: work to give feedback on, and (on Choices) answers to check.
  const waiting = course && progress && reviewsCard(m, me?.email) ? (feedbackTab ? waitingCount(course, m, progress) : 0) + (kind === "choice" ? choicesWaiting(course, m, progress) : 0) : 0;

  /** Turn the card into another kind or answer form. Its words and media stay; what only the old one used goes. */
  async function toKind(k: CardKind) {
    if (k === kind) return;
    const losing = (m.questions ?? []).filter((q) => q.text.trim() || q.options.some((o) => o.trim()));
    const deals = losing.reduce((n, q) => n + q.options.reduce((k, _, i) => k + targetsOf(q, i).length, 0), 0);
    const parts: string[] = [];
    if (k !== "choice" && losing.length) parts.push(`${losing.length > 1 ? `Its ${losing.length} questions and their choices go` : "Its question and choices go"}${deals ? `, and the ${deals === 1 ? "card an answer deals goes" : `${deals} cards its answers deal go`} to everyone` : ""}.`);
    // Made a Content card: what was written on Answers goes (nothing written there, nothing to ask; its Access settings
    // for answering, like who writes it or gives feedback, just go).
    if (familyOf(k) === "content") {
      if (kind === "answer" && m.start?.trim()) parts.push("The page students start from moves into its text.");
      if (m.signup && losing.length) parts.push("Its sign-up groups go.");
    }
    if (started > 0) parts.push(`${started === 1 ? "1 student has" : `${started} students have`} already worked on this card. What they handed in stays where it is and won’t move.`);
    if (parts.length && !(await ask({ title: familyOf(k) === familyOf(kind) ? `Answer with ${kindMeta(k).name.toLowerCase()} instead?` : `Make it a ${FAMILIES.find((f) => f.id === familyOf(k))!.name} card?`, body: parts.join(" "), confirm: "Change it" }))) return;
    // A title still the one it was made with ("New Content card") follows the card to its new kind.
    const made = FAMILIES.find((f) => m.title === `New ${f.name} card`);
    set({ ...asKind(m, k), ...(made ? { title: `New ${FAMILIES.find((f) => f.id === familyOf(k))!.name} card` } : {}) });
  }
  const family = familyOf(kind);
  const other = FAMILIES.find((f) => f.id !== family)!;

  // In a card group (or a group itself): the group's cards down the left, each opening in this editor, as students
  // will turn through them. Only where cards can be opened (not a saved card in the Library, nor read-only).
  const railGroup = (() => {
    if (!onOpen || library) return undefined;
    const g = lesson.modules.find((x) => x.id === topOf(m.id, parentOf(lesson.modules)));
    return g?.type === "group" ? g : undefined;
  })();
  // A card in a bundle: who gets it, when, and what its score opens are the bundle's (its Bundle access). What's the
  // card's own shows on its own tabs: who writes it (Details), who gives feedback (Grade), what each answer deals
  // (Answers).
  const road = {
    from: !inBundle, when: !inBundle,
    who: !inBundle || (page && tab === "details"),
    feedback: workCard && (!inBundle || tab === "feedback"),
    next: hasNext && (!inBundle || tab === "answers"),
  };
  const roadHere = inBundle ? (tab === "details" && page) || (tab === "feedback" && workCard) || (tab === "answers" && hasNext) : tab === "access";
  // The tabs: a card's own parts; in a bundle, the bundle's (its Cards holds the card being edited, whose own parts are
  // in a row of their own under them).
  type Tab = "details" | "answers" | "feedback" | "access";
  // Details (what it says) · Answers (how students answer) · Work (how it's graded, and what the class handed in) · Access.
  // A bundle keeps its Cards.
  const ownTabs: [Tab, string][] = [["details", "Details"], ...(kind === "content" || (kind === "group" && inBundle) ? [] : [["answers", kind === "group" ? "Cards" : "Answers"] as [Tab, string]]), ...((feedbackTab || gradeTab) && !inZone ? [["feedback", "Work"] as [Tab, string]] : []), ...(inBundle ? [] : [["access", kind === "group" ? "Bundle access" : "Access"] as [Tab, string]])];
  const bundleTabs: [Tab, string][] = [["details", "Details"], ["answers", "Cards"], ["feedback", "Work"], ["access", "Bundle access"]];
  const topTab: Tab = inBundle ? "answers" : tab;
  const firstPage = railGroup && bundlePages(railGroup, lesson.modules)[0]?.m.id;
  const pickBundleTab = (id: Tab) => {
    if (!railGroup) return;
    if (inBundle) { if (id !== "answers") onOpen?.(railGroup.id, { tab: id, flow: null, nextSel: null, fromPeek: 0 }); return; }
    // The bundle's Cards: straight to the card edited last in it (or its first), with the cards down the left.
    const last = lastCardIn.get(railGroup.id);
    const to = id === "answers" && (last && parentOf(lesson.modules).has(last) && topOf(last, parentOf(lesson.modules)) === railGroup.id ? last : firstPage);
    if (to) onOpen?.(to); else setTab(id);
  };
  useEffect(() => { if (inBundle && railGroup) lastCardIn.set(railGroup.id, m.id); }, [inBundle, railGroup, m.id]);
  // On the bundle's Cards with cards in it (come back to it, say): its card instead.
  const backTo = railGroup && !inBundle && tab === "answers" && firstPage ? lastCardIn.get(railGroup.id) ?? firstPage : undefined;
  useEffect(() => { if (backTo && parentOf(lessonRef.current.modules).has(backTo)) onOpen?.(backTo); }, [backTo, onOpen]);
  // The cards slide in with the Cards tab and out with the others. The editor is drawn again for each card it opens, so
  // where the rail was a moment ago (in the editor just closed for this one) is where it starts.
  const railOn = !!railGroup && (inBundle || tab === "answers");
  // (The editor for the next card is drawn while the one before is still open: it reads that one's rail, so the rail
  // stays where it is and the page doesn't slide in again and rewrap.)
  const [railShown, setRailShown] = useState(() => railOn && railSince.on && (railSince.live || Date.now() - railSince.at < 800));
  useEffect(() => {
    railSince.on = railOn; railSince.live = railOn; railSince.at = Date.now();
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setRailShown(railOn)));
    return () => { cancelAnimationFrame(t); railSince.live = false; railSince.at = Date.now(); };
  }, [railOn]);
  const [previewing, setPreviewing] = useState(false);
  const addInto = (into: string, card: Module) => {
    const { lesson: next } = addToGroup(lessonRef.current, into, card);
    onChange(next);
    onOpen?.(card.id);
    toast(`Added “${card.title || "a card"}” to the bundle`, { icon: "plus" });
  };
  const rail = railGroup && (
    <GroupRail group={railGroup} cards={lesson.modules} current={m.id} onPreview={() => setPreviewing(true)}
      onOpen={(id) => { if (id !== m.id) onOpen?.(id); }}
      onReorder={(gid, ids) => onChange({ ...lessonRef.current, modules: lessonRef.current.modules.map((x) => (x.id === gid ? { ...x, members: ids } : x)) })}
      onTakeOut={(gid, id) => {
        onChange({ ...lessonRef.current, modules: lessonRef.current.modules.map((x) => (x.id === gid ? { ...x, members: (x.members ?? []).filter((y) => y !== id) } : x)) });
        if (id === m.id) { const rest = (lessonRef.current.modules.find((x) => x.id === gid)?.members ?? []).filter((y) => y !== id); if (rest[0]) onOpen?.(rest[0]); else onOpen?.(gid, { tab: "answers", flow: null, nextSel: null, fromPeek: 0 }); }
      }}
      // The open card deleted: the editor stays, on the page before it (or the group), as a hand stays open.
      onDelete={onDeleteCard && ((id) => {
        if (id === m.id) {
          const ids = (lesson.modules.find((x) => x.id === parentOf(lesson.modules).get(id))?.members ?? []);
          const to = ids[ids.indexOf(id) - 1] ?? ids[ids.indexOf(id) + 1];
          if (to) onOpen?.(to); else onOpen?.(railGroup!.id, { tab: "answers", flow: null, nextSel: null, fromPeek: 0 });
        }
        onDeleteCard(id);
      })}
      picker={(into, close) => (
        <KindPick saved={saved.filter((x) => !x.set)} onSaved={(sc) => { close(); addInto(into, copyOfSaved(sc)); }}
          onKind={(t) => { close(); addInto(into, newCard(t, `New ${FAMILIES.find((f) => f.start === t)?.name ?? ""} card`)); }} />
      )} />
  );

  // Rendered into <body> so no animated ancestor can become its positioning box.
  return createPortal(
    // A window over the dimmed map (the whole screen on a phone): in the middle, or as far right as leaves the card being
    // edited its place on the map, left of the window (lib/editorslot.ts has the same numbers).
    <div className={`fixed inset-0 z-40 flex items-center justify-center sm:p-6 lg:justify-start editor-frame ${wide ? "is-wide" : ""} ${open ? "" : "pointer-events-none"}`}
      onMouseDown={(e) => { if (e.target !== e.currentTarget || pressedOlive(e.clientX, e.clientY)) return; if (!held()) onClose(); }} aria-hidden={!open} inert={!open}>
    <div aria-hidden="true" className={`editor-shade pointer-events-none absolute inset-0 bg-ink/25 ${open ? "editor-on" : ""}`} />
    <div ref={(n) => { setZone(n); winEl.current = n; }} role="dialog" aria-modal="true" data-editor-window
      className={`editor-window relative flex h-full w-full flex-col overflow-hidden bg-white shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)] sm:h-[min(90vh,900px)] sm:rounded-2xl ${open ? "editor-on" : ""}`}
      aria-label="Edit card"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex h-14 flex-none items-center gap-1 border-b border-line pl-4 pr-2.5">
        {/* Back and forward between the cards opened from here (Edit this card), like a browser: greyed when there's
            nowhere to go. [ and ] still go to the previous and next card in the lesson. */}
        <div className="flex items-center gap-0.5">
          <button onClick={onBackCard} disabled={!onBackCard} aria-label={backTitle ? `Back to “${backTitle}”` : "Back"} title={backTitle ? `Back to “${backTitle}”` : "Back"}
            className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><Icon name="back" size={16} /></button>
          <button onClick={onForwardCard} disabled={!onForwardCard} aria-label={forwardTitle ? `Forward to “${forwardTitle}”` : "Forward"} title={forwardTitle ? `Forward to “${forwardTitle}”` : "Forward"}
            className="btn btn-quiet press h-8 w-8 justify-center px-0 disabled:opacity-30"><Icon name="back" size={16} className="rotate-180" /></button>
        </div>
        <span className="min-w-0 flex-1" />
        {/* Undo, redo and history (they cover this card's changes too), beside the ⋯. */}
        {undoBar && <div className="mr-1 flex items-center gap-0.5">{undoBar}</div>}
        {/* A bundle (or a card in one, on its Cards tab): take its cards out of it, kept where they are. */}
        {railGroup && !library && (
          <button onClick={() => {
            const g = railGroup;
            onChange({ ...lessonRef.current, modules: lessonRef.current.modules.filter((x) => x.id !== g.id).map((x) => (x.type === "group" && x.members?.includes(g.id) ? { ...x, members: x.members.flatMap((id) => (id === g.id ? g.members ?? [] : [id])) } : x)) });
            if (g.id === m.id) onClose();
          }} title="Unbundle: the cards stay, the bundle goes" data-olive="Unbundle: takes the cards out of the bundle (they stay in the lesson); the bundle goes"
            className="btn btn-quiet press mr-0.5 h-8 gap-1.5 px-2.5 text-[12.5px]"><Icon name="layers-off" size={14} /> Unbundle</button>
        )}
        <div ref={moreRef} className="relative">
          <button onClick={() => { setMoving(false); setMore((v) => !v); }} aria-label="More actions" aria-expanded={more} aria-haspopup="menu" title="Duplicate, collect, delete"
            className={`btn btn-quiet press h-8 w-8 justify-center px-0 ${more ? "bg-lane" : ""}`}><Icon name="more" size={16} /></button>
          {more && moving && onMoveTo && course && (
            // Move to: the lessons, by week, in the menu's own place (no menu beside it: the same on a phone); back with ‹.
            <div data-mist role="menu" aria-label="Move to" className="pop absolute right-0 top-9 z-10 max-h-[min(420px,70vh)] w-56 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-[0_12px_32px_-12px_rgba(20,20,18,0.3)]">
              <button role="menuitem" onClick={() => setMoving(false)} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] font-medium hover:bg-lane"><Icon name="chevron" size={13} className="rotate-90" /> Move to</button>
              <div className="mx-1.5 my-1 h-px bg-line" />
              {course.weeks.filter((w) => !w.shelf && w.lessons.some((l) => !l.shelf)).map((w) => (
                <div key={w.id} role="group" aria-label={w.title}>
                  <p className="truncate px-2 pb-0.5 pt-1.5 text-[11px] font-semibold text-ink-3">{w.title.split(" · ")[0]}</p>
                  {w.lessons.filter((l) => !l.shelf).map((l) => l.id === lesson.id
                    ? <div key={l.id} className="flex h-8 items-center gap-2 rounded-lg px-2 text-[13px] text-ink-3"><span className="min-w-0 flex-1 truncate">{l.title}</span><span className="flex-none text-[11.5px]">Here now</span></div>
                    : <button key={l.id} role="menuitem" onClick={() => { setMore(false); onMoveTo(l.id); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-lane"><span className="min-w-0 flex-1 truncate">{l.title}</span></button>)}
                </div>
              ))}
              {onShelf && !library && !lesson.shelf && <>
                <div className="mx-1.5 my-1 h-px bg-line" />
                <button role="menuitem" onClick={() => { setMore(false); onShelf(); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-lane"><Icon name="shelf" size={13} /> The Shelf</button>
              </>}
            </div>
          )}
          {more && !(moving && onMoveTo && course) && (
            <div data-mist role="menu" className="pop absolute right-0 top-9 z-10 w-52 rounded-xl border border-line bg-white p-1 shadow-[0_12px_32px_-12px_rgba(20,20,18,0.3)]">
              <button role="menuitem" aria-disabled={dupOff || undefined} title={dupOff ? "Duplication in progress: place its copies, or close The Zone, first" : undefined} onClick={() => { setMore(false); onDuplicate(); }} className={`press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-lane ${dupOff ? "cursor-not-allowed text-ink-3" : ""}`}><Icon name="layers" size={13} /> {dupOff ? "Duplication in progress" : "Duplicate"}</button>
              {onMoveTo && course && !library && <button role="menuitem" aria-haspopup="menu" onClick={() => setMoving(true)} data-olive="Move to: the card to another lesson (a list of the lessons opens)" className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-lane"><Icon name="move-to" size={13} /> Move to<Icon name="chevron" size={12} className="-rotate-90 ml-auto text-ink-3" /></button>}
              {onSaveToLibrary && (
                <button role="menuitemcheckbox" aria-checked={starred} onClick={() => { setMore(false); void onSaveToLibrary(); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-lane">
                  <Icon name="star" size={13} className={starred ? "text-[#d39b1f]" : ""} /> {starred ? "Saved" : "Save"}{starred && <Icon name="check" size={12} className="ml-auto text-ink-3" />}
                </button>
              )}
              {onShelf && !library && <button role="menuitem" data-olive={lesson.shelf ? "Take off the Shelf: back into a lesson" : "Put on the Shelf: students keep it all term, under the last lesson"} onClick={() => { setMore(false); onShelf(); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-lane"><Icon name="shelf" size={13} /> {lesson.shelf ? "Take off the Shelf" : "Put on the Shelf"}</button>}
              {kind !== "group" && <button role="menuitem" onClick={() => { setMore(false); void toKind(other.start); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] hover:bg-lane"><Icon name="swap" size={13} /> Make it a {other.name} card</button>}
              <button role="menuitem" onClick={() => { setMore(false); onDelete(); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-bad hover:bg-bad/[0.06]"><Icon name="trash" size={13} /> Delete</button>
            </div>
          )}
        </div>
        {/* Wide: nearly all the window's width, with the map still there to press beside it. */}
        <button onClick={() => setWide(!wide)} aria-pressed={wide} aria-label={wide ? "Back to its size" : "Full screen"} title={wide ? "Back to its size" : "Full screen"} className="btn btn-quiet press hidden h-8 w-8 flex-none justify-center px-0 lg:inline-flex"><Corners in={wide} size={15} /></button>
        <button onClick={onClose} aria-label="Close editor" className="btn btn-quiet press h-8 w-8 flex-none justify-center px-0"><Icon name="x" size={16} /></button>
      </div>
      {/* A new card Olive made in more than one way (lib/versions.ts): every version as a small card, to look through
          one at a time in this window; the one shown is lifted, the one on the map ringed. */}
      {versionsShown && <VersionsBar m={m} onShow={(n) => put(showVersion(m, n))} />}
      {/* The parts of a card, one at a time, in the order a teacher makes one: what it says, how students answer, who
          gives feedback (cards where students hand in something), who gets it and when, and how its front looks. */}
      <div className="flex-none border-b border-line px-4 py-2 sm:px-6">
        <div role="tablist" aria-label="Parts of the card" className="flex rounded-lg bg-lane p-0.5">
          {(railGroup ? bundleTabs : ownTabs).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={railGroup ? topTab === id : tab === id} onClick={() => (railGroup ? pickBundleTab(id) : setTab(id))} aria-label={id === "feedback" && waiting && !inBundle ? `Work, ${waiting} waiting` : undefined}
              className={`press relative h-7 flex-1 rounded-md text-[12.5px] ${(railGroup ? topTab === id : tab === id) ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>
              {label}
              {/* Work handed in that waits for your feedback. */}
              {id === "feedback" && !inBundle && waiting > 0 && <span className="ml-1.5 inline-block h-2 w-2 -translate-y-px rounded-full bg-[#e5484d] align-middle" />}
            </button>
          ))}
        </div>
      </div>

      {/* The bundle's Cards: its cards down the left (sliding in with the tab, and out with the others), the open one's
          own parts beside them. */}
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
      {railGroup && <div className={`rail-slot ${railShown ? "is-in" : ""}`} inert={!railShown} aria-hidden={!railShown}>{rail}</div>}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {inBundle && ownTabs.length > 1 && (
        <div role="tablist" aria-label="Parts of this card" className="flex flex-none gap-4 border-b border-line bg-white px-4 sm:px-6">
          {ownTabs.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} aria-label={id === "feedback" && waiting ? `Work, ${waiting} waiting` : undefined}
              className={`press relative h-9 text-[12.5px] transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-[2px] after:rounded-full after:transition-colors ${tab === id ? "font-medium text-ink after:bg-ink" : "text-ink-3 after:bg-transparent hover:text-ink"}`}>
              {label}
              {id === "feedback" && waiting > 0 && <span className="ml-1.5 inline-block h-2 w-2 -translate-y-px rounded-full bg-[#e5484d] align-middle" />}
            </button>
          ))}
        </div>
      )}
      {/* On Access, a press on empty space closes what's open (a step's settings, or a card opened below the road). */}
      <div data-editor-scroll className="flex-1 overflow-y-auto bg-[#f7f7f5]"
        onMouseDown={(e) => {
          if (tab !== "access" || !flowPicked) return;
          const t = e.target as HTMLElement;
          // A window opened from here (making groups, say) is drawn elsewhere on the page: presses in it are its own.
          if (!e.currentTarget.contains(t)) return;
          if (t.closest("button, a, input, textarea, select, label, [role=group], [role=radiogroup], [role=switch], [role=dialog] [role=dialog], [data-flow-panel]")) return;
          toggleFlow(flowPicked);
        }}>

        <div className={`mx-auto space-y-2.5 px-4 pb-8 pt-3 sm:px-6 sm:pt-5 ${tab === "access" ? "max-w-none" : "editor-page"}`}>
          {tab === "details" && <div className={`grid items-start gap-3 ${mini ? "md:grid-cols-[minmax(0,1fr)_4rem]" : "md:grid-cols-[minmax(0,1fr)_15rem]"} editor-cols`}>
          <Panel title="">
            {faceOf(m) === "discussion" && (
              // A discussion: what's written here is the teacher's opening post, pinned at the top of the thread.
              <div className="mb-3 flex items-center gap-2">
                <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-ink text-white"><Icon name="graduation" size={12} /></span>
                <span className="text-[13.5px] font-medium">Your opening post</span>
                <span className="chip h-5 bg-[#f4f2fb] text-[11px] text-[#4b56a8]">Pinned</span>
              </div>
            )}
            <Clearable><input value={m.title} onChange={(e) => set({ title: e.target.value })} placeholder="Title" aria-label="Title" className="field text-[14px] font-medium" /></Clearable>
            <div className="mt-2"><RichBodyEditor key={m.id} column={wide} tall={attachments.length || faceOf(m) === "discussion" ? "short" : true} value={m.body} onChange={(body) => set({ body })} placeholder={faceOf(m) === "discussion" ? "The question everyone answers, or how to begin" : "What students should read, watch or do"} /></div>
            {(m.sources?.length ?? 0) > 0 && (
              // Olive v0.2 (S5): where this card's statements come from. Only teachers see it.
              <details className="mt-2 rounded-xl bg-[#f6f5f1] px-3 py-2 text-[12px]" data-card-sources>
                <summary className="cursor-pointer text-ink-2">Sources for this card: {m.sources!.filter((x) => x.outcome === "sourced").length} of {m.sources!.length} statements{m.sources!.some((x) => x.outcome === "looks_wrong") ? `, ${m.sources!.filter((x) => x.outcome === "looks_wrong").length} look wrong` : ""} <span className="text-ink-3">· only you see this</span></summary>
                <ul className="mt-1.5 space-y-2">{m.sources!.map((x, k) => (
                  <li key={k}>
                    <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${x.outcome === "sourced" ? "bg-[#2f7d6d]" : x.outcome === "looks_wrong" ? "bg-[#b5603f]" : "bg-[#b9b5aa]"}`} />
                    <span className="text-ink">{x.claim}</span>
                    {x.outcome === "looks_wrong" && x.instead && <span className="block text-[#8a4a2f]">{x.instead}</span>}
                    {x.quote && <span className="mt-0.5 block rounded-md bg-[#fbf3d4] px-1.5 py-1 text-[11.5px] text-[#3a3a36]">“{x.quote}”</span>}
                    {x.title ? <span className="block text-ink-3">{x.link ? <a href={x.link} target="_blank" rel="noreferrer" className="underline">{x.title}</a> : x.title}</span> : x.outcome === "unsourced" && <span className="block text-ink-3">No source found for this yet.</span>}
                  </li>
                ))}</ul>
              </details>
            )}
            <MathPreview text={m.body} />
            <div className="mt-3">
          {/* Something to try, sent by an assistant: shown as students get it; it can only be taken off here. */}
          {(m.piece || m.model) && (
            <div className="mb-3">
              <CardShow m={m} />
              <button type="button" onClick={() => set({ piece: undefined, model: undefined })} className="btn btn-quiet press mt-1 h-7 px-2 text-[12px]"><Icon name="trash" size={12} /> Take it off the card</button>
            </div>
          )}
          {attachments.length > 0 && <div className="mb-1.5 px-0.5 text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-3">Attachments</div>}
          <div className="space-y-1.5">
            {attachments.map((x, i) => {
              const timed = x.kind === "video" || (x.kind === "link" && !!videoEmbed(x.url));
              return (
                <div key={x.id} className="pop rounded-lg border border-line px-2.5 py-2" style={{ "--i": i } as React.CSSProperties}>
                  <div className="flex items-center gap-2.5">
                    <button type="button" onClick={(e) => openAttachment(x, e.currentTarget)}
                      aria-label={x.kind === "audio" ? `${playing === x.id ? "Hide" : "Play"} ${x.name || "the recording"}` : x.kind === "image" ? `Open ${x.name || "the picture"} big` : x.kind === "video" || videoEmbed(x.url) ? `Play ${x.name || "the video"}` : `Open ${x.name || x.url}`}
                      title={x.kind === "audio" ? "Listen" : x.kind === "image" ? "Open big" : x.kind === "video" || videoEmbed(x.url) ? "Play" : x.kind === "link" && googleEmbed(x.url) ? "See it as students do" : "Open"}
                      className="press group relative flex h-11 w-14 flex-none items-center justify-center overflow-hidden rounded-md bg-lane text-ink-2 ring-[#4b56a8]/40 hover:ring-2">
                      {x.kind === "image"
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={x.url} alt="" className="h-full w-full object-cover" />
                        : x.kind === "video" ? <video src={`${x.url}#t=1`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                        // eslint-disable-next-line @next/next/no-img-element
                        : still(x) ? <img src={still(x)} alt="" className="h-full w-full object-cover" />
                        : x.kind === "link" && googleEmbed(x.url) ? <GoogleIcon kind={googleEmbed(x.url)!.kind} size={16} />
                        : <Icon name={x.kind === "audio" && playing === x.id ? "pause" : x.kind} size={14} />}
                      {(x.kind === "video" || x.kind === "audio" || (x.kind === "link" && !!videoEmbed(x.url))) && playing !== x.id && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/10 opacity-90 group-hover:bg-black/20">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/95 shadow-sm"><Icon name="play" size={9} className="translate-x-[0.5px] text-ink" /></span>
                        </span>
                      )}
                    </button>
                    <span className="min-w-0 flex-1">
                      <Clearable><input key={`${x.id}:${x.name ?? ""}`} defaultValue={x.name ?? ""} placeholder={x.kind === "link" ? hostOf(x.url) : "Label"} aria-label="Label"
                        onBlur={(e) => e.target.value !== (x.name ?? "") && set({ attachments: attachments.map((y) => (y.id === x.id ? { ...y, name: e.target.value || undefined } : y)) })}
                        className="block w-full truncate rounded border border-transparent bg-transparent px-1 text-[13px] hover:border-line focus:border-line-strong focus:bg-white focus:outline-none" /></Clearable>
                      <span className="mono block truncate px-1 text-[11px]">{x.kind === "link" && googleEmbed(x.url) ? GOOGLE_NAME[googleEmbed(x.url)!.kind] : x.kind}{x.size ? ` · ${formatSize(x.size)}` : ""}{m.madeFrom?.some((y) => y.att === x.id) ? "" : i === 0 ? " · cover" : ""}</span>
                    </span>
                    {x.kind === "image" && (
                      <button onClick={() => setEditing(x)} className="btn btn-quiet press h-7 px-2 text-[11.5px]" title="Crop it, add text, or draw on it"><Icon name="practice" size={11} /> Edit</button>
                    )}
                    {i > 0 && (
                      <button onClick={() => set({ attachments: [x, ...attachments.filter((y) => y.id !== x.id)] })} className="btn btn-quiet press h-7 px-2 text-[11.5px]" title="Use as the card's artwork">Make cover</button>
                    )}
                    <button onClick={() => set({ attachments: attachments.filter((y) => y.id !== x.id), ...(m.madeFrom?.some((y) => y.att === x.id) ? { madeFrom: m.madeFrom.filter((y) => y.att !== x.id).length ? m.madeFrom.filter((y) => y.att !== x.id) : undefined } : {}) })} aria-label={`Remove ${x.name ?? x.kind}`} className="btn btn-quiet press h-7 w-7 justify-center px-0"><Icon name="x" size={13} /></button>
                  </div>
                  {x.kind === "audio" && playing === x.id && <div className="mt-2"><AudioPlayer a={x} onMedia={playNow} /></div>}
                  {x.kind === "link" && googleEmbed(x.url) && (
                    <GoogleCheck x={x} onEach={(on) => set({ attachments: attachments.map((y) => (y.id === x.id ? { ...y, each: on || undefined } : y)) })}
                      onAccess={(access) => set({ attachments: attachments.map((y) => (y.id === x.id ? { ...y, access } : y)) })}
                      made={m.madeFrom?.find((y) => y.att === x.id)} busy={making === x.id} onMake={library ? undefined : (on) => void makeCard(x, on)} />
                  )}
                  {timed && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 pl-9 text-[12px] text-ink-2">
                      Watch from
                      <input defaultValue={fmtTime(x.start)} placeholder="0:00" aria-label="Start time" className="field h-7 w-16 px-2 py-0 font-mono text-[12px]"
                        onBlur={(e) => set({ attachments: attachments.map((y) => (y.id === x.id ? { ...y, start: parseTime(e.target.value) } : y)) })} />
                      to
                      <input defaultValue={fmtTime(x.end)} placeholder="end" aria-label="End time" className="field h-7 w-16 px-2 py-0 font-mono text-[12px]"
                        onBlur={(e) => set({ attachments: attachments.map((y) => (y.id === x.id ? { ...y, end: parseTime(e.target.value) } : y)) })} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-2">
            <AttachMenu compact teacher zone={zone} onAdd={addAttachment} />
          </div>
          {googlePeek && googleEmbed(googlePeek.url) && (
            <GoogleOverlay a={googlePeek} g={googleEmbed(googlePeek.url)!} src={googleEmbed(googlePeek.url)!.src} done="Close" onClose={() => setGooglePeek(null)} />
          )}
            </div>
            {faceOf(m) === "discussion" && posts.length > 0 && (
              // Who has posted, and the newest post's first words: the thread itself is on Answers.
              <div className="mt-5 flex items-center gap-3 rounded-xl border border-line bg-white px-3 py-2.5">
                <span className="flex flex-none">{posts.slice(0, 4).map(({ st }, i) => <span key={st.id} className={`rounded-full ring-2 ring-white ${i ? "-ml-1.5" : ""}`}><Avatar name={st.name} size={22} /></span>)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium">{posts.length} of {students.length} {students.length === 1 ? "student" : "students"} posted</span>
                  <span className="block truncate text-[12px] text-ink-3">{posts[0].st.name}: “{plainText(posts[0].p!.output ?? "").replace(/\s+/g, " ").trim() || (posts[0].p!.work?.length ? "sent a file" : "…")}”</span>
                </span>
                <button onClick={() => setTab("feedback")} className="btn btn-ghost press h-8 flex-none px-3 text-[12.5px]">Read {posts.length === 1 ? "1 post" : `${posts.length} posts`} <Icon name="arrow" size={12} /></button>
              </div>
            )}
            {faceOf(m) === "discussion" && !posts.length && (
              // Where it goes: the start of the thread, students' posts waiting under the opening post.
              <div className="mt-5" aria-hidden="true">
                <p className="text-[12px] text-ink-3">Students’ posts go here</p>
                {[[64, 88, 58], [76, 70, 46]].map((w, i) => (
                  <div key={i} className="flex gap-2.5 border-t border-dashed border-line-strong/70 py-3 opacity-60">
                    <span className="h-[22px] w-[22px] flex-none rounded-full bg-line-strong/70" />
                    <span className="flex-1 space-y-1.5 pt-0.5">{w.map((x, j) => <span key={j} className="block h-[7px] rounded bg-line" style={{ width: j ? `${x}%` : `${x}px` }} />)}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
          {/* The card itself beside what's on it, as students see it in their hand; its look can be changed here. */}
          <div className={`editor-side py-2 md:sticky md:top-0 ${mini ? "is-mini" : ""}`}><div className="editor-mini"><TiltPreview m={m} group={m.type === "group" ? (m.members ?? []).map((id) => lesson.modules.find((x) => x.id === id)).filter((x): x is Module => !!x) : undefined} mini={mini} onMini={() => setMini(!mini)} onLook={(look) => set({ look })} onTitle={(title) => set({ title })} onSave={library ? onUnsave : onSaveToLibrary} saved={library ? true : undefined} onShare={onShare} /></div></div>
          </div>}

          {tab === "answers" && kind !== "group" && <div className="hidden"><AttachMenu teacher zone={zone} onAdd={addAttachment} /></div>}
          {tab === "answers" && (kind === "group" ? (firstPage ? null :
          <Panel title="">
            {/* A bundle's cards are edited here, one at a time, from the list down the left (GroupRail). */}
            <div className="grid min-h-[14rem] place-items-center text-center">
              <div>
                <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-lane text-ink-2"><Icon name="layers" size={18} /></span>
                <p className="text-[14px] font-medium">No cards in this bundle yet</p>
                <p className="mx-auto mt-1 max-w-[22rem] text-[12.5px] leading-relaxed text-ink-3">Add a card on the left. Students turn through a bundle’s cards one page at a time.</p>
              </div>
            </div>
          </Panel>
          ) : (
          <Panel title={posts.length && !pickKind ? undefined : "How students answer"}>
            {posts.length > 0 && !pickKind ? (
              <p className="text-[12.5px] text-ink-3">Students answer with a discussion post · <button onClick={() => setPickKind(true)} className="text-[#4b56a8] hover:underline">Change</button></p>
            ) : <div className={`grid ${kind === "discussion" ? "grid-cols-3" : "grid-cols-2"} gap-1.5`} role="radiogroup" aria-label="How students answer">
              {[...ANSWER_FORMS, ...(kind === "discussion" ? [kindMeta("discussion")] : [])].map((k) => (
                <button key={k.id} role="radio" aria-checked={kind === k.id} onClick={() => toKind(k.id)}
                  className={`press flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-[12.5px] transition-colors ${kind === k.id ? "border-[#a0561f] bg-[#a0561f]/[0.06] font-medium text-ink shadow-[inset_0_0_0_1.5px_#a0561f]" : "border-line bg-white text-ink-2 hover:border-line-strong"}`}>
                  <Icon name={k.icon} size={16} />{k.name}{k.id !== "discussion" && <span className="text-[11.5px] font-normal text-ink-3">{k.id === "choice" ? "They answer" : "They make"}</span>}
                </button>
              ))}
            </div>}
            <div className="mt-3 border-t border-line pt-3">
              {/* (A discussion's posts are on Work.) */}
              {page && faceOf(m) !== "discussion" && (
                // What's already on the page when students open it. (Who writes it, and who gives feedback, is on Access.)
                <div>
                  <div className="mb-1.5 flex items-center gap-2">
                    <p className="flex-1 text-[12.5px] font-medium text-ink-2">The page students start from</p>
                    {!!m.start?.trim() && (
                      <button type="button" onClick={() => setSeeStartOf(seeStart ? null : m.id)} aria-expanded={seeStart}
                        className="press flex h-6 items-center gap-1.5 rounded-md border border-line bg-white px-2 text-[11.5px] text-ink-2 hover:bg-lane">
                        <Icon name="eye" size={12} /> {seeStart ? "Back to writing it" : "What students see first"}
                      </button>
                    )}
                  </div>
                  {seeStart && m.start?.trim() ? (
                    // As it opens for a student: the line saying you started it, over your words (theirs to change).
                    <div className="overflow-hidden rounded-xl border border-line bg-white">
                      <StartedNote />
                      <div className="px-3 py-2.5"><RichText text={m.start} className="text-[14px] leading-relaxed text-[#353532]" /></div>
                    </div>
                  ) : (
                    <RichBodyEditor key={`${m.id}-start`} column={wide} value={m.start ?? ""} onChange={(start) => set({ start: start.trim() || m.start !== undefined ? start : undefined })} placeholder="Leave it blank, or write how it starts: headings, prompts, a table to fill in…" label="The page students start from" />
                  )}
                  {!!m.start?.trim() && <p className="mt-1.5 text-[12px] text-ink-3">Students see a short line saying you started it, until they change something. It’s theirs to change.</p>}
                </div>
              )}
              {kind === "choice" && <QuestionsEditor m={m} live={live} cards={[...everyCard, ...unitCards]} onTree={onTree} onGo={onGo} onChange={set} anyone={students.some((s) => !s.demo)} onAnon={(v) => void setAnon(v)} anonKept={anonKept} />}
              {/* A card with several right answers has a score: it can deal cards, and be tried again. */}
              {kind === "choice" && scored(m) && (inGroup ? (
                <p className="mt-3 text-[12px] text-ink-3">Attempts are set on the bundle it’s in.</p>
              ) : (
                // (How many tries: Access → Due. With more than one, which score counts.)
                triesFor(m) > 1 ? <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[12.5px]">
                  <span className="text-ink-2">{triesSaid(m)}:</span>
                  <Seg value={m.scoring === "average" ? "average" : "best"} options={[["best", "Best counts"], ["average", "Average counts"]]} onPick={(v) => set({ scoring: v === "average" ? "average" : undefined })} />
                </div> : null
              ))}
              {isPoll(m) && (
                // A sign-up: each option is a group, and a student's vote puts them in it.
                <div className="mt-3 space-y-2 rounded-xl border border-line px-3 py-2.5 text-[12.5px]">
                  <label className={`flex items-center gap-2 font-medium ${m.anonymous && !m.signup ? "cursor-not-allowed text-ink-3" : ""}`} data-make-groups
                    title={m.anonymous && !m.signup ? "The votes are anonymous: groups would show who picked what" : undefined}>
                    {/* (Not on an anonymous vote: who's in which group would show who voted what.) */}
                    <input type="checkbox" checked={!!m.signup} disabled={!!m.anonymous && !m.signup} onChange={(e) => {
                      const q = m.questions?.[0];
                      const dealt = e.target.checked && q ? q.options.map((_, i) => targetsOf(q, i)) : [];
                      if (!dealt.some((t) => t.length)) return set({ signup: e.target.checked ? { names: true } : undefined });
                      // A sign-up's answers make groups instead of dealing cards: a card an answer dealt becomes a card
                      // for that answer's group, so it still reaches the same students.
                      const groupOf = (id: string) => dealt.flatMap((t, i) => (t.includes(id) ? [`${signupGroupingId(m.id)}~${signupGroupId(m.id, i)}`] : []));
                      const here = lessonRef.current.modules;
                      const elsewhere = dealt.flat().filter((id) => !here.some((x) => x.id === id)).length;
                      onChange({ ...lessonRef.current, modules: here.map((x) => {
                        if (x.id === m.id) return { ...x, signup: { names: true }, questions: x.questions?.map((y, k) => (k === 0 ? { ...y, next: undefined } : y)) };
                        const gs = groupOf(x.id);
                        return gs.length ? { ...x, audience: { kind: "student" as const, studentId: "", studentIds: [], groups: gs } } : x;
                      }) });
                      toast(elsewhere ? `Cards the answers dealt here now go to each answer’s group. ${elsewhere} in another lesson ${elsewhere === 1 ? "goes" : "go"} to everyone now: set who gets ${elsewhere === 1 ? "it" : "them"} under Who & when.` : "Cards the answers dealt now go to each answer’s group", { icon: "users" });
                    }} className="accent-[#4b56a8] disabled:opacity-40" />
                    Make groups from the answers
                  </label>
                  {m.signup ? (
                    <>
                      <p className="text-ink-3">Each option is a group; students pick the one they want to join, and can change until you lock the groups. The groups are kept as “{m.title}”, for other cards (Each group) to use.</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-2">At most</span>
                        <input type="number" min={1} max={200} value={m.signup.max ?? ""} placeholder="any" aria-label="At most this many in each group"
                          onChange={(e) => set({ signup: { ...m.signup, max: Number(e.target.value) > 0 ? Math.round(Number(e.target.value)) : undefined } })} className="field h-8 w-20 py-0 font-mono" />
                        <span className="text-ink-2">in each group</span>
                      </div>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={m.signup.names !== false} onChange={(e) => set({ signup: { ...m.signup, names: e.target.checked } })} className="accent-[#4b56a8]" /> Students see who’s in each group</label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!m.signup.locked} onChange={(e) => set({ signup: { ...m.signup, locked: e.target.checked || undefined } })} className="accent-[#4b56a8]" /> Lock the groups (no more changes)</label>
                      {course && <SignupGroups course={course} groupingId={signupGroupingId(m.id)} onChanged={() => onCourseChanged?.()} />}
                    </>
                  ) : <p className="text-ink-3">For example: “Which project group do you want to join?”</p>}
                </div>
              )}
              {kind === "discussion" && (
                <div className="space-y-2.5 text-[12.5px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-ink-2">Who discusses</span>
                    {/* One kind of discussion: a feed for the whole class, or one feed per group. */}
                    <Seg value={m.wall?.byGroup ? "groups" : "class"} options={[["class", "The whole class"], ["groups", "Each group"]]}
                      onPick={(v) => set(asKind({ ...m, type: "wall", submitTo: undefined, wall: { ...wallDefaults, ...m.wall, byGroup: v === "groups" || undefined } }, "discussion"))} />
                  </div>
                  {m.wall?.byGroup && course && <GroupingPicker course={course} value={m.grouping} onPick={(id) => set({ grouping: id })} onChanged={() => onCourseChanged?.()} />}
                  {m.wall?.byGroup && <p className="-mt-1 text-ink-3">Each group has its own feed; students see their group’s posts and yours. You see every group’s.</p>}
                  {m.type === "wall" && (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-2">Reactions</span>
                        <Seg value={m.wall?.reactions ?? "likes"} options={[["likes", "Likes"], ["votes", "Votes"], ["none", "None"]]} onPick={(v) => set({ wall: { ...wallDefaults, ...m.wall, reactions: v as "likes" | "votes" | "none" } })} />
                      </div>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!m.wall?.anonymous} onChange={(e) => set({ wall: { ...wallDefaults, ...m.wall, anonymous: e.target.checked } })} className="accent-[#4b56a8]" /> Hide names from classmates</label>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-2">Each student replies to</span>
                        <Seg value={String(m.wall?.replies ?? 0)} options={[["0", "No one"], ["1", "1 classmate"], ["2", "2"], ["3", "3"]]} onPick={(v) => set({ wall: { ...wallDefaults, ...m.wall, replies: Number(v) || undefined } })} />
                      </div>
                      {(m.wall?.replies ?? 0) > 0 && <p className="-mt-1 text-ink-3">The card counts as done once a student has posted and replied to {m.wall!.replies} classmate{m.wall!.replies === 1 ? "" : "s"}. Replies can be words, a video, a voice recording or a file.</p>}
                      <label className="flex items-start gap-2">
                        <input type="checkbox" checked={!!m.wall?.structured} onChange={(e) => set({ wall: { ...wallDefaults, ...m.wall, structured: e.target.checked || undefined } })} className="mt-0.5 accent-[#4b56a8]" />
                        <span><span className="text-ink-2">Structured feedback</span><span className="block text-ink-3">A reply to a classmate’s post has three parts: what I noticed, the effect it had on me, one thing to try next. The post’s author can mark a reply helpful. Good for peer review of work students post.</span></span>
                      </label>
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!m.wall?.approval} onChange={(e) => set({ wall: { ...wallDefaults, ...m.wall, approval: e.target.checked } })} className="accent-[#4b56a8]" /> I approve posts before others see them</label>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-ink-2">Topics</span>
                        <input defaultValue={(m.wall?.sections ?? []).join(", ")} placeholder="Optional, e.g. Questions, Ideas, What worked" aria-label="Topics, separated by commas"
                          onBlur={(e) => { const t = e.target.value.split(",").map((x) => x.trim().replace(/^#/, "")).filter(Boolean).slice(0, 8); set({ wall: { ...wallDefaults, ...m.wall, sections: t.length > 1 ? t : undefined } }); }}
                          className="field h-8 min-w-[14rem] flex-1 py-0" />
                      </div>
                      <p className="-mt-1 text-ink-3">With two or more topics, students pick one for each post, and everyone can filter the discussion by topic.</p>
                    </>
                  )}
                </div>
              )}
            </div>
          </Panel>
          ))}

          {roadHere && <>
          {/* Access as a picture of the card's road: who gets it, the card (when, required or not), handing in, and who
              sees the work. Across on a wide window, down on a phone. A step opens its settings in the page's flow
              (under the row when across, right under the step when down), so nothing covers anything; the steps after
              it slide down to make room and back up when it closes. */}
          <section aria-label="Who gets this card and who sees the work" className="rounded-xl border border-line bg-white p-4 sm:p-5">
            {/* Across: one row on a grid (steps shrink rather than wrap), the open settings on the row below. */}
            <div className="flex flex-col items-stretch md:grid md:items-center"
              style={{ gridTemplateColumns: inBundle ? "minmax(0,1fr)" : [...(comesFrom.length ? ["minmax(0,auto)", "minmax(0.75rem,1fr)"] : []), "minmax(0,auto)", "minmax(0.75rem,1fr)", "minmax(0,auto)", ...(workCard || hasNext ? ["minmax(1.75rem,0.6fr)", hasNext ? "minmax(17rem,22rem)" : "11.5rem"] : ["1fr"])].join(" ") }}>
              {/* Where it comes from: the answers (or scores) on other cards that deal it. Press one to go there. */}
              {road.from && comesFrom.length > 0 && <>
                <div style={{ order: -4 }} className="grid grid-cols-3 gap-x-1.5 gap-y-3.5 md:flex md:w-[6.5rem] md:flex-col">
                  <span className="col-span-3 -mb-1 text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink-3">Comes from</span>
                  {comesFrom.map((c, i) => (
                    <MiniCard key={i} card={cardOf(c.from)} tab={c.cond} tone="#6f6f6c" label="Comes from" said={c.said}
                      on={flowOpen === "from" && fromPeek === i} onClick={() => { if (flowOpen === "from" && fromPeek !== i) { setFromPeek(i); return; } setFromPeek(i); toggleFlow("from"); }} />
                  ))}
                </div>
                <FlowArrow order={-2} />
              </>}
              {road.who && <FlowStep order={0} label={page ? "Who writes" : family === "content" ? "Who gets it" : kind === "choice" ? "Who answers" : "Students"} value={page ? (inBundle ? WRITERS.find(([v]) => v === writes)![1] : `${whoSummary} · ${WRITERS.find(([v]) => v === writes)![1].toLowerCase()}`) : whoSummary} warn={whoWarn} icon={dealtBy.length ? "split" : a.kind === "student" ? "user" : "users"} open={flowOpen === "who"} onClick={() => toggleFlow("who")} />}
              {road.when && <FlowArrow order={2} />}
              {road.when && <FlowStep order={4} icon="calendar" label={meeting ? "Meeting" : "Due"} value={[m.optional ? "Optional" : "Required", ...(retriable(m, lesson.modules) ? [triesSaid(m)] : []), m.due ? `${shortDay(m.due)}${m.dueTime ? `, ${m.dueTime}` : ""}` : meeting ? "No date yet" : "No due date"]} card open={flowOpen === "when"} onClick={() => toggleFlow("when")} />}
              {/* After it, two exits: who sees what's handed in (cards students hand in), and what each answer or score
                  deals next. Across: stacked on the right of a fork; down: one after the other. */}
              {(road.feedback || road.next) && <>
                {!inBundle && <span style={{ order: 10 }} aria-hidden="true" className={`relative mx-auto block h-4 w-px bg-line-strong md:mx-0 md:h-full md:w-full md:bg-transparent ${workCard && hasNext ? "md:before:absolute md:before:left-0 md:before:top-1/2 md:before:h-px md:before:w-1/2 md:before:bg-line-strong md:after:absolute md:after:left-1/2 md:after:top-[22%] md:after:h-[56%] md:after:w-1/2 md:after:rounded-l-lg md:after:border md:after:border-r-0 md:after:border-line-strong" : "md:before:absolute md:before:left-0 md:before:top-1/2 md:before:h-px md:before:w-full md:before:bg-line-strong"}`}>
                  <span className="absolute -bottom-px left-1/2 -translate-x-1/2 border-x-[4px] border-t-[5px] border-x-transparent border-t-line-strong md:hidden" />
                </span>}
                <div style={{ order: 12 }} className="grid min-w-0 gap-2">
                  {road.feedback && (
                    <div className="rounded-xl border border-line bg-[#fafaf9] p-2" aria-label="Who gives feedback" role="group">
                      <div className="mb-1.5 flex items-center gap-1 px-1 text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink-3"><Icon name="message" size={11} className="flex-none" />Who gives feedback</div>
                <div style={{ order: 12 }} className="grid grid-cols-3 gap-2 md:grid-cols-1 md:gap-1.5">
                  {/* The course's teachers: just you on a course of your own (nothing to pick); with co-teachers, all of them
                      unless you pick some. */}
                  {!openAnswers(m) ? (
                    <button onClick={() => toggleFlow("teachers")} aria-expanded={flowOpen === "teachers"}
                      className={`press flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center md:flex-row md:gap-2 md:px-3 md:text-left ${flowOpen === "teachers" ? "border-ink shadow-[0_0_0_3px_rgba(27,27,26,0.08)]" : noTeacher ? "border-dashed border-line-strong bg-white/60 hover:border-ink-3" : "border-line bg-white hover:border-line-strong"}`}>
                      <span className="text-[12.5px] font-medium md:flex-1">Teachers</span><span className="max-w-full truncate text-[11px] text-ink-3">{teachersLabel}</span>
                    </button>
                  ) : (
                    <div className="flex flex-col items-center gap-1 rounded-xl border border-line bg-white px-2 py-2 text-center md:flex-row md:gap-2 md:px-3 md:text-left" title="Open answers are marked right or wrong by a teacher">
                      <span className="text-[12.5px] font-medium md:flex-1">Teachers</span><span className="text-[11px] text-ink-3">{teachers.length > 1 ? teachersLabel : "you"}</span>
                    </div>
                  )}
                  {openAnswers(m) ? null : peerOn ? (
                    <button onClick={() => toggleFlow("peers")} aria-expanded={flowOpen === "peers"}
                      className={`press flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center md:flex-row md:gap-2 md:px-3 md:text-left ${flowOpen === "peers" ? "border-ink shadow-[0_0_0_3px_rgba(27,27,26,0.08)]" : m.peers ? "border-line hover:border-line-strong" : "border-dashed border-line-strong bg-white/60 hover:border-ink-3"}`}>
                      <span className="text-[12.5px] font-medium md:flex-1">Classmates</span>
                      <span className={`max-w-full truncate text-[11px] ${peersWho === "some" && !peersBy.length ? "text-warn" : "text-ink-3"}`}>{peersWho === "none" ? "no one" : peersWho === "all" ? (fewGetIt ? "who got it" : "everyone") : peersWho === "class" ? "everyone" : peersWho === "group" ? "their group" : !peersBy.length ? "no one yet" : peersBy.length === 1 ? students.find((s) => s.id === peersBy[0])?.name : `${peersBy.length} students`}</span>
                    </button>
                  ) : (
                    <div className="flex flex-col items-center gap-1 rounded-xl border border-line bg-white px-2 py-2 text-center md:flex-row md:gap-2 md:px-3 md:text-left">
                      <span className="text-[12.5px] font-medium md:flex-1">Classmates</span><span className="text-[11px] text-ink-3">{kind === "discussion" ? "reply" : "write it too"}</span>
                    </div>
                  )}
                  {/* AI feedback: who gives it (the card's assistant) and whether it's on; pressed, its assistant opens below. */}
                  <button onClick={() => toggleFlow("ai")} aria-expanded={flowOpen === "ai"}
                    className={`press flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center md:flex-row md:gap-2 md:px-3 md:text-left ${flowOpen === "ai" ? "border-ink shadow-[0_0_0_3px_rgba(27,27,26,0.08)]" : m.aiFeedback && ai ? "border-line bg-white hover:border-line-strong" : "border-dashed border-line-strong bg-white/60 hover:border-ink-3"}`}>
                    <span className="flex items-center gap-1.5 text-[12.5px] font-medium md:flex-1">{helper ? <><AssistantFace face={helper.face} size={20} mood={ai === null && isOwl(helper.face) ? "sleep" : undefined} />{helper.name}</> : "AI"}</span>
                    {/* (No AI connected: she's asleep, and it's Off; her panel says how to wake her.) */}
                    <span className={`text-[11px] ${m.aiFeedback && ai ? "font-semibold text-ok" : "text-ink-3"}`}>{m.aiFeedback && ai ? "On" : "Off"}</span>
                  </button>
                </div>
                    </div>
                  )}
                  {road.next && (() => {
                    // Each card it deals, drawn small as a card with its answer (or score range) on a tab; an answer that
                    // deals nothing is an empty card, "on as usual". Pressing a card opens it below, to read, with the way
                    // to its editor.
                    const tiles = nextTiles;
                    return (
                    <div className="rounded-xl border border-line bg-[#fafaf9] p-2" aria-label="What's next" role="group">
                      <div className="mb-3 flex items-center gap-2 px-1">
                        <span className="flex-1 text-[10.5px] font-medium uppercase tracking-[0.08em] text-ink-3">What’s next</span>
                      </div>
                      <div className="grid grid-cols-3 gap-x-1.5 gap-y-3.5">
                        {tiles.map((t) => {
                          const c = t.id ? cardOf(t.id) : undefined;
                          const key = `${t.ri}:${t.id}`;
                          const on = flowOpen === "next" && nextSel === key;
                          const tab = <span className="absolute -top-2 right-2 z-[1] h-4 rounded-full px-1.5 font-mono text-[9.5px] font-semibold leading-4 text-white" style={{ background: tone(t.ri) }}>{t.r.cond}</span>;
                          return c ? (
                            <MiniCard key={key} card={c} unit={units.get(t.id)?.kind} tab={t.r.cond} tone={tone(t.ri)} said={t.r.said} on={on}
                              onClick={() => { if (flowOpen === "next" && nextSel !== key) { setNextSel(key); return; } setNextSel(key); toggleFlow("next"); }} />
                          ) : (
                            <div key={key} className="relative flex aspect-[5/7] min-w-0 items-center justify-center rounded-[9px] border border-dashed border-line-strong px-1.5 text-center text-[10.5px] leading-snug text-ink-3" title={t.r.said ? `${t.r.cond}: ${t.r.said}` : t.r.cond}>
                              {tab}on as usual
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    );
                  })()}
                </div>
              </>}
              {/* The open step's settings: under its step when down (its order puts it there), under the row when across. */}
              <div style={{ order: flowShown === "from" ? -3 : flowShown === "who" ? 1 : flowShown === "when" ? 5 : 13 }} data-flow-panel
                className={`grid basis-full transition-[grid-template-rows,opacity,margin] duration-300 ease-[var(--ease-out)] md:col-span-full md:!order-last ${flowOpen ? "mb-1 mt-3 grid-rows-[1fr] opacity-100 md:mb-0 md:mt-4" : "grid-rows-[0fr] opacity-0"}`}
                onTransitionEnd={(e) => { if (e.target === e.currentTarget && !flowOpen) setFlowShown(null); }}>
                <div className={flowOpen && flowSettled ? "min-h-0" : "min-h-0 overflow-hidden"} onTransitionEnd={(e) => e.stopPropagation()}>
                  {flowShown && (
                    <div className="rounded-xl border border-line bg-[#fafaf9] px-3.5 py-3 text-[13px]" role="group" aria-label={flowShown === "ai" ? "AI feedback" : flowShown === "next" ? "Next card" : flowShown === "from" ? "Comes from" : flowShown === "who" ? (page ? "Who writes" : "Who gets this card") : flowShown === "when" ? "When" : flowShown === "teachers" ? "Teachers" : "Classmates"}>
                      {/* As tall with its ✕ as without, so nothing under it moves when the ✕ comes. */}
                      <div className="mb-2 flex min-h-6 items-center gap-2">
                        <span className="flex-1 text-[12px] font-medium uppercase tracking-[0.06em] text-ink-3">{flowShown === "ai" ? "AI feedback" : flowShown === "next" ? "What’s next" : flowShown === "from" ? "Comes from" : flowShown === "who" ? (page ? "Who writes" : "Who gets this card") : flowShown === "when" ? (meeting ? "Required, and the meeting’s date" : "Required, and the due date") : flowShown === "teachers" ? "Teachers who give feedback" : "Classmates who give feedback"}</span>
                        {!(flowShown === "who" && (whoWarn || a.kind === "branch")) && <button onClick={() => toggleFlow(flowShown)} aria-label="Close" className="press flex h-6 w-6 items-center justify-center rounded-md text-ink-3 hover:bg-lane hover:text-ink"><Icon name="x" size={12} /></button>}
                      </div>
                      {flowShown === "next" && (() => {
                        // The small card already shows its title: here, when it's dealt and what it says.
                        const t = nextTiles.find((x) => `${x.ri}:${x.id}` === nextSel && x.id);
                        const c = t ? cardOf(t.id) : undefined;
                        if (!t || !c) return null;
                        return <PeekDetails cond={t.r.cond} said={t.r.said} on={m.title} card={c} onEdit={() => (onGo ? onGo(t.id) : onTree?.())} />;
                      })()}
                      {flowShown === "from" && comesFrom[fromPeek] && (() => {
                        const f = comesFrom[fromPeek];
                        const src = cardOf(f.from);
                        const q = src?.questions?.find((x) => (x.next ?? []).some((_, i) => targetsOf(x, i).includes(m.id) || (!!inGroup && targetsOf(x, i).includes(inGroup))));
                        return <PeekDetails cond={f.cond} said={f.said} on={src?.title || f.title} question={q?.text?.trim()} card={src} onEdit={() => (onGo ? onGo(f.from) : onTree?.())} />;
                      })()}
                      {flowShown === "who" && <div>
            {/* Who gets it: set on the map (answers deal cards), so said here rather than picked; some students is the exception.
                (A card in a bundle: the bundle's, in Bundle access; here only who writes it.) */}
            {!inBundle && <>
            <div className="flex items-start gap-2.5 text-[12.5px]">
              <span className="mt-[1px] flex h-6 w-6 flex-none items-center justify-center rounded-full bg-lane text-ink-2"><Icon name={dealtBy.length ? "split" : a.kind === "student" ? "user" : "users"} size={12} /></span>
              <span className="min-w-0 flex-1 pt-[3px] text-ink-2">
                {a.kind === "branch" ? (
                  <>Only students on the “{a.variant}” path get this card (set up before paths were removed). <button onClick={() => set({ audience: { kind: "all" } })} className="underline underline-offset-2 hover:text-ink">Give it to everyone</button></>
                ) : a.kind === "student" ? (
                  chosen.length || chosenGroups.length ? <>Only <span className="font-medium text-ink">{someLabel}</span> {chosen.length + chosenGroups.length === 1 ? "gets" : "get"} this card.{chosenGroups.length ? (
                    <button onClick={() => setShowReach((v) => !v)} aria-expanded={showReach}
                      className="press ml-1.5 inline-flex h-6 items-center gap-1 rounded-full bg-lane px-2 align-middle text-[11.5px] text-ink-2 hover:bg-black/[0.06] hover:text-ink">
                      {reach} student{reach === 1 ? "" : "s"}<Icon name="chevron" size={10} className={`transition-transform ${showReach ? "rotate-180" : ""}`} />
                    </button>
                  ) : null}
                  {chosenGroups.length > 0 && showReach && (
                    <span className="pop mt-1.5 block rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12px] leading-relaxed text-ink-2">
                      {reach ? reachIds.map((id) => students.find((s) => s.id === id)?.name ?? "A student").join(", ") : "No one is in these groups yet."}
                    </span>
                  )}</>
                    : <span className="text-[#a0561f]">No one gets this card yet: pick who does.</span>
                ) : dealtBy.length ? (
                  <>Students get it from {dealtBy.slice(0, 2).map((w, k) => (
                    <span key={k}>{k ? " or " : ""}<button onClick={() => (onGo ? onGo(w.from) : onTree?.())} className="font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">{w.label}</button></span>
                  ))}{dealtBy.length > 2 ? ` and ${dealtBy.length - 2} more` : ""}.</>
                ) : page ? <span className="text-ink">Everyone</span> : null}
                {a.kind === "all" && !dealtBy.length && !forAll(m, everyCard) && (
                  <button onClick={() => set({ audience: { kind: "student", studentId: "", studentIds: [] } })} className="mt-1 block underline underline-offset-2 hover:text-ink">Choose only some students or groups…</button>
                )}
              </span>
            </div>
            {a.kind === "student" && (
              <div className="mt-2 pl-[34px]">
                {pickableGroups.length > 0 && (
                  <>
                    <p className="mb-1 text-[11.5px] text-ink-3">Groups</p>
                    <div className="mb-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Groups that get this card">
                      {(writes === "group" && pickableGroups.some((g) => g.ref.startsWith(`${m.grouping ?? DEFAULT_GROUPING}~`)) ? pickableGroups.filter((g) => g.ref.startsWith(`${m.grouping ?? DEFAULT_GROUPING}~`) || chosenGroups.includes(g.ref)) : pickableGroups).map((g) => {
                        const on = chosenGroups.includes(g.ref);
                        return (
                          <button key={g.ref} onClick={() => pickSome(chosen, on ? chosenGroups.filter((x) => x !== g.ref) : [...chosenGroups, g.ref])} aria-pressed={on} title={`${g.of}: ${g.n} student${g.n === 1 ? "" : "s"}`}
                            className={`press inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] ${on ? "border-ink bg-ink/[0.04] font-medium" : "border-line text-ink-2 hover:border-line-strong"}`}>
                            <Icon name="users" size={12} />{g.name}{on && <Icon name="check" size={11} />}
                          </button>
                        );
                      })}
                    </div>
                    <p className="mb-1 text-[11.5px] text-ink-3">Students</p>
                  </>
                )}
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Students who get this card">
                  {students.map((s) => {
                    const on = chosen.includes(s.id);
                    return (
                      <button key={s.id} onClick={() => pickSome(on ? chosen.filter((x) => x !== s.id) : [...chosen, s.id], chosenGroups)} aria-pressed={on}
                        className={`press inline-flex h-7 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-[12.5px] ${on ? "border-ink bg-ink/[0.04] font-medium" : "border-line text-ink-2 hover:border-line-strong"}`}>
                        <Avatar name={s.name} size={20} />{s.name}{on && <Icon name="check" size={11} />}
                      </button>
                    );
                  })}
                  {!students.length && <span className="text-[12.5px] text-ink-3">No students yet.</span>}
                </div>
                <button onClick={() => set({ audience: { kind: "all" } })} className="mt-2 text-[12.5px] text-ink-2 underline underline-offset-2 hover:text-ink">Give it to everyone</button>
              </div>
            )}
            </>}
            {page && (
              // How they write it: one page each, one per group, or one for everyone who has the card.
              <div className={inBundle ? "" : "mt-3 border-t border-line pt-3"}>
                <div className="flex flex-wrap items-center gap-2">
                  <span role="radiogroup" aria-label="How they write it" className="inline-flex rounded-lg bg-lane p-0.5">
                    {WRITERS.map(([v, label]) => (
                      <button key={v} role="radio" aria-checked={writes === v} disabled={writes !== v && (begunHere || (v !== "each" && dealtBy.length > 0))} onClick={() => set({ writers: v === "each" ? undefined : v, ...(v === "group" ? { grouping: m.grouping ?? someGroups } : {}) })}
                        className={`press h-7 rounded-md px-3 text-[12.5px] disabled:opacity-40 ${writes === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{label}</button>
                    ))}
                  </span>
                  <span className="min-w-0 flex-1 text-[11.5px] leading-snug text-ink-3">{begunHere ? "Students have started, so this stays." : dealtBy.length ? "Students get this card one by one, so each writes their own." : writes === "each" ? "A page each." : writes === "group" ? "One page per group, written live." : "One page, written live by everyone who has the card."}</span>
                </div>
                {writes === "group" && course && <div className="mt-2.5"><GroupingPicker course={course} value={m.grouping} onPick={(id) => set({ grouping: id })} onChanged={() => onCourseChanged?.()} /></div>}
                {writes === "group" && groupless.length > 0 && <p className="mt-1.5 text-[11.5px] text-warn">{groupless.map((s) => s.name).slice(0, 3).join(", ")}{groupless.length > 3 ? ` and ${groupless.length - 3} more` : ""} {groupless.length === 1 ? "isn’t in a group and writes" : "aren’t in a group and write"} alone.</p>}
                {writes === "group" && partly.length > 0 && <p className="mt-1.5 text-[11.5px] text-warn">Only part of {partly.map((g) => g.name).join(" and ")} {partly.length === 1 ? "has" : "have"} this card.</p>}
              </div>
            )}
</div>}
                      {flowShown === "when" && <div className="grid gap-2.5">
                        {/* Required first (the usual), then Optional; then the date. */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span role="radiogroup" aria-label="Required or optional" className="inline-flex rounded-lg bg-lane p-0.5">
                            {([[false, "Required"], [true, "Optional"]] as const).map(([v, label]) => (
                              <button key={label} role="radio" aria-checked={!!m.optional === v} onClick={() => set({ optional: v || undefined })}
                                className={`press h-7 rounded-md px-3 text-[12.5px] ${!!m.optional === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{label}</button>
                            ))}
                          </span>
                          <span className="min-w-0 flex-1 text-[11.5px] leading-snug text-ink-3">{m.optional ? "Students see it marked Optional. It doesn’t count toward finishing the lesson, catching up, or the certificate." : "Every student does it; it counts toward finishing the lesson."}</span>
                        </div>
                        {/* Retries: handed in once (the usual), or again, up to so many times in all. Cards an earlier
                            answer dealt stay the student's. (lib/retries.ts) */}
                        {retriable(m, lesson.modules) && (
                          <div className="flex min-h-8 flex-wrap items-center gap-2 border-t border-line pt-2.5">
                            <span role="radiogroup" aria-label="Retries" className="inline-flex rounded-lg bg-lane p-0.5">
                              {([[false, "No retries"], [true, "Allow retries"]] as const).map(([v, label]) => (
                                <button key={label} role="radio" aria-checked={(triesFor(m) > 1) === v} onClick={() => set(v ? { attempts: triesFor(m) > 1 ? m.attempts : 2 } : { attempts: undefined, scoring: undefined })}
                                  className={`press h-7 rounded-md px-3 text-[12.5px] ${(triesFor(m) > 1) === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{label}</button>
                              ))}
                            </span>
                            <span aria-hidden={triesFor(m) < 2} className="inline-flex items-center gap-[7px] whitespace-nowrap text-[12.5px] text-ink-3 transition-[max-width,opacity,transform] duration-[450ms] ease-[cubic-bezier(.22,1,.36,1)]"
                              style={triesFor(m) > 1 ? { maxWidth: 200, opacity: 1 } : { maxWidth: 0, opacity: 0, transform: "translateX(-6px)", pointerEvents: "none" }}>
                              × <TriesWheel value={triesFor(m)} disabled={triesFor(m) < 2} onChange={(n) => set({ attempts: n })} /> <span>times</span>
                            </span>
                          </div>
                        )}
                        <div className="border-t border-line pt-2.5">
            <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-1 text-[12.5px]">
              {/* No due date is the default: picked until a date is set. */}
              <button onClick={() => set({ due: undefined, dueTime: undefined })} aria-pressed={!m.due}
                className={`press inline-flex h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-[12px] ${!m.due ? "border-ink bg-ink/[0.04] font-medium" : "border-line text-ink-2 hover:border-line-strong"}`}>{meeting ? "No date yet" : "No due date"}</button>
              {/* A date, typed or picked; the calendar button opens the whole course's calendar to pick it from. */}
              <span className={`inline-flex h-8 items-center overflow-hidden rounded-[10px] border bg-white ${m.due ? "border-ink" : "border-line"}`}>
                <input type="date" value={m.due ?? ""} onChange={(e) => set({ due: e.target.value || undefined })} aria-label="Due date" className="h-full w-[112px] bg-transparent pl-2 text-[12.5px] outline-none [&::-webkit-calendar-picker-indicator]:hidden" />
                {course && (
                  <button onClick={() => setCalendar(true)} aria-label="Open the calendar" title="Pick from the course calendar"
                    className="press grid h-full w-8 place-items-center border-l border-line text-ink-2 hover:bg-lane hover:text-ink"><Icon name="calendar" size={13} /></button>
                )}
              </span>
              {/* A meeting has a time too: it shows on students' cards and in the calendar. */}
              {meeting && m.due && (
                <input type="time" value={m.dueTime ?? ""} onChange={(e) => set({ dueTime: e.target.value || undefined })} aria-label="Meeting time"
                  className={`field h-8 w-[104px] py-0 text-[12.5px] ${m.dueTime ? "!border-ink" : ""}`} />
              )}
              {meeting && <span className="basis-full text-[11.5px] text-ink-3">This card has a {meeting} link, so its date is the meeting’s: students see when to join, and it’s in the calendar.</span>}
              {calendar && course && <DueCalendar course={course} moduleId={m.id} cardTitle={m.title} due={m.due} onPick={(day) => set({ due: day })} onClose={() => setCalendar(false)} />}
            </div>

</div>
                      </div>}
                      {flowShown === "teachers" && (
                        <div>
                          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Teachers who give feedback on this card">
                            <button onClick={() => set({ reviewers: undefined, teacherFeedback: undefined })} aria-pressed={!noTeacher && !reviewers.length}
                              className={`press inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] ${!noTeacher && !reviewers.length ? "border-ink bg-ink/[0.04] font-medium" : "border-line text-ink-2 hover:border-line-strong"}`}>{teachers.length > 1 ? "All teachers" : "You"}{!noTeacher && !reviewers.length && <Icon name="check" size={11} />}</button>
                            {(teachers.length > 1 ? teachers : []).map((t) => {
                              const on = !noTeacher && reviewers.includes(t.email);
                              return (
                                <button key={t.email} title={t.email} aria-pressed={on}
                                  onClick={() => { const next = on ? reviewers.filter((x) => x !== t.email) : [...(noTeacher ? [] : reviewers), t.email]; set({ reviewers: next.length && next.length < teachers.length ? next : undefined, teacherFeedback: undefined }); }}
                                  className={`press inline-flex h-7 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-[12.5px] ${on ? "border-ink bg-ink/[0.04] font-medium" : "border-line text-ink-2 hover:border-line-strong"}`}>
                                  <Avatar name={t.name} size={20} />{mine(t.email)}{on && <Icon name="check" size={11} />}
                                </button>
                              );
                            })}
                            <button onClick={() => set({ teacherFeedback: false, reviewers: undefined })} aria-pressed={noTeacher}
                              className={`press inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] ${noTeacher ? "border-ink bg-ink/[0.04] font-medium" : "border-line text-ink-2 hover:border-line-strong"}`}>No one{noTeacher && <Icon name="check" size={11} />}</button>
                          </div>
                          <p className="mt-2 text-[11.5px] text-ink-3">{noTeacher
                            ? (m.aiFeedback && ai) || (peerOn && m.peers === "comment") ? "No teacher gives feedback here: nothing waits for you, and handing it in finishes the card. You can still answer anything you see." : "No one gives feedback on this card: handing it in finishes it. You can still answer anything you see."
                            : teachers.length <= 1 ? "You get the red dot and the Handed in notes for this card." : reviewers.length ? `Only ${reviewers.map(mine).join(" and ")} get${reviewers.length === 1 && mine(reviewers[0]) !== "You" ? "s" : ""} the red dot and the Handed in notes for this card. Any teacher can still answer.` : "Every teacher of the course gets the red dot and the Handed in notes for this card."}</p>
                        </div>
                      )}
                      {flowShown === "ai" && <AiAssistant m={m} set={set} connected={!!ai} course={course?.title} />}
                      {flowShown === "peers" && peerOn && (
                        <div className="text-[12.5px] text-ink-2">
                          {/* Which classmates, first; then one sentence says when they see pages and what each gives. */}
                          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Classmates who give feedback">
                            {([["none", "No one"], ["all", fewGetIt ? "Everyone who got this card" : "Everyone"], ...(fewGetIt ? [["class", "Everyone"] as const] : []), ...(writes === "each" ? [["group", "Their group"] as const] : []), ["some", "Some students"]] as const).map(([v, label]) => (
                              <button key={v} role="radio" aria-checked={peersWho === v} onClick={() => pickPeers(v)}
                                className={`press inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 ${peersWho === v ? "border-ink bg-ink/[0.04] font-medium text-ink" : "border-line text-ink-2 hover:border-line-strong"}`}>{label}{peersWho === v && <Icon name="check" size={11} />}</button>
                            ))}
                          </div>
                          {peersWho === "group" && writes === "each" && course && <div className="mt-2.5"><GroupingPicker course={course} value={m.grouping} onPick={(id) => set({ grouping: id })} onChanged={() => onCourseChanged?.()} /></div>}
                          {peersWho === "some" && (
                            <div className="mt-2.5 flex max-h-40 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="Students who give feedback">
                              {students.filter((s) => haveIt.includes(s.id)).map((s) => {
                                const on = peersBy.includes(s.id);
                                return (
                                  <button key={s.id} aria-pressed={on} onClick={() => set({ peersBy: on ? peersBy.filter((x) => x !== s.id) : [...peersBy, s.id] })}
                                    className={`press inline-flex h-7 items-center gap-1.5 rounded-full border pl-1 pr-2.5 ${on ? "border-ink bg-ink/[0.04] font-medium text-ink" : "border-line text-ink-2 hover:border-line-strong"}`}>
                                    <Avatar name={s.name} size={20} />{s.name}{on && <Icon name="check" size={11} />}
                                  </button>
                                );
                              })}
                              {!haveIt.length && <span className="text-ink-3">No students yet.</span>}
                            </div>
                          )}
                          {peersWho === "some" && !peersBy.length && haveIt.length > 0 && <p className="mt-2 text-[11.5px] text-warn">No one gives feedback yet: pick who does.</p>}
                          {peersWho !== "none" && (
                            <p className="mt-3 border-t border-line pt-3 leading-[2]">
                              They see {peersWho === "some" ? "everyone’s" : "each other’s"} {writes === "group" ? "groups’ pages" : "pages"}{" "}
                              {m.peers === "see" ? "after they hand in" : <WordMenu label="When they see pages" value={m.peersNow ? "now" : "after"} options={[["now", "right away"], ["after", "after they hand in"]]} onPick={(v) => set({ peersNow: v === "now" || undefined })} />}
                              {m.peers === "see" ? <>{" "}and only look.</> : "."}
                            </p>
                          )}
                          {peersWho === "class" && <p className="mt-2 text-[11.5px] text-ink-3">Classmates who didn’t get this card find it on their board once someone hands in, to read their pages and give feedback. They don’t write on it.</p>}
                          {peersWho !== "none" && m.peers !== "see" && <PeerFeedback m={m} set={set} />}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
          </>}

          {tab === "feedback" && (
            <div className="space-y-6">
              {/* (A poll or a sign-up has no right answer: nothing to grade. Nor has a card an anonymous poll deals: whose
                  work it is isn't shown.) */}
              {!m.poll && !(course && anonFollowUps(course).has(m.id)) && <GradeSetting grade={m.grade} auto={kind === "group" || !!m.questions?.length} checks={!!m.questions?.length && openAnswers(m)} onChange={(g) => set({ grade: g })}
                below={kind === "group" && scoreCount(m, lesson.modules) > 0 ? (parentOf(lesson.modules).has(m.id) ? (
                  <p className="text-[12px] text-ink-3">Attempts are set on the bundle this one is in.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    {/* (How many tries: Access → Due.) */}
                    <span className="text-ink-2">{triesSaid(m)}{triesFor(m) > 1 ? ": counts" : " (set in Access → Due)"}</span>
                    {triesFor(m) > 1 && <Seg value={m.scoring === "average" ? "average" : "best"} options={[["best", "Best try"], ["average", "Average"]]} onPick={(v) => set({ scoring: v === "average" ? "average" : undefined })} />}
                  </div>
                )) : undefined}
                others={everyCard.reduce((t, c) => t + (c.id !== m.id && c.grade?.weight ? c.grade.weight : 0), 0)} />}
              {course && progress && <CardWork course={course} m={m} progress={progress} choices={choices} onCard={(patch) => set(patch)} onAnswers={() => setTab("answers")} onChanged={() => void onCourseChanged?.()} />}
            </div>
          )}

          {tab === "access" && older.length > 0 && (
            <p className="px-1 text-[12px] text-ink-3">
              Older settings on this card still apply: {older.join(" · ")}.{" "}
              <button onClick={() => set(clearOlder(m))} className="underline underline-offset-2 hover:text-ink">Clear them</button>
            </p>
          )}
        </div>
      </div>
      </div>
      </div>
      {versionsShown && (
        <div className="flex-none bg-white px-4 pt-2.5 sm:px-6">
          {m.versions!.at === m.versions!.picked
            ? <p data-version-picked className="flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-[#c9cde9] bg-[#f6f7fd] text-[13px] font-semibold text-[#3a4290]"><Icon name="check" size={14} /> Picked: this is the one on the map</p>
            : <button type="button" data-version-pick onClick={() => put(pickShown(m))} data-olive="Pick this one: this version becomes the card on the map"
                className="press h-10 w-full rounded-[10px] bg-[#4b56a8] text-[13.5px] font-semibold text-white hover:bg-[#3f4996]">Pick this one instead</button>}
        </div>
      )}
      <div className="flex flex-none items-center justify-end gap-2 border-t border-line bg-white px-4 py-2.5 sm:px-6">
        {versionsShown && <>
          <button type="button" onClick={() => put(dropShown(m))} data-olive="Delete this version: only this version goes; the card and its other versions stay"
            className="press flex h-9 items-center gap-1.5 rounded-lg px-2 text-[12.5px] text-bad hover:bg-bad/[0.06]"><Icon name="trash" size={13} /> Delete this version</button>
          <span className="flex-1" />
        </>}
        {inZone ? <>
          <span className="min-w-0 flex-1 truncate text-[12px] text-ink-3">In The Zone: changes stay here until it’s placed</span>
          <button onClick={onClose} data-zone-hold className="btn press h-9 min-w-[5.5rem] justify-center bg-[#a0561f] px-5 font-medium text-white hover:bg-[#8a4818]">Hold</button>
        </> : library ? <>
          <span className="min-w-0 flex-1 truncate text-[12px] text-ink-3">{dirty ? "Not kept yet" : ""}</span>
          {dirty ? <button onClick={() => void onUpdate?.()} className="btn btn-dark press h-9 min-w-[5rem] justify-center px-5">Update</button>
            : <button onClick={onClose} className="btn btn-dark press h-9 min-w-[5rem] justify-center px-5">Done</button>}
        </> : <>
        {fresh && <button data-olive="Hold: keeps this new card from students; it waits on the map until you press Deal" onClick={onKeep} disabled={!heldNow} aria-pressed={holding} title={holding ? "Students don’t have this. It’s kept until you deal it." : undefined}
          className={`btn press h-9 min-w-[5.5rem] justify-center px-4 disabled:opacity-40 ${holding ? "bg-[#a0561f]/10 font-medium text-[#8a4818]" : "btn-ghost"}`}>{holding ? "Holding" : "Hold"}</button>}
        <button onClick={async () => {
            // A new card with nothing on it yet: dealt by mistake, more likely than not. Ask first.
            if (fresh && blankCard(m) && !(await ask({ title: `Deal ${!m.title ? "this card" : /[“”"]/.test(m.title) ? m.title : `“${m.title}”`} with nothing on it?`, body: "It has no words, pictures or questions of its own yet. Students would get an empty card.", confirm: "Deal it anyway" }))) return;
            // Dealt to no one, it would only look dealt: pick who gets it first.
            if (!whoWarn) return onDeal();
            setTab("access");
            if (flowPicked !== "who") toggleFlow("who");
            toast("Pick who gets this card first", { icon: "users", tone: "plain" });
          }} disabled={!heldNow} data-card-update={fresh ? "deal" : heldNow ? "update" : undefined} data-olive={fresh ? "Deal: gives this new card to students now" : "Update: students get the card as it is now; until then they keep the old one"} className="btn btn-dark press h-9 min-w-[5rem] justify-center px-5 disabled:opacity-40">{fresh ? "Deal" : heldNow ? "Update" : "Dealt"}</button>
        </>}
      </div>
      {previewing && railGroup && <BundlePreview bundle={railGroup} cards={lesson.modules} start={inBundle ? m.id : undefined} onClose={() => setPreviewing(false)} />}
      {editing && <ImageEditor source={editing.url} title={`Edit ${editing.name || "picture"}`} onKeep={(f) => saveEdited(editing, f)} onCancel={() => setEditing(null)} />}
      {viewing && <MediaLift a={viewing.a} title={viewing.a.name || m.title} from={viewing.from} open={viewing.open} onClose={() => setViewing((v) => v && { ...v, open: false })} onGone={() => setViewing(null)} />}
    </div>
    </div>
    </div>,
    document.body,
  );
}

/** A YouTube link's still. */
const still = (x: Attachment) => { const id = x.kind === "link" ? /\/embed\/([\w-]{6,})/.exec(videoEmbed(x.url)?.src ?? "")?.[1] : undefined; return id && /youtu/.test(x.url) ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : undefined; };

/** A step on Access's road: a label and its current value; one that has settings opens them when pressed. */
function FlowStep({ order, label, value, icon, warn, card, open, onClick }: { order: number; label: string; value: string | string[]; icon?: string; warn?: boolean; card?: boolean; open?: boolean; onClick?: () => void }) {
  // Several parts: one a line, each with a dot (Due: Required / 2 tries / No due date).
  const lines = (Array.isArray(value) ? value : value.split(" · ")).filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
  const body = (
    <>
      <span className="min-w-0 flex-1 text-left">
        {/* A small icon by the step's name (each step has one), not a big one beside it: the steps line up. */}
        <span className="flex items-center gap-1 text-[11px] text-ink-3">{icon && <Icon name={icon} size={11} className="flex-none" />}{label}</span>
        {lines.length > 1 ? lines.map((x, i) => (
          <span key={i} className={`flex items-center gap-1.5 text-[13px] font-medium leading-[1.45] ${warn ? "text-[#a0561f]" : "text-ink"}`}><span aria-hidden="true" className="h-1 w-1 flex-none rounded-full bg-[#9a9a95]" /><span className="truncate">{x}</span></span>
        )) : <span className={`block truncate text-[13px] font-medium ${warn ? "text-[#a0561f]" : "text-ink"}`}>{lines[0]}</span>}
      </span>
      {onClick && <Icon name="chevron" size={11} className={`flex-none text-ink-3 transition-transform ${open ? "rotate-180" : "-rotate-90 md:rotate-0"}`} />}
    </>
  );
  const cls = `flex min-w-0 items-center gap-2.5 rounded-xl border bg-white px-3 py-2 md:max-w-[15rem] ${card ? "border-[#a0561f]/60 shadow-[0_12px_20px_-16px_rgba(160,86,31,0.7)]" : "border-line"} ${open ? "!border-ink shadow-[0_0_0_3px_rgba(27,27,26,0.08)]" : ""}`;
  return onClick
    ? <button style={{ order }} onClick={onClick} aria-expanded={!!open} className={`press ${cls} hover:border-line-strong`}>{body}</button>
    : <div style={{ order }} className={cls}>{body}</div>;
}

/** A card drawn small (its suit, a strip of art, its title) with a tab on top: the answer or score that links it. */
function MiniCard({ card, unit, tab, tone, said, label, on, onClick }: { card?: Module; unit?: "lesson" | "week"; tab: string; tone: string; said?: string; label?: string; on: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-expanded={on} aria-label={`${label ? `${label}: ` : ""}${card?.title || "Untitled card"}, ${/^\d/.test(tab) ? `score ${tab}` : `answer ${tab}`}`} title={said ? `${tab}: ${said}` : tab}
      className={`press group relative block min-w-0 rounded-[9px] text-left transition-[box-shadow,transform] duration-200 ${on ? "shadow-[0_0_0_2px_#1b1b1a,0_10px_20px_-12px_rgba(20,20,18,0.5)]" : "hover:-translate-y-0.5 hover:shadow-[0_10px_20px_-12px_rgba(20,20,18,0.45)]"}`}>
      <span className="absolute -top-2 right-2 z-[2] h-4 rounded-full px-1.5 font-mono text-[9.5px] font-semibold leading-4 text-white shadow-[0_1px_2px_rgba(0,0,0,0.2)]" style={{ background: tone }}>{tab}</span>
      {card && unit ? <span className="flex aspect-[5/7] w-full flex-col items-center justify-center gap-1.5 rounded-[9px] border border-line bg-white px-1.5 text-center"><Icon name={unit === "week" ? "calendar" : "layers"} size={18} className="text-[#4b56a8]" /><span className="line-clamp-4 text-[10.5px] font-medium leading-snug text-ink">{card.title}</span></span> : card ? <ScaledFace m={card} /> : <span className="block aspect-[5/7] w-full rounded-[9px] border border-dashed border-line-strong" />}
    </button>
  );
}

/** A card's real face (as students see it in their hand), drawn at its usual size and scaled to fit: a true small card. */
function ScaledFace({ m }: { m: Module }) {
  const box = useRef<HTMLSpanElement>(null);
  const { w, h } = CARD_SIZE.deck;
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setScale(e.contentRect.width / w));
    ro.observe(el);
    return () => ro.disconnect();
  }, [w]);
  return (
    <span ref={box} className="relative block aspect-[5/7] w-full overflow-hidden rounded-[9px]" aria-hidden="true">
      <span className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: w, height: h, transform: `scale(${scale})` }}><CardFace m={m} /></span>
    </span>
  );
}

/** The line between two steps: down on a phone, across on a wide window. */
function FlowArrow({ order }: { order: number }) {
  return (
    <span style={{ order }} aria-hidden="true" className="relative mx-auto block h-4 w-px bg-line-strong md:mx-1.5 md:h-px md:w-auto md:self-center">
      <span className="absolute -bottom-px left-1/2 -translate-x-1/2 border-x-[4px] border-t-[5px] border-x-transparent border-t-line-strong md:bottom-auto md:left-auto md:-right-px md:top-1/2 md:-translate-y-1/2 md:translate-x-0 md:border-y-[4px] md:border-l-[5px] md:border-r-0 md:border-y-transparent md:border-l-line-strong md:border-t-transparent" />
    </span>
  );
}

/** An opened small card on Access, in two columns: when it's dealt (the answer's words, on which card) and what's on
 *  the card: its words, its video (to play right here), a picture, its questions. In full while it fits the window,
 *  faded out at the window's end when it doesn't. */
function PeekDetails({ cond, said, on, question, card, onEdit }: { cond: string; said?: string; on: string; question?: string; card?: Module; onEdit: () => void }) {
  const score = /^\d/.test(cond);
  const box = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [max, setMax] = useState(260);
  const [cut, setCut] = useState(false);
  const body = card?.body;
  useLayoutEffect(() => {
    const el = box.current, inner = words.current, scroll = el?.closest<HTMLElement>("[data-editor-scroll]");
    if (!el || !inner || !scroll) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
      // Room left for the paddings under it. A phone's window scrolls anyway: there, up to most of a screen.
      const room = Math.max(160, Math.floor(scroll.clientWidth < 640 ? scroll.clientHeight - 200 : scroll.clientHeight - top - 80));
      setMax(room);
      setCut(inner.offsetHeight > room + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scroll); ro.observe(inner);
    return () => ro.disconnect();
  }, [body, question, card]);
  // What's on it: a video or picture first (the card's own, as students see it), then its words, then its questions.
  const media = (card?.attachments ?? []).find((a) => a.kind === "video" || a.kind === "image" || (a.kind === "link" && !!videoEmbed(a.url)));
  const embed = media?.kind === "link" ? videoEmbed(media.url, media.start, media.end) : null;
  const qs = (card?.questions ?? []).filter((q) => q.text.trim() || q.options.some((o) => o.trim()));
  const empty = !media && !body?.replace(/<[^>]+>/g, "").trim() && !qs.length && !question;
  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-5">
        <div className="min-w-0">
          <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">When</div>
          {/* What the answer says is what matters; which letter, and on which card, come under it. */}
          <div className="text-[15px] font-medium leading-snug">{score ? `A score of ${cond}` : said ? `“${said}”` : `Answer ${cond}`}</div>
          <div className="mt-1 truncate text-[12px] text-ink-3">{score ? "" : `Answer ${cond} · `}on {on || "Untitled card"}</div>
        </div>
        <div className="min-w-0 sm:border-l sm:border-line sm:pl-5">
          <div className="mb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">On the card</div>
          <div ref={box} style={{ maxHeight: max }} className="relative overflow-hidden" data-peek-body>
            <div ref={words} className="grid gap-2">
              {media?.kind === "video" && <video src={media.url} controls playsInline preload="metadata" className="max-h-52 w-full rounded-lg bg-black" />}
              {embed && <iframe src={embed.src} title={media?.name || "Video"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="aspect-video w-full rounded-lg bg-black" />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {media?.kind === "image" && <img src={media.url} alt={media.name ?? ""} className="max-h-52 w-full rounded-lg object-cover" />}
              {question && !qs.length && <div className="text-[13px] font-medium leading-snug">{question}</div>}
              {body?.trim() && <div className="text-[12.5px] leading-relaxed text-ink-2"><RichText text={body} className="[&>*]:!my-0 space-y-1.5" /></div>}
              {qs.map((q) => (
                <div key={q.id} className="text-[12.5px]">
                  {q.text.trim() && <div className="mb-1 font-medium leading-snug text-ink">{q.text}</div>}
                  <ul className="grid gap-0.5">
                    {q.options.map((o, i) => (
                      <li key={i} className={`flex items-center gap-1.5 ${o.trim() === said ? "font-medium text-ink" : "text-ink-2"}`}>
                        <span className="grid h-4 w-4 flex-none place-items-center rounded bg-lane font-mono text-[9.5px] text-ink-3">{String.fromCharCode(65 + i)}</span>{o || "…"}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {empty && <div className="text-[12.5px] text-ink-3">Nothing on this card yet.</div>}
            </div>
            {cut && <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#fafaf9] to-transparent" />}
          </div>
        </div>
      </div>
      <span className="flex justify-end"><button onClick={onEdit} className="btn btn-dark press h-7 px-2.5 text-[12px]">Edit this card</button></span>
    </div>
  );
}

/** How a card's window was left: its tab, the Access step or small card open. */
/**
 * A card still called what it was called when it was made ("New Content card"), or nothing, that now has a video: it
 * takes the video's name (a YouTube video's title, an uploaded file's name without its ending). A title the teacher
 * wrote is theirs.
 */
export function videoTitled(m: Module): Module {
  if (m.title.trim() && !/^New [\w ]+ card$/i.test(m.title.trim())) return m;
  const v = (m.attachments ?? []).find((a) => a.kind === "video" || (a.kind === "link" && !!videoEmbed(a.url)));
  const name = v?.name?.replace(/\.(mp4|mov|webm|m4v|mkv|avi)$/i, "").trim();
  return name ? { ...m, title: name.slice(0, 120) } : m;
}

export type EditorView = { tab: "details" | "answers" | "feedback" | "access"; flow: null | "who" | "when" | "peers" | "teachers" | "from" | "next" | "ai"; nextSel: string | null; fromPeek: number };

/** One part of a card. */
function Panel({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section data-sec={title} className="rounded-xl border border-line bg-white px-4 py-3.5">
      {title && <h3 className="mb-2.5 text-[13px] font-medium">{title}</h3>}
      {children}
    </section>
  );
}


/** "2026-12-04" as "Fri, Dec 4". */
function shortDay(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** A Choices card's questions: each has one right answer, several, or is a vote (none). */
function QuestionsEditor({ m, live, onChange, cards = [], onTree, onGo, anyone = true, onAnon, anonKept = false }: { m: Module; live?: Module; onChange: (patch: Partial<Module>) => void; cards?: Module[]; onTree?: () => void; onGo?: (id: string) => void; /** Real students in the course (else nothing to warn about for them). */ anyone?: boolean; /** Make the card's votes anonymous, or not. */ onAnon?: (v: boolean) => void; /** Students have voted anonymously: it stays so. */ anonKept?: boolean }) {
  // A card that's only one vote is a poll (kept on the card); here each question says what it is.
  const questions: Question[] = (m.questions?.length ? m.questions : [{ id: `${m.id}-q`, text: "", options: ["", ""] }]).map((q) => (m.poll ? { ...q, poll: true } : q));
  const put = (list: Question[]) => onChange(list.length === 1 && list[0].poll
    ? { poll: true, questions: [{ ...list[0], poll: undefined }], bands: undefined, attempts: undefined, scoring: undefined }
    : { poll: undefined, signup: undefined, questions: list });
  // What a question had before it was made open, in case it's made something else again.
  const had = useRef<Record<string, Question>>({});
  const set = (id: string, patch: Partial<Question>) => put(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  /** Whether students may hand in without answering this one question (every question needs an answer unless ticked). */
  const canSkip = (q: Question) => (
    <label title="This question only: students can hand in the card without answering it" data-can-skip
      className="ml-auto flex flex-none cursor-pointer select-none items-center gap-1.5 pl-3 text-[12px] font-normal text-ink-3 hover:text-ink-2">
      <input type="checkbox" checked={!!q.optional} onChange={(e) => set(q.id, { optional: e.target.checked || undefined })} className="h-3.5 w-3.5 accent-[#5f5f5c]" />Can skip
    </label>
  );
  /** A vote's: the card's votes anonymous (the whole card, so every vote question shows the same box). */
  // (Not with Make groups from the answers: who's in which group would show who voted what.)
  const anonOff = (anonKept && !!m.anonymous) || (!!m.signup && !m.anonymous);
  const anonBox = (q: Question) => onAnon && q.poll && (
    <label title={anonKept ? "Students have voted anonymously, so it stays anonymous" : m.signup ? "The answers make groups, and the groups show who picked what" : "No one sees who voted what, you included: only the counts"} data-anon
      className={`flex flex-none select-none items-center gap-1.5 pl-3 text-[12px] font-normal text-ink-3 ${anonOff ? "cursor-not-allowed" : "cursor-pointer hover:text-ink-2"}`}>
      <input type="checkbox" checked={!!m.anonymous} disabled={anonOff} onChange={(e) => onAnon(e.target.checked)} className="h-3.5 w-3.5 accent-[#5f5f5c] disabled:opacity-40" />Anonymous
    </label>
  );
  async function drop(q: Question) {
    const left = questions.filter((x) => x.id !== q.id);
    // What it dealt (or the score, if there's no score any more) would have nothing dealing it.
    const loose = deals(q) || (m.bands?.some((b) => b.next) && left.filter((x) => !x.poll).length < 2);
    if (loose && anyone && !(await ask({ title: "Delete this question?", body: "Cards it deals will go to everyone, unless something else deals them.", confirm: "Delete", danger: true }))) return;
    put(left);
  }
  async function makeOpen(q: Question) {
    if (deals(q) && anyone && !(await ask({ title: "Make this an open answer?", body: "Everyone writes something different, so its answers can’t deal cards. Cards they deal will go to everyone, unless something else deals them.", confirm: "Make it open" }))) return;
    had.current[q.id] = q;
    put(questions.map((x) => (x.id === q.id ? { id: q.id, kind: "open", text: q.text, options: [] } : x)));
  }
  const add = (e: React.MouseEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.parentElement;
    put([...questions, { id: uid("q-"), text: "", options: ["", ""] }]);
    requestAnimationFrame(() => [...(box?.querySelectorAll<HTMLInputElement>("input[data-question]") ?? [])].at(-1)?.focus());
  };
  return (
    <div className="space-y-2.5">
      {questions.map((q, qi) => {
        const short = q.kind === "short";
        const multi = q.kind === "multi";
        const ordered = q.kind === "order";
        const vote = !!q.poll, open = q.kind === "open";
        return (
          <div key={q.id} data-options className="rise rounded-xl border border-line p-3">
            <div className="flex items-center gap-2">
              {questions.length > 1 && <span className="mono w-5">{String(qi + 1).padStart(2, "0")}</span>}
              <input value={q.text} onChange={(e) => set(q.id, { text: e.target.value })} placeholder={questions.length > 1 ? "Question" : "Question (leave empty to use the title)"} aria-label={`Question ${qi + 1}`} data-question className="field" />
              {questions.length > 1 && <button onClick={() => void drop(q)} aria-label={`Delete question ${qi + 1}`} className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={14} /></button>}
            </div>
            {/* One right answer, several, or a vote. (Put in order and Short answer aren't offered any more; a card that has one keeps it.) */}
            <div className="mt-2 pl-7">
              <Seg value={vote ? "vote" : q.kind ?? "choice"} options={[["choice", "One answer"], ["multi", "Several"], ["vote", "Vote"], ["open", "Open"], ...(ordered ? [["order", "Order"] as [string, string]] : []), ...(short ? [["short", "Short answer"] as [string, string]] : [])]}
                onPick={(v) => { if (v === (vote ? "vote" : q.kind ?? "choice")) return; if (v === "open") return void makeOpen(q); const was = had.current[q.id]; const base = open && was ? { ...was, id: q.id, text: q.text } : q; set(q.id, {
                  accept: undefined, options: base.options.length ? base.options : ["", ""],
                  ...(v === "vote" ? { poll: true, kind: undefined, answer: undefined, answerSet: undefined, explain: undefined }
                    : v === "multi" ? { poll: undefined, kind: "multi", answerSet: base.answerSet ?? (base.answer !== undefined ? [base.answer] : []) }
                    : { poll: undefined, kind: undefined, answer: base.answer ?? base.answerSet?.[0] }),
                  ...(open ? { ...(was?.next ? { next: was.next } : {}), ...(was?.explain ? { explain: was.explain } : {}) } : {}),
                }); }} />
            </div>
            <div className="pl-7"><MathPreview text={[q.text, ...(short ? [] : q.options)].filter((x) => x.trim()).join("  ·  ")} /></div>
            {/* What a Google Form brought: shown only on a question that has it. */}
            {(q.grid || q.scale) && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-7 text-[11.5px] text-ink-2">
                {q.grid && <span className="chip h-6 bg-lane px-2" title="Shown to students as a row of a table, with the rows next to it">Row of “{q.grid}”</span>}
                {q.scale && <span className="chip h-6 bg-lane px-2" title="Shown to students as a row of numbers">Scale{q.scale.low || q.scale.high ? ` · ${q.scale.low ?? ""} → ${q.scale.high ?? ""}` : ""}</span>}
              </div>
            )}
            {open ? (
              <div className="mt-2 pl-7">
                <div className="mb-1 flex justify-end">{canSkip(q)}</div>
                <div className="rounded-lg border border-dashed border-line-strong px-3 py-2 text-[12.5px] text-ink-3">
                  {q.input === "date" ? "Students pick a date." : q.input === "time" ? "Students pick a time." : q.input === "number" ? "Students write a number." : q.input === "file" ? "Students add a file." : "Students write their answer."}
                  {q.collect ? <> Nothing to check: it’s collected. <button onClick={() => set(q.id, { collect: undefined })} className="underline underline-offset-2 hover:text-ink">Check it instead</button></> : " You say whether it’s right."}
                </div>
              </div>
            ) : short ? (
              <div className="mt-2 pl-7">
                <input value={(q.accept ?? []).join(", ")} onChange={(e) => set(q.id, { accept: e.target.value.split(",").map((x) => x.trimStart()) })}
                  placeholder="Accepted answers, separated by commas" aria-label={`Accepted answers for question ${qi + 1}`} className="field h-8 border-ok/40 py-0" />
                <p className="mt-1 flex items-center text-[11.5px] text-ink-3">Capitals, spaces, and punctuation are ignored when checking.{canSkip(q)}</p>
              </div>
            ) : (
              <>
                {ordered && <p className="mt-2 pl-7 text-[11.5px] text-ink-3">Write the items in the correct order. Students see them mixed up.</p>}
                <div className="mt-2 space-y-1.5 pl-7">
                  {q.options.map((opt, oi) => {
                    const correct = vote ? false : multi ? q.answerSet?.includes(oi) : !ordered && q.answer === oi;
                    return (
                      <div key={oi}>
                      <label className="flex items-center gap-2">
                        {vote ? <span className="mono w-4 flex-none text-center text-ink-3">{String.fromCharCode(65 + oi)}</span> : ordered ? <span className="mono w-4 flex-none text-center">{oi + 1}</span>
                          : multi ? <input type="checkbox" checked={!!correct} onChange={() => set(q.id, { answerSet: correct ? (q.answerSet ?? []).filter((x) => x !== oi) : [...(q.answerSet ?? []), oi] })} aria-label={`Option ${oi + 1} is correct`} className="accent-[#247b46]" />
                          : <input type="radio" name={`ans-${q.id}`} checked={q.answer === oi} onChange={() => set(q.id, { answer: oi })} onClick={() => { if (q.answer === oi) set(q.id, { answer: undefined }); }} title={q.answer === oi ? "Press again: no right answer" : undefined} aria-label={`Option ${oi + 1} is correct`} className="flex-none accent-[#247b46]" />}
                        <input value={opt} onChange={(e) => set(q.id, { options: q.options.map((o, k) => (k === oi ? e.target.value : o)) })} placeholder={ordered ? `Step ${oi + 1}` : `Option ${oi + 1}`} aria-label={`Option ${oi + 1}`} className={`field h-8 min-w-0 flex-1 py-0 ${correct ? "border-ok/50" : ""}`} />
                        {/* The right answer says so in words, not only with a filled circle. */}
                        {correct && <span className="chip h-6 flex-none gap-1 bg-ok/10 px-2 text-[11px] font-medium text-ok"><Icon name="check" size={11} />Right</span>}
                        {q.options.length > 2 && (
                          <button onClick={() => set(q.id, { options: q.options.filter((_, k) => k !== oi), answer: q.answer !== undefined && q.answer > oi ? q.answer - 1 : q.answer === oi ? undefined : q.answer, answerSet: q.answerSet?.filter((x) => x !== oi).map((x) => (x > oi ? x - 1 : x)), next: q.next?.filter((_, k) => k !== oi) })} aria-label={`Remove option ${oi + 1}`} className="text-ink-3 hover:text-bad"><Icon name="x" size={12} /></button>
                        )}
                      </label>
                      {!ordered && <Dealt ids={targetsOf(q, oi)} was={(() => { const lq = live?.questions?.find((x) => x.id === q.id); return lq ? targetsOf(lq, oi) : []; })()}
                        cardOf={(id) => cards.find((c) => c.id === id)} onGo={onGo} onTree={onTree}
                        onUnlink={(id) => { const next = [...(q.next ?? [])]; next[oi] = slotOf(targetsOf(q, oi).filter((x) => x !== id)); set(q.id, { next: next.some((x) => x != null) ? next : undefined }); }}
                        onGlue={(id) => { const next = [...(q.next ?? [])]; while (next.length <= oi) next.push(null); next[oi] = slotOf([...targetsOf(q, oi), id]); set(q.id, { next }); }} />}
                      </div>
                    );
                  })}
                </div>
                <div className="ml-6 mt-1 flex flex-wrap items-center gap-1">
                  {q.options.length < 6 && (
                    <button onClick={(e) => { focusNewOption(e.currentTarget); set(q.id, { options: [...q.options, ""] }); }} className="btn btn-quiet press h-7 px-2 text-[12px]"><Icon name="plus" size={12} /> Option</button>
                  )}
                  <span className="ml-auto flex items-center">{anonBox(q)}{canSkip(q)}</span>
                </div>
              </>
            )}
            {/* None marked is fine: it's a question without one. */}
            {!vote && !open && !ordered && !short && !hasKey(q) && q.options.some((o) => o.trim()) && <p data-not-graded className="mt-2 pl-7 text-[12px] text-ink-3">No right answer marked, so this isn’t graded.</p>}
            {!vote && !open && (ordered || short || hasKey(q) || !!q.explain) && <div className="mt-2 pl-7">
              <input value={q.explain ?? ""} onChange={(e) => set(q.id, { explain: e.target.value || undefined })}
                placeholder="Why this is the answer (shown after answering, optional)" aria-label={`Explanation for question ${qi + 1}`} className="field h-8 py-0 text-[12.5px]" />
            </div>}
          </div>
        );
      })}
      {/* All the difference between practice and a quiz. */}
      {!m.signup && !m.poll && ((asked({ questions }).length > 1 && gradedOf({ questions }).length > 0) || m.showAt === "end") && (
        <p className="px-1 text-[13px] leading-loose text-ink-2" data-show-at>Students see what’s right <WordMenu label="When students see what’s right" value={m.showAt ?? "each"} options={[["each", "after each question"], ["end", "when they hand in"]]} onPick={(v) => onChange({ showAt: v === "end" ? "end" : undefined })} />.</p>
      )}
      {!m.signup && questions.length < 30 && <button onClick={add} className="btn btn-ghost press"><Icon name="plus" size={13} /> Question</button>}
    </div>
  );
}


/** After "+ Option": the new, empty option is where the next words go. */
function focusNewOption(button: HTMLElement) {
  const box = button.closest("[data-options]");
  requestAnimationFrame(() => {
    const fields = [...(box?.querySelectorAll<HTMLInputElement>("input[aria-label]") ?? [])].filter((x) => /^Option \d+$/.test(x.getAttribute("aria-label") ?? ""));
    fields.at(-1)?.focus();
  });
}

const wallDefaults = { posting: "students" as const, comments: true, reactions: "likes" as const, anonymous: false, approval: false };

/** How a card is graded: not at all (the default), out of some points, or as a percentage. */
function GradeSetting({ grade, auto, checks, onChange, others = 0, below }: { /** Open answers the teacher marks ✓ or ✗ count too. */ checks?: boolean; /** More of how it's marked, at the bottom of the box (a bundle's attempts). */ below?: React.ReactNode; grade?: CardGrade; auto: boolean; onChange: (g: CardGrade | undefined) => void; /** The weights of the course's other graded cards, added up. */ others?: number }) {
  const [out, setOut] = useState(grade?.by === "points" ? String(grade.out) : "10");
  const [wt, setWt] = useState(grade?.weight ? String(grade.weight) : "");
  // Its weight goes with it when it changes from points to a percentage (or back).
  const keep = (g: CardGrade): CardGrade => (grade?.weight ? { ...g, weight: grade.weight } : g);
  const all = others + (grade?.weight ?? 0);
  const by = grade?.by ?? "none";
  const pts = (v: string) => { const n = Math.round(Number(v)); return n >= 1 && n <= 1000 ? n : undefined; };
  return (
    <section aria-label="Grade" className="mx-auto w-full max-w-2xl rounded-2xl border border-line bg-white p-5">
      <h3 className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">Grade</h3>
      <div role="radiogroup" aria-label="How this card is graded" className="mt-3 flex flex-wrap gap-1.5">
        {([["none", "No grade"], ["points", "Points"], ["percent", "Percentage"]] as const).map(([k, label]) => (
          <button key={k} role="radio" aria-checked={by === k}
            onClick={() => onChange(k === "none" ? undefined : keep(k === "percent" ? { by: "percent" } : { by: "points", out: pts(out) ?? 10 }))}
            className={`press inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] ${by === k ? "border-ink bg-ink/[0.04] font-medium" : "border-line text-ink-2 hover:border-line-strong"}`}>
            {label}{by === k && <Icon name="check" size={11} />}
          </button>
        ))}
        {by === "points" && (
          <label className="ml-1 inline-flex items-center gap-2 text-[13px] text-ink-2">
            out of
            <input value={out} inputMode="numeric" aria-label="Points the card is worth"
              onChange={(e) => { setOut(e.target.value); const n = pts(e.target.value); if (n) onChange(keep({ by: "points", out: n })); }}
              className="field h-8 w-16 py-0 text-center font-mono" />
          </label>
        )}
      </div>
      <p className="mt-3 text-[12.5px] leading-relaxed text-ink-3">
        {by === "none" ? "Not graded: students get feedback, and it doesn’t count toward a grade."
          : auto ? `Marked by the card: a student’s grade is their share of right answers${by === "points" && grade?.by === "points" ? `, out of ${grade.out}` : ", as a percentage"}${checks ? ", once you’ve marked their open answers ✓ or ✗. A grade you give with feedback takes its place" : ""}.`
          : `You give the grade${by === "points" && grade?.by === "points" ? ` (out of ${grade.out})` : " (as a percentage)"} when you give feedback. Students see it with your feedback.`}
      </p>
      {grade && (
        <div className="mt-4 border-t border-line pt-4">
          <label className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
            Counts for
            <input value={wt} inputMode="numeric" placeholder="–" aria-label="Percent of the course grade this card counts for"
              onChange={(e) => {
                setWt(e.target.value);
                const n = Math.round(Number(e.target.value));
                const { weight: _w, ...rest } = grade;
                void _w;
                if (!e.target.value.trim()) onChange(rest as CardGrade);
                else if (n >= 1 && n <= 100) onChange({ ...rest, weight: n } as CardGrade);
              }}
              className="field h-8 w-16 py-0 text-center font-mono" />
            % of the course grade
          </label>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
            {all === 0 ? "Leave it empty and every graded card counts the same."
              : `Graded cards with a weight add up to ${all}%${all === 100 ? "." : all < 100 ? `: ${100 - all}% still to give.` : `, more than 100%: each counts for its share.`} Once any card has a weight, only cards with one count toward the course grade.`}
          </p>
        </div>
      )}
      {below && <div className="mt-4 border-t border-line pt-4">{below}</div>}
    </section>
  );
}

/** The versions of a new card Olive made in more than one way, side by side above its window: each a small card (the
 *  size of a bundle's fanned cards), pressed to show it in the window; arrows step through them. */
function VersionsBar({ m, onShow }: { m: Module; onShow: (n: number) => void }) {
  const all = versionsOf(m), v = m.versions!;
  const i = all.findIndex((x) => x.n === v.at);
  const go = (d: number) => onShow(all[(i + d + all.length) % all.length].n);
  return (
    <div data-versions className="flex flex-none items-center justify-center gap-3 border-b border-line bg-[#fafaf9] px-4 pb-2 pt-3.5">
      <button type="button" onClick={() => go(-1)} aria-label="Previous version" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="back" size={16} /></button>
      {all.map((x, k) => (
        <div key={x.n} className="flex flex-col items-center gap-1">
          <button type="button" data-version={x.n} onClick={() => onShow(x.n)} aria-current={x.n === v.at} aria-label={`Version ${k + 1} of ${all.length}${x.n === v.picked ? ", picked" : ""}: ${x.m.title || "Untitled card"}`}
            className={`version-pick block rounded-[10px] border bg-white ${x.n === v.picked ? "border-[#4b56a8] ring-2 ring-[#4b56a8]/25" : "border-line"} ${x.n === v.at ? "" : "opacity-80 hover:opacity-100"}`}
            style={{ width: 92, height: 128 }}>
            <MiniFace m={x.m} />
          </button>
          <span className={`h-4 text-[11px] font-semibold ${x.n === v.picked ? "text-[#3a4290]" : "text-ink-3"}`}>{x.n === v.picked ? "✓ Picked" : `${k + 1}`}</span>
        </div>
      ))}
      <button type="button" onClick={() => go(1)} aria-label="Next version" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="back" size={16} className="rotate-180" /></button>
    </div>
  );
}
