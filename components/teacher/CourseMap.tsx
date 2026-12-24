"use client";

import { freshCopy } from "@/lib/copymark";
import "./mapjoin.css";
import "./map-cards.css";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { bandLabel, bandRight, bandsOf, branchBelow, scoreCount, snapBands, canBranch, DEFAULT_BANDS, mapSlot, picked, SCORE, sharedOnly, slotOf, targetsOf, wiresOf, type Wire, topOf, holdsGroups, leavesOf, cleanGroups, scored, deals, DONE, leadsTo, type Unit } from "@/lib/branching";
import { bandTone, cardColor, pathColor, suitOfCard, suitOfKind } from "@/lib/ui";
import { FAMILIES, faceLabel, faceMeta, kindOf, newCard as makeCard, unfinished, blankContent, type CardKind } from "@/lib/kinds";
import { CardPaper, AddSign, CardPile, Diamond, NOTCH, SignPoint, SignPost, ShelfPost, signH } from "./MapShapes";
import { CardIcon, IconSheet } from "../cards/CardFrame";
import { MathText, plainMath } from "../MathText";
import { plainText } from "@/lib/markdown";
import { isAsked, filledOptions, isVote } from "@/lib/grading";
import { groupsOf, studentsOf } from "@/lib/profile";
import { artPosition, heroOf } from "@/lib/cards";
import type { Attachment, Lesson, Module, ProgressMap, Question, TrashEntry } from "@/lib/types";
import { videoEmbed } from "@/lib/media";
import { MediaLift } from "../cards/MediaLift";
import { PlayDot, Recording } from "../cards/PlayArt";
import { LiveFinish } from "../finish/LiveFinish";
import { typed } from "../cards/typeStyle";
import { FaceWords } from "../cards/FaceWords";
import { FinishIcon, kitType, liveOf, seedOf } from "../finish/FinishFace";
import { Icon } from "../Icon";
import { elbow } from "../mapPath";
import { toast } from "@/lib/toast";
import { clamp, onFrame, reducedMotion, Spring } from "@/lib/spring";
import { JELLY } from "@/lib/jelly";
import { CutBand, ElasticBand, MiniScissors, PreviewBand, PulledBand, type Snap } from "./ElasticWire";
import { nearestF } from "@/lib/elastic";
import { ask } from "../Confirm";
import { loadLibrary, useLibrary } from "./NewCardFan";
import { EDITOR_EASE, EDITOR_MS, editorLeft } from "@/lib/editorslot";
import { zoomOf } from "@/lib/zoom";
import { MapPop } from "./MapPop";
import { useFanRoom } from "./Mirror";
import { KindPick, copyOfSaved } from "./KindPick";
import { dealIntoMenu } from "@/lib/pileDeal";
import { MiniFace, OliveDot } from "./MiniCard";
import { CopyTray, CopyWires, DOT, FlyCard, SCROLL_MS, TRAY_FAN as FAN_ROOM, TrayGhost, ZONE_EASE, ZONE_MS, ZonePocket, onDot, straightIn, trayLayout } from "./CopyTray";
import { placeIn, type CopyItem, type CopyLink } from "@/lib/copytree";
import type { SavedCard } from "@/lib/store";
import { daysLeft } from "@/lib/trash";
import { watchSmoke } from "@/lib/smoke";
import { PackCoverWindow, PackPeek, packInfoOf } from "./PackCover";

// Fixed sizes, so ports and wires are placed from numbers, not by measuring the page.
// A card on the map is a playing card: 5 wide by 7 tall. Only a card group (a stack) can grow taller.
const W = 230;
/** Zoomed out below this, the card under the pointer turns over to show its back (kind, title, who has it). */
const FLIP_Z = 0.35;
/** How much bigger a card's paper tabs (fold, expand) are drawn zoomed out: about their size on screen at 100%, so
 *  they stay easy to press. They grow along the card's edge more than out from it, and never out past the gap to the
 *  next card (they just reach it). */
/** How much bigger a held card's delete, bundle and duplicate buttons are drawn zoomed out: big enough to press. */
const jigK = (zoom: number) => Math.min(3.5, Math.max(1, 0.9 / zoom));
const tabK = (zoom: number) => Math.min(4.5, Math.max(1, 1 / zoom));
/** A card's diamonds grow as the map zooms out, staying as big on screen as they are at 100% (easy to pull a line from). */
const portK = (zoom: number) => Math.min(2.4, Math.max(1, 1 / zoom));
const tabR = (zoom: number, cardH: number, gap = HGAP) => { const k = tabK(zoom), out = Math.min(16 * k, gap), long = Math.min(40 * k * 1.6, Math.max(40, cardH - 24 - 16)); return { style: { width: out, right: -out, height: long }, icon: Math.min(11 * k, out * 0.75) }; };
/** How much of a card's right edge its tab may take: far out, it stops above the card's diamonds. */
const tabRoom = (nd: { h: number; ports: Map<string, number> }) => (nd.ports.size ? Math.min(nd.h, Math.min(...nd.ports.values()) - 18) : nd.h);
const tabB = (zoom: number) => { const k = tabK(zoom), out = Math.min(16 * k, VGAP - 8), long = Math.min(40 * k * 1.6, W - 40); return { style: { height: out, bottom: -out, width: long }, icon: Math.min(11 * k, out * 0.75) }; };
const CARD_H = Math.round((W * 7) / 5);
const HEAD = 60; // its kind and title
/** A finish's title in the map card's head: its type, set so two lines fit under the kind (a long one smaller), not
 *  run out of the head and under the card's text. */
const mapFinishTitle = (st: React.CSSProperties, title: string): React.CSSProperties => {
  const n = title.trim().length, fit = n <= 16 ? 1 : Math.max(0.64, Math.sqrt(16 / n));
  return { ...st, fontSize: Math.min(17, Number(st.fontSize) * fit), lineHeight: 1.05, paddingBottom: ".16em", marginBottom: "-.16em" }; // (room for the tails of its letters, which the clamp would cut)
};
const TOP_ART = 148; // the coloured top of a card, with its picture
const TOP_ROWS = 46; // the same on a card whose answers (or cards) fill the rest
const FAR_H = 96; // a card zoomed out: its colour and a big title
const SEC = 28; // a question's (or the score's) title row
const ROW = 30; // one answer or one score band
const MEDIA = 112; // a question card's picture, video, recording or file, above its question
const DEALS = 14; // under a score range: the card it deals
const bandH = (b: { next?: string | null }) => ROW + (b.next ? DEALS : 0);
const PAD = 28; // under the rows: room for the corner mark
const FAN = 70; // room above a card group for its cards, fanned out of its sleeve
const HGAP = 64; // gap between cards side by side (room for the wires leaving their right edge)
const VGAP = 84; // gap between a card and the cards it deals below it
const REGION_GAP = 44; // gap between lessons
const END_ROOM = 110; // room past a lesson's last card while copies are being placed, to drop one at its end
const WEEK_GAP = 36; // and that much more between weeks
const TOP = 78; // room for each lesson's header: its signpost, with air above and below
const WEEK_H = 66; // a week's signpost, above its first lesson
const SIGN_Y = 16; // a lesson's signpost, below the top of its band
const SIGN_X = -30; // where signposts begin (their left point crosses the band's edge)
// The two kinds of card you put down: Content, or a Question (it starts with choices; its form is set in the editor).
const familyName = (k: CardKind) => FAMILIES.find((f) => f.start === k)!.name;
const INK = "#4b56a8";
const FLOW = "#59616f"; // lines between lessons and between weeks

export type Level = "far" | "mid" | "near";
const levelOf = (z: number): Level => (z < 0.55 ? "far" : z >= 1.2 ? "near" : "mid");

// (A sign-up poll's answers make groups and can change; they don't deal cards.)
const branchQs = (m: Module) => (m.signup ? [] : (m.questions ?? []).filter((q) => canBranch(q)));
/** Questions asked that can't branch (put in order, short answer): shown on the card, without ports. */
// A sign-up poll's answers make groups rather than deal cards: its question shows here, without dots.
const otherQs = (m: Module) => (m.questions ?? []).filter((q) => (!!m.signup || !canBranch(q)) && isAsked(q));
/** Rows an unbranching question takes under its title: one per option to order, or the accepted answers. */
const otherRows = (q: { kind?: string; options: string[] }, m?: Module) => (q.kind === "order" || m?.signup ? Math.max(1, q.options.filter((o) => o.trim()).length) : 1);
const isRight = (q: { kind?: string; answer?: number; answerSet?: number[] }, i: number) => (q.kind === "multi" ? !!q.answerSet?.includes(i) : q.answer === i);
/** A card with a score that can deal cards: one with several questions, or a card group with question cards in it (`cards`: its lesson's). */
const isQuiz = (m: Module, cards?: Module[]) => scored(m) && (m.type !== "group" || !cards || scoreCount(m, cards) > 0);
/** The options a question shows: a blank one isn't there yet (nor for students), unless it deals a card. */
const shownOptions = (q: Question) => { const f = new Set(filledOptions(q)); return q.options.map((_, i) => i).filter((i) => f.has(i) || targetsOf(q, i).length > 0); };
const wantsQuestion = (m: Module) => kindOf(m) === "choice" && !branchQs(m).length && !otherQs(m).length;
/** Whether a card's node has anything under its head: answers, score ranges, its group's cards, or that invitation. */
const hasBody = (m: Module) => branchQs(m).length > 0 || otherQs(m).length > 0 || isQuiz(m) || wantsQuestion(m);
/** How tall a card's coloured top is: short above answers, unless it holds a picture, video or recording of its own. */
// (A bundle keeps its sleeve, with its short top, at every zoom.)
/** A collector card with nothing under its name: all of its picture shows, its words on the calm foot the picture has for them. */
const fullArt = (m: Module) => m.type !== "group" && !!liveOf(m)?.spec.scene && !hasBody(m);
const artH = (m: Module, level: Level) => (fullArt(m) ? CARD_H - 94 : (level === "far" && m.type !== "group") || !(hasBody(m) || m.type === "group") ? TOP_ART : mediaStrip(m) ? MEDIA : TOP_ROWS);
/** A card with answers and media of its own. */
const mediaStrip = (m: Module) => m.type !== "group" && !!m.attachments?.length && hasBody(m);
const letter = (i: number) => String.fromCharCode(65 + i);

/**
 * Every diamond a card has, in order down the card: each answer that can deal a card (a bundle's, by its cards), then
 * the score's ranges. `key` as rowsOf's ports; `from` the card it's on.
 */
function portsOf(m: Module, members: Module[] = [], cards: Module[] = members): { key: string; from: string; q: string; option: number; color: string; wired: boolean; label: string }[] {
  const out: ReturnType<typeof portsOf> = [];
  const answers = (c: Module, pre: string) => { for (const q of branchQs(c)) for (const i of shownOptions(q)) { const n = targetsOf(q, i).length; out.push({ key: `${pre}${q.id}:${i}`, from: c.id, q: q.id, option: i, color: pathColor(i), wired: n > 0, label: n ? `Answer ${letter(i)} deals ${n} card${n === 1 ? "" : "s"}. Add or change` : `Deal a card for answer ${letter(i)}` }); } };
  const score = (g: Module, pre: string) => { const bs = bandsOf(g); bs.forEach((b, i) => out.push({ key: `${pre}${SCORE}:${i}`, from: g.id, q: SCORE, option: i, color: bandTone(i, bs.length), wired: !!b.next, label: b.next ? `Score ${bandLabel(b)} deals a card. Change it` : `Deal a card for score ${bandLabel(b)}` })); };
  if (m.type === "group") {
    for (const c of members) {
      if (c.type !== "group") { answers(c, `${c.id}|`); if (c.bands?.length && isQuiz(c)) score(c, `${c.id}|`); continue; }
      for (const id of c.members ?? []) { const x = cards.find((y) => y.id === id); if (x) answers(x, `${x.id}|`); }
      if (isQuiz(c, cards)) score(c, `${c.id}|`);
    }
    if (isQuiz(m, cards)) score(m, "");
  } else {
    answers(m, "");
    if (isQuiz(m)) score(m, "");
  }
  return out;
}
/** Zoomed far out, a card's diamonds sit down the bottom of its right edge (its rows aren't shown): how far apart. */
const FAR_GAP = 52;
/** A far-out card's diamonds, where rowsOf put them, each starting a line as on a card zoomed in (`k`: their size, kept
 *  from overlapping). */
function FarPorts({ m, members, cards, ports, k, readOnly, lit, onDown }: { m: Module; members: Module[]; cards: Module[]; ports: Map<string, number>; k: number; readOnly?: boolean; lit?: (from: string, q: string, option: number) => boolean; onDown: (e: React.PointerEvent, port: { from: string; q: string; option: number }) => void }) {
  const list = portsOf(m, members, cards);
  if (!list.length) return null;
  const ys = list.map((x) => ports.get(x.key) ?? 0), gap = list.length > 1 ? ys[1] - ys[0] : FAR_GAP;
  // (Each one drawn as big as fits between them, its button stopping short of the next one's: every one can be pressed.)
  const size = Math.min(k, (gap * 0.8) / 17);
  return (
    <>
      {list.map((x, i) => (
        <div key={x.key} data-tray-port={`${x.from}|${x.q}|${x.option}`} className="absolute right-0 z-10" style={{ top: ys[i], width: 0, height: 0 }}>
          <PortDot k={size} box={gap * 0.95} color={x.color} wired={x.wired || !!lit?.(x.from, x.q, x.option)} readOnly={readOnly} label={x.label} onPointerDown={(e) => onDown(e, { from: x.from, q: x.q, option: x.option })} />
        </div>
      ))}
    </>
  );
}

/** The rows on a card at a zoom level: its head, (zoomed in) a preview, then each question's answers and the score bands. */
function rowsOf(m: Module, level: Level, readOnly: boolean, members: Module[] = [], cards: Module[] = members, open = false): { h: number; ports: Map<string, number>; clip?: number; more?: boolean; pin?: boolean; trim?: number; notches?: number[] } {
  const ports = new Map<string, number>();
  if (level === "far") {
    const h = Math.max(CARD_H, m.type === "group" ? artH(m, level) + FAR_H + members.length * 26 + PAD : 0);
    // (Its rows aren't shown, but its diamonds are: down its right edge, so a line can be pulled from each.)
    // (At the bottom of the edge, below the tab that folds its follow-ups away, which stops above them.)
    const keys = portsOf(m, members, cards).map((x) => x.key), gap = Math.min(FAR_GAP, (h - 120) / Math.max(1, keys.length));
    keys.forEach((k, i) => ports.set(k, h - 26 - (keys.length - 1 - i) * gap));
    return { h, ports };
  }
  const head = artH(m, level) + HEAD;
  let y = head;
  const scoreRows = (g: Module, key: (i: number) => string) => {
    y += SEC;
    const bands = bandsOf(g);
    bands.forEach((b, i) => { const h = bandH(b); ports.set(key(i), y + h / 2); y += h; });
    if (!bands.length && !readOnly) y += ROW;
  };
  // A card group: a row per card, with that card's answers (their ports keyed by the card), then the group's score.
  const cardRows = (c: Module): void => {
    y += SEC;
    for (const q of branchQs(c)) shownOptions(q).forEach((i) => { ports.set(`${c.id}|${q.id}:${i}`, y + ROW / 2); y += ROW; });
    // A card in a group with score ranges of its own.
    if (c.bands?.length && isQuiz(c)) scoreRows(c, (i) => `${c.id}|${SCORE}:${i}`);
  };
  if (m.type === "group") {
    for (const c of members) {
      if (c.type !== "group") { cardRows(c); continue; }
      // A group inside: its name, its cards, and its own score (it deals by score too).
      y += SEC;
      const inner = (c.members ?? []).map((id) => cards.find((x) => x.id === id)).filter((x): x is Module => !!x);
      inner.forEach(cardRows);
      if (isQuiz(c, cards)) scoreRows(c, (i) => `${c.id}|${SCORE}:${i}`);
    }
    // A card group is as tall as a card (its card rows cut off, the score kept at the bottom; its fan sits above the
    // row), until it's opened to show them all (the tab on its bottom edge). Wires from the rows cut off leave from where
    // the cut is.
    const memEnd = y;
    if (isQuiz(m, cards)) scoreRows(m, (i) => `${SCORE}:${i}`);
    const limit = CARD_H;
    if (y + PAD <= limit) return { h: limit, ports, notches: [...ports.values()] };
    const scoreH = y - memEnd;
    if (open) {
      return { h: y + PAD, ports, more: true, notches: [...ports.values()] };
    }
    // What room is left goes to the card rows (the last one fades out where it's cut; beside a long score that may be
    // little or none: the fan above still shows the cards).
    const clip = Math.max(0, limit - PAD - scoreH - head);
    const cut = head + clip;
    const notches = [...ports.values()].flatMap((v) => (v >= memEnd ? v - (memEnd - cut) : v + NOTCH <= cut ? v : []));
    for (const [k, v] of ports) ports.set(k, v >= memEnd ? v - (memEnd - cut) : Math.min(v, cut - 6));
    return { h: cut + scoreH + PAD, ports, clip, more: true, notches };
  }
  // Where a row ends: a card is cut between rows, not through one.
  const ends: number[] = [];
  for (const q of branchQs(m)) {
    y += SEC;
    shownOptions(q).forEach((i) => { ports.set(`${q.id}:${i}`, y + ROW / 2); y += ROW; ends.push(y); });
  }
  for (const q of otherQs(m)) y += SEC + otherRows(q, m) * ROW;
  const qEnd = y;
  if (isQuiz(m)) scoreRows(m, (i) => `${SCORE}:${i}`);
  // Only a Multiple choice or Poll card without its question yet gets a line inviting one; other kinds don't branch.
  if (wantsQuestion(m)) y += 34;
  if (y + PAD <= CARD_H) return { h: CARD_H, ports, notches: [...ports.values()] };
  if (open) return { h: y + PAD, ports, more: true, notches: [...ports.values()] };
  // Every card is a card's height: what doesn't fit is cut (the tab on its bottom edge shows it all), the score kept at
  // the bottom while there's room for it and a row above. Wires from rows cut off leave from where the cut is.
  const scoreH = y - qEnd, pin = scoreH > 0 && CARD_H - PAD - head - scoreH >= SEC + ROW;
  const clip = CARD_H - PAD - head - (pin ? scoreH : 0), bottom = head + clip, cut = Math.max(0, ...ends.filter((e) => e <= bottom)) || bottom;
  const notches = [...ports.values()].flatMap((v) => (pin && v >= qEnd ? v - (qEnd - bottom) : v < cut ? v : []));
  for (const [k, v] of ports) ports.set(k, pin && v >= qEnd ? v - (qEnd - bottom) : Math.min(v, cut - 6));
  return { h: CARD_H, ports, clip, more: true, pin, trim: bottom - cut, notches };
}

interface Node { m: Module; lessonId: string; li: number; x: number; y: number; h: number; ports: Map<string, number>; parent?: string; members?: Module[]; clip?: number; more?: boolean; pin?: boolean; trim?: number; notches?: number[] }
interface Region { lesson: Lesson; li: number; x: number; y: number; w: number; h: number }

/**
 * The whole course, top to bottom: each lesson a row, its cards side by side in their order (cards everyone gets on
 * its first line), and what their answers deal hanging below the card that deals them, wired into its top. A card dealt
 * from an earlier lesson starts its own lesson's row, with the wire coming down from above.
 */
function layout(lessons: Lesson[], wires: Wire[], level: Level, readOnly: boolean, weekOfLesson: Record<string, string> = {}, room?: string | null, opened: Set<string> = new Set(), gutter = 0, fan: { from: string; n: number } | null = null) {
  const nodes = new Map<string, Node>();
  // Follow-ups being made (Olive): empty places under their card, laid out as if they were there.
  const ghosts: { i: number; x: number; y: number }[] = [];
  const isGhost = (id: string) => id.startsWith("ghost:");
  const regions: Region[] = [];
  const heads: { id: string; x: number; y: number }[] = [];
  // Under each week's last lesson: its + Lesson.
  const foots: { id: string; x: number; y: number }[] = [];
  // Zoomed far out, each week is a column (its lessons stacked in it), so a long course fits on one screen. Closer
  // in, every lesson is a row, one under another.
  const columns = level === "far";
  // (With a gutter on the left for the lines between lessons and between weeks.)
  let x0 = 52 + gutter;
  // (Far out, with room above the columns for wires into them.)
  const start = columns ? 44 : 24;
  let y0 = start, width = 0, height = 0;
  let col: Region[] = [];
  const endColumn = () => {
    if (!col.length) return;
    const cw = Math.max(...col.map((r) => r.w));
    for (const r of col) r.w = cw;
    x0 += cw + REGION_GAP + gutter;
    col = [];
  };
  lessons.forEach((lesson, li) => {
    if (columns && li > 0 && weekOfLesson[lesson.id] !== weekOfLesson[lessons[li - 1].id]) { endColumn(); y0 = start; }
    // Each week's name, above its first lesson.
    // (The Shelf has no week name above it: it's a lesson of its own, under the last week. lib/shelf.ts)
    if (lesson.shelf) y0 += columns ? 0 : 18;
    else if (!li || weekOfLesson[lesson.id] !== weekOfLesson[lessons[li - 1].id]) { if (li && !columns) y0 += WEEK_GAP; heads.push({ id: weekOfLesson[lesson.id], x: x0, y: y0 }); y0 += WEEK_H; }
    // Cards in a group are drawn inside their group's node; a wire from one of them leaves from the group.
    const groupOf = new Map<string, string>();
    for (const g of lesson.modules) if (g.type === "group") for (const id of g.members ?? []) groupOf.set(id, g.id);
    const eff = (id: string) => topOf(id, groupOf);
    const local = new Set(lesson.modules.map((m) => m.id));
    const localWires = wires.filter((w) => local.has(w.from) && local.has(w.to) && !groupOf.has(w.to)).map((w) => ({ ...w, from: eff(w.from) }));
    const dealtHere = new Set(localWires.map((w) => w.to));
    const roots = lesson.modules.filter((m) => !dealtHere.has(m.id) && !groupOf.has(m.id));
    const kids = new Map<string, string[]>();
    const parent = new Map<string, string>();
    const seen = new Set<string>();
    const walk = (id: string) => {
      seen.add(id);
      const list: string[] = [];
      for (const w of localWires.filter((v) => v.from === id)) {
        if (seen.has(w.to) || list.includes(w.to)) continue;
        list.push(w.to);
        parent.set(w.to, id);
        seen.add(w.to);
      }
      kids.set(id, list);
      list.forEach(walk);
    };
    roots.forEach((r) => walk(r.id));
    const loose = lesson.modules.filter((m) => !seen.has(m.id) && !groupOf.has(m.id));
    loose.forEach((m) => walk(m.id));
    if (fan && kids.has(fan.from)) kids.set(fan.from, [...kids.get(fan.from)!, ...Array.from({ length: fan.n }, (_, i) => `ghost:${i}`)]);
    const byId = new Map(lesson.modules.map((m) => [m.id, m]));
    const membersOf = (id: string) => (byId.get(id)?.members ?? []).map((x) => byId.get(x)).filter((x): x is Module => !!x);
    const size = (id: string) => (isGhost(id) ? { h: CARD_H, ports: new Map<string, number>() } as ReturnType<typeof rowsOf> : rowsOf(byId.get(id)!, level, readOnly, membersOf(id), lesson.modules, opened.has(id)));
    // A card group has its cards fanned out above it (zoomed far out too): its sleeve sits that much lower.
    const fanned = (id: string) => !isGhost(id) && byId.get(id)?.type === "group";
    // A card with other versions: room under it for their edges and the line saying how many.
    const versionsRoom = (id: string) => { const n = isGhost(id) ? 0 : byId.get(id)?.versions?.others.length ?? 0; return n ? 6 * Math.min(n, 3) + (level === "far" ? 0 : 34) : 0; };
    // How wide each card's family is (the card, or what it deals side by side below it), and each card's depth.
    const span = new Map<string, number>();
    const depthOf = new Map<string, number>();
    const rowH: number[] = [];
    // A row with a card group in it has the room for its fan above the whole row, so the row's cards stay level.
    const rowFan: boolean[] = [];
    const measure = (id: string, d: number): number => {
      depthOf.set(id, d);
      rowH[d] = Math.max(rowH[d] ?? 0, size(id).h + versionsRoom(id));
      if (fanned(id)) rowFan[d] = true;
      const k = kids.get(id) ?? [];
      const below = k.reduce((n, c) => n + measure(c, d + 1), 0) + Math.max(0, k.length - 1) * HGAP;
      const s = Math.max(W, below);
      span.set(id, s);
      return s;
    };
    const order = [...roots, ...loose];
    for (const r of order) measure(r.id, 0);
    const top = y0 + TOP;
    const rowTop = (d: number) => top + rowH.slice(0, d).reduce((n, h, i) => n + h + (rowFan[i] ? FAN : 0), 0) + d * VGAP + (rowFan[d] ? FAN : 0);
    const place = (id: string, left: number) => {
      if (isGhost(id)) { ghosts.push({ i: Number(id.slice(6)), x: left + (span.get(id)! - W) / 2, y: rowTop(depthOf.get(id)!) }); return; }
      const { h, ports, clip, more, pin, trim, notches } = size(id);
      const s = span.get(id)!;
      const k = kids.get(id) ?? [];
      const below = k.reduce((n, c) => n + span.get(c)!, 0) + Math.max(0, k.length - 1) * HGAP;
      nodes.set(id, { m: byId.get(id)!, lessonId: lesson.id, li, x: left + (s - W) / 2, y: rowTop(depthOf.get(id)!), h, ports, clip, more, pin, trim, notches, parent: parent.get(id), members: byId.get(id)!.type === "group" ? membersOf(id) : undefined });
      let x = left + (s - below) / 2;
      for (const c of k) { place(c, x); x += span.get(c)! + HGAP; }
    };
    let x = x0;
    // The card being made into a group (or added to) has an empty place beside it for the next card.
    for (const r of order) { place(r.id, x); x += span.get(r.id)! + HGAP * (level === "far" ? 0.6 : 1) + (r.id === room ? W + HGAP : 0); }
    const w = Math.max(W * 2, x - HGAP * (level === "far" ? 0.6 : 1) - x0);
    const h = (rowH.length ? rowTop(rowH.length) - VGAP : top + 120) - y0 + 36;
    const region = { lesson, li, x: x0, y: y0, w, h };
    regions.push(region);
    if (columns) col.push(region);
    width = Math.max(width, w);
    y0 += h + REGION_GAP;
    if (!readOnly && !lesson.shelf && weekOfLesson[lesson.id] !== weekOfLesson[lessons[li + 1]?.id]) { foots.push({ id: weekOfLesson[lesson.id], x: x0, y: y0 - REGION_GAP + 18 }); y0 += 34; }
    height = Math.max(height, y0);
  });
  // Every lesson's row is as wide as the widest, so they line up like shelves.
  if (columns) {
    endColumn();
    return { nodes, regions, heads, foots, ghosts, width: x0 - REGION_GAP + 60, height: Math.max(height + 60, 420) };
  }
  // Each lesson's band is as wide as its own cards (its + Card button sits right after them), not the widest lesson's.
  return { nodes, regions, heads, foots, ghosts, width: x0 + width + 60, height: Math.max(y0 + 26, 420) };
}

/**
 * A card moved to just before another card (`before`; null: the end) in a lesson, the same one or another. Its group's
 * cards go with a card group; in its own lesson its follow-ups go with it too, so the List keeps them under it.
 * Returns the lessons that changed.
 */
export function applyMove(lessons: Lesson[], id: string, toId: string, before: string | null): Lesson[] {
  const from = lessons.find((l) => l.modules.some((m) => m.id === id));
  const to = lessons.find((l) => l.id === toId);
  if (!from || !to) return [];
  const card = from.modules.find((m) => m.id === id)!;
  const ids = new Set([id, ...(card.type === "group" ? [...(card.members ?? []), ...leavesOf(card, from.modules).map((c) => c.id)] : [])]);
  if (from.id === to.id) for (const x of branchBelow(from.modules, id)) ids.add(x);
  const block = from.modules.filter((m) => ids.has(m.id));
  const rest = (from.id === to.id ? from.modules : to.modules).filter((m) => !ids.has(m.id));
  let at = before ? rest.findIndex((m) => m.id === before) : rest.length;
  if (at < 0) at = rest.length;
  const placed = [...rest.slice(0, at), ...block, ...rest.slice(at)];
  if (from.id === to.id) return placed.every((m, i) => m === from.modules[i]) ? [] : [{ ...from, modules: placed }];
  return [{ ...from, modules: from.modules.filter((m) => !ids.has(m.id)) }, { ...to, modules: placed }];
}

/** Positions that glide to their new place when the map changes (nodes and wires read the same numbers). */
function useGlide(target: Map<string, { x: number; y: number }>, spawnAt: (id: string, now: Map<string, { x: number; y: number }>) => { x: number; y: number } | undefined) {
  const [pos, setPos] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    const reduce = document.documentElement.dataset.motion === "reduce" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const from = new Map<string, { x: number; y: number }>();
    for (const [id, p] of target) from.set(id, cur.current.get(id) ?? spawnAt(id, cur.current) ?? p);
    const same = [...target].every(([id, p]) => { const f = from.get(id)!; return f.x === p.x && f.y === p.y; });
    let raf = 0;
    if (reduce || same) {
      cur.current = target;
      raf = requestAnimationFrame(() => setPos(target));
      return () => cancelAnimationFrame(raf);
    }
    const t0 = performance.now(), D = 380;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
      const next = new Map<string, { x: number; y: number }>();
      for (const [id, p] of target) { const f = from.get(id)!; next.set(id, { x: f.x + (p.x - f.x) * e, y: f.y + (p.y - f.y) * e }); }
      cur.current = next;
      setPos(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return pos;
}

/** How the contents panel slides out, and the page makes room for it. */
const TOC_EDGE = 262;
const TOC_MOVE = "0.42s cubic-bezier(0.22, 1, 0.36, 1)";

/** A place a lesson can go: before one in a week, or at that week's end. Drawn as a line. */
type Slot = { week: string; before: string | null; x: number; y: number; w: number };
type Port = { from: string; q: string; option: number };
// `saved`: the menu is showing the teacher's saved cards instead of Content / Question.
type Menu = { port: Port; x: number; y: number; mode: "port" | "new" } | { add: string } | { into: string; x: number; y: number };

/**
 * The course map: every lesson's cards on one canvas, with the wires that deal follow-ups (by answer or score, within a
 * lesson or into a later one). Zoomed out, cards shrink to their titles; zoomed in, they show what to do. Drag from a
 * port onto a card to deal it, or into empty space for a new card. Click a card to edit it in the panel.
 */
/** Presses that already started a card's move (the head's, then the card's around it, hear the same one). */
const started = new WeakSet<Event>();

/** The longer of two words (a tag going is as wide as the longer of its before and after). */
const longer = (a: string, b: string) => (b.length > a.length ? b : a);
/**
 * A tag that's done with: its word struck out, then it flips over (top to bottom) to what the card is now, before it
 * goes up in smoke (globals.css, .tag-retire). Hold (or Edited) turns to Dealt (or Updated), in the map's blue; Copy turns
 * to Edited, white with a green edge.
 */
function RetireFaces({ from, to, kind }: { from: string; to: string; kind: "hold" | "copy" }) {
  const front = kind === "copy" ? "bg-[#2f7b56] text-white" : from === "Edited" ? "border border-[#a0561f] bg-white text-[#8a4818]" : "bg-[#a0561f] text-white";
  const back = kind === "copy" ? "bg-white text-[#2f7b56] shadow-[inset_0_0_0_1.5px_#2f7b56]" : "bg-[#4b56a8] text-white";
  return (
    <>
      <span className="tr-size" aria-hidden="true">{longer(from, to)}</span>
      <span className="tr-flip">
        <span className={`tr-face tr-front ${front}`}><span className="tr-word">{from}</span></span>
        <span className={`tr-face tr-back ${back}`}>{to}</span>
      </span>
      {/* (Then a few little stars twinkle up out of it, in its new colour and gold, as it fades.) */}
      {STARS.map(([x, y], i) => <span key={i} className="tr-star" aria-hidden="true" style={{ left: `${x}%`, top: `${y}%`, background: i % 2 ? (kind === "copy" ? "#2f7b56" : "#4b56a8") : "#f2b632", animationDelay: `${1400 + i * 70}ms` }} />)}
    </>
  );
}
/** Where a going tag's stars come up, across it (percent of its width and height). */
const STARS: [number, number][] = [[2, 5], [34, -45], [72, -5], [92, 45], [18, 60], [56, 70]];
/** A map tag's width (Hold, Undealt, Edited, Copy) at the tag size `u`: its word, and its padding. */
const tagW = (word: string, u: number) => (word.length * 6.3 + 20) * u;
/** A card's tags in a row: how wide all of them are (to centre them on its top edge while the cards wiggle). */
const tagRow = (word: string, copy: boolean, u: number) => ({ all: tagW(word, u) + (copy ? 4 * u + tagW("Copy", u) : 0) });
/** How a map tag eases to the middle of its card's top edge (the cards wiggling) and back. */
const TAG_SLIDE = "left 300ms cubic-bezier(0.22, 1, 0.36, 1)";

export function CourseMap({ lessons, weekOf, todayId, students, live = true, progress, readOnly, busy, selected, onDeselect, focus, onAdding, held, undealt, undecided, heldAmong, onDealMany, onChange, onChangeCard, onChangeMany, onEdit, onAddLesson, onAddWeek, onMoveLesson, copied, onDelete, trash = [], onRestore, onForget, lessonBar, weekNames = {}, onDeleteMany, weekIds, units, weekBar, onRenameWeek, onAddUnit, onGive, onLink, weekTitles = {}, onInView, copying, onPlaceCopy, onCallBack, onStopCopying, onLockZone, onZoneWire, onZoneCut, onOpenZoneCard, onMoveToZone, onMinZone, onReorderCopy, onMoveCopy, onTidyZone, onZoneFan, onRemoveCopy, onRestoreCopy, onBundleCopy, onDuplicateCopy, onDuplicate, pulled }: {
  /** Finishing a lesson or week opens another (or no longer does). */
  onLink: (from: string, to: string, on: boolean) => void | Promise<void>;
  /** Each week's name as written (without its circled number), for editing. */
  weekTitles?: Record<string, string>;
  /** Lesson id → its week's id. */
  weekIds: Record<string, string>;
  /** The course's lessons and weeks an answer can deal. */
  units: Map<string, Unit>;
  /** Each lesson's number, and which of the lessons with that number it is. */
  /** Beside a week's name: its actions. */
  weekBar?: (weekId: string) => React.ReactNode;
  onRenameWeek: (weekId: string, title: string) => void;
  /** A new lesson or week for an answer (or score range) to deal. Returns its id. */
  onAddUnit: (kind: "lesson" | "week", port: { from: string; q: string; option: number }) => Promise<string | null>;
  /** Give a lesson or week nothing deals any more to everyone. */
  onGive: (id: string) => void;
  /** Cards held back, and whether students have an earlier version of each. */
  held?: Map<string, boolean>;
  /** Of those, the ones put back from the trash, waiting to be dealt again: labelled Undealt. */
  undealt?: Set<string>;
  /** Of those, the ones being made right now: no label yet. */
  undecided?: Set<string>;
  /** A card is about to be added (its window opens next): changes from here on wait for Deal. */
  onAdding?: () => void;
  /** How many cards on Hold dealing these would deal (the ones they need come along), and dealing them. */
  heldAmong?: (ids: string[]) => number;
  onDealMany?: (ids: string[]) => void;
  /** Delete several picked cards at once (it asks first, and offers Undo). */
  onDeleteMany?: (ms: Module[]) => void;
  /** Lesson id → its week's full title, for the contents panel. */
  weekNames?: Record<string, string>;
  /** Beside a lesson's name: its date and a menu of lesson and week actions (the course page fills it in). */
  lessonBar?: (lessonId: string) => React.ReactNode;
  /** Below the last lesson, beside “+ Lesson”: adding a week. */
  /** Deleted cards, to put back from the trash bin. */
  trash?: TrashEntry[];
  onRestore?: (e: TrashEntry) => void;
  /** Delete a trash entry for good. */
  onForget?: (id: string) => void;
  /** Every lesson in the course, in order (with unsaved edits). */
  lessons: Lesson[];
  /** Lesson id → its week's title. */
  weekOf: Record<string, string>;
  todayId?: string;
  students: { id: string; name: string; demo?: boolean }[];
  /** Show students' paths: how many went down each answer, and the wires moving (the course's setting). */
  live?: boolean;
  progress: ProgressMap;
  readOnly?: boolean;
  /** Something is open over the map (the card editor): leave Escape to it. */
  busy?: boolean;
  /** The card being edited. */
  selected?: string | null;
  /** A click on the map's empty space: let go of the card that's open in the panel. */
  onDeselect?: () => void;
  /** A card or lesson to bring into view (changes when it should move there). */
  focus?: { id: string; at: number } | null;
  onChange: (l: Lesson) => void;
  /** A change to one card (what it deals, its words). */
  onChangeCard: (l: Lesson, id: string, to?: string | null) => void;
  onChangeMany: (ls: Lesson[]) => Promise<void>;
  onEdit: (lessonId: string, moduleId: string) => void;
  onAddLesson?: (weekId: string) => void;
  onAddWeek?: (afterWeekId: string) => void;
  /** The lesson in the middle of the view, as the map scrolls (Student View opens on its week). */
  onInView?: (lessonId: string | null) => void;
  /** Put a lesson before another (null: at the end) in a week, its own or another. */
  onMoveLesson?: (id: string, weekId: string, before: string | null) => void;
  /** The "+ Lesson" button's words ("Lesson in Week 3"). */
  /** Duplicates nobody has changed yet: what each is a copy of, by the copy's id. */
  copied?: Map<string, string>;
  /** Delete a card (it asks first, and offers Undo). Hold a card to show the delete buttons. */
  onDelete?: (m: Module) => void;
  /** A card being duplicated with the cards it leads to: the copies wait in a holding area on the map's left
   *  (lib/copytree.ts). `links`: which copy deals which, `root`: the copy of the card itself. */
  copying?: {
    from?: string; items: CopyItem[]; cards: Module[]; links: CopyLink[]; root: string; title: string;
    /** Every card being copied (`froms`), its copy (`roots`) and its name (`names`), a group each in the holding area. */
    froms: string[]; roots: string[]; names: string[]; locked?: boolean; away?: string[];
    /** Where the teacher put the cards in The Zone (free); none: its tidy tree. */
    pos?: Record<string, { x: number; y: number }>;
    /** Copies changed in The Zone since they were made. */
    edited?: string[];
    /** Minimized: in its pocket over the map, not open on its left. */
    min?: boolean;
    /** Copies Undo took off the map, flying back into their places here: from where each was on the map. */
    returning?: { cards: { id: string; x: number; y: number; w: number }[]; at: number };
    /** Copies flying in: as it opens, or (`add`) into it while it's open, with `slots` for them shown first, or flying
     *  in an arc off the map card they're copied from (`source`), which gives a little squeeze as they come out. */
    entering?: { at: number; from: { id: string; x: number; y: number; w: number }[]; add?: boolean; mini?: boolean; slots?: boolean; source?: string };
  } | null;
  /** A copy dragged from the holding area into a lesson (before that card; null: at its end). */
  onPlaceCopy?: (id: string, lessonId: string, before: string | null) => void;
  /** A placed copy back into the holding area. */
  onCallBack?: (id: string) => void;
  /** Close The Zone (it asks first): "min" if Minimize was chosen instead. */
  onStopCopying?: () => Promise<"min" | void> | void;
  /** Lock The Zone open (or unlock it). */
  onLockZone?: () => void;
  /** A line drawn from an answer to a card in The Zone, or from a card in it to anything. */
  onZoneWire?: (port: { from: string; q: string; option: number }, to: string) => void;
  /** Minimize The Zone into its pocket (true), or bring it back (false). */
  onMinZone?: (min: boolean) => void;
  /** A card of the map let go over The Zone: it goes into it (moved, not copied). */
  onMoveToZone?: (id: string) => void;
  /** A card in The Zone tapped: its window opens. */
  onOpenZoneCard?: (id: string) => void;
  /** A line of The Zone cut. */
  onZoneCut?: (port: { from: string; q: string; option: number }, to: string) => void;
  /** In the holding area: a copy moved along its row (before another; null: to the end), deleted, brought back, or
   *  bundled with another (returns the bundle's id). */
  onReorderCopy?: (id: string, before: string | null) => void;
  /** A copy put somewhere in The Zone (free, on its dots); Tidy up: all of them back in their tree. */
  onMoveCopy?: (id: string, p: { x: number; y: number }) => void; onTidyZone?: () => void;
  /** A bundle in The Zone changed from its fan (as on the map): its cards' order; one deleted (`drop`) or taken out. */
  onZoneFan?: (bundle: string, members: string[], drop?: string, out?: string) => void;
  onRemoveCopy?: (id: string) => void;
  onRestoreCopy?: (id: string) => void;
  onBundleCopy?: (into: string, add: string) => string | null;
  /** A copy in the holding area duplicated there (into a row under the tree). */
  onDuplicateCopy?: (id: string) => void;
  /** A card held on the map duplicated (beside it, on Hold; one that leads to other cards asks first). */
  onDuplicate?: (m: Module) => void;
  /** A card just duplicated (`to`, the copy, from `from`): the copy is pulled out of it, as from a sleeve. */
  pulled?: { from: string; to: string; at: number } | null;
}) {
  const all = useMemo(() => lessons.flatMap((l, i) => l.modules.map((m) => ({ m, lessonId: l.id, at: i }))), [lessons]);
  const wires = useMemo(() => wiresOf(all.map((x) => x.m)), [all]);
  /** No real students yet (demo ones don't count): nothing to warn about for them. */
  const noStudents = !students.some((s) => !s.demo);
  // What answers deal card by card; the rest deal whole lessons and weeks, which are always on the map.
  const cardWires = useMemo(() => wires.filter((w) => !units.has(w.to)), [wires, units]);
  // Out of lessons and weeks: what finishing one opens.
  const flows = useMemo(() => [...units.values()].flatMap((u) => (u.next ?? []).filter((to) => leadsTo(u, units.get(to))).map((to): Wire => ({ from: u.id, q: DONE, option: 0, to }))), [units]);
  const into = (id: string) => [...wires, ...flows].filter((w) => w.to === id);
  const lines = flows.length + new Set(wires.filter((w) => units.has(w.to)).map((w) => `${w.from}>${w.to}`)).size;
  const gutter = lines ? 14 + Math.min(lines, 6) * 7 : 0;
  const scroller = useRef<HTMLDivElement>(null);
  // Playing-card sized cards are tall: start a little zoomed out so a lesson shows several at once.
  const [zoom, setZoom] = useState(1);
  /** How much bigger the page is drawn than it's laid out (a bigger text size): see lib/zoom.ts. */
  const pageZoom = () => zoomOf(scroller.current);
  const level = levelOf(zoom);
  /** Where the open menu's button or dot is now, on screen; null once it's scrolled out of the map. */
  const menuAnchor = () => {
    const el = scroller.current;
    if (!menu || !el) return null;
    const r = el.getBoundingClientRect();
    // + Card floats at the map's right edge: the menu belongs to the button itself.
    const b = "add" in menu ? el.querySelector(`[data-map-add="${menu.add}"]`)?.getBoundingClientRect() : undefined;
    if ("add" in menu && !b) return null;
    const k = pageZoom();
    const at = b ?? ("x" in menu ? { left: r.left + (menu.x * zoom - el.scrollLeft) * k, top: r.top + (menu.y * zoom - el.scrollTop) * k, width: 0, height: 0 } : r);
    if (at.left + at.width < r.left - 20 || at.left > r.right + 20 || at.top + at.height < r.top - 20 || at.top > r.bottom + 20) return null;
    return { left: at.left, top: at.top, right: at.left + at.width + (b ? 0 : 6), bottom: at.top + at.height };
  };
  // A card inside a group has its ports on the group's node.
  const groupOf = useMemo(() => new Map(all.flatMap((x) => (x.m.type === "group" ? (x.m.members ?? []).map((id) => [id, x.m.id] as const) : []))), [all]);
  const nodeOf = (id: string) => topOf(id, groupOf);
  // Cards whose follow-ups are folded away (the button under a card). The map opens with everything folded: each
  // lesson's main path first, the branches a click away.
  const [folded, setFolded] = useState<Set<string>>(() => new Set(cardWires.map((w) => nodeOf(w.from))));
  const fold = (id: string, on: boolean) => setFolded((f) => {
    if (f.has(id) === on) return f;
    const n = new Set(f);
    if (on) n.add(id); else n.delete(id);
    return n;
  });
  /**
   * Cards out of sight because what deals them is folded: every wire into the card comes from a folded card or from a
   * card that is itself out of sight. A card another, unfolded card also deals stays on the map.
   */
  const hidden = useMemo(() => {
    const out = new Set<string>();
    if (!folded.size) return out;
    const into = new Map<string, Wire[]>();
    for (const w of cardWires) (into.get(w.to) ?? into.set(w.to, []).get(w.to)!).push(w);
    for (let grew = true; grew; ) {
      grew = false;
      for (const [to, ws] of into) {
        if (out.has(to)) continue;
        if (ws.every((w) => { const f = nodeOf(w.from); return folded.has(f) || out.has(f); })) { out.add(to); grew = true; }
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folded, cardWires, groupOf]);
  /** How many cards a fold hides under each folded card (its own follow-ups and theirs). */
  const foldedUnder = (id: string) => {
    const seen = new Set<string>();
    const walk = (from: string) => { for (const w of cardWires) if (nodeOf(w.from) === from && hidden.has(w.to) && !seen.has(w.to)) { seen.add(w.to); walk(w.to); } };
    walk(id);
    return seen.size;
  };
  const shownLessons = useMemo(() => (hidden.size ? lessons.map((l) => ({ ...l, modules: l.modules.filter((m) => !hidden.has(m.id) && !hidden.has(topOf(m.id, groupOf))) })) : lessons), [lessons, hidden]);
  // A card being dragged: where the pointer is, the lesson under it and the card it would go before (null: the end),
  // or the trash bin.
  // A copy being dragged out of the holding area (CopyTray): where the pointer is, and where it would land.
  // (`zone`: still over The Zone, where the card itself moves with the pointer: no picture of it, no faded card left.)
  const [copyDrag, setCopyDrag] = useState<{ id: string; x: number; y: number; dx: number; dy: number; to?: string; before?: string | null; zone?: boolean } | null>(null);
  // A placed copy dragged back over the holding area: its face, gliding into its place there; and the one just put back.
  const [back, setBack] = useState<{ id: string; x: number; y: number; snap: boolean } | null>(null);
  const backTo = useRef<string | null>(null);
  /** Where on a card being dragged on the map it was grabbed, in the map's units. */
  const grabOff = useRef({ x: W / 2, y: 20 });
  const [snapped, setSnapped] = useState<string | null>(null);
  // Copies flying into the holding area as it opens: from the pictures in the Duplicate box (the first time), or the
  // one Undo took off the map (when it comes back). Each lands in its place there, a little after the one before.
  const [flies, setFlies] = useState<{ id: string; x: number; y: number; scale: number; glide: boolean; delay: number; slow: boolean }[]>([]);
  const returning = copying?.returning, entering = copying?.entering;
  // Undo of putting copies on the map (The Zone open, or opening again after it closed with the last one): each flies
  // back to its place in it, from where it was on the map, a little after the one before (FlyCard: setting off gently
  // and landing where its place is once the map has zoomed to fit, as the first time).
  const [backAt, setBackAt] = useState<{ at: number; ids: string[] }>({ at: 0, ids: [] });
  const returningNow = returning ? returning.cards.filter((f) => !(backAt.at === returning.at && backAt.ids.includes(f.id))) : [];
  // The first time it opens: each copy flies from the Duplicate box's picture to its place (FlyCard), one after another.
  // As it opens, the map zooms (the holding area's cards are the map's size) so the whole copied tree fits in it: no
  // wider than the holding area can be, no taller than it is (and no closer than 100%).
  useEffect(() => {
    if (!entering || !copying || entering.add) return;
    const { width: tw, height: th } = trayLayout(copying.items, copying.cards);
    const el = scroller.current;
    const room = { w: window.innerWidth * 0.42 - 12, h: (el?.clientHeight ?? window.innerHeight * 0.7) - 72 };
    const fit = Math.max(0.15, Math.min(1, room.w / tw, room.h / th));
    const z = Math.floor(fit * 100) / 100;
    // (The zoom it had: it goes back to it once the copying is over.) Copied from the card's window, the map is about to
    // go back to how it was before the window opened: that's the zoom to go back to, and it goes to this one instead.
    if (was.current) { zoomBefore.current ??= was.current.zoom; was.current.zoom = z; return; }
    zoomBefore.current ??= zoom;
    if (Math.abs(z - zoom) > 0.01) glideZoom(z);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entering?.at]);
  // A card added while it's open, from the map: it gives a little squeeze as its copy comes out of it (as Duplicate does).
  useEffect(() => {
    const id = entering?.source, el = id ? document.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) : null;
    if (!el || reducedMotion()) return;
    el.animate([{ scale: "1 1" }, { scale: "0.92 1", offset: 0.4 }, { scale: "1 1" }], { duration: 380, easing: "cubic-bezier(0.45, 0, 0.18, 1)" });
  }, [entering?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoomBefore = useRef<number | null>(null);
  const copyingNow = !!copying;
  useEffect(() => {
    if (copyingNow || zoomBefore.current == null) return;
    const z = zoomBefore.current;
    zoomBefore.current = null;
    if (Math.abs(z - zoom) > 0.01) glideZoom(z);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copyingNow]);
  // (Which have landed, for this opening; the rest are still flying, and their places wait empty from the very first
  // frame, so no card shows twice.)
  const [landedIn, setLandedIn] = useState<{ at: number; ids: Set<string> } | null>(null);
  const stillFlying = entering ? entering.from.map((f) => f.id).filter((id) => !(landedIn?.at === entering.at && landedIn.ids.has(id))) : [];
  const flyLanded = (id: string) => setLandedIn((l) => (entering ? { at: entering.at, ids: new Set([...(l?.at === entering.at ? l.ids : []), id]) } : l));
  const [moving, setMoving] = useState<{ id: string; x: number; y: number; to?: string; before?: string | null; trash?: boolean; join?: boolean; into?: string; onto?: string } | null>(null);
  // Grouping by hand: the card (or card group) with an empty place beside it, where other cards are dragged in.
  const [gather, setGather] = useState<string | null>(null);
  // The lesson → week names, kept the same object while they don't change (the caller builds a new one each time).
  const weekKey = JSON.stringify(weekIds);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const weeksOf = useMemo(() => weekIds, [weekKey]);
  // Card groups opened to show all their cards (a group is as tall as a card until then).
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const fanRoom = useFanRoom();
  const base = useMemo(() => layout(shownLessons, wires, level, !!readOnly, weeksOf, gather, opened, gutter, readOnly ? null : fanRoom), [shownLessons, wires, level, readOnly, weeksOf, gather, opened, gutter, fanRoom]);
  // While a card is dragged, the map shows it where it would land: the other cards slide aside to make room.
  const preview = useMemo(() => {
    if (copying && copyDrag?.to && copyDrag.before !== undefined) {
      const next = placeIn(shownLessons, copying, copyDrag.id, copyDrag.to, copyDrag.before);
      return layout(next, wiresOf(next.flatMap((l) => l.modules)), level, !!readOnly, weeksOf, gather, opened, gutter);
    }
    if (!moving?.to || moving.trash || moving.before === undefined) return null;
    const changed = applyMove(shownLessons, moving.id, moving.to, moving.before);
    if (!changed.length) return null;
    const by = new Map(changed.map((l) => [l.id, l]));
    const next = shownLessons.map((l) => by.get(l.id) ?? l);
    // Cards from one answer sit in their lesson order, so a reorder among them shows in the wires' order too.
    return layout(next, wiresOf(next.flatMap((l) => l.modules)), level, !!readOnly, weeksOf, gather, opened, gutter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving?.id, moving?.to, moving?.before, moving?.trash, copyDrag?.id, copyDrag?.to, copyDrag?.before, shownLessons, wires, level, readOnly]);
  const { nodes, regions, heads, foots, width, height } = preview ?? base;
  const ghostSpots = (preview ?? base).ghosts;
  /** Whether a card deals anything (so it can fold its follow-ups away). */
  const dealsSome = (id: string) => cardWires.some((w) => nodeOf(w.from) === id);
  const [drag, setDrag] = useState<{ port: Port; x: number; y: number; over?: string } | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [searching, setSearching] = useState(false);
  // "/" opens the card search (when not typing somewhere).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t?.closest("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  // The teacher's saved cards, offered in a lesson's + Card menu (loaded when that menu opens).
  const savedAll = useLibrary(!readOnly && !!menu);
  const [menuLesson, setMenuLesson] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  // Zoomed out, the card the mouse is on turns over at once to show its kind, title and state, readable. A drag from
  // its back carries the back and turns over where it's put down.
  const [flip, setFlip] = useState<string | null>(null);
  const [flipSnap, setFlipSnap] = useState<string | null>(null);
  const flipSoon = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Pressed on its back (to drag it, maybe): which card. And one just put down that way, landing on its back.
  const flipHeld = useRef<string | null>(null);
  const [landFlip, setLandFlip] = useState<string | null>(null);
  // How far (in the map's units) a turned card slides in to stay inside the map's view.
  const [flipShift, setFlipShift] = useState<{ id: string; dx: number; dy: number } | null>(null);
  // A card turning back is still big for a moment: it stays on top of its neighbours until it has shrunk (about half a second).
  const [leaving, setLeaving] = useState<string | null>(null);
  const turnedNow = flip ?? landFlip;
  const turnedWas = useRef<string | null>(null);
  useEffect(() => {
    const was = turnedWas.current;
    turnedWas.current = turnedNow;
    if (!was || was === turnedNow) return;
    setLeaving(was);
    // (Not cleared when the next card turns: each one that turned back comes down on its own time.)
    setTimeout(() => setLeaving((x) => (x === was ? null : x)), 500);
  }, [turnedNow]);
  // Turning, done frame by frame here rather than by a CSS transition: each turnable card has how far over it is
  // (0 face, 1 back), moving like a spring toward where it's headed (its tree-flipped class says which). Its angle, size,
  // slide and which face shows are all set from that one number in the same frame, so the face swap is always exactly at
  // edge-on, even when the page is busy for a frame or the turn is cut short and picked up again. A tree-snap card
  // goes straight there.
  const turnState = useRef(new Map<HTMLElement, { p: number; v: number }>());
  const turnRaf = useRef(0);
  useLayoutEffect(() => {
    const root = inner.current;
    if (!root) return;
    cancelAnimationFrame(turnRaf.current);
    let last = performance.now();
    const w = (2 * Math.PI) / 0.5;
    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      let busy = false;
      const live = new Set<HTMLElement>();
      for (const n of root.querySelectorAll<HTMLElement>(".tree-node.tree-flippable")) {
        live.add(n);
        const st = turnState.current.get(n) ?? { p: 0, v: 0 };
        const target = n.classList.contains("tree-flipped") ? 1 : 0;
        if (n.classList.contains("tree-snap") || reducedMotion()) { st.p = target; st.v = 0; }
        else {
          // (Critically damped: no overshoot past face or back.)
          st.v += (w * w * (target - st.p) - 2 * w * st.v) * dt;
          st.p += st.v * dt;
          if (Math.abs(target - st.p) < 0.002 && Math.abs(st.v) < 0.01) { st.p = target; st.v = 0; }
          else busy = true;
        }
        turnState.current.set(n, st);
        const k = parseFloat(n.style.getPropertyValue("--flip-k")) || 1.3;
        const dx = parseFloat(n.style.getPropertyValue("--flip-dx")) || 0, dy = parseFloat(n.style.getPropertyValue("--flip-dy")) || 0;
        if (st.p === 0) n.style.transform = "";
        else n.style.transform = `translate(${dx * st.p}px, ${dy * st.p}px) perspective(1400px) rotateY(${180 * st.p}deg) scale(${1 + (k - 1) * st.p})`;
        const back = st.p > 0.5;
        if ((n.dataset.face === "back") !== back) {
          if (back) n.dataset.face = "back"; else delete n.dataset.face;
          const id = n.dataset.magic?.replace(/^card:/, "");
          for (const tag of id ? root.querySelectorAll<HTMLElement>(`[data-hold="${id}"], [data-map-copy="${id}"]`) : []) tag.style.visibility = back ? "hidden" : "";
        }
      }
      for (const n of turnState.current.keys()) if (!live.has(n)) { turnState.current.delete(n); n.style.transform = ""; delete n.dataset.face; }
      if (busy) turnRaf.current = requestAnimationFrame(step);
    };
    step(performance.now());
    return () => cancelAnimationFrame(turnRaf.current);
  }, [flip, landFlip, leaving, flipSnap, moving, zoom]);
  // Where a turned card is, as it was before it turned and grown to its turned size: while it turns it's edge-on for an
  // instant (and would seem to leave the pointer), so whether the pointer is still on it is judged by this, not by it.
  const flipRect = useRef<{ l: number; t: number; r: number; b: number } | null>(null);
  const flipTabs = useRef<DOMRect[]>([]);
  const inFlipRect = (x: number, y: number) => { const r = flipRect.current; return !!r && x >= r.l && x <= r.r && y >= r.t && y <= r.b; };
  /** Turn this card over (at once): where it is now is kept as its flipRect. */
  const armFlip = (el: HTMLElement, id: string) => {
    if (flipSoon.current) { clearTimeout(flipSoon.current); flipSoon.current = null; }
    const k = Math.max(1.3, 130 / (W * zoom));
    // (At once, in one render: the card turning back and this one turning over move in the same frame.)
    {
      // (Where it sits, not how big it is now: it may still be shrinking back from a moment ago.)
      const o = inner.current?.getBoundingClientRect(), z = zoom;
      const r = o ? { left: o.left + el.offsetLeft * z, top: o.top + el.offsetTop * z, right: o.left + (el.offsetLeft + el.offsetWidth) * z, bottom: o.top + (el.offsetTop + el.offsetHeight) * z, width: el.offsetWidth * z, height: el.offsetHeight * z } : el.getBoundingClientRect();
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, hw = (r.width * k) / 2, hh = (r.height * k) / 2;
      // Turned, it's bigger: where that would cross the edge of the map's view (which clips it), it slides in as it
      // turns, just far enough to be whole.
      let clip: HTMLElement | null = el.parentElement;
      while (clip && getComputedStyle(clip).overflow === "visible") clip = clip.parentElement;
      const v = (clip ?? document.documentElement).getBoundingClientRect(), pad = 8;
      const l = cx - hw, rr = cx + hw, t = cy - hh, b = cy + hh;
      const dx = l < v.left + pad ? v.left + pad - l : rr > v.right - pad ? v.right - pad - rr : 0;
      const dy = t < v.top + pad ? v.top + pad - t : b > v.bottom - pad ? v.bottom - pad - b : 0;
      setFlipShift({ id, dx: dx / zoom, dy: dy / zoom });
      // (Still on it while the pointer is where it was or where it went.)
      flipRect.current = { l: Math.min(r.left, l + dx), r: Math.max(r.right, rr + dx), t: Math.min(r.top, t + dy), b: Math.max(r.bottom, b + dy) };
      // Its paper tabs, where they are before it turns (turned, it hides them): the pointer going there turns it back.
      flipTabs.current = [...el.querySelectorAll<HTMLElement>(".paper-tab")].map((t) => t.getBoundingClientRect());
      setFlipSnap(null); setFlip(id);
    }
  };
  useEffect(() => {
    if (!flip) return;
    const off = () => setFlip((f) => (f === flip ? null : f));
    const move = (ev: PointerEvent) => {
      // Onto one of its paper tabs: it turns back, so the tab can be pressed.
      if (flipTabs.current.some((r) => ev.clientX >= r.left - 2 && ev.clientX <= r.right + 2 && ev.clientY >= r.top - 2 && ev.clientY <= r.bottom + 2)) { off(); return; }
      // Onto another card's own place (even where the turned card, grown, covers it): that one turns now, this one
      // turns back from wherever its turn has got to.
      // (Judged by where each card sits, not how big it is now: one still shrinking back mustn't take the pointer.)
      const root = inner.current;
      if (ev.buttons === 0 && root) {
        const o = root.getBoundingClientRect();
        const other = [...root.querySelectorAll<HTMLElement>(".tree-node.tree-flippable")].find((n) => {
          if (n.dataset.magic === `card:${flip}`) return false;
          const l = o.left + n.offsetLeft * zoom, t = o.top + n.offsetTop * zoom;
          return ev.clientX >= l && ev.clientX <= l + n.offsetWidth * zoom && ev.clientY >= t && ev.clientY <= t + n.offsetHeight * zoom;
        });
        const oid = other?.dataset.magic?.replace(/^card:/, "");
        if (other && oid) { armFlip(other, oid); return; }
      }
      if (inFlipRect(ev.clientX, ev.clientY)) return;
      off();
      // Off it and onto a card it was covering: that card never heard the pointer arrive, so it's told now.
      const next = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>(".tree-node.tree-flippable");
      const id = next?.dataset.magic?.replace(/^card:/, "");
      if (next && id && id !== flip && ev.buttons === 0) armFlip(next, id);
    };
    const out = (ev: MouseEvent) => { if (!ev.relatedTarget) off(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("mouseout", out);
    window.addEventListener("wheel", off, { passive: true });
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("mouseout", out); window.removeEventListener("wheel", off); };
    // (armFlip is this render's: the zoom can't change while a card is turned — the wheel turns it back first.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flip]);
  /** The lesson whose pack cover window is open. */
  const [packFor, setPackFor] = useState<string | null>(null);
  // Wires between cards are elastic bands (components/teacher/ElasticWire.tsx): pointed at, the mini scissors sit on the
  // band where the pointer is; a click cuts it there, and its halves go home to their diamonds (`snaps`, while they do).
  const [snip, setSnip] = useState<{ key: string; f: number; closing?: boolean } | null>(null);
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const snapSeq = useRef(0);
  // Every wire there was at the last drawing: one that isn't is new, and twangs as it's drawn.
  const seenWires = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  // A card just put down after a drag: it settles from the ghost's tilt with a small sway (lib/jelly.ts).
  const [settling, setSettling] = useState<string | null>(null);
  const ghostTilt = useRef(2);
  useEffect(() => {
    if (!settling) return;
    const t = setTimeout(() => setSettling(null), 1600);
    return () => clearTimeout(t);
  }, [settling]);
  // Words edited in place on a card (double-click a title, a question or an answer).
  const [typing, setTyping] = useState<{ id: string; field: string; value: string } | null>(null);
  // A card being dragged to another lesson, and where the pointer is.
  const [dragged, setDragged] = useState(false);
  // The same, read at once (a click right after letting go comes before the page has drawn the state above).
  const justMoved = useRef(false);
  // Cards picked to put in a card group: shift-click a card, or shift-drag a box around several.
  const [picks, setPicks] = useState<Set<string>>(new Set());
  // A card's corner label that goes away (Hold once dealt, Copy once changed…) goes up in smoke.
  useEffect(() => watchSmoke(document.body), []);
  // "Group cards" from the toolbar: tapping a card picks it (shift-click does the same at any time).
  const [picking, setPicking] = useState(false);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  // Space held down: dragging the map's background moves it (as in drawing apps), instead of drawing a box.
  const spaceDown = useRef(false);
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const down = (e: KeyboardEvent) => { if (e.code === "Space" && !typing(e.target)) { if (!spaceDown.current && scroller.current) scroller.current.style.cursor = "grab"; spaceDown.current = true; e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { spaceDown.current = false; if (scroller.current) scroller.current.style.cursor = ""; } };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);
  // Hold a lesson's name: the names jiggle, and dragging one puts its lesson somewhere else, in its week or another.
  const [sorting, setSorting] = useState(false);
  const [lifted, setLifted] = useState<{ id: string; x: number; y: number; slot: Slot | null; why: string | null } | null>(null);
  const noClick = useRef(false);
  // Hold a card (like an app on a phone's home screen): the cards jiggle and each shows a button to delete it.
  const [jiggle, setJiggle] = useState(false);
  // The jiggle runs as its own animation on each card's `rotate`, so it never touches the cards' CSS animation: ending
  // it doesn't replay their fade-in (the whole map used to flash on Done).
  useEffect(() => {
    if (!jiggle || reducedMotion()) return;
    const els = [...(scroller.current?.querySelectorAll<HTMLElement>(".tree-node") ?? [])];
    const wiggle = (i: number): KeyframeAnimationOptions => ({ duration: 260, iterations: Infinity, direction: "alternate", easing: "ease-in-out", delay: -(i % 5) * 70 });
    const runs = els.map((el, i) => el.animate([{ rotate: "-0.9deg" }, { rotate: "0.9deg" }], wiggle(i)));
    // Its tags (Hold, Copy) wiggle with it, as if stuck on it: the same turn, in step, about the card's own middle. (Read
    // from where they're going, their style, not where they are: they may still be sliding to the top edge.)
    const px = (v: string) => parseFloat(v) || 0;
    const tagRuns = els.flatMap((el, i) => {
      const id = el.dataset.node;
      if (!id) return [];
      const cx = px(el.style.left) + el.offsetWidth / 2, cy = px(el.style.top) + el.offsetHeight / 2;
      return [...(scroller.current?.querySelectorAll<HTMLElement>(`[data-hold="${CSS.escape(id)}"], [data-map-copy="${CSS.escape(id)}"]`) ?? [])].map((t) => {
        t.style.transformOrigin = `${cx - px(t.style.left) - px(t.style.marginLeft)}px ${cy - px(t.style.top)}px`;
        return t.animate([{ rotate: "-0.9deg" }, { rotate: "0.9deg" }], wiggle(i));
      });
    });
    return () => [...runs, ...tagRuns].forEach((a) => a.cancel());
  }, [jiggle, nodes.size]);
  // A card's video or picture, opened big from its thumbnail.
  const [viewing, setViewing] = useState<{ a: Attachment; title: string; from: DOMRect; open: boolean } | null>(null);
  const [born] = useState(() => new Map<string, { x: number; y: number }>());

  const targets = useMemo(() => new Map([...nodes].map(([id, n]) => [id, { x: n.x, y: n.y }])), [nodes]);
  // Cards that were in a group a moment ago (it was ungrouped) come out of where the group was.
  const wasIn = useRef(groupOf);
  // A follow-up shown again (its card unfolded) settles into its own place from a little above, so the wire into it
  // grows straight down instead of first reaching up to where the card above it is.
  const drop = (p?: { x: number; y: number }) => (p ? { x: p.x, y: p.y - 18 } : undefined);
  const pos = useGlide(targets, (id, now) => born.get(id) ?? (wasIn.current.has(id) ? now.get(topOf(id, wasIn.current)) : undefined) ?? (nodes.get(id)?.parent ? drop(targets.get(id)) : undefined));
  useEffect(() => { wasIn.current = groupOf; }, [groupOf]);
  const at = (id: string) => pos.get(id) ?? targets.get(id)!;
  /** The room on a card's right before the next card in its row (its paper tab reaches that far, no further). */
  const gapRight = (nd: { m: Module; x: number; y: number; lessonId: string }) => {
    let gap = HGAP;
    for (const n of nodes.values()) if (n.lessonId === nd.lessonId && n.m.id !== nd.m.id && Math.abs(n.y - nd.y) < 1 && n.x > nd.x) gap = Math.min(gap, n.x - nd.x - W);
    return Math.max(16, gap);
  };
  const lessonIndex = (lid: string) => lessons.findIndex((l) => l.id === lid);

  // How many students each answer or score band sent down its wire.
  const took = (w: Wire) => students.filter((s) => picked(progress[s.id]?.[w.from]?.dealt?.[w.q], w)).length;
  /** With students' paths on: how many went down an answer's (or score range's) wire, shown in that row. */
  const wentBadge = (from: string, q: string, option: number) => {
    if (!live) return null;
    const w = wires.find((x) => x.from === from && x.q === q && x.option === option);
    const n = w ? took(w) : 0;
    return n ? <span className="chip h-5 flex-none bg-[#4b56a8] px-1.5 text-[10.5px] text-white" title={`${n} student${n === 1 ? "" : "s"} went this way`}><Icon name="users" size={10} />{n}</span> : null;
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu && !busy && !document.querySelector("[data-confirm]")) setMenu(null);
      if (e.key === "Escape" && sorting) setSorting(false);
      if (e.key === "Escape" && jiggle && !busy && !document.querySelector("[data-confirm]")) setJiggle(false);
      if (e.key === "Escape" && gather && !busy && !document.querySelector("[data-confirm]")) endGather();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menu, busy, jiggle, gather, sorting]);
  useEffect(() => {
    if (!fresh) return;
    const t = setTimeout(() => setFresh(null), 1600);
    return () => clearTimeout(t);
  }, [fresh]);
  // A card just put down comes into view, so it never lands out of sight below the fold (a moved card stays put).
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!fresh || fresh === landing || shown.current === fresh || !targets.has(fresh) || !born.has(fresh)) return;
    shown.current = fresh;
    requestAnimationFrame(() => bringIntoView(fresh));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fresh, targets]);
  // The map fills the rest of the screen below wherever it starts (a banner above it moves it down), so its
  // controls stay on screen and the page's footer sits just below.
  const [fill, setFill] = useState<number | null>(null);
  const [view, setView] = useState(0);
  /** How far the contents panel pushes the page: until its edge is clear of the map's. */
  const [push, setPush] = useState(0);
  // (On the screen, where the panel is: the page's own translate is in its pixels, which a bigger text size zooms.)
  const pushFor = (el: HTMLElement) => { const page = el.closest<HTMLElement>("[data-page]"); return Math.max(0, Math.round(TOC_EDGE + 14 - el.getBoundingClientRect().left + (page ? (parseFloat(getComputedStyle(page).translate) || 0) * zoomOf(page) : 0))); };
  const hasCards = (id: string) => !!lessons.find((l) => l.id === id)?.modules.length;
  /** The canvas ends a little past the rows. */
  const canvasW = width - (level === "far" ? 0 : 20);
  /**
   * How wide a lesson's band is: as wide as the longest lesson, and at least the map (zoomed far out, its column).
   * While copies are being placed, a little room past each lesson's last card, to drop one at its end (zoomed far out,
   * no further than the next week's column allows).
   */
  const endRoom = (r: Region) => {
    if (!copying || copying.min) return 0;
    if (level !== "far") return END_ROOM;
    const right = r.x - 20 + r.w + 40;
    const next = Math.min(...base.regions.filter((o) => o !== r && o.x > r.x && o.y < r.y + r.h && o.y + o.h > r.y).map((o) => o.x - 20));
    return Math.max(0, Math.min(END_ROOM, next - right - 24));
  };
  const bandW = (r: Region) => (level === "far" ? r.w + 40 : Math.max(canvasW - r.x + 20 - 10, view / zoom - 40)) + endRoom(r);
  useEffect(() => {
    const measure = () => {
      const el = scroller.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setView(el.clientWidth);
      setPush(pushFor(el));
      // (The room left on the screen, as the map's own height: lib/zoom.ts.)
      setFill(Math.max(480, (window.innerHeight - top - 16) / zoomOf(el)));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    // (Everything round it: a banner above it that's closed makes one of these shorter.)
    for (let x = scroller.current?.parentElement; x && x !== document.body; x = x.parentElement) ro.observe(x);
    return () => { window.removeEventListener("resize", measure); ro.disconnect(); };
  }, []);

  // The card being edited stands left of the editor's window, not under it, whatever opened it. A card just added goes
  // there first (it lands, then its window opens). Meanwhile the map has room past its ends, so any card can get there.
  const [landing, setLanding] = useState<string | null>(null);
  const slotted = landing ?? selected ?? null;
  const [roomy, setRoomy] = useState<{ right: number; below: number } | null>(null);
  const inner = useRef<HTMLDivElement>(null);
  const gliding = useRef<Animation | null>(null);
  // Where the map was before the card opened: it goes back there when the window closes.
  const was = useRef<{ left: number; top: number; zoom: number } | null>(null);
  /**
   * Change where the map is (its scroll, its zoom, the room past its ends) and glide there. The change is made at once,
   * and the canvas is then drawn from where it was to where it is: nothing is laid out on the way, so it can't stutter,
   * and it ends exactly where it belongs. A move that comes during another carries on from where that one is.
   */
  function glideTo(apply: (el: HTMLElement) => void, after?: () => void) {
    const el = scroller.current, box = inner.current;
    if (!el || !box) return;
    // (In the map's own pixels: with a bigger text size the page is zoomed, and the transform is drawn zoomed too.)
    const k = pageZoom();
    const a = box.getBoundingClientRect(), from = a.width / box.offsetWidth / k;
    gliding.current?.cancel();
    apply(el);
    const b = box.getBoundingClientRect(), to = b.width / box.offsetWidth / k;
    // (Where things will be once the glide is over: the map is there now, before it's drawn gliding.)
    after?.();
    if (reducedMotion() || (Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(from - to) < 0.005)) return;
    gliding.current = box.animate([{ transform: `translate(${(a.left - b.left) / k}px, ${(a.top - b.top) / k}px) scale(${from})` }, { transform: `scale(${to})` }], { duration: EDITOR_MS, easing: EDITOR_EASE });
  }
  /** Put a card in the room left of the editor's window. False where there's none (a small screen). */
  function toSlot(id: string): boolean {
    const el = scroller.current, n = nodes.get(nodeOf(id)), edge = editorLeft(window.innerWidth);
    if (!el || !n || edge == null) return false;
    // On screen (the window's edge is), then in the map's own pixels for scrolling and zoom (see pageZoom).
    const k = pageZoom(), s0 = el.getBoundingClientRect();
    const r = { left: s0.left / k, top: s0.top / k, bottom: s0.bottom / k };
    const from = Math.max(0, r.left) + 6 / k, room = (edge - 12) / k - from;
    // Zoomed in too far for a card to fit there: zoomed out while the window is open.
    const z = W * zoom > room && room > 120 ? Math.floor((room / W) * 100) / 100 : zoom;
    const top = Math.max(0, r.top) - r.top, see = Math.min(r.bottom, window.innerHeight / k) - Math.max(0, r.top), fan = n.m.type === "group" ? FAN * z : 0;
    glideTo((x) => {
      if (z !== zoom) flushSync(() => setZoom(z));
      x.scrollLeft = Math.max(0, n.x * z - (from - r.left) - (room - W * z) / 2);
      x.scrollTop = Math.max(0, n.y * z - top - Math.max(20 + fan, (see - n.h * z) / 2));
    });
    return true;
  }
  const slotNode = slotted ? nodes.get(nodeOf(slotted)) : undefined;
  const lastSlot = useRef<string | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (slotted) {
      lastSlot.current = slotted;
      was.current ??= { left: el.scrollLeft, top: el.scrollTop, zoom };
      // eslint-disable-next-line react-hooks/set-state-in-effect -- measured from the page
      setRoomy((now) => now ?? (editorLeft(window.innerWidth) == null ? null : { right: el.clientWidth, below: el.clientHeight }));
      return;
    }
    const back = was.current, id = lastSlot.current;
    was.current = null;
    // Where the card that was open will be: its window shrinks back into it there (CardEditor), as the map glides.
    const home = () => {
      const r = id ? document.querySelector(`[data-node="${CSS.escape(nodeOf(id))}"]`)?.getBoundingClientRect() : undefined;
      if (r) window.dispatchEvent(new CustomEvent("qh-card-home", { detail: { x: r.left, y: r.top, w: r.width, h: r.height } }));
    };
    // (A moment later: the window hears it once it's listening.)
    if (!back || editorLeft(window.innerWidth) == null) { setTimeout(home, 0); if (roomy) requestAnimationFrame(() => setRoomy(null)); return; }
    const raf = requestAnimationFrame(() => glideTo((x) => {
      flushSync(() => { setRoomy(null); setZoom(back.zoom); });
      // Back where it was, but with the card that was open in sight.
      const n = id ? nodes.get(nodeOf(id)) : undefined, z = back.zoom, see = (at: number, size: number, view: number, now: number, lead: number) =>
        size > view ? at - lead : Math.min(Math.max(now, at + size - view), at - lead);
      const w = n ? W * z : 0, h = n ? Math.min(n.h * z, x.clientHeight - 60) : 0, fan = n?.m.type === "group" ? FAN * z : 0;
      x.scrollLeft = n ? see(n.x * z, w + 24, x.clientWidth, back.left, 24) : back.left;
      x.scrollTop = n ? see(n.y * z - fan, h + fan + 24, x.clientHeight, back.top, 24) : back.top;
    }, home));
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotted]);
  useEffect(() => {
    if (!slotted || !slotNode) return;
    const go = () => { if (!toSlot(slotted)) bringIntoView(slotted); };
    const raf = requestAnimationFrame(go);
    window.addEventListener("resize", go);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", go); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotted, !!roomy, slotNode?.x, slotNode?.y, zoom, fill]);

  // A card just added: it flies from where it was picked to its place, and only then does its window open.
  const pickedFrom = useRef<DOMRect | null>(null);
  const landed = useRef<string | null>(null);
  const onLanded = useRef<() => void>(() => {});
  function land(id: string, then: () => void) {
    if (reducedMotion()) { then(); return; }
    onLanded.current = then;
    setLanding(id);
  }
  useEffect(() => {
    if (!landing || landed.current === landing || !targets.has(landing)) return;
    landed.current = landing;
    const el = scroller.current?.querySelector<HTMLElement>(`[data-node="${landing}"]`), r = pickedFrom.current, n = targets.get(landing)!;
    pickedFrom.current = null;
    if (el && r && scroller.current) {
      const p = toCanvas(r.left + r.width / 2, r.top + r.height / 2), k = Math.min(1, Math.min(r.width, 170) / zoom / W / pageZoom());
      el.style.zIndex = "40";
      const h = el.offsetHeight, opacity = held?.get(landing) === false ? 0.5 : 1;
      el.animate([
        { translate: `${p.x - n.x - W / 2}px ${p.y - n.y - h / 2}px`, scale: String(k), rotate: "-4deg", opacity, transform: "none" },
        { translate: `${(p.x - n.x - W / 2) * 0.3}px ${(p.y - n.y - h / 2) * 0.3 - 34}px`, scale: "1.04", rotate: "2deg", opacity, transform: "none", offset: 0.6 },
        { translate: "0 0", scale: "1", rotate: "0deg", opacity, transform: "none" },
      ], { duration: 620, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" }).finished.then(() => { el.style.zIndex = ""; }, () => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landing, targets]);
  useEffect(() => {
    if (!landing) return;
    // While it's still on its way its window starts to open, so the two arrive together in one movement.
    const t = setTimeout(() => { onLanded.current(); requestAnimationFrame(() => requestAnimationFrame(() => setLanding(null))); }, 120);
    return () => clearTimeout(t);
  }, [landing]);

  // The contents panel opens while the pointer is over the map's left edge or the panel (it closes a moment after).
  const [toc, setToc] = useState(false);
  // The contents panel goes into <body>, once the page is in the browser.
  const [portalReady, setPortalReady] = useState(false);
  // Names measured before their font was there are measured again.
  const [, setFonts] = useState(0);
  useEffect(() => { let on = true; void document.fonts?.ready.then(() => { if (on) { widths.clear(); setFonts((n) => n + 1); } }); return () => { on = false; }; }, []);
  // A tab's name, shown beside it in <body> (the map's scroll box and the cards around would cut a tip drawn in place).
  const [tip, setTip] = useState<{ text: string; x: number; y: number; side: "right" | "below" } | null>(null);
  const tipOn = (text: string, side: "right" | "below") => {
    const show = (el: HTMLElement) => { const r = el.getBoundingClientRect(); setTip(side === "right" ? { text, side, x: r.right + 8, y: r.top + r.height / 2 } : { text, side, x: r.left + r.width / 2, y: r.bottom + 8 }); };
    return {
      onPointerEnter: (e: React.PointerEvent<HTMLElement>) => show(e.currentTarget),
      onPointerLeave: () => setTip(null),
      onFocus: (e: React.FocusEvent<HTMLElement>) => show(e.currentTarget),
      onBlur: () => setTip(null),
    };
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- document.body exists only in the browser
  useEffect(() => setPortalReady(true), []);
  const tocTimer = useRef<number>(0);
  const openToc = () => { window.clearTimeout(tocTimer.current); setToc(true); };
  const closeToc = () => { window.clearTimeout(tocTimer.current); tocTimer.current = window.setTimeout(() => setToc(false), 280); };
  // It pushes the whole page aside as it comes (the two move as one), and the page goes back as it goes. Not while a card
  // is open: the map and the editor's window hold their places.
  useEffect(() => {
    const page = scroller.current?.closest<HTMLElement>("[data-page]");
    if (!page || !toc || slotted) return;
    const by = pushFor(scroller.current!);
    document.documentElement.style.overflowX = "clip";
    page.style.transition = `translate ${TOC_MOVE}`;
    page.style.translate = `${by / zoomOf(page)}px 0`;
    return () => { page.style.translate = "0 0"; };
  }, [toc, slotted]);
  useEffect(() => {
    // Back in place: nothing left on the page (a moved page is what "fixed" things inside it are placed from).
    if (toc && !slotted) return;
    const page = scroller.current?.closest<HTMLElement>("[data-page]");
    const t = setTimeout(() => { if (page) { page.style.translate = ""; page.style.transition = ""; } document.documentElement.style.overflowX = ""; }, 460);
    return () => clearTimeout(t);
  }, [toc, slotted]);
  useEffect(() => () => { document.documentElement.style.overflowX = ""; }, []);
  // The lesson in the middle of the view, for the contents panel.
  const [inView, setInView] = useState<string | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let raf = 0;
    const look = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const cx = (el.scrollLeft + el.clientWidth / 2) / zoom, cy = (el.scrollTop + el.clientHeight / 3) / zoom;
        let best: string | null = null, d = Infinity;
        for (const r of regions) {
          const dx = cx < r.x ? r.x - cx : cx > r.x + r.w ? cx - r.x - r.w : 0;
          const dy = cy < r.y ? r.y - cy : cy > r.y + r.h ? cy - r.y - r.h : 0;
          const k = dx * dx + dy * dy;
          if (k < d) { d = k; best = r.lesson.id; }
        }
        setInView(best);
        onInView?.(best);
      });
    };
    look();
    el.addEventListener("scroll", look, { passive: true });
    return () => { el.removeEventListener("scroll", look); cancelAnimationFrame(raf); };
  }, [regions, zoom]);

  /** Scroll so a card (or a lesson's region) sits in view (the map already stops at the editor panel when it's open). */
  function bringIntoView(id: string, z = zoom) {
    if (slotted && nodeOf(slotted) === nodeOf(id) && toSlot(id)) return;
    const el = scroller.current;
    if (!el) return;
    const n = targets.get(id);
    const r = regions.find((x) => x.lesson.id === id) ?? regions.find((x) => weekIds[x.lesson.id] === id);
    const px = n ? n.x + W / 2 : r ? r.x + Math.min(r.w, 700) / 2 : null;
    const py = n ? n.y + 80 : r ? r.y + TOP + 120 : null;
    if (px == null || py == null) return;
    const room = el.clientWidth;
    // A lesson wider than the view starts at its left edge (its name and first cards), not cut off in the middle.
    const left = r && !n && (r.w + 40) * z > room ? (r.x - 48 - gutter) * z : px * z - room / 2;
    // A lesson starts at its top (its name and first row of cards).
    // (The first of a week: from the week's name.)
    const top = r && !n ? (r.y - 8 - (heads.some((h) => h.y + WEEK_H === r.y && h.x === r.x) ? WEEK_H : 0)) * z : py * z - el.clientHeight / 2.4;
    el.scrollTo({ left: Math.max(0, left), top: Math.max(0, top), behavior: "smooth" });
  }
  // Going to a lesson from far out: zoom in to where cards can be read, then scroll there once the map has redrawn.
  const [going, setGoing] = useState<string | null>(null);
  function goTo(id: string) {
    if (zoom < 0.55) { setZoom(0.7); setGoing(id); } else bringIntoView(id);
  }
  useEffect(() => {
    if (!going) return;
    const id = going;
    requestAnimationFrame(() => { bringIntoView(id); setGoing(null); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [going, regions]);
  // A card brought into view (from the panel, a search) that is folded away: unfold what hides it first.
  function reveal(target: string) {
    const up = new Set<string>();
    const climb = (id: string) => { for (const w of cardWires) if (w.to === id) { const f = nodeOf(w.from); if (!up.has(f)) { up.add(f); climb(f); } } };
    climb(target);
    // Scroll to it once the map has redrawn with it in place.
    setGoing(target);
    setFolded((f) => new Set([...f].filter((x) => !up.has(x))));
  }
  useEffect(() => {
    if (!focus || !hidden.has(focus.id)) return;
    // Opening a card from elsewhere (a link, search) unfolds the branch it's on: the map follows an outside change.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reveal(focus.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.at]);
  useEffect(() => {
    if (focus) requestAnimationFrame(() => bringIntoView(focus.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.at]);

  // Pinch on a trackpad (or ctrl/⌘ + scroll) zooms the map, never the page. React's wheel listener can't stop the
  // browser's own zoom (it's passive), so these are the browser's listeners. Safari pinches with gesture events.
  const zoomer = useRef({ zoom, zoomTo: (z: number) => { void z; } });
  useEffect(() => { zoomer.current.zoom = zoom; zoomer.current.zoomTo = zoomTo; });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomer.current.zoomTo(zoomer.current.zoom * Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) * 0.008));
    };
    let start = 1;
    const gStart = (e: Event) => { e.preventDefault(); start = zoomer.current.zoom; };
    const gChange = (e: Event) => { e.preventDefault(); const k = (e as Event & { scale?: number }).scale; if (k) zoomer.current.zoomTo(start * k); };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", gStart, { passive: false } as AddEventListenerOptions);
    el.addEventListener("gesturechange", gChange, { passive: false } as AddEventListenerOptions);
    return () => { el.removeEventListener("wheel", wheel); el.removeEventListener("gesturestart", gStart); el.removeEventListener("gesturechange", gChange); };
  }, []);

  // The holding area zooms the map too (its cards are the map's size), with the same pinch or ctrl/⌘ + scroll.
  const trayOpen = !!copying && !copying.min;
  useEffect(() => {
    const el = trayOpen ? document.querySelector<HTMLElement>("[data-copy-tray]") : null;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomer.current.zoomTo(zoomer.current.zoom * Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) * 0.008));
    };
    let start = 1;
    const gStart = (e: Event) => { e.preventDefault(); start = zoomer.current.zoom; };
    const gChange = (e: Event) => { e.preventDefault(); const k = (e as Event & { scale?: number }).scale; if (k) zoomer.current.zoomTo(start * k); };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", gStart, { passive: false } as AddEventListenerOptions);
    el.addEventListener("gesturechange", gChange, { passive: false } as AddEventListenerOptions);
    return () => { el.removeEventListener("wheel", wheel); el.removeEventListener("gesturestart", gStart); el.removeEventListener("gesturechange", gChange); };
  }, [trayOpen]);
  /** Zoom, keeping the middle of the view still, gliding there (as the map does around the card's window) rather than
   *  jumping: for the zooms the map makes by itself. */
  function glideZoom(z: number) {
    const el = scroller.current;
    const nz = Math.min(1.6, Math.max(0.15, +z.toFixed(2)));
    if (!el) return setZoom(nz);
    const cx = (el.scrollLeft + el.clientWidth / 2) / zoom, cy = (el.scrollTop + el.clientHeight / 2) / zoom;
    // (Just after the effect that asks for it: flushSync can't draw the new zoom from inside one, and the glide would
    // only move, then jump to the new size at the end.)
    queueMicrotask(() =>
      glideTo((x) => {
        flushSync(() => setZoom(nz));
        x.scrollLeft = cx * nz - x.clientWidth / 2;
        x.scrollTop = cy * nz - x.clientHeight / 2;
      }),
    );
  }
  /** Zoom keeping the middle of the view still. */
  function zoomTo(z: number) {
    const el = scroller.current;
    const nz = Math.min(1.6, Math.max(0.15, +z.toFixed(2)));
    if (!el) return setZoom(nz);
    const cx = (el.scrollLeft + el.clientWidth / 2) / zoom, cy = (el.scrollTop + el.clientHeight / 2) / zoom;
    setZoom(nz);
    requestAnimationFrame(() => { el.scrollLeft = cx * nz - el.clientWidth / 2; el.scrollTop = cy * nz - el.clientHeight / 2; });
  }
  /**
   * The zoom button: first the widest lesson's row fills the map's width (lessons read top to bottom, so scroll down
   * for the rest); pressed again, the whole course fits.
   */
  const fitAll = () => {
    const el = scroller.current;
    if (!el) return;
    const byWidth = Math.max(0.15, Math.min(1, (el.clientWidth - 24) / width));
    // The whole course is seen zoomed far out, where weeks are columns: size it from that layout.
    const far = layout(shownLessons, wires, "far", !!readOnly, weeksOf, null, new Set(), gutter);
    let whole = Math.max(0.15, Math.min(1, (el.clientWidth - 24) / far.width, (el.clientHeight - 24) / far.height));
    if (whole >= 0.55) whole = Math.max(0.15, Math.min(1, (el.clientWidth - 24) / width, (el.clientHeight - 24) / height));
    setZoom(Math.abs(zoom - byWidth) < 0.01 ? whole : byWidth);
    requestAnimationFrame(() => el.scrollTo({ left: 0, top: 0, behavior: "smooth" }));
  };

  const toCanvas = (cx: number, cy: number) => {
    const r = scroller.current!.getBoundingClientRect(), k = pageZoom();
    return { x: ((cx - r.left) / k + scroller.current!.scrollLeft) / zoom, y: ((cy - r.top) / k + scroller.current!.scrollTop) / zoom };
  };
  // Duplicating a card with the cards it leads to (lib/copytree.ts): the copies wait in a holding area (CopyTray) on
  // the map's left, and are dragged from there into lessons. Where each one is now is read from the lessons.
  const copyIds = new Set(copying?.cards.map((c) => c.id) ?? []);
  /** A line from this answer of a card on the map into The Zone (its diamond is lit, as for any line). */
  // (And from a copy already placed, to one still in The Zone: the line is written once that one is placed too.)
  const zoneOut = (from: string, q: string, option: number) => !!copying?.links.some((l) => l.from === from && l.q === q && l.option === option && (l.pending || (!l.out && copyPlaced.has(l.a) && !copyPlaced.has(l.b))));
  const copyPlaced = new Map<string, string>();
  // (A card moved in from the map is still in its lesson, but it's in The Zone till it's placed.)
  if (copying) for (const l of lessons) for (const m of l.modules) if (copyIds.has(m.id) && !copying.away?.includes(m.id)) copyPlaced.set(m.id, l.id);
  const [copyNav, setCopyNav] = useState(false);
  // In the holding area, as on the map: held, the copies wiggle with their delete and bundle buttons; bundling, a tap
  // on another copy puts it in; dragged along its row, a copy reorders; held over another copy, it bundles with it.
  const [trayJiggle, setTrayJiggle] = useState(false);
  // The holding area's width, set by dragging the handle between it and the map (double-click: back to its own width).
  const [trayW, setTrayW] = useState<number | null>(null);
  function resizeTray(e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const tray = document.querySelector<HTMLElement>("[data-copy-tray]"), row = tray?.parentElement;
    if (!tray || !row) return;
    const k = zoomOf(tray), x0 = e.clientX, w0 = tray.offsetWidth, max = row.offsetWidth * 0.72;
    document.body.style.cursor = "col-resize";
    const move = (ev: PointerEvent) => setTrayW(Math.round(Math.max(220, Math.min(max, w0 + (ev.clientX - x0) / k))));
    const up = () => { document.body.style.cursor = ""; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  const [trayGather, setTrayGather] = useState<string | null>(null);
  // While bundling in The Zone, a copy held over its empty place: "" (it can go in), or why it can't; null: not over it.
  const [gatherOver, setGatherOver] = useState<string | null>(null);
  // A copy dragged about inside The Zone: where it would land (on the dots), in The Zone's own units.
  // (`lx`, `ly`: where the card is right now, under the pointer; `x`, `y`: the dots it would land on, if `snap`.)
  const [trayDrop, setTrayDrop] = useState<{ id: string; x: number; y: number; lx: number; ly: number; snap: boolean } | null>(null);
  const [trayOrder, setTrayOrder] = useState<{ id: string; before: string | null } | null>(null);
  const [trayOnto, setTrayOnto] = useState<string | null>(null);
  /**
   * A line being pulled across The Zone and the map, in the window's own pixels (it crosses from one to the other):
   * from its answer's diamond to the pointer, `over` what it would join (`ok`: it can).
   */
  // The Zone minimized into its pocket and back: how it goes and comes (CopyTray, ZonePocket), and a card held over the pocket.
  const zoneMotion = useRef<{ going: "min" | null; from: DOMRect | null; sink: number; mapLeft: number | null }>({ going: null, from: null, sink: 0, mapLeft: null });
  /** Where the map is now (as the press that minimizes or brings back The Zone happens): it glides from there. */
  const markMap = () => { zoneMotion.current.mapLeft = scroller.current?.getBoundingClientRect().left ?? null; };
  const [pocketHot, setPocketHot] = useState(false);
  const pocketHotNow = useRef(false);
  // (Each handed over once: CopyTray takes them as it goes or comes.)
  const zoneMoves = useRef({
    // (Kept a moment, not cleared at once: an effect run twice in a row, as React may, gets it both times.)
    going: () => { const g = zoneMotion.current.going; setTimeout(() => { zoneMotion.current.going = null; }, 80); return g; },
    from: () => { const f = zoneMotion.current.from; setTimeout(() => { zoneMotion.current.from = null; }, 80); return f; },
  }).current;
  /** A card's place on the map pressed while it's in The Zone: The Zone shows it (out of its pocket first). */
  const showInZone = (id: string) => {
    const go = () => { document.querySelector(`[data-tray-card="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", inline: "center", behavior: reducedMotion() ? "auto" : "smooth" }); setTrayOnto(id); setTimeout(() => setTrayOnto((x) => (x === id ? null : x)), 1200); };
    if (copying?.min) { const p = document.querySelector("[data-zone-pocket]")?.getBoundingClientRect(); markMap(); zoneMotion.current.from = p ?? null; onMinZone?.(false); setTimeout(go, ZONE_MS + 60); }
    else go();
  };
  const minimizeZone = () => { markMap(); zoneMotion.current.going = "min"; zoneMotion.current.sink = ZONE_MS - 120; onMinZone?.(true); };
  // As it goes into its pocket or comes out, the map glides over into the room it leaves, or makes room for it, on the
  // same curve (its contents moved from where they were to where they are now).
  const minWas = useRef<boolean | null>(copying ? !!copying.min : null);
  useLayoutEffect(() => {
    const el = scroller.current, box = inner.current, was = zoneMotion.current.mapLeft;
    if (el && box && copying && minWas.current !== null && minWas.current !== !!copying.min && was != null && !reducedMotion()) {
      zoneMotion.current.mapLeft = null;
      const dx = (was - el.getBoundingClientRect().left) / pageZoom();
      if (Math.abs(dx) > 1) box.animate([{ transform: `translateX(${dx}px) scale(${zoom})` }, { transform: `scale(${zoom})` }], { duration: ZONE_MS, easing: ZONE_EASE });
    }
    minWas.current = copying ? !!copying.min : null;
  });
  const [zoneLine, setZoneLine] = useState<{ from: { x: number; y: number }; x: number; y: number; color: string; over?: string; ok?: boolean } | null>(null);
  /** What a line let go at `ev` joins: a card in The Zone, or a card, lesson or week of the map. */
  const lineTarget = (ev: { clientX: number; clientY: number }) => {
    const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
    const z = el?.closest<HTMLElement>("[data-tray-card]");
    if (z) return { id: z.dataset.trayCard!, zone: true };
    const n = el?.closest<HTMLElement>("[data-node], [data-unit]");
    return n ? { id: (n.dataset.node ?? n.dataset.unit)!, zone: false } : null;
  };
  /** Whether a line from this answer can join `id` from The Zone's side: not its own card, and no loop. */
  const zoneCanJoin = (port: Port, id: string) => {
    if (!copying) return false;
    const itemOf = (x: string) => copying.items.find((i) => i.id === x || i.members.includes(x))?.id ?? x;
    const from = itemOf(port.from), to = itemOf(id);
    if (from === to) return false;
    // (A loop: what it would deal already deals, step by step, the card the line comes from.)
    const seen = new Set([to]);
    for (let grew = true; grew; ) { grew = false; for (const l of copying.links) if (seen.has(l.a) && !seen.has(l.b)) { seen.add(l.b); grew = true; } }
    return !seen.has(from);
  };
  /**
   * While something is pulled over The Zone, near its top or bottom edge it scrolls that way (faster nearer the edge),
   * as the map does at its edges. `track` with each move; `stop` when it's let go.
   */
  const zoneEdge = (redraw: (ev: PointerEvent) => void) => {
    let last: PointerEvent | null = null, timer = 0;
    const tick = () => {
      const body = document.querySelector<HTMLElement>("[data-tray-body]"), ev = last;
      if (!body || !ev) return;
      const r = body.getBoundingClientRect(), E = 48;
      if (ev.clientX < r.left || ev.clientX > r.right) return;
      const d = ev.clientY < r.top + E ? -(r.top + E - ev.clientY) : ev.clientY > r.bottom - E ? ev.clientY - (r.bottom - E) : 0;
      if (!d) return;
      const before = body.scrollTop;
      body.scrollTop += Math.sign(d) * Math.min(18, 3 + Math.abs(d) / 3);
      if (body.scrollTop !== before) redraw(ev);
    };
    return { track: (ev: PointerEvent) => { last = ev; if (!timer) timer = window.setInterval(tick, 16); }, stop: () => { clearInterval(timer); timer = 0; last = null; } };
  };
  /** Pull a line from a diamond of a card in The Zone: into another card there, or out onto the map. */
  function startZoneDrag(e: React.PointerEvent, port: Port) {
    if (readOnly || !copying) return;
    e.preventDefault();
    e.stopPropagation();
    const dot = e.currentTarget as HTMLElement, start = { x: e.clientX, y: e.clientY };
    const color = port.q === SCORE ? "#4b56a8" : pathColor(port.option);
    let moved = false;
    const fromNow = () => { const r = dot.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const show = (ev: PointerEvent) => { const t = lineTarget(ev); setZoneLine({ from: fromNow(), x: ev.clientX, y: ev.clientY, color, over: t?.id, ok: !!t && zoneCanJoin(port, t.id) }); };
    const scroll = zoneEdge(show);
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      moved = true;
      scroll.track(ev);
      show(ev);
    };
    const up = (ev: PointerEvent) => {
      scroll.stop();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setZoneLine(null);
      if (!moved || ev.type !== "pointerup") return;
      const t = lineTarget(ev);
      if (t && zoneCanJoin(port, t.id)) onZoneWire?.(port, t.id);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }
  useEffect(() => {
    if (!trayJiggle && !trayGather) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setTrayJiggle(false); setTrayGather(null); } };
    // A press anywhere but on the copies (their buttons, their fans, the empty place) or an open dialog: done, as on the
    // map. (Pressing a copy while bundling puts it in the bundle; held, a copy moves.)
    const away = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest("[data-tray-card], [data-tray-slot], [data-fan-card], [data-fan-delete], [data-gather-slot], [data-confirm], [data-copy-tray] .btn")) return;
      setTrayJiggle(false); setTrayGather(null);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("pointerdown", away, true); window.removeEventListener("keydown", key); };
  }, [trayJiggle, trayGather]);
  /** Where a copy held at this point on the screen would go: a lesson, the card in its row it goes before, and where to
   *  show that (between two cards, on the map). */
  function aimCopy(ev: { clientX: number; clientY: number }) {
    const el = scroller.current;
    if (!el) return null;
    const b = el.getBoundingClientRect();
    if (ev.clientX < b.left || ev.clientX > b.right || ev.clientY < b.top || ev.clientY > b.bottom) return null;
    const p = toCanvas(ev.clientX, ev.clientY);
    const reg = base.regions.find((r) => p.x >= r.x - REGION_GAP / 2 && p.x <= r.x - 20 + bandW(r) + REGION_GAP / 2 && p.y >= r.y - REGION_GAP / 2 && p.y <= r.y + r.h + REGION_GAP / 2);
    if (!reg) return null;
    const row = [...base.nodes.values()].filter((n) => n.lessonId === reg.lesson.id && !n.parent && !copyIds.has(n.m.id)).sort((a, c) => a.x - c.x);
    // (Read from the map as it is without the copy, so the cards sliding aside don't move the target.)
    const next = row.find((n) => p.x < n.x + W / 2);
    return { to: reg.lesson.id, before: next ? next.m.id : null };
  }
  /**
   * Press on a copy in the holding area: drag it into a lesson; or along its row there (to reorder), or onto another
   * copy and hold it there a moment (to bundle them). Held still, the copies wiggle with their buttons. While bundling,
   * a tap puts it in the bundle.
   */
  function grabCopy(e: React.PointerEvent, id: string) {
    if (readOnly || e.button !== 0 || !copying) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const dx = e.clientX - r.left, dy = e.clientY - r.top, start = { x: e.clientX, y: e.clientY };
    let on = false, held = false, aim: ReturnType<typeof aimCopy> = null, order: { id: string; before: string | null } | null = null, onto: string | null = null, dwell = 0, near: string | null = null;
    let drop: { id: string; x: number; y: number; lx: number; ly: number; snap: boolean } | null = null;
    const hold = trayGather ? 0 : window.setTimeout(() => { held = true; setTrayJiggle(true); navigator.vibrate?.(10); }, 520);
    // (Bundling: over the empty place beside the copy being bundled, letting go puts it in.)
    let slotOver: string | null = null;
    const overSlot = (ev: PointerEvent) => { const b = document.querySelector("[data-gather-slot]")?.getBoundingClientRect(); return !!b && ev.clientX >= b.left - 12 && ev.clientX <= b.right + 12 && ev.clientY >= b.top - 12 && ev.clientY <= b.bottom + 12; };
    const inTray = (ev: PointerEvent) => !!(document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-copy-tray]");
    const show = (ev: PointerEvent) => {
      if (trayGather && trayGather !== id) {
        const o = overSlot(ev) ? (copyPlaced.has(id) ? "Only copies still here can go in." : "") : null;
        if (o !== slotOver) { slotOver = o; setGatherOver(o); }
        if (o !== null) { aim = null; if (order) { order = null; setTrayOrder(null); } setCopyDrag({ id, x: ev.clientX, y: ev.clientY, dx, dy }); return; }
      }
      if (inTray(ev)) {
        aim = null;
        // Over another copy's middle, held there a moment: they'll bundle. Otherwise: its place along its row.
        const over = [...document.querySelectorAll<HTMLElement>("[data-tray-card]")].find((el) => {
          if (el.dataset.trayCard === id) return false;
          const b = el.getBoundingClientRect();
          return ev.clientX > b.left + b.width * 0.22 && ev.clientX < b.right - b.width * 0.22 && ev.clientY > b.top + b.height * 0.15 && ev.clientY < b.bottom - b.height * 0.15;
        })?.dataset.trayCard ?? null;
        if (over !== near) {
          near = over; clearTimeout(dwell);
          if (onto) { onto = null; setTrayOnto(null); }
          if (over) dwell = window.setTimeout(() => { onto = over; setTrayOnto(over); navigator.vibrate?.(10); }, 550);
        }
        // Anywhere in The Zone: the card moves with the pointer (its lines with it), and goes where it's let go, its
        // corner on the nearest dot (a dashed place shows where). Held over another card, to bundle: no place to land.
        const c = document.querySelector<HTMLElement>("[data-tray-content]"), r = c?.getBoundingClientRect();
        if (c && r) {
          const k = r.width / Number(c.dataset.w || 1), fan = copying.cards.find((x) => x.id === id)?.type === "group" ? FAN_ROOM : 0;
          const lx = (ev.clientX - dx - r.left) / k, ly = (ev.clientY - dy - r.top) / k;
          drop = { id, x: Math.max(DOT / 2, onDot(lx)), y: Math.max(DOT / 2 + fan, onDot(ly)), lx, ly, snap: !onto };
          setTrayDrop(drop);
        }
      } else {
        if (order) { order = null; setTrayOrder(null); }
        if (drop) { drop = null; setTrayDrop(null); }
        if (near) { near = null; clearTimeout(dwell); onto = null; setTrayOnto(null); }
        aim = aimCopy(ev);
      }
      setCopyDrag({ id, x: ev.clientX, y: ev.clientY, dx, dy, to: aim?.to, before: aim?.before, zone: !!drop });
    };
    const edge = edgeScroll((ev) => { if (on && !inTray(ev)) show(ev); });
    const move = (ev: PointerEvent) => {
      if (!on && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
      if (!on && held) return;
      clearTimeout(hold);
      on = true;
      if (!inTray(ev)) edge.track(ev);
      show(ev);
    };
    const up = (ev: PointerEvent) => {
      clearTimeout(hold); clearTimeout(dwell); edge.stop();
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      setCopyDrag(null); setTrayOrder(null); setTrayOnto(null); setGatherOver(null); setTrayDrop(null);
      if (ev.type !== "pointerup") return;
      // Let go over the empty place: into the bundle (the first one makes it), and bundling goes on with it.
      if (on && trayGather && slotOver === "") { const g = onBundleCopy?.(trayGather, id); if (g) setTrayGather(g); return; }
      if (!on) {
        // A tap while bundling: into the bundle.
        if (!held && trayGather && trayGather !== id) { const g = onBundleCopy?.(trayGather, id); if (g) setTrayGather(g); return; }
        // A tap: its window opens, as a card's on the map.
        if (!held && !trayGather && !trayJiggle) onOpenZoneCard?.(id);
        return;
      }
      const a = aim as ReturnType<typeof aimCopy>, o = order as { id: string; before: string | null } | null, to = onto as string | null;
      if (to) { onBundleCopy?.(to, id); return; }
      if (o) { onReorderCopy?.(o.id, o.before); return; }
      const dr = drop as { id: string; x: number; y: number; snap: boolean } | null;
      if (dr?.snap) { onMoveCopy?.(dr.id, { x: dr.x, y: dr.y }); return; }
      if (a) onPlaceCopy?.(id, a.to, a.before);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  }
  /** ◀ ▶ beside the zoom, while the holding area is open: the lesson before or after (from where the last press was
   *  going, while the map is still on its way there). */
  const stepTo = useRef<{ id: string; at: number } | null>(null);
  function stepLesson(d: number) {
    const ids = lessons.filter((l) => !l.shelf).map((l) => l.id);
    const from = stepTo.current && performance.now() - stepTo.current.at < 900 ? stepTo.current.id : (inView ?? ids[0]);
    const to = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(from) + d))];
    if (!to) return;
    stepTo.current = { id: to, at: performance.now() };
    goTo(to);
  }
  /** A placed copy's lesson name, pressed in the holding area: the map goes to the card, which glows a moment. */
  function goToCopy(lessonId: string, id: string) {
    if (zoom < 0.55) goTo(lessonId); else bringIntoView(id);
    setTimeout(() => {
      const el = document.querySelector(`[data-node="${CSS.escape(id)}"]`);
      el?.classList.add("dealt-glow");
      setTimeout(() => el?.classList.remove("dealt-glow"), 2600);
    }, 500);
  }
  /** A copy's face in the holding area, as the map draws a card close in: its coloured top with its picture, its kind,
   *  its title, and its questions' answers (or a bundle's cards). */
  /**
   * A card as The Zone shows it (and as a card dragged on the map is carried): the map's own card, its paper with the
   * notches where its answers are, the same diamonds in them, and its own diamond on top when something deals it. A
   * copy's diamonds start a line as on the map (startZoneDrag); the face is drawn at the map's zoom level.
   */
  const trayFace = (m: Module) => {
    const lv = levelOf(zoom), far = lv === "far";
    const suit = suitOfCard(m), own = cardColor(m), live = liveOf(m), icon = zoom < 0.26, top = icon ? CARD_H : artH(m, lv);
    const inBundle = m.type === "group" ? (m.members ?? []).map((id) => copying?.cards.find((c) => c.id === id) ?? all.find((x) => x.m.id === id)?.m).filter((c): c is Module => !!c) : [];
    const rows = rowsOf(m, lv, false, inBundle, copying?.cards ?? inBundle);
    const zoneCard = !!copying?.cards.some((c) => c.id === m.id);
    const into = copying?.links.find((l) => !l.out && (l.b === m.id || l.to === m.id)) ?? (zoneCard ? undefined : wires.find((w) => w.to === m.id));
    const tops = own?.foil ? own.cover : suit.tint;
    const port = (from: Module, q: string, oi: number, wired: boolean, color: string, label: string) => (
      <span data-tray-port={`${from.id}|${q}|${oi}`} className="contents">
        <PortDot k={portK(zoom)} color={color} wired={wired} readOnly={!zoneCard} label={label} onPointerDown={(e) => { if (zoneCard) startZoneDrag(e, { from: from.id, q, option: oi }); }} />
      </span>
    );
    const optionRows = (c: Module) => branchQs(c).map((q) => (
      <Fragment key={q.id}>
        <div className="truncate px-[18px] text-[11.5px] leading-[28px] text-ink-3" style={{ height: SEC }}>{q.text.trim()}</div>
        {shownOptions(q).map((oi) => {
          const to = targetsOf(q, oi).length > 0;
          return (
            <div key={oi} className="relative flex items-center gap-2 px-[18px]" style={{ height: ROW }}>
              <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-md text-[10.5px] font-semibold ${to ? "text-white" : isRight(q, oi) && !q.poll ? "bg-ok/15 text-ok" : "bg-lane text-ink-3"} ${q.kind === "multi" ? "!rounded-[4px]" : ""}`} style={to ? { background: pathColor(oi) } : undefined}>{letter(oi)}</span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{q.options[oi]?.trim() || `Option ${oi + 1}`}</span>
              {port(c, q.id, oi, to, pathColor(oi), to ? `Answer ${letter(oi)} deals ${targetsOf(q, oi).length} card${targetsOf(q, oi).length === 1 ? "" : "s"}. Add or change` : `Deal a card for answer ${letter(oi)}`)}
            </div>
          );
        })}
      </Fragment>
    ));
    const scoreRows = (g: Module) => {
      const bands = bandsOf(g);
      return (
        <>
          <div className="px-[18px] text-[11.5px] leading-[28px] text-ink-3" style={{ height: SEC }}>Score</div>
          {bands.map((b, bi) => (
            <div key={bi} className="relative flex items-center gap-2 px-[18px]" style={{ height: bandH(b) }}>
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">{bandLabel(b)}</span>
              {port(g, SCORE, bi, !!b.next, bandTone(bi, bands.length), b.next ? `Score ${bandLabel(b)} deals a card. Change it` : `Deal a card for score ${bandLabel(b)}`)}
            </div>
          ))}
        </>
      );
    };
    return (
      <div className="relative isolate flex h-full w-full flex-col">
        <CardPaper w={W} h={CARD_H} right={far ? [] : rows.notches ?? []} top={into ? (far ? 19 : 12) : 0} edge="#deded9"
          fill={live ? live.spec.base : `linear-gradient(${tops}, ${tops}) top / 100% ${top + 2}px no-repeat, #fff`} />
        {/* Its diamond, as on the map: what deals it comes in here. */}
        {into && <span className="absolute left-1/2 top-[-1px] z-10 -translate-x-1/2 -translate-y-1/2"><Diamond size={far ? 18 : 10} fill={pathColor(into.option)} edge={pathColor(into.option)} style={far ? undefined : { scale: portK(zoom) }} /></span>}
        <div className="relative flex-none overflow-hidden rounded-t-[18px]" style={{ height: top }}>
          {live ? (live.spec.face.icon === "plain" && <span className="absolute inset-0 flex items-center justify-center"><FinishIcon m={m} spec={live.spec} size={icon ? 110 : top > 100 ? 44 : 22} /></span>) : <MapArt m={m} tint={suit.tint} h={icon ? 160 : top > 100 ? 92 : 34} cover={suit.cover} />}
        </div>
        {/* (Its kind and title in a head as tall as the map's, so the answers below sit where the map's do; far out, the
            words keep their size on screen, as the map's far cards.) */}
        <div className="flex-none overflow-hidden" style={far ? undefined : { height: HEAD }}>
          {zoom >= 0.26 && <span className="block truncate px-4 pt-[10px] text-center text-[10px] font-semibold uppercase tracking-[0.05em]" style={{ color: suit.tint, ...(zoom < 0.8 ? { fontSize: 11 / zoom, lineHeight: 1.1, paddingTop: 4 / zoom } : {}) }}>{m.type === "group" ? `Bundle · ${inBundle.length} card${inBundle.length === 1 ? "" : "s"}` : faceLabel(m)}</span>}
          {zoom >= 0.4 && <span className={`block px-5 pt-0.5 text-center text-[14px] font-semibold leading-snug text-ink ${zoom < 0.8 ? "line-clamp-2" : "truncate"}`} style={zoom < 0.8 ? { fontSize: 13 / zoom, lineHeight: 1.1, paddingTop: 2 / zoom } : undefined}>{m.title || "Untitled card"}</span>}
        </div>
        {!far && (() => {
          // As the map lays a card out (rowsOf): rows that don't fit are cut off where a row ends, and a score's ranges
          // stay pinned under them (a bundle's always do); its diamonds are where the map puts them.
          const scoring = isQuiz(m, copying?.cards ?? inBundle), pinned = scoring && (m.type === "group" || rows.clip === undefined || !!rows.pin);
          return (
            <>
              <div data-row-clip={rows.clip !== undefined ? "" : undefined} className="relative flex-none" style={rows.clip !== undefined ? { height: rows.clip, clipPath: `inset(0 -16px ${rows.trim ?? 0}px)` } : undefined}>
                {m.type === "group"
                  ? inBundle.map((c) => (
                    <Fragment key={c.id}>
                      <div className="flex items-center gap-2 px-3.5" style={{ height: SEC }}><span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{c.title || "Untitled card"}</span></div>
                      {optionRows(c)}
                    </Fragment>
                  ))
                  : optionRows(m)}
                {scoring && !pinned && scoreRows(m)}
                {rows.clip !== undefined && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-white/0" />}
              </div>
              {pinned && scoreRows(m)}
            </>
          );
        })()}
        {far && <FarPorts m={m} members={inBundle} cards={copying?.cards ?? inBundle} ports={rows.ports} k={portK(zoom)} readOnly={!zoneCard} onDown={(e, port) => { if (zoneCard) startZoneDrag(e, port); }} />}
        {far && inBundle.length > 0 && <div className="mx-8 border-t border-line pb-1.5 pt-1">{inBundle.map((c) => <div key={c.id} className="truncate text-[17px] leading-[26px] text-ink-2">{c.title || "Untitled card"}</div>)}</div>}
      </div>
    );
  };
  const mapPort = useRef<(from: string, q: string, option: number) => { x: number; y: number } | null>(() => null);
  useEffect(() => {
    mapPort.current = (from, q, option) => {
      const el = scroller.current;
      if (!el || !nodes.has(nodeOf(from))) return null;
      const p = portPos({ from, q, option }), r = el.getBoundingClientRect(), k = pageZoom();
      return { x: r.left + (p.x * zoom - el.scrollLeft) * k, y: r.top + (p.y * zoom - el.scrollTop) * k };
    };
  });
  // A card duplicated: the card is squeezed, and its copy is drawn out from behind its right edge, like a card out of a
  // sleeve, and slides to its own place (the cards after it make room); the card gives a little as it comes free.
  // (Its tags, Hold and Copy, wait until it's in its place, then pop up on it: `landed` is the pull that's done.)
  const [pullDone, setPullDone] = useState(0);
  // A tag that's done with (its card dealt, or its copy changed): it's struck out, flips over to what it is now (Dealt,
  // Updated, Edited), and goes up in smoke. `retiring`: those still doing that, by card, with the words before and after.
  const [retiring, setRetiring] = useState<Record<string, { hold?: { from: string; to: string }; copy?: { from: string; to: string } }>>({});
  const tagsWas = useRef<Map<string, { hold: string; copy: boolean }> | null>(null);
  const pulling = (id: string) => !!pulled && pulled.to === id && pullDone !== pulled.at && Date.now() - pulled.at < 3000;
  // What each card's tags say now (its Hold tag's word, or none; a Copy tag or not), to see which have just gone.
  const holdWordOf = (id: string, members?: { id: string }[]) => {
    const ids = held ? [id, ...(members ?? []).map((c) => c.id)].filter((x) => held.has(x)) : [];
    if (!held || !ids.length || ids.every((x) => undecided?.has(x))) return "";
    return ids[0] === id && !held.get(id) ? (undealt?.has(id) ? "Undealt" : "Hold") : "Edited";
  };
  const tagsNow = new Map([...nodes.values()].map((nd) => [nd.m.id, { hold: holdWordOf(nd.m.id, nd.members), copy: freshCopy(nd.m) }]));
  const tagsKey = [...tagsNow].map(([id, t]) => `${id}:${t.hold}:${t.copy ? 1 : 0}`).join("|");
  /** Tags there before and gone now, their cards still here: they're going (struck out, flipped over, sparkling away). */
  const goneTags = (was: Map<string, { hold: string; copy: boolean }> | null) => {
    const add: typeof retiring = {};
    if (!was || !held) return add; // (not on the first look, nor before the held cards are known: nothing has changed)
    for (const [id, w] of was) {
      const now = tagsNow.get(id);
      if (!now) continue; // the card itself is gone (deleted, undone): its tags go with it
      if (w.hold && !now.hold) add[id] = { ...add[id], hold: { from: w.hold, to: w.hold === "Edited" ? "Updated" : "Dealt" } };
      if (w.copy && !now.copy) add[id] = { ...add[id], copy: { from: "Copy", to: "Edited" } };
    }
    return add;
  };
  // (Seen already as this frame is drawn, not a frame later: taken off the page for one frame, a tag would go up in smoke
  // and come back to go again.)
  const goingNow = goneTags(tagsWas.current);
  const tagsGoing: typeof retiring = { ...goingNow };
  for (const [id, r] of Object.entries(retiring)) tagsGoing[id] = { ...tagsGoing[id], ...r };
  useEffect(() => {
    const add = goneTags(tagsWas.current);
    tagsWas.current = tagsNow;
    const ids = Object.keys(add);
    if (!ids.length) return;
    setRetiring((r) => ({ ...r, ...Object.fromEntries(ids.map((id) => [id, { ...r[id], ...add[id] }])) }));
    // A card dealt fills in from see-through together with its Hold tag going (struck out, flipped, up in smoke): one
    // movement, the same length, not a quick fade before the tag has begun.
    if (!reducedMotion()) for (const id of ids) {
      if (!add[id].hold || add[id].hold!.to !== "Dealt") continue;
      const n = scroller.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);
      n?.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 2250, easing: "cubic-bezier(0.45, 0, 0.25, 1)" });
    }
    setTimeout(() => setRetiring((r) => { const next = { ...r }; for (const id of ids) delete next[id]; return next; }), reducedMotion() ? 0 : 2600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagsKey, !!held]);
  useEffect(() => {
    if (!pulled) return;
    const at = pulled.at;
    // (When its pull is over, or a little after it should have been, if it never started.)
    const done = setTimeout(() => setPullDone(at), reducedMotion() ? 0 : 1600);
    const t = setTimeout(() => {
      const mom = document.querySelector<HTMLElement>(`[data-node="${CSS.escape(pulled.from)}"]`), kid = document.querySelector<HTMLElement>(`[data-node="${CSS.escape(pulled.to)}"]`);
      if (!mom || !kid || reducedMotion()) return void setPullDone(at);
      const k = zoom * pageZoom(), a = mom.getBoundingClientRect(), b = kid.getBoundingClientRect();
      const dx = (a.left - b.left) / k, dy = (a.top - b.top) / k, D = 900;
      // (Not the fade-in a new card has: it's whole, coming out from behind the card.)
      kid.getAnimations().forEach((x) => { if ((x as CSSAnimation).animationName === "tree-in") x.finish(); });
      mom.animate([{ transform: "none", zIndex: 6 }, { transform: "scale(1.04, 0.94)", offset: 0.2, zIndex: 6 }, { transform: "translateX(-6px) scale(0.97, 1.03)", offset: 0.55, zIndex: 6 }, { transform: "none", zIndex: 6 }], { duration: D * 0.9, easing: "ease-in-out" });
      // (Cut on its left side only: its held buttons, out past its other corners, stay whole.)
      const room = `${Math.ceil(60 / zoom)}px`;
      const run = kid.animate([
        { transform: `translate(${dx}px, ${dy}px)`, clipPath: `inset(-${room} -${room} -${room} 70%)`, zIndex: 5 },
        { transform: `translate(${dx + 60}px, ${dy}px)`, clipPath: `inset(-${room} -${room} -${room} -${room})`, offset: 0.55, zIndex: 5 },
        { transform: "translate(0px, 0px)", clipPath: `inset(-${room} -${room} -${room} -${room})`, zIndex: 5 },
      ], { duration: D, easing: "cubic-bezier(0.45, 0, 0.2, 1)" });
      run.finished.then(() => setPullDone(at), () => setPullDone(at));
    }, 30);
    return () => { clearTimeout(t); clearTimeout(done); setPullDone(at); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulled?.at]);
  const lessonName = (id: string) => `${weekOf[id] ? `${weekOf[id]} · ` : ""}${units.get(id)?.title ?? lessons.find((l) => l.id === id)?.title ?? ""}`;
  // A card inside a group has its ports on the group's node.
  const portPos = (port: Port) => {
    if (port.q === DONE) return outPos(port.from) ?? { x: 0, y: 0 };
    const nid = nodeOf(port.from), n = nodes.get(nid)!, p = at(nid);
    const key = nid !== port.from ? `${port.from}|${port.q}:${port.option}` : `${port.q}:${port.option}`;
    return { x: p.x + W, y: p.y + (n.ports.get(key) ?? n.h / 2) };
  };
  // Wires come into the top of a card (what it deals hangs below it, and later lessons sit lower down).
  // A lesson's or a week's signpost: in through its left point, out of its right one.
  const sign = (id: string) => {
    const u = units.get(id), far = level === "far";
    const b = u?.kind === "week" ? heads.find((h) => h.id === id) : regions.find((r) => r.lesson.id === id);
    if (!u || !b) return undefined;
    const h = signH(u.kind, far), size = u.kind === "week" ? (far ? 26 : 17) : far ? 22 : 13.5;
    const most = far ? (regions.find((r) => r.lesson.id === (u.kind === "week" ? u.lessons[0] : id))?.w ?? 400) + 40 : 440;
    return { x: b.x + SIGN_X, y: b.y + (u.kind === "week" ? 2 : far ? 10 : SIGN_Y), w: Math.min(most, Math.max(far ? 110 : 84, Math.ceil(textW(u.title, size)) + h + 22)), h, size };
  };
  const unitPos = (id: string) => { const s = sign(id); return s && { x: s.x, y: s.y + s.h / 2 }; };
  const outPos = (id: string) => { const s = sign(id); return s && { x: s.x + s.w, y: s.y + s.h / 2 }; };
  const inPos = (id: string) => { if (units.has(id)) { const p = unitPos(id)!; return { x: p.x - 4, y: p.y }; } const p = at(id); return { x: p.x + W / 2, y: p.y - (level === "far" ? 14 : 8) }; };
  /** Lessons and weeks a port may deal: the ones that come after its own. */
  const unitsFor = (port: Port) => { if (port.q === DONE) { const u = units.get(port.from); return u ? [...units.values()].filter((x) => leadsTo(u, x)) : []; } const x = all.find((c) => c.m.id === port.from); return x ? [...units.values()].filter((u) => u.at > x.at && u.id !== weekIds[x.lessonId]) : []; };
  const nameOf = (id: string) => units.get(id)?.title ?? (all.find((x) => x.m.id === id)?.m.title || "Untitled card");
  // What an answer deals, for its button's label: "Skies", "“Tip” and “Skies”", "3 cards".
  const dealsSaid = (ids: string[]) => (ids.length > 2 ? `${ids.length} cards` : ids.map((id) => `“${nameOf(id)}”`).join(" and ") || "a card");

  /** Cards a port may deal: in its lesson or a later one, not the card itself, not class-wide, and no loops. */
  function targetsFor(port: Port) {
    const from = all.find((x) => x.m.id === port.from);
    const above = new Set<string>([port.from]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const w of wires) if (above.has(w.to) && !above.has(w.from)) { above.add(w.from); grew = true; }
    }
    const cards = all.map((x) => x.m);
    return all.filter((x) => from && x.at >= from.at && !above.has(x.m.id) && !sharedOnly(x.m, cards));
  }
  const canTarget = (port: Port, id: string) => unitsFor(port).some((u) => u.id === id) || (port.q !== DONE && targetsFor(port).some((x) => x.m.id === id));
  const lessonWith = (id: string) => lessons.find((l) => l.modules.some((m) => m.id === id))!;

  /**
   * A lesson with a port changed: `to` added to the cards an answer deals (a score range deals one, so it's replaced),
   * or, with `drop`, that one card taken off (null: all of them).
   */
  function withWire(l: Lesson, port: Port, to: string | null, drop = false): Lesson {
    return {
      ...l,
      modules: l.modules.map((m) => {
        if (m.id !== port.from) return m;
        if (port.q === SCORE) return { ...m, bands: bandsOf(m).map(({ min, next }, i) => ({ min, next: i !== port.option ? next : drop ? (to && next !== to ? next : null) : to })) };
        return {
          ...m,
          questions: m.questions?.map((q) => {
            if (q.id !== port.q) return q;
            const next = [...(q.next ?? [])];
            while (next.length < q.options.length) next.push(null);
            const had = targetsOf(q, port.option);
            next[port.option] = slotOf(drop ? (to ? had.filter((x) => x !== to) : []) : to ? [...had, to] : had);
            return { ...q, next: next.some(Boolean) ? next : undefined };
          }),
        };
      }),
    };
  }
  /**
   * Point a port at a card. A card everyone gets now becomes one only some students get, so say so first (students who
   * already started it keep it).
   */
  const wire = async (port: Port, to: string | null) => {
    if (port.q === DONE) { if (to) await link(port.from, to); return; }
    if (to && wires.some((w) => w.from === port.from && w.q === port.q && w.option === port.option && w.to === to)) return;
    if (to && !into(to).length) {
      const u = units.get(to), m = u ? undefined : all.find((x) => x.m.id === to)?.m;
      const started = students.filter((st) => (u ? u.cards : [to]).some((id) => { const p = progress[st.id]?.[id]; return !!p && p.status !== "todo"; })).length;
      // A score range deals by score, not by an answer picked: say it that way.
      const byScore = port.q === SCORE;
      // (Nobody has a new or an empty one, or one kept back.)
      // (Nobody has a new or an empty one, or one kept back; and with no real students, nobody has anything yet.)
      const ok = noStudents || (!!u && (u.off || !u.cards.length)) || await ask({
        title: byScore ? `Only students who score in this range get “${u?.title ?? (m?.title || "this card")}”` : `Only students who pick this get “${u?.title ?? (m?.title || "this card")}”`,
        body: `Right now everyone gets it. Once this ${byScore ? "score range" : "answer"} deals it, students ${byScore ? "with other scores" : "who pick another answer"} won’t see it.${started ? ` ${started} student${started === 1 ? " has" : "s have"} already started ${u ? "cards in it and will keep those" : "it and will keep it"}.` : ""} You can undo this.`,
        confirm: byScore ? "Deal it by this score" : "Deal it by this answer",
      });
      if (!ok) return;
    }
    // The card it now deals shows (a folded card would hide it).
    fold(nodeOf(port.from), false);
    onChangeCard(retitled(withWire(lessonWith(port.from), port, to), port, to), port.from, to && units.has(to) ? null : to);
  };
  /**
   * A follow-up still called by the answer that first dealt it ("If “Yes”"), now dealt by another answer and no longer by
   * that one, takes the new answer's words. A title the teacher wrote themselves is theirs, and stays.
   */
  function retitled(l: Lesson, port: Port, to: string | null): Lesson {
    const src = l.modules.find((m) => m.id === port.from);
    const card = to ? l.modules.find((m) => m.id === to) : undefined;
    if (!src || !card || port.q === DONE) return l;
    const now = portWords(src, port.q, port.option);
    if (!now || card.title === autoTitle(now)) return l;
    // Which of the card's answers (and score ranges) its title quotes, and whether that one still deals it.
    const ports: { q: string; option: number }[] = [
      ...(src.questions ?? []).flatMap((q) => q.options.map((_, option) => ({ q: q.id, option }))),
      ...bandsOf(src).map((_, option) => ({ q: SCORE, option })),
    ];
    const was = ports.find((x) => autoTitle(portWords(src, x.q, x.option)) === card.title);
    if (!was) return l;
    const stillDeals = was.q === SCORE ? bandsOf(src)[was.option]?.next === to : targetsOf(src.questions!.find((q) => q.id === was.q)!, was.option).includes(to!);
    if (stillDeals) return l;
    return { ...l, modules: l.modules.map((m) => (m.id === to ? { ...m, title: autoTitle(now) } : m)) };
  }
  /** Take one card (null: every card) off what a port deals; it goes back to everyone unless another answer deals it. */
  const unwire = (port: Port, to: string | null) => onChangeCard(withWire(lessonWith(port.from), port, to, true), port.from, null);
  /** Finishing one lesson (or week) opens another. Anyone who gets it now and hasn't finished that one loses it, so say so first. */
  const link = async (from: string, to: string) => {
    const a = units.get(from), b = units.get(to);
    if (!a || !b || a.next?.includes(to)) return;
    if (!noStudents && !into(to).length && !b.off && b.cards.length) {
      const started = students.filter((st) => b.cards.some((id) => { const p = progress[st.id]?.[id]; return !!p && p.status !== "todo"; })).length;
      const ok = await ask({
        title: `Only students who finish “${a.title}” get “${b.title}”`,
        body: `Right now everyone gets it. Once they’re joined, it opens for a student when every required card they have in “${a.title}” is done.${started ? ` ${started} student${started === 1 ? " has" : "s have"} already started cards in it and will keep those.` : ""}`,
        confirm: "Join them",
      });
      if (!ok) return;
    }
    await onLink(from, to, true);
  };
  /** A new lesson or week that only this answer (or score range) deals. */
  const newUnit = async (port: Port, kind: "lesson" | "week") => {
    setMenu(null);
    const id = await onAddUnit(kind, port);
    if (!id) return;
    if (port.q === DONE) await onLink(port.from, id, true);
    else onChangeCard(withWire(lessonWith(port.from), port, id), port.from, null);
    // Once it's drawn (as the map then is, not as it was when this began).
    setTimeout(() => { if (zoom < 0.55) setZoom(0.7); setGoing(id); }, 500);
  };
  /**
   * Delete one line (double-clicked, or from a node's menu). What then goes to everyone is said first.
   * Like everything done on the map it happens now, and Undo (and the history) takes it back.
   */
  /** Delete a line (asking first if that gives its card to everyone). Says whether it went. */
  const cut = async (w: Wire): Promise<boolean> => {
    const u = units.get(w.to), last = into(w.to).length === 1;
    const card = u ? undefined : all.find((x) => x.m.id === w.to)?.m, lone = card && wires.filter((x) => x.to === w.to).length === 1;
    // (A card students can have goes on Hold instead, with Undo: nothing to ask. One still on Hold would go to everyone once dealt.)
    if (w.q !== DONE && (u ? last && u.cards.length : lone && held?.get(w.to) === false)) {
      const name = u?.title ?? (card!.title || "this card");
      if (!noStudents && !(await ask({ title: `Give “${name}” to everyone?`, body: `Nothing else deals it, so without “${whyOf(w)}” every student gets it. You can undo this.`, confirm: "Delete the line" }))) return false;
    }
    if (w.q === DONE) {
      if (!noStudents && last && u?.cards.length && !(await ask({ title: `Give “${u.title}” to everyone?`, body: `Nothing else opens it, so without “${whyOf(w)}” every student gets it. You can undo this.`, confirm: "Delete the line" }))) return false;
      await onLink(w.from, w.to, false);
      return true;
    }
    unwire(w, w.to);
    return true;
  };
  const setBands = (m: Module, bands: { min: number; next: string | null }[] | undefined) => {
    const l = lessonWith(m.id);
    onChangeCard({ ...l, modules: l.modules.map((x) => (x.id === m.id ? { ...x, bands } : x)) }, m.id);
  };

  const blank = (k: CardKind, title: string): Module => makeCard(k, title);

  /** A fresh copy of one of the teacher's saved cards, ready to put down. */
  // A copy remembers the saved card it came from, so changing it can offer to update that one too.
  const copyOf = copyOfSaved;
  /** Fresh copies of a saved set (a lesson, or a card group and its cards), wired to each other as they were saved. */
  const copiesOf = (sc: SavedCard): Module[] => {
    if (!sc.set) return [copyOf(sc)];
    const ids = new Map(sc.set.modules.map((m) => [m.id, makeCard("content", "").id]));
    const to = (x: string | null) => (x ? (ids.get(x) ?? null) : null);
    return structuredClone(sc.set.modules).map((m) => ({
      ...m,
      id: ids.get(m.id)!,
      audience: { kind: "all" },
      questions: m.questions?.map((q) => (q.next ? { ...q, next: q.next.map((x) => mapSlot(x, to)) } : q)),
      bands: m.bands?.map((b) => ({ ...b, next: to(b.next) })),
      members: m.members?.map((x) => ids.get(x) ?? x),
    }) as Module);
  };

  /** What an answer (or a score range) says, as a follow-up's first title quotes it. */
  const portWords = (src: Module, q: string, option: number) => (q === SCORE ? `Score ${bandLabel(bandsOf(src)[option])}` : plainMath(src.questions?.find((x) => x.id === q)?.options[option]?.trim() ?? ""));
  const autoTitle = (what: string) => `If “${what.slice(0, 40)}”`;

  async function newCard(port: Port, type: CardKind, into: string, from?: SavedCard) {
    const lesson = lessonWith(port.from);
    const src = lesson.modules.find((m) => m.id === port.from)!;
    const what = portWords(src, port.q, port.option);
    const card = from ? copyOf(from) : blank(type, what ? autoTitle(what) : `New ${familyName(type)} card`);
    setMenu(null);
    onAdding?.();
    fold(nodeOf(port.from), false);
    if (into === lesson.id) {
      // After the card that deals it and that card's other follow-ups, so the list reads in order.
      const below = new Set(branchBelow(lesson, port.from));
      let i = lesson.modules.findIndex((m) => m.id === port.from);
      while (i + 1 < lesson.modules.length && below.has(lesson.modules[i + 1].id)) i++;
      const modules = [...lesson.modules];
      modules.splice(i + 1, 0, card);
      onChange(withWire({ ...lesson, modules }, port, card.id));
    } else {
      // The card in the other lesson and the wire that points at it are saved together.
      const target = lessons.find((l) => l.id === into)!;
      await onChangeMany([{ ...target, modules: [...target.modules, card] }, withWire(lesson, port, card.id)]);
    }
    land(card.id, () => onEdit(into, card.id));
  }
  function addCard(lessonId: string, type: CardKind, from?: SavedCard) {
    const l = lessons.find((x) => x.id === lessonId)!;
    const cards = from ? copiesOf(from) : [blank(type, `New ${familyName(type)} card`)];
    const card = cards[0];
    setMenu(null);
    onAdding?.();
    onChange({ ...l, modules: [...l.modules, ...cards] });
    land(card.id, () => onEdit(lessonId, card.id));
  }

  // From the Library's "Use in a course": ?use=<saved card>&lesson=<lesson> puts a copy in that lesson (on Hold), once.
  const used = useRef(false);
  useEffect(() => {
    if (used.current || readOnly) return;
    const q = new URLSearchParams(window.location.search), id = q.get("use"), lessonId = q.get("lesson");
    if (!id) return;
    used.current = true;
    const clear = () => { q.delete("use"); q.delete("lesson"); history.replaceState(history.state, "", `${location.pathname}${q.size ? `?${q}` : ""}`); };
    void loadLibrary(true).then((all) => {
      const sc = all.find((x) => x.id === id), l = lessons.find((x) => x.id === lessonId) ?? lessons.find((x) => x.id === todayId) ?? lessons[0];
      clear();
      if (!sc || !l) return toast("That saved card isn’t in your Library any more", { icon: "x", tone: "bad" });
      addCard(l.id, "content", sc);
      toast(`Put “${sc.name}” in ${l.title}. It’s on Hold until you Deal.`, { icon: "star" });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the map first has its lessons
  }, [lessons.length > 0]);

  async function forgetSaved(sc: SavedCard) {
    const r = await fetch("/api/library", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: sc.id }) }).then((x) => x.json()).catch(() => ({ ok: false }));
    if (!r.ok) return toast(r.error ?? "Couldn’t remove it", { icon: "x", tone: "bad" });
    await loadLibrary(true);
    toast(`Removed “${sc.name}” from Saved cards`);
  }

  /** What a new card can be (Content, Question, or a Saved card). An answer deals one card, so its menu offers saved single cards only. */
  function kindPicker(onKind: (t: CardKind) => void, onSaved: (sc: SavedCard) => void, singles = false) {
    return (
      <div onClickCapture={(e) => { pickedFrom.current = (e.target as HTMLElement).closest("button")?.getBoundingClientRect() ?? null; }}>
        <KindPick saved={singles ? savedAll.filter((x) => !x.set) : savedAll} onKind={onKind} onSaved={onSaved} onForget={forgetSaved} />
      </div>
    );
  }

  /** The picked cards, with the cards folded away under them: a box around a folded branch takes all of it. */
  const pickedCards = () => {
    const ids = new Set(picks);
    for (const id of ids) { for (const c of all.find((x) => x.m.id === id)?.m.members ?? []) ids.add(c); if (folded.has(id)) for (const w of cardWires) if (nodeOf(w.from) === id) ids.add(w.to); }
    return [...ids];
  };
  /** Why the picked cards can't become a card group, or null if they can. */
  function whyNoGroup(ids: string[]): string | null {
    if (ids.length < 2) return "Pick at least two cards or groups (drag a box around them, or shift-click them).";
    const ls = new Set(ids.map((id) => lessonWith(id)?.id));
    if (ls.size > 1) return "A bundle’s cards all come from one lesson.";
    for (const id of ids) { const why = whyNotInGroup(all.find((x) => x.m.id === id)!.m); if (why) return why; }
    return null;
  }
  /** Why one card can't go into a card group, or null if it can. */
  function whyNotInGroup(m: Module, first = false): string | null {
    if (groupOf.has(m.id)) return `“${m.title}” is already in a bundle.`;
    // Two levels at most: a group with groups in it can't go inside another.
    if (m.type === "group" && holdsGroups(m, all.map((x) => x.m))) return `“${m.title}” already has groups in it, so it can’t go inside another group.`;
    // A card an answer deals can start a group (the answer then deals the group); it can't join someone else's.
    const dealtBy = wires.filter((w) => w.to === m.id);
    if (dealtBy.length) {
      if (!first) return `“${m.title}” is dealt by an answer. Start the bundle from it instead: hold it and press its bundle button.`;
      if (dealtBy.some((w) => lessonWith(w.from)?.id !== lessonWith(m.id)?.id)) return `“${m.title}” is dealt by an answer in another lesson. Bundle the cards first, then deal the bundle.`;
    }
    // Everyone answers every card in a group, or its score never comes.
    if (m.audience.kind === "student") return `“${m.title}” is only for some students, so it can’t join a bundle everyone answers.`;
    return null;
  }
  /** Why a card can't be dropped into this card group on the map, or null if it can. */
  function whyInto(id: string, gid: string): string | null {
    if (lessonWith(id)?.id !== lessonWith(gid)?.id) return "Only cards from the same lesson can go in.";
    return whyNotInGroup(all.find((x) => x.m.id === id)!.m);
  }
  /** A card dropped on a card group's sleeve: it goes in, at the end. */
  function dropInto(id: string, gid: string) {
    const why = whyInto(id, gid);
    if (why) { toast(why, { icon: "layers", tone: "plain" }); return; }
    const l = lessonWith(gid)!;
    const g = l.modules.find((m) => m.id === gid)!;
    const card = l.modules.find((m) => m.id === id)!;
    onChange(tidy({ ...l, modules: l.modules.map((m) => (m.id === gid ? { ...m, members: [...(m.members ?? []), id] } : m)) }));
    setFresh(gid);
    toast(`Added “${card.title || "the card"}” to ${g.title || "the bundle"}`, { icon: "layers" });
  }
  /** One card out of its group, back among the lesson's cards (right after the group); the group and its other cards stay. */
  function takeOut(gid: string, card: Module) {
    const l = lessonWith(gid);
    if (!l) return;
    const g = l.modules.find((m) => m.id === gid);
    if (!g) return;
    onChange(tidy({ ...l, modules: l.modules.map((m) => (m.id === gid ? { ...m, members: (m.members ?? []).filter((x) => x !== card.id) } : m)) }));
    setFresh(card.id);
    // A group needs two cards: with one left, it goes (that card stays in the lesson too).
    const left = (g.members ?? []).filter((x) => x !== card.id).length;
    toast(left < 2 ? `Took “${card.title || "the card"}” out. ${g.title || "The bundle"} had one card left, so it’s not a bundle any more.` : `Took “${card.title || "the card"}” out of ${g.title || "the bundle"}`, { icon: "layers" });
  }
  /** Why a card can't be dragged into the group being made (or added to), or null if it can. */
  function whyNoJoin(id: string): string | null {
    if (!gather || id === gather) return "";
    if (lessonWith(id)?.id !== lessonWith(gather)?.id) return "Only cards from the same lesson can go in.";
    return whyNotInGroup(all.find((x) => x.m.id === id)!.m);
  }
  /** A lesson with its groups put right (members after their group, in order, two levels at most), as saving does. */
  const tidy = (l: Lesson): Lesson => { const copy = structuredClone(l); cleanGroups([{ lessons: [copy] }]); return copy; };
  /** Start grouping by hand: the card gets a frame with an empty place beside it, and other cards are dragged in. */
  function startGather(m: Module) {
    const why = m.type === "group" ? null : whyNotInGroup(m, true);
    if (why) { toast(why, { icon: "layers", tone: "plain" }); return; }
    setJiggle(false);
    setPicks(new Set());
    setGather(m.id);
    setTimeout(() => bringIntoView(m.id), 420);
  }
  function endGather() {
    const id = gather;
    setGather(null);
    if (id && all.find((x) => x.m.id === id)?.m.type === "group") setFresh(id);
  }
  /** A card dropped in the empty place: the first one makes the group, the rest join it. */
  function joinGather(id: string, from: { x: number; y: number }) {
    const why = whyNoJoin(id);
    if (why !== null) { if (why) toast(why, { icon: "layers", tone: "plain" }); return; }
    const l = lessonWith(gather!)!;
    const anchor = l.modules.find((m) => m.id === gather)!;
    const card = l.modules.find((m) => m.id === id)!;
    const ap = at(gather!);
    fly([{ m: card, from, to: { x: ap.x, y: ap.y + (nodes.get(gather!)?.h ?? CARD_H) - SEC } }]);
    const mods = l.modules;
    // A group dropped on a group of cards: the two go together in a new group around them (a group of groups).
    const outer = anchor.type === "group" && card.type === "group" && !holdsGroups(anchor, mods);
    // The held group goes inside the new one, so it must be able to (not dealt by an answer, say).
    const whyAnchor = outer ? whyNotInGroup(anchor) : null;
    if (whyAnchor) { toast(whyAnchor, { icon: "layers", tone: "plain" }); return; }
    if (anchor.type === "group" && !outer) {
      // Into the group, at its end.
      onChange(tidy({ ...l, modules: mods.map((m) => (m.id === anchor.id ? { ...m, members: [...(m.members ?? []), id] } : m)) }));
      toast(`Added “${card.title || "the card"}” to ${anchor.title || "the bundle"}`, { icon: "layers" });
      return;
    }
    const g = newGroup(l, [anchor.id, id]);
    born.set(g.id, { x: ap.x, y: ap.y + FAN });
    setGather(g.id);
    // Its name is on its sleeve, ready to type.
    setTimeout(() => setTyping({ id: g.id, field: "title", value: g.title }), 450);
  }
  /** "Group 1", "Group 2"…: the first name not used by a group in this lesson. */
  function nextGroupName(l: Lesson) {
    const used = new Set(l.modules.filter((m) => m.type === "group").map((m) => m.title));
    let k = 1;
    while (used.has(`Bundle ${k}`)) k++;
    return `Bundle ${k}`;
  }
  /** A new card group of these cards (in this order), where the first of them was, saved. */
  function newGroup(l: Lesson, ordered: string[]): Module {
    const g: Module = { ...makeCard("content", "Bundle"), type: "group", kind: "group", suit: "question", members: ordered, title: nextGroupName(l) };
    // The group goes where its first member was; tidying puts its members (and theirs) right after it.
    const at = l.modules.findIndex((m) => m.id === ordered[0]);
    // An answer (or score range) that dealt the first card now deals the group, with the card in it.
    const first = ordered[0];
    const to = (x: string) => (x === first ? g.id : x);
    const rewired = l.modules.map((m) => ({
      ...m,
      ...(m.questions?.some((q) => q.next) ? { questions: m.questions.map((q) => (q.next ? { ...q, next: q.next.map((slot) => mapSlot(slot, to)) } : q)) } : {}),
      ...(m.bands?.some((b) => b.next === first) ? { bands: m.bands.map((b) => (b.next === first ? { ...b, next: g.id } : b)) } : {}),
    }));
    onChange(tidy({ ...l, modules: [...rewired.slice(0, at), g, ...rewired.slice(at)] }));
    return g;
  }
  // Cards flying into a group (a picture of each, from where it was to the group): the grouping, seen.
  const [flying, setFlying] = useState<{ key: string; m: Module; from: { x: number; y: number }; to: { x: number; y: number } }[]>([]);
  function fly(list: { m: Module; from: { x: number; y: number }; to: { x: number; y: number } }[]) {
    if (reducedMotion()) return;
    const items = list.map((x) => ({ ...x, key: `${x.m.id}-${Date.now()}` }));
    setFlying((f) => [...f, ...items]);
    setTimeout(() => setFlying((f) => f.filter((x) => !items.includes(x))), 700);
  }
  /**
   * The cards going into a new bundle, as they look on the map: copies of them glide from where they are into the first
   * one's place (shrinking a little as they go in) while the first fades into the bundle that takes its place. Copies of
   * the cards themselves, so nothing changes shape on the way; drawn apart from the map, so its own redrawing never
   * holds them up.
   */
  function gatherInto(ids: string[]) {
    if (reducedMotion()) return;
    const node = (id: string) => document.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);
    const head = node(ids[0]);
    if (!head) return;
    const to = head.getBoundingClientRect();
    ids.forEach((id, i) => {
      const el = node(id);
      if (!el?.parentElement) return;
      const r = el.getBoundingClientRect();
      const copy = el.cloneNode(true) as HTMLElement;
      for (const x of [copy, ...copy.querySelectorAll<HTMLElement>("[data-node], [data-magic], [id]")]) { x.removeAttribute("data-node"); x.removeAttribute("data-magic"); x.removeAttribute("id"); }
      copy.setAttribute("aria-hidden", "true");
      copy.inert = true;
      Object.assign(copy.style, { pointerEvents: "none", animation: "none", transition: "none", zIndex: String(40 + ids.length - i), outline: "none", transformOrigin: "50% 0" });
      el.parentElement.appendChild(copy);
      const anim = i === 0
        ? copy.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.985)" }], { duration: 360, delay: 140, easing: "ease-out", fill: "forwards" })
        : (() => {
            const dx = (to.left - r.left) / zoom / pageZoom(), dy = (to.top - r.top) / zoom / pageZoom();
            return copy.animate([
              { transform: "none", opacity: 1, boxShadow: "0 0 0 rgba(20,20,18,0)" },
              { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 18}px) rotate(${i % 2 ? -2 : 2}deg) scale(0.92)`, opacity: 1, boxShadow: "0 26px 50px -20px rgba(20,20,18,0.45)", offset: 0.5 },
              { transform: `translate(${dx}px, ${dy}px) scale(0.84)`, opacity: 0, boxShadow: "0 0 0 rgba(20,20,18,0)" },
            ], { duration: 560, delay: (i - 1) * 45, easing: "cubic-bezier(0.45, 0, 0.2, 1)", fill: "forwards" });
          })();
      anim.finished.finally(() => copy.remove());
    });
  }
  /** Put the picked cards in a new card group, where the first of them was. */
  function makeGroup(ids = [...picks]) {
    const why = whyNoGroup(ids);
    if (why) { toast(why, { icon: "layers", tone: "plain" }); return; }
    const l = lessonWith(ids[0])!;
    const ordered = l.modules.filter((m) => ids.includes(m.id)).map((m) => m.id);
    // The group goes where its first card was, its cards right after it in their order; they fly into it.
    const first = at(ordered[0]);
    gatherInto(ordered);
    setPicks(new Set());
    setPicking(false);
    // In steps, so nothing waits on the rest: the cards set off first (their flight runs on its own once drawn), the map
    // makes the bundle a frame later, and its editor opens once they've landed in it.
    const make = () => {
      onAdding?.();
      const g = newGroup(lessonWith(ordered[0]) ?? l, ordered);
      born.set(g.id, { x: first.x, y: first.y + FAN });
      setFresh(g.id);
      toast(`Made a bundle of ${ordered.length} cards`, { icon: "layers" });
      return g;
    };
    if (reducedMotion()) { const g = make(); onEdit(l.id, g.id); return; }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const g = make();
      window.setTimeout(() => onEdit(l.id, g.id), 520);
    }));
  }

  /** One card's row in a card group's node, with its answers (and their ports). */
  const memberRow = (c: Module, lessonId: string) => (

                        <div key={c.id}>
                          <button onClick={() => onEdit(lessonId, c.id)} className="flex w-full items-center gap-2 px-3.5 text-left hover:bg-lane" style={{ height: SEC }} title="Edit this card">
                            <span className="flex h-5 w-5 flex-none items-center justify-center rounded-md" style={{ color: suitOfCard(c).tint, background: "rgba(0,0,0,0.035)" }}><Icon name={faceMeta(c).icon} size={11} /></span>
                            <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">{c.title || "Untitled card"}</span>
                            <span className={`text-[10.5px] ${unfinished(c) ? "text-[#a0561f]" : "text-ink-3"}`}>{unfinished(c) ? (blankContent(c) ? "Empty card" : "No question yet") : faceMeta(c).name}</span>
                          </button>
                          {branchQs(c).map((q) => shownOptions(q).map((oi) => {
                            const o = q.options[oi];
                            const to = targetsOf(q, oi).length > 0 || zoneOut(c.id, q.id, oi);
                            return (
                              <div key={`${q.id}-${oi}`} className="relative flex items-center gap-2 pl-9 pr-3.5" style={{ height: ROW }}>
                                <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-md text-[10.5px] font-semibold transition-colors ${to ? "text-white" : isRight(q, oi) ? "bg-ok/15 text-ok" : "bg-lane text-ink-3"}`} style={to ? { background: pathColor(oi) } : undefined}>{letter(oi)}</span>
                                <span className="min-w-0 flex-1 truncate text-[12px] text-ink-2">{o.trim() ? <MathText text={o.trim()} /> : `Option ${oi + 1}`}</span>
                                {wentBadge(c.id, q.id, oi)}
                                <PortDot k={portK(zoom)} color={pathColor(oi)} wired={!!to} readOnly={readOnly} label={to ? `${c.title}: answer ${letter(oi)} deals ${dealsSaid(targetsOf(q, oi))}. Add or change` : `${c.title}: deal a card for answer ${letter(oi)}`} onPointerDown={(e) => startDrag(e, { from: c.id, q: q.id, option: oi })} />
                              </div>
                            );
                          }))}
                          {!!c.bands?.length && isQuiz(c) && scoreRows(c, scoreCount(c, [c]))}
                        </div>
  );
  /** A quiz's or a card group's score ranges, each with the port that deals a card for it. */
  const cardTitle = nameOf;
  const scoreRows = (g: Module, nQ: number, label = g.type === "group" ? "Bundle score" : "Score") => {
    const bands = bandsOf(g);
    return (
                        <div>
                          <div className="flex items-center justify-between px-3.5 text-[11.5px] leading-[28px] text-ink-3" style={{ height: SEC }}>
                            <span>{label}</span>
                            {!readOnly && bands.length > 0 && (
                              <span className="flex gap-2">
                                {bands.length < 5 && bands[bands.length - 1].min < 99 && (
                                  <button onClick={() => { const top = bands[bands.length - 1]; setBands(g, [...bands.map(({ min, next }) => ({ min, next })), { min: Math.round((top.min + 100) / 2), next: null }]); }} className="hover:text-ink">+ Range</button>
                                )}
                                <button onClick={() => setBands(g, undefined)} className="hover:text-bad">Remove</button>
                              </span>
                            )}
                          </div>
                          {bands.map((b, bi) => (
                            <div key={bi} className="relative flex items-center gap-2 px-[18px]" style={{ height: bandH(b), paddingBottom: b.next ? DEALS : 0 }}>
                              <span className="flex h-5 w-5 flex-none items-center justify-center rounded-md text-white transition-colors" style={{ background: bandTone(bi, bands.length), opacity: b.next ? 1 : 0.55 }}><Icon name="quiz" size={11} /></span>
                              <span className="min-w-0 flex-1">
                              {bi === 0 || readOnly ? (
                                <span className="block text-[12.5px] leading-[18px] text-ink-2">{bandLabel(b)}</span>
                              ) : (
                                <span className="flex items-center gap-1 whitespace-nowrap text-[12.5px] text-ink-2">
                                  <input
                                    type="number" min={bands[bi - 1].min + 1} max={(bands[bi + 1]?.min ?? 101) - 1} value={b.min}
                                    onChange={(e) => {
                                      const v = Math.round(Number(e.target.value));
                                      if (!(v > bands[bi - 1].min && v < (bands[bi + 1]?.min ?? 101))) return;
                                      setBands(g, bands.map(({ min, next }, k) => ({ min: k === bi ? v : min, next })));
                                    }}
                                    aria-label="Lowest score in this range"
                                    className="h-6 w-12 rounded-md border border-line bg-white px-1 text-center text-[12px] focus:border-line-strong focus:outline-none"
                                  />
                                  <span className="whitespace-nowrap">{b.max > 100 ? (b.min >= 100 ? "%" : "–100%") : `–${b.max - 1}%`}</span>
                                </span>
                              )}
                              {b.next && <span data-deals className="absolute bottom-[3px] left-[46px] right-[24px] truncate text-[11px] leading-[14px] text-ink-3" title={cardTitle(b.next)}>→ {cardTitle(b.next)}</span>}
                              </span>
                              {nQ > 0 && (() => { const r = bandRight(b, nQ); return <span className={`mono mr-2 flex-none whitespace-nowrap text-[10.5px] ${r ? "" : "text-bad"}`} title={r ?? "No score falls in this range"}>{r ? r.replace(/ of \d+ right$/, " right") : "never"}</span>; })()}
                              {wentBadge(g.id, SCORE, bi)}
                              <PortDot k={portK(zoom)} color={bandTone(bi, bands.length)} wired={!!b.next} readOnly={readOnly} label={b.next ? `Score ${bandLabel(b)} deals a card. Change it` : `Deal a card for score ${bandLabel(b)}`} onPointerDown={(e) => startDrag(e, { from: g.id, q: SCORE, option: bi })} />
                            </div>
                          ))}
                          {!bands.length && !readOnly && (
                            <div style={{ height: ROW }} className="px-3.5">
                              <button onClick={() => setBands(g, snapBands(DEFAULT_BANDS, nQ))} className="press flex h-6 items-center gap-1.5 rounded-md bg-[#eef0fb] px-2 text-[11.5px] font-medium text-[#4b56a8] hover:bg-[#e3e6f8]">
                                <Icon name="split" size={11} /> Branch by score
                              </button>
                            </div>
                          )}
                        </div>
    );
  };
  /** Save words typed in place: a card's title, a question, or one answer. */
  function commitTyping() {
    if (!typing) return;
    const { id, field, value } = typing;
    setTyping(null);
    const l = lessonWith(id);
    const m = l?.modules.find((x) => x.id === id);
    if (!l || !m) return;
    let next: Module = m;
    if (field === "title") next = { ...m, title: value.trim().slice(0, 120) || m.title };
    else {
      const [kind, qid, oi] = field.split(":");
      next = { ...m, questions: m.questions?.map((q) => {
        if (q.id !== qid) return q;
        if (kind === "q") return { ...q, text: value.slice(0, 300) };
        return { ...q, options: q.options.map((o, k) => (k === Number(oi) ? value.slice(0, 200) : o)) };
      }) };
    }
    if (JSON.stringify(next) !== JSON.stringify(m)) onChangeCard({ ...l, modules: l.modules.map((x) => (x.id === id ? next : x)) }, id);
  }
  const typeBox = (cls: string) => typing && (
    <input
      autoFocus
      value={typing.value}
      onChange={(e) => setTyping({ ...typing, value: e.target.value })}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commitTyping(); if (e.key === "Escape") setTyping(null); }}
      onBlur={commitTyping}
      onFocus={(e) => e.target.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      aria-label="Edit text"
      className={`w-full rounded-md border border-[#4b56a8]/50 bg-white px-1.5 outline-none ring-2 ring-[#4b56a8]/15 ${cls}`}
    />
  );
  // A click on text that a double-click renames waits a moment before opening the card's window, so a double-click
  // renames in place instead (the window would otherwise open over the map between the two clicks).
  const openSoon = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startTyping = (id: string, field: string, value: string) => (e: React.MouseEvent) => {
    if (readOnly) return;
    if (openSoon.current) { clearTimeout(openSoon.current); openSoon.current = null; }
    e.stopPropagation();
    setTyping({ id, field, value });
  };


  /** Why a card can't go to a lesson: wires only run forward, so it can't go before a card that deals it, or after one it deals. */
  function whyNot(id: string, to: string): string | null {
    const ti = lessonIndex(to);
    const before = wires.filter((w) => w.to === id).find((w) => lessonIndex(lessonWith(w.from).id) > ti);
    if (before) return `It’s dealt by “${all.find((x) => x.m.id === before.from)?.m.title}” in ${lessonWith(before.from).title}, so it can’t come before that lesson.`;
    const unit = wires.filter((w) => w.from === id).map((w) => units.get(w.to)).find((u) => u && (u.at <= ti || u.id === weekIds[to]));
    if (unit) return `It deals “${unit.title}”, so it has to come before that ${unit.kind}.`;
    const after = wires.filter((w) => w.from === id && !units.has(w.to)).find((w) => lessonIndex(lessonWith(w.to).id) < ti);
    if (after) return `It deals “${all.find((x) => x.m.id === after.to)?.m.title}” in ${lessonWith(after.to).title}, so it can’t come after that lesson.`;
    return null;
  }
  /** Where a lesson can be put down: between the lessons of every week, and at each week's ends. */
  const slotsNow = (): Slot[] => regions.flatMap((g, i) => {
    const week = weekIds[g.lesson.id], first = weekIds[regions[i - 1]?.lesson.id] !== week, last = weekIds[regions[i + 1]?.lesson.id] !== week, at = { week, x: g.x - 20, w: bandW(g) };
    return [{ ...at, before: g.lesson.id, y: first ? g.y - 8 : g.y - REGION_GAP / 2 }, ...(last ? [{ ...at, before: null, y: g.y + g.h + 8 }] : [])];
  });
  /** Why a lesson can't go there: lines only run forward, and a week has at least one lesson. Null: it can. */
  function whyNoSlot(id: string, to: Slot): string | null {
    const from = weekIds[id];
    if (to.week !== from && lessons.filter((l) => weekIds[l.id] === from).length < 2) return `It’s the only lesson in ${units.get(from)?.title ?? "its week"}`;
    const rest = lessons.filter((l) => l.id !== id).map((l) => ({ id: l.id, week: l.id === id ? to.week : weekIds[l.id] }));
    const k = to.before ? rest.findIndex((x) => x.id === to.before) : rest.map((x) => x.week).lastIndexOf(to.week) + 1;
    rest.splice(k < 0 ? rest.length : k, 0, { id, week: to.week });
    const pos = new Map(rest.map((x, i) => [x.id, i]));
    const of = (x: string) => { const u = units.get(x); return u ? (u.kind === "week" ? rest.findIndex((y) => y.week === x) : pos.get(x)!) : pos.get(lessonWith(x).id)!; };
    const bad = wires.find((w) => (units.has(w.to) ? of(w.from) >= of(w.to) : of(w.from) > of(w.to)));
    if (bad) return `“${all.find((x) => x.m.id === bad.from)?.m.title}” deals “${nameOf(bad.to)}”, so it has to come first`;
    const flow = flows.find((w) => units.get(w.from)?.kind === "lesson" && of(w.from) >= of(w.to));
    return flow ? `“${nameOf(flow.from)}” leads to “${nameOf(flow.to)}”, so it has to come first` : null;
  }
  const sameSlot = (id: string, to: Slot) => to.week === weekIds[id] && (to.before === id || to.before === (lessons.filter((l) => weekIds[l.id] === to.week).map((l) => l.id)[lessons.filter((l) => weekIds[l.id] === to.week).findIndex((l) => l.id === id) + 1] ?? null));
  function startSort(e: React.PointerEvent, id: string) {
    noClick.current = false;
    if (readOnly || !onMoveLesson || e.button !== 0 || busy || (e.target as HTMLElement).closest(".sign-node, input")) return;
    const from = { x: e.clientX, y: e.clientY };
    let up = false, at: typeof lifted = null;
    const show = (ev: { clientX: number; clientY: number }) => {
      const p = toCanvas(ev.clientX, ev.clientY);
      const far = (q: Slot) => Math.hypot(Math.max(q.x - p.x, 0, p.x - q.x - q.w), q.y - p.y);
      const slot = slotsNow().reduce<Slot | null>((best, q) => (!best || far(q) < far(best) ? q : best), null);
      const stay = !slot || sameSlot(id, slot);
      at = { id, x: p.x, y: p.y, slot: stay ? null : slot, why: stay ? null : whyNoSlot(id, slot) };
      setLifted(at);
    };
    const lift = () => { up = true; noClick.current = true; setMenu(null); setJiggle(false); setSorting(true); show({ clientX: from.x, clientY: from.y }); };
    const timer = window.setTimeout(lift, 420);
    const edge = edgeScroll((ev) => { if (up) show(ev); });
    const move = (ev: PointerEvent) => {
      const d = Math.hypot(ev.clientX - from.x, ev.clientY - from.y);
      if (!up && d > 6) { window.clearTimeout(timer); if (sorting) lift(); else return end(); }
      if (up) { show(ev); edge.track(ev); }
    };
    // (A finger that has lifted a name drags it; the page doesn't scroll under it.)
    const still = (ev: TouchEvent) => { if (up) ev.preventDefault(); };
    const end = () => {
      window.clearTimeout(timer); edge.stop(); setLifted(null);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", drop); window.removeEventListener("pointercancel", end); document.removeEventListener("touchmove", still);
    };
    const drop = () => {
      const to = at;
      end();
      if (!up || !to?.slot) return;
      if (to.why) return toast(to.why, { icon: "x", tone: "bad" });
      onMoveLesson(id, to.slot.week, to.slot.before);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", drop); window.addEventListener("pointercancel", end); document.addEventListener("touchmove", still, { passive: false });
  }
  /** With the keyboard: Alt and an arrow on its name. */
  function nudge(id: string, by: 1 | -1) {
    const list = slotsNow().filter((q) => q.before !== id), here = lessons.findIndex((l) => l.id === id), week = weekIds[id], peers = lessons.filter((l) => weekIds[l.id] === week).map((l) => l.id), k = peers.indexOf(id);
    const to = by < 0 ? (k > 0 ? list.find((q) => q.before === peers[k - 1]) : list.find((q) => q.before === null && q.week === weekIds[lessons[here - 1]?.id]))
      : k < peers.length - 1 ? list.find((q) => q.week === week && q.before === (peers[k + 2] ?? null)) : list.find((q) => q.before === lessons[here + 1]?.id);
    if (!to) return;
    const why = whyNoSlot(id, to);
    if (why) toast(why, { icon: "x", tone: "bad" }); else onMoveLesson?.(id, to.week, to.before);
  }
  /**
   * While dragging (a wire, or a card to another lesson), holding the pointer near the map's edge scrolls the map that
   * way, so a card in a lesson further down can be reached. `again` redraws the drag at the pointer after a scroll.
   */
  function edgeScroll(again: (ev: PointerEvent) => void) {
    let last: PointerEvent | null = null, raf = 0, at = 0;
    const tick = (now: number) => {
      const el = scroller.current;
      // As fast on a big map, which draws slowly.
      const pace = Math.min(5, Math.max(1, (now - (at || now)) / 16));
      at = now;
      if (el && last) {
        const r = el.getBoundingClientRect(), E = 56, V = 18 * pace;
        const vx = last.clientX < r.left + E ? -V : last.clientX > r.right - E ? V : 0;
        const vy = last.clientY < r.top + E ? -V : last.clientY > r.bottom - E ? V : 0;
        if (vx || vy) { const l = el.scrollLeft, t = el.scrollTop, room = el.firstElementChild as HTMLElement; el.scrollLeft = Math.min(Math.max(l, room.offsetWidth - el.clientWidth), l + vx); el.scrollTop = Math.min(Math.max(t, room.offsetHeight - el.clientHeight), t + vy); if (el.scrollLeft !== l || el.scrollTop !== t) again(last); }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return { track: (ev: PointerEvent) => { last = ev; }, stop: () => cancelAnimationFrame(raf) };
  }

  /** Put a dragged card where it was dropped: before another card in its lesson's row, or in another lesson. */
  async function moveCard(id: string, to: string, before: string | null | undefined) {
    const from = lessonWith(id);
    if (!from) return;
    const m = from.modules.find((x) => x.id === id)!;
    if (from.id === to) {
      if (before === undefined) return;
      const changed = applyMove(lessons, id, to, before);
      if (changed.length) { onChange(changed[0]); setSettling(id); }
      return;
    }
    const why = whyNot(id, to);
    if (why) { toast(`Can’t move it there. ${why}`, { icon: "split", tone: "plain" }); return; }
    const changed = applyMove(lessons, id, to, before ?? null);
    if (!changed.length) return;
    born.delete(id);
    await onChangeMany(changed);
    setFresh(id);
    setSettling(id);
    toast(`Moved “${m.title}” to ${lessons.find((l) => l.id === to)?.title}`, { icon: "layers" });
  }
  /** Where a dragged card would land: the trash bin, or a lesson and the card in its row it would go before. */
  function dropAt(id: string, p: { x: number; y: number }, ev: PointerEvent): { to?: string; before?: string | null; trash?: boolean; join?: boolean; into?: string; onto?: string } {
    if ((document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-trash]")) return { trash: true };
    // A card held over a card group's sleeve (or its fan): into that group, at its end.
    if (!gather && all.find((x) => x.m.id === id)?.m.type !== "group") {
      const g = [...base.nodes.values()].find((n) => n.m.type === "group" && n.m.id !== id && p.x >= n.x && p.x <= n.x + W && p.y >= n.y - (level !== "far" ? FAN : 0) && p.y <= n.y + n.h);
      if (g) return { into: g.m.id };
    }
    // Over the empty place beside the card being grouped (or anywhere in its frame): into the group.
    const g = gather ? base.nodes.get(gather) : undefined;
    if (g && id !== gather && p.x >= g.x - 20 && p.x <= g.x + 2 * W + HGAP + 20 && p.y >= g.y - 20 && p.y <= g.y + Math.max(g.h, CARD_H) + 20) return { join: true };
    // Read from the map as it is without the drag, so the cards sliding aside don't move the target.
    const to = base.regions.find((r) => p.x >= r.x - REGION_GAP / 2 && p.x <= r.x - 20 + bandW(r) + REGION_GAP / 2 && p.y >= r.y - REGION_GAP / 2 && p.y <= r.y + r.h + REGION_GAP / 2)?.lesson.id;
    if (!to) return {};
    const from = lessonWith(id);
    if (to !== from?.id && whyNot(id, to)) return { to };
    // A card an answer deals sits under that card. Beside other cards the same answer deals, it can trade places with
    // them; otherwise its place isn't its own to choose.
    if (to === from?.id && base.nodes.get(id)?.parent) {
      const w = wires.find((x) => x.to === id && nodeOf(x.from) === base.nodes.get(id)!.parent);
      const sibs = w ? wires.filter((x) => x.from === w.from && x.q === w.q && x.option === w.option && x.to !== id && base.nodes.get(x.to)?.lessonId === to).map((x) => base.nodes.get(x.to)!).sort((a, b) => a.x - b.x) : [];
      if (!sibs.length || !from) return { to };
      const next = sibs.find((n) => p.x < n.x + W / 2);
      if (next) return { to, before: next.m.id };
      // After the last of them: before whatever follows that card and what it deals in the lesson.
      const last = sibs[sibs.length - 1].m.id;
      const block = new Set([last, ...branchBelow(from.modules, last)]);
      const end = Math.max(...from.modules.map((m, k) => (block.has(m.id) ? k : -1)));
      const after = from.modules.slice(end + 1).find((m) => m.id !== id && !branchBelow(from.modules, id).includes(m.id));
      return { to, before: after ? after.id : null };
    }
    const row = [...base.nodes.values()].filter((n) => n.lessonId === to && !n.parent && n.m.id !== id).sort((a, b) => a.x - b.x);
    const next = row.find((n) => p.x < n.x + W / 2);
    return { to, before: next ? next.m.id : null };
  }
  /** Press on a card's head and move: drag it along its row to reorder, to another lesson, or into the trash. A press without moving is a click (opens it). */
  function startMove(e: React.PointerEvent, id: string) {
    if (readOnly || e.button !== 0 || started.has(e.nativeEvent)) return;
    // (One press starts one move: the card around the head hears it too.)
    started.add(e.nativeEvent);
    // A name being typed (a new group's, say) is kept, and the drag goes ahead.
    if (typing) commitTyping();
    const start = { x: e.clientX, y: e.clientY };
    // Where on the card it was grabbed: the dragged card stays under the pointer at that spot.
    { const p0 = toCanvas(e.clientX, e.clientY), n0 = at(nodeOf(id)); if (n0) grabOff.current = { x: clamp(p0.x - n0.x, 8, W - 8), y: clamp(p0.y - n0.y, 8, CARD_H - 8) }; }
    let on = false;
    let last: ReturnType<typeof dropAt> = {};
    // Dragged over the middle of another card and kept there a moment: let go, and the two make a group.
    let over: string | null = null, dwell = 0, ready = false;
    const onto = (p: { x: number; y: number }) => {
      const l = lessonWith(id), m = l?.modules.find((x) => x.id === id);
      if (gather || !l || !m || m.type === "group" || whyNotInGroup(m)) return null;
      const n = [...base.nodes.values()].find((n) => n.m.id !== id && n.lessonId === l.id && n.m.type !== "group" && p.x > n.x + W * 0.25 && p.x < n.x + W * 0.75 && p.y > n.y + 20 && p.y < n.y + n.h - 20);
      return n && !whyNotInGroup(n.m) ? n.m.id : null;
    };
    // Held still for a moment: show the delete buttons (and don't open the card on release).
    let held = false;
    const hold = onDelete && !gather ? window.setTimeout(() => { held = true; setJiggle(true); navigator.vibrate?.(10); }, 520) : 0;
    const show = (ev: PointerEvent) => {
      const p = toCanvas(ev.clientX, ev.clientY);
      // A copy brought back over The Zone: it goes to its own place there, and settles in on release. Any other card:
      // carried in under the pointer, and let go there it goes into The Zone (moved, not copied).
      const overPocket = !!copying?.min && !!(document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-zone-pocket]");
      if (overPocket !== pocketHotNow.current) { pocketHotNow.current = overPocket; setPocketHot(overPocket); }
      if (copying && !readOnly && (overPocket || (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-copy-tray]"))) {
        last = {};
        setMoving({ id, x: p.x, y: p.y });
        const own = copyIds.has(id) && !!document.querySelector(`[data-tray-place="${CSS.escape(id)}"]`);
        if (!own) {
          const sc = zoom * pageZoom();
          backTo.current = id;
          setBack({ id, x: ev.clientX - (W * sc) / 2, y: ev.clientY - 40 * sc, snap: false });
          return;
        }
        if (backTo.current !== id) {
          backTo.current = id;
          const slot = document.querySelector(`[data-tray-place="${CSS.escape(id)}"]`)?.getBoundingClientRect();
          const sc = zoom * pageZoom();
          setBack({ id, x: ev.clientX - (W * sc) / 2, y: ev.clientY - 40 * sc, snap: false });
          // (After a moment, so it starts where the pointer is and glides from there.)
          if (slot) setTimeout(() => setBack((b) => (b?.id === id ? { id, x: slot.left, y: slot.top, snap: true } : b)), 30);
        }
        return;
      }
      if (backTo.current) { backTo.current = null; setBack(null); }
      last = dropAt(id, p, ev);
      const now = last.trash || last.into ? null : onto(p);
      if (now !== over) {
        clearTimeout(dwell);
        over = now;
        if (now) dwell = window.setTimeout(() => { if (over !== now) return; last = { onto: now }; setMoving({ id, x: p.x, y: p.y, onto: now }); navigator.vibrate?.(10); ready = true; }, 550);
        ready = false;
      }
      if (over && ready) last = { onto: over };
      setMoving({ id, x: p.x, y: p.y, ...last });
    };
    const move = (ev: PointerEvent) => {
      if (!on && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return;
      clearTimeout(hold);
      on = true;
      edge.track(ev);
      show(ev);
    };
    const edge = edgeScroll((ev) => { if (on) show(ev); });
    const up = (ev: PointerEvent) => {
      edge.stop();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      clearTimeout(hold);
      clearTimeout(dwell);
      // Pressed on its back: moved, it lands on its back and turns over; not moved, it just turns over.
      if (flipHeld.current === id) {
        flipHeld.current = null;
        if (on && ev.type === "pointerup") {
          setFlip(null); setFlipSnap(id); setLandFlip(id);
          setTimeout(() => requestAnimationFrame(() => { setFlipSnap(null); setLandFlip(null); }), 60);
        } else setFlip(null);
      }
      // Let go over the holding area: back into it (CopyTray's place for it).
      if (backTo.current === id) {
        backTo.current = null;
        setMoving(null);
        setDragged(true);
        setTimeout(() => setDragged(false), 0);
        if (pocketHotNow.current) { pocketHotNow.current = false; setPocketHot(false); }
        if (ev.type === "pointerup") {
          if (copyIds.has(id) && document.querySelector(`[data-tray-place="${CSS.escape(id)}"]`)) { onCallBack?.(id); setSnapped(id); setTimeout(() => setSnapped((x) => (x === id ? null : x)), 500); }
          else onMoveToZone?.(id);
        }
        setTimeout(() => setBack(null), 40);
        return;
      }
      // Held or moved: letting go doesn't also press what's under the pointer (a card's picture or video).
      if (held || on) { justMoved.current = true; setTimeout(() => { justMoved.current = false; }, 0); }
      if (held && !on) { setMoving(null); setDragged(true); setTimeout(() => setDragged(false), 0); return; }
      if (!on) return setMoving(null);
      setDragged(true);
      setTimeout(() => setDragged(false), 0);
      if (ev.type !== "pointerup") return setMoving(null);
      if (last.join) {
        setMoving(null);
        joinGather(id, toCanvas(ev.clientX, ev.clientY));
        return;
      }
      if (last.onto) {
        setMoving(null);
        const l = lessonWith(id);
        if (l) makeGroup([last.onto, id]);
        return;
      }
      if (last.into) {
        setMoving(null);
        dropInto(id, last.into);
        return;
      }
      if (last.trash) {
        setMoving(null);
        const m = all.find((x) => x.m.id === id)?.m;
        if (m) onDelete?.(m);
        return;
      }
      // The card stays where the preview showed it while the change is saved (no jump back first).
      if (last.to) void moveCard(id, last.to, last.before);
      requestAnimationFrame(() => setMoving(null));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function startDrag(e: React.PointerEvent, port: Port) {
    if (readOnly) return;
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY };
    let moved = false;
    const overAt = (ev: PointerEvent) => (document.elementFromPoint(ev.clientX, ev.clientY)?.closest("[data-node], [data-unit]") as HTMLElement | null);
    const overId = (ev: PointerEvent) => { const el = overAt(ev); return el?.dataset.node ?? el?.dataset.unit; };
    // (Over The Zone, the line is drawn over the page, from the answer's diamond to the pointer.)
    const inZone = (ev: PointerEvent) => !!(document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest("[data-copy-tray]");
    const zScroll = zoneEdge((ev) => { const a = mapPort.current(port.from, port.q, port.option); if (a) setZoneLine((z) => (z ? { ...z, from: a, x: ev.clientX, y: ev.clientY } : z)); });
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      moved = true;
      if (copying && inZone(ev)) {
        zScroll.track(ev);
        const z = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-tray-card]")?.dataset.trayCard;
        const a = mapPort.current(port.from, port.q, port.option);
        setDrag(null);
        if (a) setZoneLine({ from: a, x: ev.clientX, y: ev.clientY, color: colorOf(port as Wire), over: z, ok: !!z && port.q !== DONE && zoneCanJoin(port, z) });
        return;
      }
      setZoneLine(null);
      zScroll.stop();
      edge.track(ev);
      const p = toCanvas(ev.clientX, ev.clientY);
      setDrag({ port, x: p.x, y: p.y, over: overId(ev) });
    };
    const edge = edgeScroll((ev) => { const p = toCanvas(ev.clientX, ev.clientY); setDrag({ port, x: p.x, y: p.y, over: overId(ev) }); });
    const up = (ev: PointerEvent) => {
      edge.stop();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDrag(null);
      setZoneLine(null);
      zScroll.stop();
      // Let go on a card in The Zone: the line waits there until that card is placed.
      if (moved && copying && inZone(ev)) {
        const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
        const z = el?.closest<HTMLElement>("[data-tray-card]")?.dataset.trayCard, unit = el?.closest<HTMLElement>("[data-unit]")?.dataset.unit;
        if (ev.type !== "pointerup") return;
        // (Not into a loop: what's in The Zone that it would deal mustn't already deal, step by step, this card.)
        if (z && port.q !== DONE) { if (zoneCanJoin(port, z)) onZoneWire?.(port, z); }
        // (A placed copy's place names its lesson on a signpost whose points are that lesson's.)
        else if (unit && canTarget(port, unit)) void wire(port, unit);
        return;
      }
      setMenuLesson(lessonWith(port.from)?.id ?? null);
      if (!moved) return setMenu({ port, ...portPos(port), mode: "port" });
      const over = overId(ev);
      if (over) { if (canTarget(port, over)) wire(port, over); return; }
      if (ev.type === "pointerup") { const p = toCanvas(ev.clientX, ev.clientY); setMenu({ port, x: p.x, y: p.y, mode: "new" }); }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  /** Arrow keys move between cards (the nearest one that way), Enter opens it. */
  function onKey(e: React.KeyboardEvent) {
    // ⌘A: every card on the map (to deal or delete them together).
    if (!readOnly && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a" && !(e.target as HTMLElement).closest("input, textarea, [contenteditable=true]")) { e.preventDefault(); setPicks(new Set(nodes.keys())); return; }
    const dirs: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
    const cur = selected && nodes.get(selected) ? selected : hot && nodes.has(hot) ? hot : null;
    if (e.key === "Enter" && cur) { e.preventDefault(); onEdit(nodes.get(cur)!.lessonId, cur); return; }
    const d = dirs[e.key];
    if (!d) return;
    e.preventDefault();
    const from = cur ? nodes.get(cur) : undefined;
    if (!from) { const first = [...nodes.values()][0]; if (first) { setHot(first.m.id); bringIntoView(first.m.id); } return; }
    let best: Node | undefined, score = Infinity;
    for (const n of nodes.values()) {
      if (n.m.id === from.m.id) continue;
      const dx = n.x - from.x, dy = n.y - from.y;
      const along = dx * d[0] + dy * d[1];
      if (along <= 0) continue;
      const off = Math.abs(dx * d[1]) + Math.abs(dy * d[0]);
      const s = along + off * 2.5;
      if (s < score) { score = s; best = n; }
    }
    if (best) {
      if (selected) onEdit(best.lessonId, best.m.id);
      else setHot(best.m.id);
      bringIntoView(best.m.id);
    }
  }

  const curve = (a: { x: number; y: number }, b: { x: number; y: number }, side = false) => {
    // Into a signpost: round to its left point.
    if (side) return `M ${a.x} ${a.y} C ${a.x + 120} ${a.y + 40}, ${b.x - 130} ${b.y - 30}, ${b.x} ${b.y}`;
    // Out of the answer's port to the right, then down into the top of the card it deals.
    const dx = Math.max(56, Math.min(160, Math.abs(b.x - a.x) / 2));
    const dy = Math.max(56, Math.abs(b.y - a.y) / 2);
    return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x} ${b.y - dy}, ${b.x} ${b.y}`;
  };
  /** A wire's colour: its answer's (A, B, C…), or its score range's (low rose to high green). */
  const colorOf = (w: { from: string; q: string; option: number }) => {
    if (w.q === DONE) return FLOW;
    if (w.q !== SCORE) return pathColor(w.option);
    const src = all.find((x) => x.m.id === w.from)?.m;
    return bandTone(w.option, src ? bandsOf(src).length : 3);
  };
  /** What a wire is for, in a few words: the answer's text, or the score range. */
  const whyOf = (w: Wire) => {
    if (w.q === DONE) return `After ${(units.get(w.from)?.title ?? "").split(" · ")[0]}`;
    const src = all.find((x) => x.m.id === w.from)?.m;
    if (!src) return "";
    if (w.q === SCORE) { const b = bandsOf(src)[w.option]; return b ? `Score ${bandLabel(b)}` : "Score"; }
    const o = plainMath(src.questions?.find((q) => q.id === w.q)?.options[w.option]?.trim() ?? "");
    return `${letter(w.option)} · ${o || `Option ${w.option + 1}`}`;
  };
  // Lines into signposts come down the gutter on the left, each in its own lane.
  const lanes = new Map([...new Set([...flows.map((w) => `${w.from}>${w.to}`), ...wires.filter((w) => units.has(w.to)).map((w) => `${w.from}>${w.to}`)])].map((k, i) => [k, i]));
  const laneX = (w: Wire) => unitPos(w.to)!.x - 14 - ((lanes.get(`${w.from}>${w.to}`) ?? 0) % 6) * 7;
  /** Just above a lesson's band or a week's signpost: where a line goes across to the gutter. */
  const overUnit = (id: string) => { const s = sign(id)!; return units.get(id)!.kind === "week" ? s.y - 10 : s.y - (level === "far" ? 10 : SIGN_Y) - 11; };
  const drawn = wires.filter((w) => nodes.has(nodeOf(w.from)) && (nodes.has(w.to) || !!unitPos(w.to)));
  // Each wire leaving a card gets its own lane (top answer nearest the card), so wires side by side don't sit on each other.
  const laneOf = new Map<Wire, number>();
  for (const nid of new Set(drawn.map((w) => nodeOf(w.from)))) {
    drawn.filter((w) => nodeOf(w.from) === nid).sort((x, y) => portPos(x).y - portPos(y).y).forEach((w, i) => laneOf.set(w, i));
  }
  const keyOf = (w: Wire) => `${w.from}-${w.q}-${w.option}-${w.to}`;
  /**
   * Where a band between two cards runs: from just outside its answer's diamond to the top of the card it deals. Straight;
   * but where that would cross its own card, it goes round the card like a line on a transit map: out to the right, down
   * (or up) the gap beside the card, across under (or over) it, and down into the card it deals, each turn rounded
   * (lib/elastic bandPath). Each answer has its own lane, a little further out, so lines side by side don't merge.
   */
  type P = { x: number; y: number };
  /** Does the straight way from a to b run through the card it leaves? Sampled along it. */
  const crossesOwn = (from: string, a: P, b: P) => {
    const nid = nodeOf(from), n = nodes.get(nid), p = at(nid);
    return !!n && [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].some((t) => { const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; return x > p.x + 4 && x < p.x + W - 4 && y > p.y + 4 && y < p.y + n.h - 4; });
  };
  const roundCard = (from: string, a: P, b: P, lane = 0, together = false): P[] => {
    const nid = nodeOf(from), n = nodes.get(nid), p = at(nid);
    if (!n) return [a, b];
    // Straight, unless it would cross its card, or another line from the same card goes round it (then they all do,
    // side by side, rather than one cutting across the others).
    if (!together && !crossesOwn(from, a, b)) return [a, b];
    // Each answer's line a step further out than the one above it, and turning a step lower: a slope, with room to cut
    // each one on its own.
    const STEP = 14;
    const gx = p.x + W + 16 + lane * STEP, bottom = p.y + n.h;
    // Under the card (for a card below), or over it (for one above, or earlier in the same row); the last stretch comes
    // down into the card it deals.
    const midY = b.y > a.y ? Math.max(bottom + 18 + lane * STEP, Math.min(b.y - 24 - (2 - Math.min(lane, 2)) * 0, bottom + 30 + lane * STEP)) : Math.min(p.y - 18 - lane * STEP, b.y - 24);
    // (Its card almost under its lane: straight down into it, not a little step just above it.)
    return straightIn([a, { x: gx, y: a.y }, { x: gx, y: midY }, { x: b.x, y: midY }, b], p.x + W + 6, 10);
  };
  const straightEnds = (w: Wire) => { const p0 = portPos(w); return { a: { x: p0.x + (level === "far" ? 0 : 9), y: p0.y }, b: inPos(w.to) }; };
  /** The cards some of whose lines (to other cards) have to go round them. */
  // (Only lines drawn now: one to a card folded away has no ends.)
  const goesRound = new Set(drawn.filter((w) => !units.has(w.to)).flatMap((w) => { try { const { a, b } = straightEnds(w); return crossesOwn(w.from, a, b) ? [nodeOf(w.from)] : []; } catch { return []; } }));
  /**
   * A line into another lesson's card (drawn dashed): not straight across the lessons and cards between, but as the
   * map's lines between lessons run, at right angles: out into the gap right of its card (each answer a lane further
   * out), down (or up) that gap, across just above the row of the card it deals (each a little higher), and straight down
   * into it. The gaps between cards line up from lesson to lesson, so it runs past cards, not over them.
   */
  const acrossLessons = (w: Wire, a: P, b: P): P[] => {
    const nid = nodeOf(w.from), p = at(nid), lane = laneOf.get(w) ?? 0;
    // (Layered as the map's other lines are: a lane 14 apart, each a step further out and turning a step higher, so
    // lines side by side never sit on each other or cross; at most four lanes fit the gap.)
    const gx = p.x + W + 16 + Math.min(lane, 3) * 14, gy = b.y - 18 - lane * 12;
    return straightIn([a, { x: gx, y: a.y }, { x: gx, y: gy }, { x: b.x, y: gy }, b], p.x + W + 6, 10);
  };
  const bandEnds = (w: Wire) => {
    const { a, b } = straightEnds(w);
    const from = nodes.get(nodeOf(w.from)), to = nodes.get(w.to);
    if (from && to && from.li !== to.li) return { a, b, pts: acrossLessons(w, a, b) };
    return { a, b, pts: roundCard(w.from, a, b, laneOf.get(w) ?? 0, goesRound.has(nodeOf(w.from))) };
  };
  /** Cut a band where the scissors are: they close (0.1 s), the line is deleted (asking first if that gives its card to
   *  everyone), and its halves spring home to their diamonds, which fade with them. */
  const snipWire = async (w: Wire) => {
    const key = keyOf(w), f = snip?.key === key ? snip.f : 0.5, { pts } = bandEnds(w), c = colorOf(w), k = level === "far" ? 2 : 1;
    const still = !reducedMotion();
    if (still) { setSnip({ key, f, closing: true }); await new Promise((r) => setTimeout(r, 100)); }
    // (A diamond another line still keeps lit stays as it is.)
    const portStays = wires.some((x) => keyOf(x) !== key && x.from === w.from && x.q === w.q && x.option === w.option);
    const sockStays = wires.some((x) => keyOf(x) !== key && x.to === w.to), tp = at(w.to);
    const gone = await cut(w);
    setSnip(null);
    if (gone && still) setSnaps((l) => [...l, { id: ++snapSeq.current, pts, f, color: c, k,
      port: portStays ? undefined : { at: portPos(w), size: 12, color: c },
      sock: sockStays ? undefined : { at: { x: tp.x + W / 2, y: tp.y - 1 }, size: level === "far" ? 18 : 10, color: c },
      ...(units.has(w.to) ? {} : { to: w.to, lift: pts[pts.length - 1].y - tp.y < 0 ? tp.y - pts[pts.length - 1].y : 8 }) }]);
  };
  useEffect(() => { seenWires.current = new Set(wires.map(keyOf)); });
  /**
   * A wire's path at right angles: out of the answer's port into the gap right of the card, down into the gap below it
   * (or, for a card further down, to just above that card), across, and into the target card's top. Never behind a card
   * it leaves. Returns the path and where its label goes.
   */
  const route = (w: Wire) => {
    // Between two cards: an elastic band, straight from the answer's diamond to the card's.
    if (!units.has(w.to)) { const { pts } = bandEnds(w), u = pts[pts.length - 2], v = pts[pts.length - 1]; return { d: pts.map((q, i) => `${i ? "L" : "M"} ${q.x} ${q.y}`).join(" "), mid: { x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 } }; }
    const nid = nodeOf(w.from), n = nodes.get(nid)!, p = at(nid);
    const p0 = portPos(w), a = { x: p0.x + (level === "far" ? 0 : 9), y: p0.y }, unit = units.has(w.to), k = unit ? (lanes.get(`${w.from}>${w.to}`) ?? 0) % 6 : laneOf.get(w) ?? 0;
    // Into a lesson or week: to the gutter just above it, then into its left point.
    const tip = unit ? inPos(w.to) : null, lx = unit ? laneX(w) : 0, b = tip ? { x: lx, y: overUnit(w.to) } : inPos(w.to);
    const end = tip ? [{ x: lx, y: tip.y }, tip] : [];
    // Beside it (far out, weeks are columns): up over the columns, and down into it.
    if (tip && b.y < p.y + n.h) { const gx = p.x + W + 18 + k * 7, top = 12 + k * 7; return { d: elbow([a, { x: gx, y: a.y }, { x: gx, y: top }, { x: lx, y: top }, ...end]), mid: { x: (gx + lx) / 2, y: top } }; }
    if (b.y < p.y + n.h + 24) return { d: curve(a, b), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    // The bottom of the source card's row (a taller card beside it reaches lower).
    const row = [...nodes.values()].filter((o) => o.li === n.li && Math.abs(o.y - n.y) < 1);
    const rowBottom = Math.max(...row.map((o) => at(o.m.id).y + o.h));
    const gx = p.x + W + 18 + k * 7;
    // Below a card group's bottom tab, so the wires and their labels don't cover it.
    const under = rowBottom + (row.some((o) => o.more) ? 36 : 20) + k * 7;
    const above = unit ? b.y - (k % 4) * 4 : Math.max(under, b.y - 12 - k * 5);
    // Straight into the next row: across the gap under the source's row, and down.
    if (!unit && b.y - rowBottom <= VGAP + 24)
      return { d: elbow([a, { x: gx, y: a.y }, { x: gx, y: under }, { x: b.x, y: under }, b]), mid: { x: (gx + b.x) / 2, y: under } };
    // Further down: run down whichever gap between cards has the fewest cards in the way.
    const hits = (x: number) => [...nodes.values()].filter((o) => { const q = at(o.m.id); return x > q.x - 6 && x < q.x + W + 6 && q.y + o.h > under && q.y < above; }).length;
    const cands = [gx, b.x - W / 2 - 22 - k * 5, b.x + W / 2 + 22 + k * 5, ...[...nodes.values()].map((o) => at(o.m.id).x - HGAP / 2 + k * 5)];
    let vx = gx, best = Infinity;
    for (const x of cands) { const s = hits(x) * 100000 + Math.abs(x - gx) + Math.abs(x - b.x) * 0.5; if (s < best) { best = s; vx = x; } }
    const last = unit ? end : [b];
    const pts = vx === gx
      ? [a, { x: gx, y: a.y }, { x: gx, y: above }, { x: b.x, y: above }, ...last]
      : [a, { x: gx, y: a.y }, { x: gx, y: under }, { x: vx, y: under }, { x: vx, y: above }, { x: b.x, y: above }, ...last];
    return { d: elbow(pts), mid: { x: (vx + b.x) / 2, y: above } };
  };
  /** "who gets Week 2 ②", on the cards of a lesson or week only some students get. */
  /** A card's back (zoomed out, when it turns over, and its drag ghost then): its kind, title and state; `fs` sizes type
   *  so it reads at the zoom. */
  const backOf = (m: Module, lessonId: string, fs: (px: number) => number, tagged = false) => {
    const inbound = wires.filter((w) => w.to === m.id);
    const fromLesson = inbound.length ? lessons.find((l) => l.modules.some((x) => x.id === inbound[0].from)) : undefined;
    const lessonCards = lessons.find((l) => l.id === lessonId)?.modules ?? [];
    const tint = suitOfCard(m).tint;
    return (
      <>
        <span className="truncate font-semibold uppercase tracking-[0.05em]" style={{ fontSize: fs(10.5), color: tint, marginRight: tagged ? fs(58) : 0 }}>
          {m.type === "group" ? (() => { const n = leavesOf(m, lessonCards).length; return `Bundle · ${n} card${n === 1 ? "" : "s"}`; })() : faceLabel(m)}
        </span>
        <span className="line-clamp-5 font-semibold text-ink" style={{ fontSize: fs(14), lineHeight: 1.2, marginTop: fs(3) }}>{m.title || "Untitled card"}</span>
        <span className="mt-auto line-clamp-2" style={{ fontSize: fs(11.5), lineHeight: 1.25, paddingTop: fs(4), color: unfinished(m) ? "#a0561f" : "#4a4a46", fontWeight: unfinished(m) ? 600 : 500 }}>
          {unfinished(m) ? (blankContent(m) ? "Hidden until it has something in it" : "Hidden until it has a question")
            : fromLesson && fromLesson.id !== lessonId ? `Dealt in ${fromLesson.title}` : inbound.length ? (inbound.some((w) => w.q !== SCORE) ? "Dealt by an answer" : "Dealt by a score")
            : m.audience.kind === "student" ? `For ${someOf(m)}` : (() => { const g = gateOf(lessonId); return g ? g[0].toUpperCase() + g.slice(1) : "Everyone"; })()}
          {m.optional ? " · optional" : ""}
        </span>
      </>
    );
  };
  const gateOf = (lessonId: string) => { const u = [units.get(lessonId), units.get(weekIds[lessonId])].find((x) => x && (x.off || into(x.id).length > 0)); return u && `who gets ${u.title.split(" · ")[0]}`; };
  /** With students' paths on: how many have finished a lesson or week that leads on. */
  const finishedBy = (id: string) => {
    const n = live && flows.some((f) => f.from === id) ? students.filter((st) => progress[st.id]?.[id]?.status === "done").length : 0;
    return n > 0 && <span className="chip h-5 flex-none bg-[#59616f] px-1.5 text-[10.5px] text-white" title={`${n} student${n === 1 ? " has" : "s have"} finished it`}><Icon name="users" size={10} />{n}</span>;
  };
  /** On a duplicate nobody has changed yet: what it's a copy of. */
  const copyChip = (id: string) => copied?.has(id) && (
    <span data-copied={id} className="min-w-0 max-w-[260px] flex-none truncate text-[12px] font-normal text-ink-3" style={level === "far" ? { fontSize: 18 } : undefined} title={`Copy from ${copied.get(id)}`}>Copy from {copied.get(id)}</span>
  );
  /** On a lesson or week only some students get: what deals it. A click shows the card it comes from. */
  const pathChip = (id: string) => {
    const u = units.get(id);
    if (!u) return null;
    const ways = into(id);
    if (ways.length) {
      const first = ways[0], c = colorOf(first), from = all.find((x) => x.m.id === first.from)?.m;
      return (
        <button data-path={id} onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (first.q === DONE) bringIntoView(first.from); else if (hidden.has(nodeOf(first.from))) reveal(first.from); else bringIntoView(nodeOf(first.from)); setHot(first.from); }}
          title={ways.every((w) => w.q === DONE) ? `Opens for a student who has finished ${ways.map((w) => `“${units.get(w.from)?.title}”`).join(" or ")} (every required card they have there). Click to go there.` : `Only students with ${ways.map((w) => `“${whyOf(w)}”`).join(" or ")}${from ? ` on “${from.title}”` : ""} get this ${u.kind}. Click to see the card.`}
          className="press flex min-w-0 max-w-[240px] flex-none items-center gap-1 rounded-full border bg-white px-2 py-[2px] text-[11.5px] font-medium" style={{ color: c, borderColor: `${c}55`, ...(level === "far" ? { fontSize: 18, padding: "4px 12px" } : {}) }}>
          <Icon name="split" size={level === "far" ? 16 : 11} /><span className="truncate">{whyOf(first)}{ways.length > 1 ? ` +${ways.length - 1}` : ""}</span>
        </button>
      );
    }
    if (!u.off) return null;
    return (
      <span data-path={id} className="flex flex-none items-center gap-2 rounded-full border border-[#a0561f]/40 bg-white px-2 py-[2px] text-[11.5px] text-[#8a4818]" title={`No student gets this ${u.kind} for now (no answer deals it)`}>
        Kept back
        {!readOnly && <button onPointerDown={(e) => e.stopPropagation()} onClick={() => onGive(id)} className="font-medium underline underline-offset-2 hover:text-ink">Give to everyone</button>}
      </span>
    );
  };
  // A line between two lessons (or weeks): down the gutter on the left, or (far out, weeks side by side) over the columns.
  const flowPath = (w: Wire, k: number) => {
    const s = sign(w.from), b = inPos(w.to);
    if (!s || !unitPos(w.to)) return null;
    // Out of the right point, back under the signpost to the gutter, down, and into the other's left point.
    const a = { x: s.x + s.w + 1, y: s.y + s.h / 2 }, rx = a.x + 12, under = s.y + s.h + (level === "far" ? 7 : 11), lx = laneX(w);
    if (Math.abs(unitPos(w.to)!.x - s.x) > 60) { const top = 14 + (k % 4) * 6, out = s.x - 14 - (k % 6) * 7; return elbow([a, { x: rx, y: a.y }, { x: rx, y: under }, { x: out, y: under }, { x: out, y: top }, { x: lx, y: top }, { x: lx, y: b.y }, b]); }
    return elbow([a, { x: rx, y: a.y }, { x: rx, y: under }, { x: lx, y: under }, { x: lx, y: b.y }, b]);
  };
  /** A line's own width is thin: a wider, unseen one over it takes the pointer. */
  const hit = (w: Wire, d: string, k: number) => (
    <path d={d} data-line={`${w.from}>${w.to}`} fill="none" stroke="#000" strokeOpacity={0} strokeWidth={14 * k} style={{ pointerEvents: "stroke", cursor: "pointer" }}
      onPointerDown={(e) => e.stopPropagation()} onPointerEnter={() => setHot(w.from)} onPointerLeave={() => setHot((x) => (x === w.from ? null : x))}
      onDoubleClick={(e) => { e.stopPropagation(); setHot(null); void cut(w); }}><title>Double-click to delete this line</title></path>
  );
  /** A band between two cards takes the pointer: the scissors follow it along the band, and a click cuts it there. */
  const snipHit = (w: Wire, k: number) => {
    const { pts } = bandEnds(w), key = keyOf(w);
    return (
      <path d={pts.map((q, i) => `${i ? "L" : "M"} ${q.x} ${q.y}`).join(" ")} data-line={`${w.from}>${w.to}`} fill="none" stroke="#000" strokeOpacity={0} strokeWidth={14 * k} style={{ pointerEvents: "stroke", cursor: "pointer" }}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerMove={(e) => {
          if (snip?.closing) return;
          setSnip({ key, f: clamp(nearestF(pts, toCanvas(e.clientX, e.clientY)), 0.08, 0.92) });
        }}
        onPointerLeave={() => setSnip((x) => (x && !x.closing && x.key === key ? null : x))}
        onClick={(e) => { e.stopPropagation(); void snipWire(w); }}><title>Click to cut this line</title></path>
    );
  };
  /** The mini scissors on the band being pointed at: one part before the bands (its back blade), one after. */
  const scissors = (part: "back" | "front") => {
    const w = snip && drawn.find((x) => keyOf(x) === snip.key && !units.has(x.to));
    if (!w || !snip) return null;
    return <MiniScissors part={part} pts={bandEnds(w).pts} f={snip.f} k={level === "far" ? 2 : 1} closing={snip.closing} />;
  };
  const snap = drag?.over && canTarget(drag.port, drag.over) ? inPos(drag.over) : null;

  // The course's weeks, each with its lessons, for the contents panel on the left.
  const contents: { week: string; lessons: Lesson[] }[] = [];
  for (const l of lessons) {
    const w = weekNames[l.id] ?? weekOf[l.id] ?? "";
    const last = contents[contents.length - 1];
    if (last && weekIds[last.lessons[0].id] === weekIds[l.id]) last.lessons.push(l); else contents.push({ week: w, lessons: [l] });
  }
  return (
    <div className="flex items-start gap-3">
      {/* Contents: every week and its lessons. Click one to go there on the map. */}
      {/* Rendered into <body>: an animated ancestor would otherwise become what "fixed" is measured from. */}
      {portalReady && tip && createPortal(
        <span role="tooltip" className="map-tip pointer-events-none fixed z-[80] whitespace-nowrap rounded-[7px] bg-ink px-2 py-1 text-[11.5px] font-medium leading-[1.3] text-white"
          style={{ left: tip.x, top: tip.y, translate: tip.side === "right" ? "0 -50%" : "-50% 0" }}>{tip.text}</span>, document.body)}
      {portalReady && (!copying || copying.min) && createPortal(<>
      {/* Fixed to the window's left edge (not the map's), under the page header: hidden until the pointer reaches the
          edge, then it slides out over the page. The pointer that opened it is already inside it, so it doesn't open
          and close over and over. */}
      <div className="group fixed bottom-0 left-0 top-[3.75rem] z-30 overflow-hidden" onMouseEnter={openToc} onMouseLeave={closeToc} onFocus={openToc} onBlur={closeToc}
        style={{ width: toc ? 300 : 22, transition: `width ${TOC_MOVE}` }}>
        {/* The marker: a short bar with a › in it, saying there's something to pull out from this edge. */}
        <span aria-hidden="true" className={`absolute left-[4px] top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 text-ink/45 transition-[opacity,color] duration-300 group-hover:text-ink/75 ${toc ? "opacity-0" : "opacity-100"}`}>
          <span className="h-9 w-[5px] rounded-full bg-current" />
          <Icon name="chevron" size={16} strokeWidth={3} className="-rotate-90" />
          <span className="h-9 w-[5px] rounded-full bg-current" />
        </span>
      <nav aria-label="Course contents" className="absolute bottom-3 left-2.5 top-2 w-[252px] overflow-y-auto overflow-x-hidden rounded-2xl bg-white/[0.97] py-2 pl-1 shadow-[0_0_0_1px_rgba(20,20,18,0.06),0_2px_4px_rgba(20,20,18,0.04),0_12px_28px_-6px_rgba(20,20,18,0.14),0_28px_56px_-20px_rgba(20,20,18,0.18)] backdrop-blur"
        style={{ opacity: toc ? 1 : 0, transform: toc ? "none" : `translateX(-${push || TOC_EDGE}px)`, transition: `opacity 0.16s ease, transform ${TOC_MOVE}`, pointerEvents: toc ? "auto" : "none" }}>
        {contents.map((c, ci) => (
          <div key={ci} className="px-2 pb-2">
            {c.week && <div className="truncate px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3" title={c.week}>{c.week}</div>}
            {c.lessons.map((l) => {
              const on = inView === l.id;
              const cards = l.modules.filter((m) => m.type !== "group").length;
              return (
                <button key={l.id} onClick={() => goTo(l.id)} aria-current={on ? "location" : undefined}
                  className={`press flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors ${on ? "bg-[#eef0fb] text-ink" : "text-ink-2 hover:bg-lane hover:text-ink"}`}>
                  <span className="min-w-0 flex-1">
                    <span className={`block leading-snug ${on ? "font-medium" : ""}`}>{units.get(l.id)?.title ?? l.title}</span>
                    <span className="mono block text-[10.5px] text-ink-3">{l.id === todayId ? "Today · " : ""}{cards} card{cards === 1 ? "" : "s"}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      </div>
      </>, document.body)}
      {copying && !copying.min && (
        <CopyTray motion={zoneMoves} onMinimize={readOnly ? undefined : minimizeZone} onLessonOut={readOnly ? undefined : (e, id) => startDrag(e, { from: id, q: DONE, option: 0 })} links={copying.links} onCut={(l) => onZoneCut?.({ from: l.from, q: l.q, option: l.option }, l.to ?? l.b)} locked={!!copying.locked} onLock={() => onLockZone?.()} widthPx={trayW} snapped={snapped} backOver={back?.id ?? null} face={trayFace} jiggle={trayJiggle} gather={trayGather} gatherOver={gatherOver} pos={copying.pos} edited={copying.edited} fanOf={(g, members, p) => (
            // A bundle's fan in The Zone is the map's: its cards open, move along it, are held to delete or take out.
            <Fan members={members} x={p.x} y={p.y} open={false} faded={false}
              act={readOnly || trayJiggle || trayGather || copyDrag ? undefined : {
                toCanvas: (cx, cy) => { const c = document.querySelector<HTMLElement>("[data-tray-content]"), r = c?.getBoundingClientRect(); const k = r ? r.width / Number(c!.dataset.w || 1) : 1; return { x: (cx - (r?.left ?? 0)) / k, y: (cy - (r?.top ?? 0)) / k }; },
                onOpen: (id) => onOpenZoneCard?.(id),
                onReorder: (ids) => onZoneFan?.(g.id, ids),
                onDelete: (c) => onZoneFan?.(g.id, members.map((x) => x.id).filter((x) => x !== c.id), c.id),
                onTakeOut: (c) => onZoneFan?.(g.id, members.map((x) => x.id).filter((x) => x !== c.id), undefined, c.id),
                onHot: () => {},
              }} />
          )} drop={trayDrop} onTidy={readOnly ? undefined : onTidyZone} order={trayOrder} onto={zoneLine?.over && zoneLine.ok ? zoneLine.over : trayOnto}
          onRemove={(id) => onRemoveCopy?.(id)} onDuplicate={(id) => onDuplicateCopy?.(id)} onRestore={(id) => onRestoreCopy?.(id)} onGather={(id) => { setTrayGather(id); setTrayJiggle(false); }} onDone={() => { setTrayJiggle(false); setTrayGather(null); }} items={copying.items} cards={copying.cards} placedIn={copyPlaced} where={lessonName} zoom={zoom} title={copying.title} fill={fill}
          heads={copying.names} slots={entering?.slots ? stillFlying : []} focus={entering?.add ? { at: entering.at, ids: entering.from.map((f) => f.id) } : undefined}
          grabbing={copyDrag && !copyDrag.zone ? copyDrag.id : null} arriving={[...flies.map((f) => f.id), ...stillFlying, ...returningNow.map((f) => f.id)]} onGrab={grabCopy} onCallBack={(id) => onCallBack?.(id)} onGo={goToCopy} onStop={() => { void Promise.resolve(onStopCopying?.()).then((r) => { if (r === "min") minimizeZone(); }); }} />
      )}
      {copying && !copying.min && (
        <div role="separator" aria-orientation="vertical" aria-label="Resize The Zone (double-click: reset)" title="Drag to resize · double-click to reset"
          onPointerDown={resizeTray} onDoubleClick={() => setTrayW(null)}
          className="group/handle relative -mx-2.5 flex w-4 flex-none cursor-col-resize touch-none items-center justify-center self-stretch">
          {/* Two short lines, ‖: longer and darker on hover, and while it's dragged. */}
          <span className="flex items-center gap-[3px]">
            <span className="h-[18px] w-[1.5px] rounded-full bg-[#cfcdc5] transition-[height,background-color] duration-150 group-hover/handle:h-7 group-hover/handle:bg-ink-3 group-active/handle:h-7 group-active/handle:bg-ink-2" />
            <span className="h-[18px] w-[1.5px] rounded-full bg-[#cfcdc5] transition-[height,background-color] duration-150 group-hover/handle:h-7 group-hover/handle:bg-ink-3 group-active/handle:h-7 group-active/handle:bg-ink-2" />
          </span>
        </div>
      )}
      {copying && portalReady && createPortal(<>
        {!copying.min && <CopyWires links={copying.links} placed={copyPlaced} zoom={zoom} mapPort={(f, q, o) => mapPort.current(f, q, o)} onCut={readOnly ? undefined : (l) => onZoneCut?.({ from: l.from, q: l.q, option: l.option }, l.to ?? l.b)} onHold={(id) => !!held?.has(id)} />}
        {zoneLine && (
          <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-[76] h-full w-full overflow-visible">
            <PulledBand pts={[zoneLine.from, { x: zoneLine.x, y: zoneLine.y }]} color={zoneLine.over && !zoneLine.ok ? "#bf3e39" : zoneLine.color} k={Math.max(0.5, zoom * pageZoom())} />
          </svg>
        )}
        {copyDrag && !copyDrag.zone && (() => { const m = copying.cards.find((c) => c.id === copyDrag.id); return m ? <TrayGhost face={trayFace} m={m} x={copyDrag.x - copyDrag.dx} y={copyDrag.y - copyDrag.dy} scale={zoom * pageZoom()} /> : null; })()}
        {entering && entering.from.map((f) => {
          const m = copying.cards.find((c) => c.id === f.id);
          return m && stillFlying.includes(f.id) ? <FlyCard key={`${entering.at}-${f.id}`} m={m} face={trayFace} from={f} to={f.id} mini={entering.mini !== false} arc={!!entering.source} delay={entering.slots ? SCROLL_MS + 80 : entering.add ? SCROLL_MS : 0} onDone={() => flyLanded(f.id)} /> : null;
        })}
        {returning && returningNow.map((f, i) => { const m = copying.cards.find((c) => c.id === f.id), at = returning.at; return m ? <FlyCard key={`back-${at}-${f.id}`} m={m} face={trayFace} from={f} to={f.id} arc delay={60 + 60 * Math.min(i, 8)} onDone={() => setBackAt((b) => ({ at, ids: [...(b.at === at ? b.ids : []), f.id] }))} /> : null; })}
        {flies.map((f) => { const m = copying.cards.find((c) => c.id === f.id); return m ? <TrayGhost key={f.id} face={trayFace} m={m} x={f.x} y={f.y} scale={f.scale} glide={f.glide} delay={f.delay} slow={f.slow} /> : null; })}
        {back && (() => { const m = lessons.flatMap((l) => l.modules).find((c) => c.id === back.id); return m ? <TrayGhost face={trayFace} m={m} x={back.x} y={back.y} scale={zoom * pageZoom()} glide={back.snap} /> : null; })()}
      </>, document.body)}
      <div className="relative min-w-0 flex-1">
      {copying?.min && (() => {
        const waiting = copying.items.filter((x) => !x.gone && !copyPlaced.has(x.id));
        const tints = waiting.slice(0, 3).map((x) => { const c = copying.cards.find((m) => m.id === x.id); return c ? (cardColor(c)?.foil ? cardColor(c)!.cover : suitOfCard(c).tint) : "#cfcfca"; });
        return <ZonePocket tints={tints} count={waiting.length} delay={zoneMotion.current.sink} hot={pocketHot} onOpen={(r) => { markMap(); zoneMotion.current.from = r; onMinZone?.(false); }} />;
      })()}
      {viewing && (
        <MediaLift a={viewing.a} title={viewing.title} from={viewing.from} open={viewing.open}
          onClose={() => setViewing((v) => (v ? { ...v, open: false } : v))} onGone={() => setViewing(null)} />
      )}
      {sorting && (
        <div className="pop absolute top-2.5 z-30 flex items-center gap-3 rounded-2xl border border-line bg-white py-1.5 pl-4 pr-1.5 text-[13px] shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]" style={{ right: 10 }}>
          <span className="text-ink-2">Drag a lesson by its name</span>
          <button onClick={() => setSorting(false)} className="btn btn-dark press h-8 px-4 text-[12.5px]">Done</button>
        </div>
      )}
      {jiggle && (
        // In the map's top-right corner, where it stays while the map scrolls under it.
        <div className="pop absolute top-2.5 z-30 flex items-center gap-3 rounded-2xl border border-line bg-white py-1.5 pl-4 pr-1.5 text-[13px] shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]" style={{ right: 10 }}>
          <span className="text-ink-2">Tap <span className="inline-flex h-4 w-4 -translate-y-[1px] align-middle items-center justify-center rounded-full bg-[#6f6f6c]"><span className="block h-[2px] w-2 rounded-full bg-white" /></span> to delete a card, <span className="inline-flex h-4 w-4 -translate-y-[1px] align-middle items-center justify-center rounded-full bg-[#4b56a8] text-white"><Icon name="layers" size={9} /></span> to group it with others{onDuplicate ? <>, <span className="inline-flex h-4 w-4 -translate-y-[1px] align-middle items-center justify-center rounded-full bg-[#2f7b78] text-white"><Icon name="copy" size={9} /></span> to duplicate it</> : null}</span>
          <button onClick={() => setJiggle(false)} className="btn btn-dark press h-8 px-4 text-[12.5px]">Done</button>
        </div>
      )}
      {gather && (
        <div className="pop absolute top-2.5 z-30 flex items-center gap-3 rounded-2xl border border-line bg-white py-1.5 pl-4 pr-1.5 text-[13px] shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]" style={{ right: 10 }}>
          <Icon name="layers" size={14} className="text-[#4b56a8]" />
          <span className="text-ink-2">Drag cards into the empty place to put them in the bundle</span>
          <button onClick={endGather} className="btn btn-dark press h-8 px-4 text-[12.5px]">Done</button>
        </div>
      )}
      {(picks.size > 0 || picking) && (
        <div className="pop absolute left-1/2 top-3 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-line bg-white px-3 py-2 text-[13px] shadow-[0_16px_40px_-16px_rgba(20,20,18,0.4)]">
          <Icon name="layers" size={14} className="text-[#4b56a8]" />
          <span>{picks.size ? `${picks.size} card${picks.size === 1 ? "" : "s"} picked` : "Tap cards, or drag a box around them, to put them in a bundle"}</span>
          {(() => {
            const n = onDealMany ? (heldAmong?.(pickedCards()) ?? 0) : 0;
            return n > 0 && <button onClick={() => { const ids = pickedCards(); setPicks(new Set()); setPicking(false); onDealMany!(ids); }} title="Give these to students. Cards that need each other (an answer and what it deals) go together." className="btn btn-dark press h-8 px-4 text-[12.5px]">Deal {n}</button>;
          })()}
          {(() => {
            // One card picked: there's nothing to bundle it with, so it's Duplicate (as its own Duplicate button does).
            const one = picks.size === 1 ? all.find((x) => x.m.id === [...picks][0])?.m : undefined;
            if (one && onDuplicate && !groupOf.has(one.id)) {
              // (Its copies already waiting in The Zone, or the card itself there: it says so, and does nothing more.)
              const waiting = !!copying?.froms.includes(one.id) || !!copying?.away?.includes(one.id);
              return <button data-pick-duplicate onClick={() => { if (waiting) { toast("Its copies are waiting in The Zone. Place them, or close The Zone, first.", { icon: "copy", tone: "plain" }); return; } setPicks(new Set()); setPicking(false); onDuplicate(one); }}
                title={waiting ? "Place its copies waiting in The Zone, or close The Zone, first" : "Duplicate this card"} aria-disabled={waiting || undefined} className={`btn btn-ghost press h-8 px-3 text-[12.5px] ${waiting ? "cursor-not-allowed text-ink-3" : ""}`}><Icon name="copy" size={13} /> {waiting ? "Duplication in progress" : "Duplicate"}</button>;
            }
            return <button onClick={() => makeGroup()} disabled={!!whyNoGroup([...picks])} title={whyNoGroup([...picks]) ?? "Put these cards in a bundle"} className="btn btn-ghost press h-8 px-3 text-[12.5px] disabled:opacity-40">Make a bundle</button>;
          })()}
          {picks.size > 0 && onDeleteMany && (
            <button onClick={() => { const ms = [...picks].map((id) => all.find((x) => x.m.id === id)?.m).filter((m): m is Module => !!m); setPicks(new Set()); setPicking(false); onDeleteMany(ms); }}
              className="btn btn-ghost press h-8 px-3 text-[12.5px] hover:!text-bad"><Icon name="trash" size={13} /> Delete</button>
          )}
          <button onClick={() => { setPicks(new Set()); setPicking(false); }} className="btn btn-quiet press h-8 px-2 text-[12.5px]">Cancel</button>
        </div>
      )}
      {/* The map's tools, as one small bar of icons (each says its name on hover). Grouping is done by dragging a box
          around cards, or by holding a card; students' paths is the course's setting. */}
      <div className="pointer-events-none absolute bottom-3 right-3 z-20">
        <div className="pointer-events-auto relative flex items-center gap-0.5 rounded-xl border border-line bg-white/95 p-0.5 shadow-[0_1px_2px_rgba(20,20,18,0.05),0_8px_20px_-12px_rgba(20,20,18,0.3)] backdrop-blur">
          {copying && !copying.min && (
            // While the holding area is open, the course's contents are here: the lesson before or after, or the whole list.
            <>
              <button onClick={() => stepLesson(-1)} className="btn btn-quiet press h-7 w-7 justify-center px-0" aria-label="Lesson before" data-tip="Lesson before"><Icon name="chevron" size={13} className="rotate-90" /></button>
              <button onClick={() => setCopyNav((v) => !v)} aria-expanded={copyNav} className="press h-7 max-w-[220px] truncate rounded-lg px-2 text-[12.5px] font-medium text-ink hover:bg-lane">{inView ? lessonName(inView) : "Contents"}</button>
              <button onClick={() => stepLesson(1)} className="btn btn-quiet press h-7 w-7 justify-center px-0" aria-label="Lesson after" data-tip="Lesson after"><Icon name="chevron" size={13} className="-rotate-90" /></button>
              <span className="mx-0.5 h-4 w-px bg-line" />
              {copyNav && (
                <nav aria-label="Course contents" className="pop absolute bottom-full right-0 mb-2 max-h-[min(380px,60vh)] w-[300px] overflow-y-auto rounded-2xl border border-line bg-white p-2 shadow-[0_20px_44px_-18px_rgba(20,20,18,0.45)]">
                  {contents.map((c, ci) => (
                    <div key={ci} className="pb-1">
                      {c.week && <div className="truncate px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{c.week}</div>}
                      {c.lessons.map((l) => (
                        <button key={l.id} onClick={() => { setCopyNav(false); goTo(l.id); }} aria-current={inView === l.id ? "location" : undefined}
                          className={`press flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] ${inView === l.id ? "bg-[#eef0fb] font-medium text-[#4b56a8]" : "text-ink-2 hover:bg-lane"}`}>
                          <span className="w-[72px] flex-none truncate">{units.get(l.id)?.title ?? l.title}</span>
                          <span className="flex min-w-0 flex-1 flex-wrap gap-[3px]" aria-hidden="true">
                            {l.modules.filter((m) => m.type !== "group").map((m) => {
                              const copy = copyIds.has(m.id), gold = copying.roots.includes(m.id);
                              return <span key={m.id} className="relative h-[15px] w-[11px] flex-none overflow-hidden rounded-[3px] border"
                                style={copy ? { background: gold ? "#d9a21b" : "#3a9a61", borderColor: gold ? "#d9a21b" : "#3a9a61" } : { background: "#fff", borderColor: "#d9d7cf" }}>
                                {!copy && <span className="absolute inset-x-0 top-0 h-[5px] opacity-75" style={{ background: suitOfCard(m).tint }} />}
                              </span>;
                            })}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))}
                </nav>
              )}
            </>
          )}
          <button onClick={() => zoomTo(zoom - 0.15)} className="btn btn-quiet press h-7 w-7 justify-center px-0" aria-label="Zoom out" data-tip="Zoom out">−</button>
          <button onClick={fitAll} className="mono h-7 w-11 rounded-lg text-center text-[12px] text-ink-2 hover:bg-lane" aria-label="Fit the map" data-tip="Fit the map">{Math.round(zoom * 100)}%</button>
          <button onClick={() => zoomTo(zoom + 0.15)} className="btn btn-quiet press h-7 w-7 justify-center px-0" aria-label="Zoom in" data-tip="Zoom in">+</button>
          <span className="mx-0.5 h-4 w-px bg-line" />
          <MapSearch cards={all} lessons={lessons} open={searching} onOpen={setSearching} onPick={(lessonId, id) => {
            setSearching(false);
            // Open it first: the card panel makes room by moving the map, so the map goes to the card once that's done.
            onEdit(lessonId, id);
            setTimeout(() => {
              if (hidden.has(id)) reveal(id); else bringIntoView(id);
              setTimeout(() => {
                const el = document.querySelector(`[data-node="${CSS.escape(id)}"]`);
                el?.classList.add("dealt-glow");
                setTimeout(() => el?.classList.remove("dealt-glow"), 3600);
              }, 500);
            }, 480);
          }} />
          {cardWires.length > 0 && (
            <button
              onClick={() => {
                const all = [...new Set(cardWires.map((w) => nodeOf(w.from)))];
                setFolded(folded.size ? new Set<string>() : new Set(all));
              }}
              data-tip={folded.size ? "Unfold all" : "Fold all branches"}
              aria-label={folded.size ? "Unfold all" : "Fold all"}
              className="press grid h-7 w-7 place-items-center rounded-lg text-ink-2 hover:bg-lane hover:text-ink"
            >
              <Icon name={folded.size ? "unfold" : "fold"} size={14} />
            </button>
          )}
          {!readOnly && onDelete && <TrashBin entries={trash} hot={!!moving?.trash} dragging={!!moving} onRestore={onRestore} onForget={onForget} />}
        </div>
      </div>

      <div
        ref={scroller}
        tabIndex={0}
        onKeyDown={onKey}
        aria-label="Course map"
        className="tree-canvas relative overscroll-contain h-[calc(100dvh-11.75rem)] sm:h-[calc(100dvh-9.5rem)] min-h-[30rem] overflow-auto rounded-2xl border border-line bg-canvas outline-none focus-visible:ring-2 focus-visible:ring-[#4b56a8]/30"
        style={{ backgroundSize: `${22 * zoom}px ${22 * zoom}px`, height: fill ?? undefined }}
        onPointerDown={(e) => {
          // Only empty space starts a box or a drag: the map's background, a lesson's band and the words in its header
          // (not a card, a button, a box to type in, or a menu).
          const t = e.target as HTMLElement;
          if (t !== e.currentTarget && !t.dataset.canvas && (t.closest("[data-node], button, input, textarea, select, a, label, [role=menu], .pop") || !t.closest("[data-canvas]"))) return;
          // (A signpost isn't empty space either: a press on it is for its name, or to move its lesson. The names take no
          // pointer while they jiggle, so it's the signpost that is pressed. Space or the middle button still move the map.)
          if (!readOnly && e.button === 0 && !spaceDown.current && t.closest("[data-sign]")) return;
          setMenu(null);
          if (jiggle) setJiggle(false);
          if (sorting) setSorting(false);
          if (gather) { endGather(); return; }
          // With a mouse, dragging on empty space draws a box that picks every card it touches (Shift adds to what's
          // picked). Holding Space, the middle button, or a finger on a touch screen moves the map instead.
          if (!readOnly && e.pointerType === "mouse" && e.button === 0 && !spaceDown.current) {
            const a = toCanvas(e.clientX, e.clientY);
            const keep = e.shiftKey || picking;
            const start = { x: e.clientX, y: e.clientY };
            // Drawing a box mustn't select the words it passes over.
            e.preventDefault();
            window.getSelection()?.removeAllRanges();
            scroller.current?.focus({ preventScroll: true });
            setBox({ x0: a.x, y0: a.y, x1: a.x, y1: a.y });
            // (It ends where the map does, or the box itself would make the map larger as it goes.)
            const draw = (ev: PointerEvent) => { const b = toCanvas(ev.clientX, ev.clientY); setBox({ x0: a.x, y0: a.y, x1: Math.max(0, Math.min(canvasW, b.x)), y1: Math.max(0, Math.min(height + 150, b.y)) }); };
            // At the map's edge the map moves on, so a box can take more than fits on screen.
            const edge = edgeScroll(draw);
            const mv = (ev: PointerEvent) => { draw(ev); if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 12) edge.track(ev); };
            const done = (ev: PointerEvent) => {
              edge.stop();
              window.removeEventListener("pointermove", mv);
              window.removeEventListener("pointerup", done);
              setBox(null);
              // A click on empty space (no box) lets go of what was picked.
              // A click on empty space (no box) lets go of what was picked, and of the card open in the panel.
              if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) { if (!keep) { setPicks(new Set()); onDeselect?.(); } return; }
              const b = toCanvas(ev.clientX, ev.clientY);
              const [l, r, t, bt] = [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.y, b.y), Math.max(a.y, b.y)];
              const hit = [...nodes.values()].filter((n) => n.x < r && n.x + W > l && n.y < bt && n.y + n.h > t).map((n) => n.m.id);
              setPicks((s) => new Set([...(keep ? s : []), ...hit]));
            };
            window.addEventListener("pointermove", mv);
            window.addEventListener("pointerup", done);
            return;
          }
          // Drag the background to move around.
          const el = scroller.current!;
          const s = { x: e.clientX, y: e.clientY, l: el.scrollLeft, t: el.scrollTop, k: pageZoom() };
          el.style.cursor = "grabbing";
          const move = (ev: PointerEvent) => { el.scrollLeft = s.l - (ev.clientX - s.x) / s.k; el.scrollTop = s.t - (ev.clientY - s.y) / s.k; };
          // A tap that didn't move the map (a finger, or a read-only map) lets go of the card open in the panel too.
          const up = (ev: PointerEvent) => { el.style.cursor = ""; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); if (Math.hypot(ev.clientX - s.x, ev.clientY - s.y) < 5) onDeselect?.(); };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", up);
        }}
      >
        {/* Room under the last row for the floating toolbar, so it never sits on the Lesson / week buttons. */}
        {/* While a card is open in the editor there's room past the ends, so even the last card can stand beside its window. */}
        <div data-canvas="1" style={{ minWidth: "100%", width: canvasW * zoom + (roomy?.right ?? 0), height: (height + 170) * zoom + (roomy?.below ?? 0) }} className="relative">
          {/* + Card stays at the map's right edge however far the cards reach: it floats over its lesson's row. Out of the
              way while a card is open. */}
          {!readOnly && level !== "far" && regions.map((r) => (
            <div key={r.lesson.id} className={`pointer-events-none absolute left-0 z-10 flex h-0 w-full justify-end transition-opacity duration-200 ${slotted ? "invisible opacity-0" : ""}`} style={{ top: r.y * zoom }}>
              {/* An empty lesson's is in the middle of what's in view; once it has cards, up in its name's row, standing out of its top. */}
              <div className={`sticky flex h-0 flex-none ${hasCards(r.lesson.id) ? "pile-at origin-top-right" : "origin-top-left justify-center"}`} style={hasCards(r.lesson.id) ? { right: 24, scale: zoom } : { left: 0, width: view / zoom, marginRight: "auto", scale: zoom }}>
                <button aria-label="Card" title="Add a card" data-map-add={r.lesson.id} aria-expanded={!!menu && "add" in menu && menu.add === r.lesson.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    const id = r.lesson.id, open = !(menu && "add" in menu && menu.add === id), el = e.currentTarget;
                    // Opening: the menu opens at once, and two cards are dealt out of the pile onto its Content and Question.
                    setMenu(open ? { add: id } : null);
                    if (open) dealIntoMenu(el);
                  }}
                  className={`pile flex-none ${slotted ? "" : "pointer-events-auto"}`} style={{ translate: `0 ${hasCards(r.lesson.id) ? -34 : TOP + 4}px` }}>
                  <CardPile />
                </button>
              </div>
            </div>
          ))}
          <div ref={inner} data-canvas="1" data-map-inner="1" className="absolute left-0 top-0 origin-top-left" style={{ width: canvasW, height: height + 170, transform: `scale(${zoom})` }}>
            {/* Where follow-ups being made will hang (Olive builds them there): empty, for the hologram to find. */}
            {ghostSpots.map((g) => <div key={`ghost${g.i}`} data-ghost-spot={g.i} aria-hidden="true" className="pointer-events-none absolute" style={{ left: g.x, top: g.y, width: W, height: CARD_H }} />)}
            {/* Lessons: a quiet band each, with its name and a way to add a card. */}
            {regions.map((r) => {
              const today = r.lesson.id === todayId;
              // The lesson as it really is (the drawn one leaves out folded-away cards).
              const full = lessons.find((l) => l.id === r.lesson.id) ?? r.lesson;
              return (
                <div key={r.lesson.id} data-canvas="1" data-lesson-band={r.lesson.id} data-lesson-title={full.title} className={`absolute rounded-[24px] transition-[background-color,box-shadow] duration-200 ${moving && moving.to === r.lesson.id && lessonWith(moving.id)?.id !== r.lesson.id ? (whyNot(moving.id, r.lesson.id) ? "bg-bad/[0.06] ring-2 ring-bad/30" : "bg-[#4b56a8]/[0.07] ring-2 ring-[#4b56a8]/40") : copyDrag?.to === r.lesson.id ? "bg-[#4b56a8]/[0.07] ring-2 ring-[#4b56a8]/40" : today ? "tree-lesson-today" : "tree-lesson"}`} style={{ left: r.x - 20, top: r.y, width: bandW(r), height: r.h }}>
                  <div data-unit={r.lesson.id} data-canvas="1" onPointerEnter={() => { if (into(r.lesson.id).length) setHot(r.lesson.id); }} onPointerLeave={() => setHot((h) => (h === r.lesson.id ? null : h))}
                    className={`relative z-[4] flex min-w-0 items-center gap-2 rounded-t-[24px] transition-colors ${level === "far" ? "pr-5" : "pr-28"}`}
                    style={{ height: level === "far" ? 66 : TOP - 14, paddingLeft: (sign(r.lesson.id)?.w ?? 0) + SIGN_X + 20 + 24, fontSize: level === "far" ? 22 : 13 }}>
                    {copyChip(r.lesson.id)}
                    {finishedBy(r.lesson.id)}
                    {pathChip(r.lesson.id)}
                    {r.lesson.shelf ? null : lessonBar && level !== "far" ? lessonBar(r.lesson.id)
                      : today && <span className="chip h-5 flex-none bg-ok/10 text-[11px] text-ok"><span className="h-1.5 w-1.5 rounded-full bg-ok" />Today</span>}
                  </div>
                </div>
              );
            })}
            {/* Beside each week's signpost: its actions. */}
            {heads.map((h) => {
              const u = units.get(h.id), sg = sign(h.id);
              if (!u || !sg) return null;
              return (
                <div key={h.id} data-unit={h.id} data-canvas="1" onPointerEnter={() => { if (into(h.id).length) setHot(h.id); }} onPointerLeave={() => setHot((x) => (x === h.id ? null : x))}
                  className="absolute z-[4] flex items-center gap-2"
                  style={{ left: sg.x, top: sg.y - 4, height: sg.h + 8, paddingLeft: sg.w + 24, paddingRight: 12 }}>
                  {copyChip(h.id)}
                  {finishedBy(h.id)}
                  {pathChip(h.id)}
                  {level !== "far" && weekBar?.(h.id)}
                </div>
              );
            })}
            {/* Under each week's lessons: a signpost for another lesson in it. The last week's is cut in two: its other half adds a week. */}
            {!readOnly && onAddLesson && onAddWeek && foots.map((f) => {
              const u = units.get(f.id)?.title.split(" · ")[0] ?? "this week";
              return <AddSign key={f.id} id={f.id} x={f.x + SIGN_X} y={f.y} far={level === "far"} lesson={`Add a lesson to ${u}`} week={`Add a week after ${u}`} onLesson={() => onAddLesson(f.id)} onWeek={f === foots[foots.length - 1] ? () => onAddWeek(f.id) : undefined} />;
            })}

            {/* Where a line is pressed (double-click deletes it): under the cards, so their clicks and ports win. */}
            {!readOnly && (
              <svg width={canvasW} height={height} className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden="true">
                {drawn.map((w) => <g key={`hit-${w.from}-${w.q}-${w.option}-${w.to}`}>{units.has(w.to) ? hit(w, route(w).d, level === "far" ? 2 : 1) : snipHit(w, level === "far" ? 2 : 1)}</g>)}
                {flows.map((w, k) => { const d = flowPath(w, k); return d ? <g key={`hitf-${w.from}-${w.to}`}>{hit(w, d, level === "far" ? 2 : 1)}</g> : null; })}
              </svg>
            )}
            {/* The lines themselves, drawn over the cards (a line is never hidden behind a card it passes). */}
            <svg width={canvasW} height={height} className="pointer-events-none absolute inset-0 z-[3] overflow-visible" aria-hidden="true">
              <defs>
                <marker id="map-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill={INK} /></marker>
              </defs>
              {snip && scissors("back")}
              {drawn.map((w) => {
                const { d } = route(w);
                const on = hot === w.from || hot === w.to || selected === w.from || selected === w.to;
                const dim = !!(hot || selected) && !on;
                const n = took(w);
                const cross = nodes.get(nodeOf(w.from))!.li !== nodes.get(w.to)?.li;
                const c = colorOf(w);
                const k = level === "far" ? 2 : 1;
                if (!units.has(w.to)) {
                  const { pts } = bandEnds(w), key = keyOf(w);
                  return (
                    <g key={key} data-map-band={key} data-pts={JSON.stringify(pts.map((q) => [Math.round(q.x), Math.round(q.y)]))} style={{ opacity: dim ? 0.22 : 1, transition: "opacity 0.25s" }}>
                      <ElasticBand pts={pts} color={c} k={k} on={on || snip?.key === key} dashed={cross} flow={n > 0 && live} fresh={!!seenWires.current && !seenWires.current.has(key)} />
                    </g>
                  );
                }
                return (
                  <g key={`${w.from}-${w.q}-${w.option}-${w.to}`} style={{ opacity: dim ? 0.22 : 1, transition: "opacity 0.25s" }}>
                    {/* A soft halo under the line, so paths read as paths on the dotted canvas. */}
                    <path d={d} fill="none" stroke={c} strokeOpacity={on ? 0.2 : 0.09} strokeWidth={(on ? 11 : 8) * k} strokeLinecap="round" style={{ transition: "stroke-opacity 0.25s, stroke-width 0.25s" }} />
                    <path d={d} fill="none" stroke={c} strokeWidth={(on ? 2.6 : 1.9) * k} strokeLinecap="round" strokeDasharray={cross ? "7 6" : undefined} pathLength={cross ? undefined : 1} className={cross ? "" : "tree-wire"} />
                    {n > 0 && live && <path d={d} fill="none" stroke={c} strokeWidth={2.6 * k} strokeLinecap="round" className="tree-flow" />}
                  </g>
                );
              })}
              {flows.map((w, k) => {
                const d = flowPath(w, k);
                if (!d) return null;
                const on = hot === w.from || hot === w.to, dim = !!(hot || selected) && !on, m = level === "far" ? 2 : 1;
                return (
                  <g key={`flow-${w.from}-${w.to}`} data-flow={`${w.from}>${w.to}`} style={{ opacity: dim ? 0.3 : 1, transition: "opacity 0.25s" }}>
                    <path d={d} fill="none" stroke={FLOW} strokeOpacity={on ? 0.2 : 0.08} strokeWidth={(on ? 11 : 8) * m} strokeLinecap="round" />
                    <path d={d} fill="none" stroke={FLOW} strokeWidth={(on ? 2.6 : 1.9) * m} strokeLinecap="round" />
                  </g>
                );
              })}
              {/* A band pulled out of an answer stretches after the pointer (into a lesson or week, today's routed line). */}
              {drag && (drag.port.q === DONE || (snap && units.has(drag.over!))
                ? <path d={curve(portPos(drag.port), snap ?? drag, !!snap && units.has(drag.over!))} fill="none" stroke={colorOf(drag.port)} strokeWidth={2.2} strokeDasharray={snap ? undefined : "6 6"} markerEnd="url(#map-arrow)" className={snap ? "" : "tree-dash"} />
                : (() => {
                  // The band stays at the pointer; over a card it can deal, the line it will become is drawn in, faint, from
                  // the answer to that card's diamond (let go, and it fills in solid).
                  const from = { x: portPos(drag.port).x + (level === "far" ? 0 : 9), y: portPos(drag.port).y }, k = level === "far" ? 2 : 1;
                  return <>
                    {snap && <PreviewBand key={drag.over} pts={roundCard(drag.port.from, from, snap)} color={colorOf(drag.port)} k={k} />}
                    <PulledBand pts={roundCard(drag.port.from, from, drag)} color={colorOf(drag.port)} k={k} />
                  </>;
                })())}
              {menu && "port" in menu && menu.mode === "new" && (menu.port.q === DONE
                ? <path d={curve(portPos(menu.port), menu)} fill="none" stroke={INK} strokeWidth={2.2} strokeDasharray="6 6" markerEnd="url(#map-arrow)" className="tree-dash" />
                : <PulledBand pts={roundCard(menu.port.from, { x: portPos(menu.port).x + (level === "far" ? 0 : 9), y: portPos(menu.port).y }, menu)} color={colorOf(menu.port)} k={level === "far" ? 2 : 1} />)}
              {snip && scissors("front")}
              {snaps.map((x) => <CutBand key={x.id} snap={x} onDone={() => setSnaps((l) => l.filter((y) => y.id !== x.id))} />)}
            </svg>

            {/* Weeks and lessons are named on signposts. Each point is a node, seen when pointed at or once it leads somewhere:
                the left one, what opens it; the right one, what finishing it opens. */}
            {[...units.values()].map((u) => {
              const g = sign(u.id);
              if (!g) return null;
              const ways = into(u.id), can = !!drag && canTarget(drag.port, u.id), over = can && drag?.over === u.id;
              const on = flows.some((f) => f.from === u.id), first = u.at === 0;
              // The Shelf: a square sign. It grows its left point only while a line comes in, or one held over it could;
              // it never finishes, so it has no right point. Its name is always "Shelf". (lib/shelf.ts)
              const shelf = u.kind === "lesson" && !!lessons.find((l) => l.id === u.id)?.shelf;
              const c = ways[0] ? colorOf(ways[0]) : drag ? colorOf(drag.port) : "#cfcfca", enters = shelf ? ways.length > 0 || can : !readOnly || ways.length > 0;
              const open = () => { const p = unitPos(u.id)!; setMenu({ into: u.id, x: p.x, y: p.y }); };
              const say = on ? `Finishing ${u.title} opens ${(u.next ?? []).map((id) => units.get(id)?.title).join(" and ")}. Add or change` : `Choose what finishing ${u.title} opens`;
              const raw = u.kind === "week" ? weekTitles[u.id] : lessons.find((l) => l.id === u.id)?.title;
              return (
                <div key={`sign-${u.id}`} data-sign={u.id} data-unit={u.id} className={`sign absolute z-[5] ${over ? "sign-over" : ""} ${sorting && u.kind === "lesson" ? "sign-loose" : ""} ${lifted?.id === u.id ? "!opacity-0" : ""}`}
                  {...(u.kind === "lesson" && !readOnly && !shelf ? { onPointerDownCapture: (e: React.PointerEvent) => startSort(e, u.id), onClickCapture: (e: React.MouseEvent) => { if (noClick.current || sorting) { e.stopPropagation(); e.preventDefault(); } }, onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
                    onKeyDown: (e: React.KeyboardEvent) => { if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && !(e.target as HTMLElement).closest("input")) { e.preventDefault(); e.stopPropagation(); nudge(u.id, e.key === "ArrowUp" ? -1 : 1); } } } : {})} style={{ left: g.x, top: g.y, width: g.w, height: g.h }}
                  onPointerEnter={() => { if (ways.length || on) setHot(u.id); }} onPointerLeave={() => setHot((x) => (x === u.id ? null : x))}>
                  {u.kind === "lesson" && !shelf && !readOnly && level !== "far" && (() => {
                    // Its pack, behind the name: up when the name is pointed at (components/teacher/PackCover.tsx).
                    const real = lessons.find((l) => l.id === u.id);
                    return real ? <PackPeek info={packInfoOf(real, weekOf[u.id] ?? "")} w={g.w} h={g.h} onOpen={() => setPackFor(u.id)} /> : null;
                  })()}
                  {shelf ? <ShelfPost w={g.w} h={g.h} point={enters} fill={can && !ways.length ? "#efeff6" : undefined} edge={over || (can && !ways.length) ? (over ? c : "#4b56a8") : hot === u.id ? "#c9c9c4" : "#dcdcd7"} />
                    : <SignPost w={g.w} h={g.h} edge={over ? c : hot === u.id ? "#c9c9c4" : "#dcdcd7"} />}
                  {enters && (
                    <span data-in={u.id} data-unit={u.id} role={ways.length && !readOnly ? "button" : undefined} tabIndex={ways.length && !readOnly ? 0 : undefined} aria-label={ways.length ? `What opens ${u.title}` : undefined}
                      onPointerDown={(e) => e.stopPropagation()} onClick={() => { if (ways.length && !readOnly) open(); }}
                      onKeyDown={(e) => { if (e.key === "Enter" && ways.length && !readOnly) { e.stopPropagation(); open(); } }}
                      title={ways.length ? (readOnly ? undefined : "What opens it, and deleting that") : first ? "Students start here" : `Drag an answer’s diamond here, or an earlier ${u.kind}’s right point: only those students get this ${u.kind}`}
                      className={`sign-node absolute inset-y-0 left-0 ${ways.length && !readOnly ? "cursor-pointer" : ""} ${ways.length || can ? "is-on" : ""}`} style={{ width: g.h / 2 }}>
                      <SignPoint h={g.h} side="l" fill={ways.length || can ? c : "#cfcfca"} opacity={can && !over && !ways.length ? 0.4 : undefined} />
                    </span>
                  )}
                  <span className="absolute inset-y-0 flex min-w-0 items-center justify-center" style={{ left: g.h / 2 + 4, right: g.h / 2 + 4, fontSize: g.size }}>
                    {readOnly || shelf || level === "far" || raw === undefined ? <span className="min-w-0 truncate font-semibold text-ink" title={u.title}>{u.title}</span>
                      : <LessonName title={u.title} edit={raw} label={u.kind === "week" ? "Week name" : undefined} onRename={(title) => {
                          if (u.kind === "week") return onRenameWeek(u.id, title);
                          const real = lessons.find((l) => l.id === u.id);
                          if (real) onChange({ ...real, title, ...(/^Lesson \d+$/.test(title) && /^Lesson \d+$/.test(real.title) ? { n: Number(title.slice(7)) } : {}) });
                        }} />}
                  </span>
                  {(!readOnly || on) && !shelf && (
                    <button data-out={u.id} disabled={readOnly} aria-label={say} title={say} onPointerDown={(e) => startDrag(e, { from: u.id, q: DONE, option: 0 })}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); setMenu({ port: { from: u.id, q: DONE, option: 0 }, ...outPos(u.id)!, mode: "port" }); } }}
                      className={`sign-node absolute inset-y-0 right-0 touch-none ${readOnly ? "cursor-default" : "cursor-crosshair"} ${on || (drag?.port.q === DONE && drag.port.from === u.id) ? "is-on" : ""}`} style={{ width: g.h / 2 }}>
                      <SignPoint h={g.h} side="r" fill={on || (drag?.port.q === DONE && drag.port.from === u.id) ? FLOW : "#cfcfca"} />
                    </button>
                  )}
                </div>
              );
            })}

            {packFor && (() => {
              const l = lessons.find((x) => x.id === packFor);
              return l ? <PackCoverWindow lesson={l} info={packInfoOf(l, weekOf[l.id] ?? "")} onPick={(cover) => onChange({ ...l, pack: cover })} onOpening={(opening) => onChange({ ...l, opening })} onClose={() => setPackFor(null)} /> : null;
            })()}
            {/* A lesson on the move: its name at the pointer, and a line where it would go. */}
            {lifted && (() => {
              const g = sign(lifted.id), c = lifted.why ? "#b3261e" : "#4b56a8";
              return (
                <>
                  {lifted.slot && <span data-slot={lifted.slot.before ?? "end"} className="pointer-events-none absolute z-20 rounded-full" style={{ left: lifted.slot.x, top: lifted.slot.y - 2, width: lifted.slot.w, height: 4, background: c }} />}
                  {g && (
                    <span className="sign pointer-events-none absolute z-30 rotate-[-1.5deg]" style={{ left: lifted.x - g.w / 2, top: lifted.y - g.h / 2, width: g.w, height: g.h }}>
                      <SignPost w={g.w} h={g.h} edge={lifted.slot ? c : "#c9c9c4"} />
                      <span className="absolute inset-0 flex items-center justify-center px-5 font-semibold" style={{ fontSize: g.size }}><span className="truncate">{units.get(lifted.id)?.title}</span></span>
                    </span>
                  )}
                </>
              );
            })()}
            {level !== "far" && !drag && (() => {
              // Answers that lead to the same card share a wire's last stretch: one label says them all ("B · Sand / C · Seawater").
              const shown = new Map<string, { w: Wire; mid: { x: number; y: number }; texts: string[] }>();
              for (const w of drawn.filter((x) => !units.has(x.to)).filter((x) => hot === x.from || hot === x.to || selected === x.from || selected === x.to)) {
                const { mid } = route(w);
                const key = `${nodeOf(w.from)}|${w.to}`;
                const had = shown.get(key);
                if (had) had.texts.push(whyOf(w)); else shown.set(key, { w, mid, texts: [whyOf(w)] });
              }
              return [...shown.values()].map(({ w, mid, texts }) => (
                <span key={`why-${w.from}-${w.q}-${w.option}-${w.to}`} title={texts.join(" / ")} className="pop pointer-events-none absolute z-20 max-w-[260px] -translate-x-1/2 -translate-y-1/2 truncate rounded-full border bg-white px-2.5 py-[3px] text-[11px] font-medium shadow-[0_6px_16px_-10px_rgba(20,20,18,0.4)]"
                  style={{ left: mid.x, top: mid.y, color: colorOf(w), borderColor: `${colorOf(w)}55` }}>{texts.join(" / ")}</span>
              ));
            })()}

            {/* Card groups' fans, drawn before the cards so each group's sleeve covers the bottom of its cards. */}
            {[...nodes.values()].filter((nd) => nd.m.type === "group").map((nd) => {
              const p = at(nd.m.id);
              // A card held over this sleeve: it shows in the fan, at the end, as it would be once let go.
              const adding = moving?.into === nd.m.id ? all.find((x) => x.m.id === moving.id)?.m : undefined;
              return <Fan key={`fan-${nd.m.id}`} members={nd.members ?? []} x={p.x} y={p.y} open={hot === nd.m.id || !!adding} faded={moving?.id === nd.m.id || held?.get(nd.m.id) === false} adding={adding} bad={!!adding && !!whyInto(adding.id, nd.m.id)}
                act={readOnly || moving || gather ? undefined : {
                  toCanvas,
                  onOpen: (id) => onEdit(nd.lessonId, id),
                  onReorder: (ids) => { const l = lessonWith(nd.m.id); if (l) onChange(tidy({ ...l, modules: l.modules.map((x) => (x.id === nd.m.id ? { ...x, members: ids } : x)) })); },
                  onDelete,
                  onTakeOut: (c) => takeOut(nd.m.id, c),
                  onHot: (on) => setHot((h) => (on ? nd.m.id : h === nd.m.id ? null : h)),
                }} />;
            })}
            {/* A new card Olive made in more than one way: the others lie under it (an edge for each, down and to the
                right, like a deck), and a line under it says how many; it opens the card, to look through them. */}
            {[...nodes.values()].map((nd) => {
              const { m } = nd;
              const more = m.versions?.others.length ?? 0;
              if (!more || moving?.id === m.id) return null;
              const p = at(m.id), far = level === "far";
              return (
                <Fragment key={`versions-${m.id}`}>
                  {[...Array(Math.min(more, 3))].map((_, k) => (
                    <span key={k} aria-hidden="true" className="versions-edge pointer-events-none absolute rounded-[18px] border border-[#deded9] bg-white shadow-[0_1px_3px_rgba(20,20,18,0.08)]"
                      style={{ left: p.x + 6 * (Math.min(more, 3) - k), top: p.y + 6 * (Math.min(more, 3) - k), width: W, height: nd.h, opacity: held?.get(m.id) === false ? 0.5 : 1, animationDelay: `${k * 60}ms` }} />
                  ))}
                  {!far && (
                    <button type="button" data-versions-line={m.id} onClick={() => onEdit(nd.lessonId, m.id)}
                      className="press absolute z-10 flex items-center gap-1.5 whitespace-nowrap rounded-full py-0.5 pr-2 text-[12.5px] font-semibold text-[#3a4290] hover:bg-[#4b56a8]/[0.07]"
                      style={{ left: p.x, top: p.y + nd.h + 6 * Math.min(more, 3) + 10 }}>
                      <OliveDot size={18} />{more} more idea{more === 1 ? "" : "s"}
                    </button>
                  )}
                </Fragment>
              );
            })}
            {[...nodes.values()].map((nd, i) => {
              const { m } = nd;
              const p = at(m.id);
              const suit = suitOfCard(m);
              const qs = branchQs(m);
              const scoreHere = (pinned: boolean) => scoring && (m.type === "group" || nd.clip === undefined || !!nd.pin) === pinned && scoreRows(m, nQ);
              const inbound = wires.filter((w) => w.to === m.id);
              // (A line into it from a card in The Zone: its diamond is lit too.)
              const zoneIn = copying?.links.find((l) => l.out && l.b === m.id && !copyPlaced.has(l.a));
              const fromLesson = inbound.length ? lessons.find((l) => l.modules.some((x) => x.id === inbound[0].from)) : undefined;
              const fromElsewhere = !!fromLesson && fromLesson.id !== nd.lessonId;
              const targetable = drag ? canTarget(drag.port, m.id) : false;
              // A line being pulled out of an answer is over this card, and can deal it.
              const joining = !!drag && drag.over === m.id && targetable && drag.port.q !== DONE;
              const lessonCards = lessons.find((l) => l.id === nd.lessonId)?.modules ?? [];
              const scoring = isQuiz(m, lessonCards);
              const bands = scoring ? bandsOf(m) : [];
              const nQ = scoring ? scoreCount(m, lessonCards) : 0;
              const isSel = !!slotted && nodeOf(slotted) === m.id;
              // (Not while anything's being moved, dragged, picked, typed or shown: then the map is busy with that.)
              const far8 = zoom < FLIP_Z;
              // (Between far and 80%: the head's words keep their size on screen.)
              const shrunk = level !== "far" && zoom < 0.8;
              // (Very far out: no words on the card at all, just its colour and a big icon.)
              const iconOnly = level === "far" && zoom < 0.26 && m.type !== "group";
              const flippable = far8 && !moving && !copyDrag && !drag && !jiggle && !picking && !typing && !dragged && !gather && !viewing && settling !== m.id;
              // (Just put down after a drag from its back: it lands on its back, then turns over.)
              const flipped = (flippable && flip === m.id) || (far8 && landFlip === m.id);
              const flipK = Math.max(1.3, 130 / (W * zoom)), fs = (px: number) => px / (zoom * flipK);
              // While its title is being typed, the head isn't a button (a text box can't sit inside one).
              const Head = typing?.id === m.id && typing.field === "title" ? "div" : "button";
              return (
                <div
                  key={m.id}
                  data-node={m.id}
                  data-node-lesson={nd.lessonId}
                  data-node-title={m.title}
                  data-node-members={m.type === "group" && m.members?.length ? m.members.join(" ") : undefined}
                  data-magic={`card:${m.id}`}
                  data-magic-v={`${m.title}|${m.kind ?? m.type}|${(m.body ?? "").length}|${(m.body ?? "").slice(0, 40)}|${m.questions?.length ?? 0}|${m.minutes ?? ""}|${m.look?.image ?? ""}|${m.look?.color ?? ""}|${m.look?.icon ?? ""}|${m.look?.label ?? ""}`}
                  // The rest of the card holds and drags like its head and picture (they start it themselves): not its
                  // own buttons, answer dots or boxes.
                  onPointerDown={(e) => {
                    if (started.has(e.nativeEvent)) return;
                    const t = e.target as HTMLElement;
                    if (t.closest("button, a, input, textarea, select, label, [contenteditable=true], [role=button], [role=slider], audio, video")) return;
                    startMove(e, m.id);
                  }}
                  onPointerEnter={(e) => {
                    setHot(m.id);
                    if (flipSoon.current) clearTimeout(flipSoon.current);
                    // (Under a card that's turned, and still on it: not this one's turn.)
                    if (flip && flip !== m.id && inFlipRect(e.clientX, e.clientY)) return;
                    if (flip === m.id) return;
                    // (Not from its paper tabs: they're buttons to press, and a turned card hides them.)
                    if ((e.target as HTMLElement).closest(".paper-tab")) return;
                    if (e.pointerType === "mouse" && flippable && e.buttons === 0) armFlip(e.currentTarget, m.id);
                  }}
                  // In from a paper tab onto the card itself: now it turns.
                  onPointerMove={(e) => {
                    if (flip === m.id || !flippable || e.pointerType !== "mouse" || e.buttons !== 0 || (e.target as HTMLElement).closest(".paper-tab")) return;
                    if (flip && inFlipRect(e.clientX, e.clientY)) return;
                    armFlip(e.currentTarget, m.id);
                  }}
                  onPointerLeave={() => {
                    setHot((h) => (h === m.id ? null : h));
                    // (Not turned yet: it won't now. Turned: it turns back once the pointer leaves where it is — see flipRect.)
                    if (flipSoon.current) { clearTimeout(flipSoon.current); flipSoon.current = null; }
                  }}
                  // Pressed on its back: a drag carries the back (its ghost is the back) and it turns over where it's put
                  // down; a press that doesn't move turns it over (and opens it, as ever).
                  onPointerDownCapture={() => {
                    if (flipSoon.current) { clearTimeout(flipSoon.current); flipSoon.current = null; }
                    flipHeld.current = flip === m.id && flippable ? m.id : null;
                  }}
                  // A click anywhere on the card opens it (the head's button too); its own buttons and boxes keep their clicks.
                  onClick={(e: React.MouseEvent) => {
                    const t = e.target as HTMLElement;
                    const own = t.closest("button, a, input, textarea, select, label, [contenteditable], [role=button]") as HTMLElement | null;
                    // Picking cards for a group, or deleting, a click on the card's picture counts as a click on the card.
                    const passes = own?.dataset.art !== undefined && (e.shiftKey || picking || jiggle);
                    if (own && !own.classList.contains("tree-head") && !passes) return;
                    if (dragged || typing || jiggle || window.getSelection()?.toString()) return;
                    if ((e.shiftKey || picking) && !readOnly) { setPicks((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; }); return; }
                    if (e.detail > 1) return;
                    if (!readOnly && t.closest("[data-rename]")) {
                      if (openSoon.current) clearTimeout(openSoon.current);
                      openSoon.current = setTimeout(() => { openSoon.current = null; onEdit(nd.lessonId, m.id); }, 260);
                      return;
                    }
                    onEdit(nd.lessonId, m.id);
                  }}
                  className={`tree-node absolute flex cursor-pointer flex-col isolate rounded-[18px] border border-transparent ${liveOf(m) ? (liveOf(m)!.spec.face.dark ? "tree-dark" : "tree-lit") : ""} ${far8 ? "tree-flippable" : ""} ${flipped ? "tree-flipped" : ""} ${flipSnap === m.id || moving?.id === m.id ? "tree-snap" : ""} ${moving?.id === m.id || (copyDrag && copyDrag.id === nd.m.id) ? "opacity-35" : ""} ${settling === m.id ? (fresh === m.id ? "tree-land tree-land-ring" : "tree-land") : fresh === m.id ? "tree-fresh" : ""} ${moving?.into === m.id ? (whyInto(moving.id, m.id) ? "" : "tree-target") : isSel || picks.has(m.id) ? "tree-picked" : drag?.over === m.id && targetable ? "tree-target" : drag && !targetable && m.id !== drag.port.from ? "opacity-45" : ""}`}
                  style={{ ...(far8 ? { ["--flip-k" as string]: flipK, ...(flipShift?.id === m.id ? { ["--flip-dx" as string]: `${flipShift.dx}px`, ["--flip-dy" as string]: `${flipShift.dy}px` } : {}) } : {}), left: p.x, top: p.y, width: W, height: nd.h, animationDelay: `${Math.min(i, 14) * 25}ms`, ...(settling === m.id ? { ["--tilt" as string]: `${ghostTilt.current}deg` } : {}), opacity: held?.get(m.id) === false && moving?.id !== m.id ? (flipped ? 0.85 : 0.5) : undefined, ...(leaving === m.id && !flipped && far8 ? { zIndex: 39 } : {}), ...(moving?.onto === m.id ? { outline: "3px solid #4b56a8", outlineOffset: 6, borderRadius: 20 } : {}) }}
                >
                  {far8 && (
                    // Its back, for when it turns over (zoomed out): kind, title and state, sized to be read at this zoom.
                    <div aria-hidden="true" className="tree-back pointer-events-none absolute inset-0 z-50 flex flex-col overflow-hidden rounded-[18px] border border-[#deded9] bg-white"
                      style={{ transform: "rotateY(180deg)", borderTop: `${fs(6)}px solid ${suit.tint}`, padding: `${fs(9)}px ${fs(11)}px ${fs(10)}px` }}>
                      {backOf(m, nd.lessonId, fs, !!held?.has(m.id) && !undecided?.has(m.id))}
                      {/* Its Hold (or Undealt, Edited) tag, as on the map: the turned card covers the map's own. */}
                      {held?.has(m.id) && !undecided?.has(m.id) && (() => {
                        const hold = !held.get(m.id);
                        return (
                          <span className={`absolute rounded-full font-semibold ${hold ? "bg-[#a0561f] text-white" : "border border-[#a0561f] bg-white text-[#8a4818]"}`}
                            style={{ right: fs(8), top: fs(7), fontSize: fs(10.5), lineHeight: `${fs(18)}px`, padding: `0 ${fs(8)}px` }}>
                            {hold ? (undealt?.has(m.id) ? "Undealt" : "Hold") : "Edited"}
                          </span>
                        );
                      })()}
                    </div>
                  )}
                  {(() => {
                    // A live finish fills the paper itself, inside its outline, with a darker edge (a light one shows as a white rim).
                    const lv = liveOf(m), sleeve = m.type === "group";
                    // Under the card's coloured top, the paper is that colour too: where the two meet at the rounded corners,
                    // nothing white shows through (no light rim).
                    const own = cardColor(m), tops = m.type === "group" && nd.members?.length && !own ? `linear-gradient(90deg, ${[...nd.members, nd.members[nd.members.length - 1]].map((c) => suitOfCard(c).tint).join(", ")})` : own?.foil ? own.cover : suit.tint;
                    const layer = tops.includes("gradient(") ? tops : `linear-gradient(${tops}, ${tops})`;
                    return (
                      <CardPaper w={W} h={nd.h} right={level === "far" ? [] : nd.notches ?? []} top={inbound.length || joining || zoneIn ? (level === "far" ? 19 : 12) : 0} dashed={moving?.id === m.id}
                        className={sleeve ? "tree-sleeve" : ""} fill={lv ? lv.spec.base : sleeve ? undefined : `${layer} top / 100% ${iconOnly ? nd.h : artH(m, level) + 2}px no-repeat, #fff`}
                        edge={moving?.id === m.id ? "#4b56a8" : moving?.into === m.id ? (whyInto(moving.id, m.id) ? "#bf3e39" : "#4b56a8") : isSel || picks.has(m.id) || (drag?.over === m.id && targetable) ? "#4b56a8" : lv ? "rgba(20,20,18,.16)" : hot === m.id && !drag ? "#cfcfca" : "#deded9"}>
                        {lv && <><LiveFinish id={lv.id} host=".tree-node" seed={seedOf(m)} card={m.id} />{lv.spec.face.icon === "huge" && <FinishIcon m={m} spec={lv.spec} size={level === "far" ? 60 : 40} />}{(lv.spec.panel || lv.spec.scene) && level !== "far" && !fullArt(m) && <span aria-hidden="true" data-holo-panel={lv.spec.face.dark ? "dark" : "light"} className={`pointer-events-none absolute backdrop-blur-[6px] ${lv.spec.scene ? "inset-x-[9px] bottom-[9px] rounded-[9px]" : "inset-x-0 bottom-0"}`} style={{ top: artH(m, level), background: lv.spec.face.dark ? "rgba(12,12,16,.58)" : "rgba(255,255,255,.66)" }} />}</>}
                      </CardPaper>
                    );
                  })()}
                  {jiggle && onDelete && (
                    <button onClick={(e) => { e.stopPropagation(); onDelete(m); }} onPointerDown={(e) => e.stopPropagation()} aria-label={`Delete ${m.title || "this card"}`}
                      className="pop absolute -left-2.5 -top-2.5 z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#6f6f6c] text-white shadow-md hover:bg-bad" style={{ scale: jigK(zoom) }}>
                      <span className="block h-[2.5px] w-3 rounded-full bg-white" />
                    </button>
                  )}
                  {jiggle && onDuplicate && !groupOf.has(m.id) && (
                    // (Greyed while its copies wait in the holding area: one copy of it at a time.)
                    <button onClick={(e) => { e.stopPropagation(); if (copying?.froms.includes(m.id)) toast("Its copies are waiting in The Zone. Place them, or close The Zone, first.", { icon: "copy", tone: "plain" }); else { setJiggle(false); onDuplicate(m); } }} onPointerDown={(e) => e.stopPropagation()}
                      aria-label={`Duplicate ${m.title || "this card"}`} aria-disabled={copying?.froms.includes(m.id) || undefined} title={copying?.froms.includes(m.id) ? "Duplication in progress: place its copies, or close The Zone, first" : "Duplicate"}
                      className={`pop absolute -bottom-2.5 -right-2.5 z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-white shadow-md ${copying?.froms.includes(m.id) ? "cursor-not-allowed bg-[#b9b7b0]" : "bg-[#2f7b78] hover:bg-[#256663]"}`} style={{ scale: jigK(zoom) }}>
                      <Icon name="copy" size={13} strokeWidth={2.2} />
                    </button>
                  )}
                  {jiggle && !readOnly && !groupOf.has(m.id) && (
                    <button onClick={(e) => { e.stopPropagation(); startGather(m); }} onPointerDown={(e) => e.stopPropagation()} aria-label={m.type === "group" ? `Add to ${m.title || "this bundle"}` : `Bundle ${m.title || "this card"} with other cards`}
                      title={m.type === "group" ? "Add cards or bundles to this bundle" : "Bundle with other cards"}
                      className="pop absolute -right-2.5 -top-2.5 z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#4b56a8] text-white shadow-md hover:bg-[#3c4690]" style={{ scale: jigK(zoom) }}>
                      <Icon name="layers" size={12} />
                    </button>
                  )}
                  {/* Its diamond: lit by the lines into it; and, while a line pulled out of an answer is over the card, where
                      that line will join it (it comes up as the line reaches it). */}
                  {level === "far" && !readOnly && <FarPorts m={m} members={nd.members ?? []} cards={lessons.find((l) => l.id === nd.lessonId)?.modules ?? []} ports={nd.ports} k={portK(zoom)} lit={zoneOut} onDown={(e, port) => startDrag(e, port)} />}
                  {/* Moved into The Zone: still here for students until it's placed, a dashed place on the map. */}
                  {copying?.away?.includes(m.id) && (
                    // (It takes the pointer: the card under it is The Zone's now, opened and moved from there. A press goes
                    // to it in The Zone, opening that from its pocket first.)
                    <span data-away={m.id} role="button" tabIndex={0} title="Show it in The Zone"
                      onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); showInZone(m.id); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); showInZone(m.id); } }}
                      className="absolute -inset-px z-20 flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[18px] border-2 border-dashed border-[#b9b6ad] bg-[#f3f2ee]/95 text-center text-ink-3 transition-colors hover:border-[#4b56a8]/60" style={{ fontSize: level === "far" ? 22 : 12.5 }}>
                      <span className="font-semibold text-ink-2">In The Zone</span>
                      <span className="line-clamp-2 px-4" style={{ fontSize: level === "far" ? 18 : 11.5 }}>“{m.title || "Untitled card"}”</span>
                      {/* Call back: out of The Zone, back in its place here (as if placed here; Undo takes it back). */}
                      {!readOnly && (
                        <button type="button" data-call-back={m.id} aria-label={`Call back “${m.title || "Untitled card"}” from The Zone`}
                          onClick={(e) => { e.stopPropagation(); const l = lessons.find((x) => x.id === nd.lessonId); const i = l?.modules.findIndex((x) => x.id === m.id) ?? -1; onPlaceCopy?.(m.id, nd.lessonId, l?.modules[i + 1]?.id ?? null); }}
                          className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-[3px] font-medium text-ink-2 shadow-[0_1px_2px_rgba(20,20,18,0.08)] transition-colors hover:border-[#4b56a8]/50 hover:text-[#4b56a8]"
                          style={{ fontSize: level === "far" ? 18 : 11.5 }}>
                          <svg width={level === "far" ? 16 : 11} height={level === "far" ? 16 : 11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg> Call back
                        </button>
                      )}
                    </span>
                  )}
                  {!inbound.length && !joining && zoneIn && <span className="absolute left-1/2 top-[-1px] z-10 -translate-x-1/2 -translate-y-1/2"><Diamond size={level === "far" ? 18 : 10} fill={pathColor(zoneIn.option)} edge={pathColor(zoneIn.option)} style={level === "far" ? undefined : { scale: portK(zoom) }} /></span>}
                  {(inbound.length > 0 || joining) && <span key={joining && !inbound.length ? "joining" : "in"} className={`absolute left-1/2 top-[-1px] z-10 -translate-x-1/2 -translate-y-1/2 ${joining && !inbound.length ? "diamond-up" : ""}`}><Diamond size={level === "far" ? 18 : 10} fill={joining ? colorOf(drag!.port) : colorOf(inbound[0])} edge={joining ? colorOf(drag!.port) : colorOf(inbound[0])} style={level === "far" ? undefined : { scale: portK(zoom) }} /></span>}
                  {(() => {
                    // Too far out for any words: its colour (or picture) fills the card, its icon big in the middle.
                    const own = cardColor(m), top = iconOnly ? nd.h : artH(m, level);
                    // A group's colours are its cards'.
                    const blend = m.type === "group" && nd.members?.length && !own ? `linear-gradient(90deg, ${[...nd.members, nd.members[nd.members.length - 1]].map((c) => suitOfCard(c).tint).join(", ")})` : undefined;
                    const live = liveOf(m);
                    return (
                      <>
                        {/* The coloured top, with the card's picture: dragging it moves the card, like its head. */}
                        <div onPointerDown={(e) => { const t = e.target as HTMLElement; const own = t.closest("button, a, input, audio, video, [role=slider]"); if (!own || (own.tagName === "BUTTON" && (own as HTMLElement).dataset.art !== undefined)) startMove(e, m.id); }} className={`relative -mx-px -mt-px flex-none select-none overflow-hidden rounded-t-[18px] ${own?.foil === "holo" ? "isolate" : ""} ${readOnly ? "" : "cursor-grab active:cursor-grabbing"}`}
                          style={{ height: top, background: live ? "transparent" : own?.foil ? own.cover : blend ?? suit.tint, ...(inbound.length || joining ? { clipPath: (() => { const n = level === "far" ? 19 : 12, x = W / 2; return `path(evenodd, "M0 0H${W}V${top}H0ZM${x - n} -1L${x - 2.5} ${n - 3.5}Q${x} ${n - 1} ${x + 2.5} ${n - 3.5}L${x + n} -1Z")`; })() } : {}) }}>
                          {own?.foil === "holo" && <LiveFinish id={own.id} seed={seedOf(m)} host=".tree-node" className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />}
                          {live ? (live.spec.face.icon === "plain" && <span className="absolute inset-0 flex items-center justify-center"><FinishIcon m={m} spec={live.spec} size={iconOnly ? 110 : top <= 60 ? 22 : level === "far" ? 56 : top > 100 ? 44 : 22} /></span>) : <MapArt m={m} tint={suit.tint} h={iconOnly ? 160 : top <= 60 ? 34 : level === "far" ? 104 : top > 100 ? 92 : 34} cover={suit.cover} onMedia={(a, el, e) => { if (e.shiftKey || picking || jiggle || dragged || justMoved.current) return; e.stopPropagation(); setViewing({ a, title: m.title, from: el.getBoundingClientRect(), open: true }); }} />}
                        </div>
                      </>
                    );
                  })()}
                  {level === "far" && zoom < 0.4 && unfinished(m) && (
                    // Too far out for its words: a card students can't see yet still says so, in its corner.
                    <span aria-label="Hidden until it's finished" className="pointer-events-none absolute z-20 flex items-center justify-center rounded-full bg-[#a0561f] font-bold text-white"
                      style={{ right: 8 / zoom, ...(iconOnly ? { bottom: 8 / zoom } : { top: 8 / zoom }), width: 16 / zoom, height: 16 / zoom, fontSize: 11 / zoom, boxShadow: `0 0 0 ${2 / zoom}px #fff` }}>!</span>
                  )}
                  <Head onPointerDown={(e: React.PointerEvent) => startMove(e, m.id)} onContextMenu={(e: React.MouseEvent) => { if (!readOnly) e.preventDefault(); }} className={`tree-head block w-full flex-none select-none overflow-hidden text-left [-webkit-touch-callout:none] ${readOnly ? "" : "cursor-grab active:cursor-grabbing"}`} style={{ height: iconOnly ? 0 : level === "far" ? (m.type === "group" ? FAR_H : Math.max(FAR_H, nd.h - artH(m, level))) : HEAD }} aria-label={`Edit ${m.title}`} title={readOnly ? undefined : "Click to edit · double-click the title to rename · drag to another lesson"}>
{level === "far" ? (
                      // Far out, words keep their size on screen (11px kind, 13px title) and the card keeps what fits: kind and
                      // title, then the kind alone, then (very far) nothing, the colour and picture saying it. Its back says
                      // all of it, on hover.
                      zoom >= 0.26 && (
                        <>
                          <span className="block truncate px-3 text-center font-semibold uppercase tracking-[0.05em]" style={{ fontSize: 11 / zoom, lineHeight: 1.2, paddingTop: (zoom >= 0.4 ? 5 : 10) / zoom, color: suit.tint }}>
                            {m.type === "group" ? "Bundle" : faceLabel(m)}
                          </span>
                          {zoom >= 0.4 && <span className="line-clamp-2 px-4 text-center font-semibold text-ink" style={{ fontSize: 13 / zoom, lineHeight: 1.15, paddingTop: 2 / zoom, overflowWrap: "anywhere" }}>{m.title || "Untitled card"}</span>}
                        </>
                      )
                    ) : (
                      <>
                        <span className={`flex items-center justify-center gap-1 pt-[10px] text-[10px] font-semibold uppercase tracking-[0.05em] px-4`} style={{ ...(liveOf(m) ? { ...kitType(liveOf(m)!.spec.face.kit, liveOf(m)!.spec.face.dark, liveOf(m)!.spec.tint, "kind", 13, liveOf(m)!.spec.face.type), fontSize: 10 } : { color: suit.tint }), ...(shrunk ? { fontSize: 11 / zoom, lineHeight: 1.1, paddingTop: 3 / zoom } : {}) }}>
                          <span className="flex-none whitespace-nowrap" style={m.look?.type?.kind ? typed({ fontSize: shrunk ? 11 / zoom : 10 }, { ...m.look.type.kind, align: undefined }) : undefined}>{m.type === "group" ? (() => { const gs = (nd.members ?? []).filter((c) => c.type === "group").length, n = leavesOf(m, lessonCards).length; const cards = `${n} card${n === 1 ? "" : "s"}`; return gs ? `${gs} group${gs === 1 ? "" : "s"} · ${cards}` : cards; })() : <FaceWords text={faceLabel(m)} t={m.look?.type?.kind} />}</span>
                          <span className="truncate font-medium normal-case tracking-normal text-ink-3">
                            · {unfinished(m) ? <span className="text-[#a0561f]">{blankContent(m) ? "hidden until it has something in it" : "hidden until it has a question"}</span> : fromElsewhere ? `dealt in ${fromLesson?.title}` : inbound.length ? (inbound.some((w) => w.q !== SCORE) ? "dealt by an answer" : "dealt by a score") : m.audience.kind === "student" ? someOf(m) : gateOf(nd.lessonId) ?? "everyone"}{m.optional ? " · optional" : ""}
                          </span>
                        </span>
                        {typing?.id === m.id && typing.field === "title"
                          ? <span className="block px-5 pt-0.5">{typeBox("h-7 text-center text-[14px] font-semibold")}</span>
                          : <span data-rename onDoubleClick={startTyping(m.id, "title", m.title)} className={`block px-7 pt-0.5 text-center text-[14px] font-semibold leading-snug text-ink ${liveOf(m) && !shrunk ? "line-clamp-2" : "truncate"}`} style={{ ...typed(liveOf(m) ? mapFinishTitle(kitType(liveOf(m)!.spec.face.kit, liveOf(m)!.spec.face.dark, liveOf(m)!.spec.tint, "title", 11, liveOf(m)!.spec.face.type), m.title) : { fontSize: 14 }, m.look?.type?.title), ...(shrunk ? { fontSize: 13 / zoom, lineHeight: 1.1, paddingTop: 1 / zoom, paddingLeft: 12, paddingRight: 12 } : {}) }}>{m.title ? <FaceWords text={m.title} t={m.look?.type?.title} /> : "Untitled card"}</span>}
                      </>
                    )}
                  </Head>
                  {level === "far" && nd.members && (
                    <div className="mx-8 border-t border-line pb-1.5 pt-1">
                      {nd.members.map((c) => <div key={c.id} className="truncate text-[17px] leading-[26px] text-ink-2">{c.title || "Untitled card"}</div>)}
                    </div>
                  )}
                  {level !== "far" && (hasBody(m) || nd.members) && (
                    <div className="flex-none pb-[28px]">
                      {nd.members && (
                      <div className="relative" style={nd.clip !== undefined ? { height: nd.clip, clipPath: "inset(0 -16px)" } : undefined}>
                      {nd.members.map((c) => c.type === "group" ? (
                        // A group inside this one: its name, its cards, and its own score.
                        <div key={c.id} className="bg-[#f6f6f9] shadow-[inset_3px_0_0_#c9cdee]">
                          <button onClick={() => onEdit(nd.lessonId, c.id)} className="flex w-full items-center gap-2 px-3.5 text-left hover:bg-lane" style={{ height: SEC }} title="Edit this bundle">
                            <span className="flex h-5 w-5 flex-none items-center justify-center rounded-md bg-[#eef0fb] text-[#4b56a8]"><Icon name="layers" size={11} /></span>
                            <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{c.title || "Bundle"}</span>
                            <span className="text-[10.5px] text-ink-3">{c.members?.length ?? 0} card{(c.members?.length ?? 0) === 1 ? "" : "s"}</span>
                          </button>
                          {(c.members ?? []).map((id) => lessonCards.find((x) => x.id === id)).filter((x): x is Module => !!x).map((ic) => memberRow(ic, nd.lessonId))}
                          {isQuiz(c, lessonCards) && scoreRows(c, scoreCount(c, lessonCards))}
                        </div>
                      ) : memberRow(c, nd.lessonId))}
                      {nd.clip !== undefined && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-white to-white/0" />}
                      </div>
                      )}
                      <div className="relative" style={!nd.members && nd.clip !== undefined ? { height: nd.clip, clipPath: `inset(0 -16px ${nd.trim ?? 0}px)` } : undefined}>
                      {qs.map((q) => (
                        <div key={q.id}>
                          {typing?.id === m.id && typing.field === `q:${q.id}`
                            ? <div className="flex items-center px-3" style={{ height: SEC }}>{typeBox("h-6 text-[11.5px]")}</div>
                            : <div data-rename onDoubleClick={startTyping(m.id, `q:${q.id}`, q.text)} className="truncate px-[18px] text-[11.5px] leading-[28px] text-ink-3" style={{ height: SEC }} title={readOnly ? undefined : "Double-click to edit"}><MathText text={q.text.trim() || ((m.questions?.length ?? 0) > 1 ? "Question" : "")} /></div>}
                          {shownOptions(q).map((oi) => {
                            const o = q.options[oi];
                            const to = targetsOf(q, oi).length > 0 || zoneOut(m.id, q.id, oi);
                            return (
                              <div key={oi} className="relative flex items-center gap-2 px-[18px]" style={{ height: ROW }}>
                                <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-md text-[10.5px] font-semibold transition-colors ${to ? "text-white" : isRight(q, oi) && !q.poll ? "bg-ok/15 text-ok" : "bg-lane text-ink-3"} ${q.kind === "multi" ? "!rounded-[4px]" : ""}`} style={to ? { background: pathColor(oi) } : undefined} title={isRight(q, oi) && !isVote(m, q) ? "A right answer" : undefined}>{letter(oi)}</span>
                                {typing?.id === m.id && typing.field === `o:${q.id}:${oi}`
                                  ? <span className="min-w-0 flex-1 pr-3">{typeBox("h-6 text-[12.5px]")}</span>
                                  : <span data-rename onDoubleClick={startTyping(m.id, `o:${q.id}:${oi}`, o)} className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2" title={readOnly ? undefined : "Double-click to edit"}>{o.trim() ? <MathText text={o.trim()} /> : `Option ${oi + 1}`}</span>}
                                {wentBadge(m.id, q.id, oi)}
                                <PortDot k={portK(zoom)} color={pathColor(oi)} wired={!!to} readOnly={readOnly} label={to ? `Answer ${letter(oi)} deals ${dealsSaid(targetsOf(q, oi))}. Add or change` : `Deal a card for answer ${letter(oi)}`} onPointerDown={(e) => startDrag(e, { from: m.id, q: q.id, option: oi })} />
                              </div>
                            );
                          })}
                        </div>
                      ))}
                      {otherQs(m).map((q) => (
                        <div key={q.id}>
                          <div className="truncate px-[18px] text-[11.5px] leading-[28px] text-ink-3" style={{ height: SEC }}><MathText text={q.text.trim() || ((m.questions?.length ?? 0) > 1 ? "Question" : "")} /></div>
                          {m.signup ? q.options.filter((o) => o.trim()).map((o, oi) => (
                            // A sign-up poll: each option is a group students join.
                            <div key={oi} className="flex items-center gap-2 px-[18px]" style={{ height: ROW }} title="A group students join by picking it">
                              <span className="flex h-5 w-5 flex-none items-center justify-center rounded-md bg-lane text-[10.5px] font-semibold text-ink-2">{letter(oi)}</span>
                              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2"><MathText text={o.trim()} /></span>
                              <Icon name="users" size={12} className="flex-none text-ink-3/70" />
                            </div>
                          )) : q.kind === "order" ? q.options.filter((o) => o.trim()).map((o, oi) => (
                            <div key={oi} className="flex items-center gap-2 px-[18px]" style={{ height: ROW }} title="The right order">
                              <span className="flex h-5 w-5 flex-none items-center justify-center rounded-md bg-ok/15 text-[10.5px] font-semibold text-ok">{oi + 1}</span>
                              <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2"><MathText text={o.trim()} /></span>
                              <Icon name="grip" size={12} className="flex-none text-ink-3/60" />
                            </div>
                          )) : (
                            <div className="flex items-center gap-2 px-[18px]" style={{ height: ROW }}>
                              <span className="flex h-5 min-w-0 flex-1 items-center rounded-md border border-dashed border-line-strong px-2 text-[12px] text-ink-2">
                                <span className="truncate">{q.accept?.filter((a) => a.trim()).length ? q.accept.filter((a) => a.trim()).join(" · ") : <span className="text-ink-3">{q.kind === "open" ? "Students write their answer" : "Students type an answer"}</span>}</span>
                              </span>
                              {!!q.accept?.some((a) => a.trim()) && <span className="flex-none text-[10.5px] text-ok">accepted</span>}
                            </div>
                          )}
                        </div>
                      ))}
                      {scoreHere(false)}
                      {!nd.members && nd.clip !== undefined && <span aria-hidden="true" style={{ bottom: nd.trim ?? 0 }} className="pointer-events-none absolute inset-x-0 h-5 bg-gradient-to-t from-white to-white/0" />}
                      </div>
                      {scoreHere(true)}
                      {wantsQuestion(m) && (
                        <div className="truncate px-[18px] text-[11.5px] leading-[34px] text-ink-3">
                          {readOnly ? "No question yet" : <button onClick={() => onEdit(nd.lessonId, m.id)} className="hover:text-ink">Add its question</button>}
                        </div>
                      )}
                    </div>
                  )}
                  {!nd.members && !fullArt(m) && <CardRest m={m} far={level === "far"} lines={hasBody(m) ? 8 : 4} />}
                  {dealsSome(m.id) && (() => {
                    // A paper tab at the top of the right edge, where the wires leave: fold the cards it deals away, or
                    // bring them back. White with an arrow: some are folded away; pale blue: they're showing.
                    const shut = folded.has(m.id);
                    const n = shut ? foldedUnder(m.id) : 0;
                    const say = shut ? `Show ${n} follow-up${n === 1 ? "" : "s"}` : "Hide follow-ups";
                    return (
                      <button onClick={(e) => { e.stopPropagation(); setTip(null); fold(m.id, !shut); }} onPointerDown={(e) => e.stopPropagation()}
                        aria-pressed={shut} aria-label={say} {...tipOn(say, "right")}
                        className={`paper-tab tab-r border-line ${shut ? "" : "is-open"}`} style={zoom < 1 ? tabR(zoom, level === "far" ? tabRoom(nd) : nd.h, gapRight(nd)).style : undefined}>
                        <Icon name="chevron" size={zoom < 1 ? tabR(zoom, level === "far" ? tabRoom(nd) : nd.h, gapRight(nd)).icon : level === "far" ? 16 : 11} className={shut ? "-rotate-90" : "rotate-90"} />
                      </button>
                    );
                  })()}
                  {nd.more && (() => {
                    // A paper tab in the middle of the bottom edge: show all the group's cards, or cut it back to a card's height.
                    const shut = nd.clip !== undefined;
                    const say = m.type === "group" ? (shut ? "Expand group" : "Collapse group") : shut ? "Show the whole card" : "Fold the card";
                    return (
                      <button onClick={(e) => { e.stopPropagation(); setTip(null); setOpened((o) => { const k = new Set(o); if (k.has(m.id)) k.delete(m.id); else k.add(m.id); return k; }); }}
                        onPointerDown={(e) => e.stopPropagation()} aria-expanded={!shut} aria-label={say} {...tipOn(say, "below")}
                        className={`paper-tab tab-b border-line ${shut ? "" : "is-open"}`} style={zoom < 1 ? tabB(zoom).style : undefined}>
                        <Icon name="chevron" size={zoom < 1 ? tabB(zoom).icon : 11} className={shut ? "" : "rotate-180"} />
                      </button>
                    );
                  })()}
                </div>
              );
            })}

            {box && (
              <div className="pointer-events-none absolute z-30 rounded-lg border-2 border-dashed border-[#4b56a8] bg-[#4b56a8]/[0.06]"
                style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />
            )}
            {gather && nodes.get(gather) && (() => {
              // The frame round the card being grouped, and the empty place beside it for the next card.
              const g = nodes.get(gather)!, p0 = at(gather), lift = g.m.type === "group" && level !== "far" ? FAN : 0;
              const p = { x: p0.x, y: p0.y - lift }, h = Math.max(g.h + lift, CARD_H);
              const over = !!moving?.join;
              const bad = over && moving ? whyNoJoin(moving.id) : null;
              return (
                <>
                  <div aria-hidden="true" className={`gather-frame pointer-events-none absolute rounded-[30px] border-2 border-dashed transition-colors duration-200 ${bad ? "border-bad/50 bg-bad/[0.04]" : over ? "border-[#4b56a8] bg-[#4b56a8]/[0.08]" : "border-[#4b56a8]/45 bg-[#4b56a8]/[0.035]"}`}
                    style={{ left: p.x - 18, top: p.y - 18, width: 2 * W + HGAP + 36, height: h + 36 }} />
                  <div className={`gather-slot pointer-events-none absolute z-10 flex flex-col items-center justify-center gap-2 rounded-[18px] border-2 border-dashed transition-[transform,background-color,border-color] duration-200 ${bad ? "border-bad/40 bg-white/70 text-bad" : over ? "scale-[1.03] border-[#4b56a8] bg-white text-[#4b56a8]" : "border-[#4b56a8]/35 bg-white/60 text-[#4b56a8]/70"}`}
                    style={{ left: p.x + W + HGAP, top: p.y, width: W, height: CARD_H }}>
                    <span className="grid h-16 w-16 place-items-center rounded-full bg-[#4b56a8]/[0.08] text-[40px] font-light leading-none">+</span>
                    <span className="px-6 text-center text-[12px]">{bad || (over ? "Let go to add it" : "Drag a card here")}</span>
                  </div>
                </>
              );
            })()}
            {/* A held card is half see-through, with a Hold label (which isn't; Undealt for one back from the trash). One students have, with changes not updated
                yet, is solid: it's in their hands. */}
            {held && [...nodes.values()].map((nd) => {
              const ids = [nd.m.id, ...(nd.members ?? []).map((c) => c.id)].filter((x) => held.has(x));
              const ret = tagsGoing[nd.m.id]?.hold;
              if (((!ids.length || ids.every((x) => undecided?.has(x))) && !ret) || moving?.id === nd.m.id || pulling(nd.m.id)) return null;
              const p = at(nd.m.id), hold = ids[0] === nd.m.id ? !held.get(nd.m.id) : false;
              // Its size steps up as the map zooms out, band by band (the same bands as the cards' words), so it never
              // reads smaller than about 11px: sized for the bottom of its band.
              // Very far out (just icons), it keeps one small size on screen and sits in the middle of the card's top edge.
              const tiny = zoom < 0.26;
              const low = zoom >= 1 ? 0 : zoom >= 0.8 ? 0.8 : zoom >= 0.55 ? 0.55 : zoom >= 0.4 ? 0.4 : 0.26;
              const f = tiny ? 10.5 / zoom : low ? 11 / low : 11.5, u = f / 11.5;
              // (Hidden while its card shows its back, which has its own tag: the face is set frame by frame, below.)
              // While the cards wiggle (a long press), its tags move up to the middle of the card's top edge, clear of the
              // buttons at its corners: Hold, and its Copy tag after it, centred together.
              const word = ret ? longer(ret.from, ret.to) : hold ? (undealt?.has(nd.m.id) ? "Undealt" : "Hold") : "Edited";
              const mid = jiggle && !tiny ? tagRow(word, (freshCopy(nd.m) || !!tagsGoing[nd.m.id]?.copy) && !pulling(nd.m.id), u) : null;
              // (Going, it's the same element, so it's never taken away mid-way: it only loses its smoke-on-removal mark.)
              return (
                <span key={`hold-${nd.m.id}`} data-hold={nd.m.id} data-smoke-tag={ret ? undefined : ""} data-smoke-of={nd.m.id} data-retiring={ret ? ret.to : undefined}
                  className={`${ret ? "tag-retire" : `tag-bubble ${hold ? "bg-[#a0561f] text-white" : "border border-[#a0561f] bg-white text-[#8a4818]"}`} pointer-events-none absolute z-20 rounded-full font-semibold ${ret ? "" : "shadow-[0_2px_6px_rgba(20,20,18,0.2)]"}`} style={{ ["--ring" as string]: "#a0561f", left: tiny ? p.x + W / 2 : mid ? p.x + W / 2 - mid.all / 2 : p.x - 8 * u, top: p.y - 10 * u, translate: tiny ? "-50% 0" : undefined, transition: TAG_SLIDE, fontSize: f, lineHeight: `${20 * u}px`, padding: `0 ${10 * u}px` }}>{ret ? <RetireFaces from={ret.from} to={ret.to} kind="hold" /> : word}</span>
              );
            })}
            {/* A copy not changed since it was made (lib/copymark.ts): the green Copy tag, as in The Zone, right after its Hold
                tag (any change to it and it goes up in smoke). */}
            {[...nodes.values()].map((nd) => {
              const ret = tagsGoing[nd.m.id]?.copy;
              if ((!freshCopy(nd.m) && !ret) || moving?.id === nd.m.id || pulling(nd.m.id)) return null;
              const p = at(nd.m.id);
              const tiny = zoom < 0.26;
              const low = zoom >= 1 ? 0 : zoom >= 0.8 ? 0.8 : zoom >= 0.55 ? 0.55 : zoom >= 0.4 ? 0.4 : 0.26;
              const f = tiny ? 10.5 / zoom : low ? 11 / low : 11.5, u = f / 11.5;
              // (After the Hold tag, when it has one: its width from its word.)
              const ids = held ? [nd.m.id, ...(nd.members ?? []).map((c) => c.id)].filter((x) => held.has(x)) : [];
              // (A Hold tag going still takes its room, as its longer word, until it's gone.)
              const holdRet = tagsGoing[nd.m.id]?.hold;
              const hasHold = (!!held && ids.length > 0 && !ids.every((x) => undecided?.has(x))) || !!holdRet;
              const word = holdRet ? longer(holdRet.from, holdRet.to) : !hasHold ? "" : ids[0] === nd.m.id && !held!.get(nd.m.id) ? (undealt?.has(nd.m.id) ? "Undealt" : "Hold") : "Edited";
              const after = hasHold ? tagW(word, u) + 4 * u : 0;
              // (While the cards wiggle: centred on the top edge, with its Hold tag: see the Hold tag.)
              const mid = jiggle && !tiny ? (hasHold ? tagRow(word, true, u) : { all: tagW("Copy", u) }) : null;
              return (
                <span key={`copy-${nd.m.id}`} data-map-copy={nd.m.id} data-smoke-tag={ret ? undefined : ""} data-smoke-of={nd.m.id} data-retiring={ret ? ret.to : undefined}
                  className={`${ret ? "tag-retire" : "tag-bubble bg-[#2f7b56] text-white shadow-[0_2px_6px_rgba(20,20,18,0.2)]"} pointer-events-none absolute z-20 rounded-full font-semibold`}
                  // (Its place after the Hold tag is a margin, eased: when the Hold tag goes (dealt), it slides into its place.)
                  style={{ left: tiny ? p.x + W / 2 : mid ? p.x + W / 2 - mid.all / 2 : p.x - 8 * u, marginLeft: tiny ? (hasHold ? after / 2 : 0) : after, top: p.y - 10 * u, translate: tiny ? (hasHold ? "0 0" : "-50% 0") : undefined, transition: `${TAG_SLIDE}, margin-left 320ms cubic-bezier(0.22, 1, 0.36, 1) 80ms`, ["--i" as string]: hasHold ? 3 : 0, ["--ring" as string]: "#2f7b56", fontSize: f, lineHeight: `${20 * u}px`, padding: `0 ${10 * u}px` }}>{ret ? <RetireFaces from={ret.from} to={ret.to} kind="copy" /> : "Copy"}</span>
              );
            })}
            {flying.map((f) => (
              <div key={f.key} aria-hidden="true" className="tree-fly pointer-events-none absolute z-30 overflow-hidden rounded-[18px] border border-[#4b56a8]/50 bg-white shadow-[0_24px_50px_-18px_rgba(20,20,18,0.55)]"
                style={{ left: f.from.x - W / 2, top: f.from.y - 20, width: W, "--fx": `${f.to.x - f.from.x + W / 2}px`, "--fy": `${f.to.y - f.from.y + 20}px` } as React.CSSProperties}>
                <span className="absolute inset-y-0 left-3.5 flex h-[38px] items-center" style={{ color: suitOfCard(f.m).tint }}><CardIcon m={f.m} size={15} /></span>
                <span className="block truncate py-[9px] pl-9 pr-3.5 text-[14px] font-semibold text-ink">{f.m.title || "Untitled card"}</span>
              </div>
            ))}
            {moving && (() => {
              const m = all.find((x) => x.m.id === moving.id)?.m;
              if (!m) return null;
              const bad = moving.to && moving.to !== lessonWith(moving.id)?.id ? whyNot(moving.id, moving.to) : null;
              // Over a sleeve: the card shows in that group's fan instead, so here only a word on what letting go does.
              if (moving.into) {
                const why = whyInto(moving.id, moving.into);
                const g = all.find((x) => x.m.id === moving.into)?.m;
                return (
                  <div className={`pointer-events-none absolute z-30 max-w-[260px] rounded-full border bg-white px-3 py-1 text-[11.5px] shadow-[0_12px_30px_-14px_rgba(20,20,18,0.5)] ${why ? "border-bad/40 text-bad" : "border-[#4b56a8]/40 text-[#4b56a8]"}`} style={{ left: moving.x + 14, top: moving.y + 16 }}>
                    {why ?? `Let go to add it to ${g?.title || "the bundle"}`}
                  </div>
                );
              }
              // Dragged from its back: the ghost is the back, as big as it was turned over.
              if (flipHeld.current === moving.id && zoom < FLIP_Z) {
                const k = Math.max(1.3, 130 / (W * zoom)), gs = (px: number) => px / zoom, lessonId = lessonWith(moving.id)?.id ?? "";
                const note = moving.join ? (whyNoJoin(moving.id) ? "Can’t go in this bundle" : "Add to the bundle") : moving.onto ? "Make a group" : moving.trash ? "Drop to delete" : moving.to && moving.to !== lessonId ? (bad ? "Can’t go here" : `Move to ${lessons.find((l) => l.id === moving.to)?.title}`) : null;
                const bad2 = !!moving.trash || (!!moving.join && !!whyNoJoin(moving.id)) || (!!bad && !!moving.to && moving.to !== lessonId);
                return (
                  <DragGhost x={moving.x - (W * k) / 2} y={moving.y - gs(16)} width={W * k} onTilt={(t) => { ghostTilt.current = t; }}>
                    <div className="flex flex-col" style={{ height: CARD_H * k, borderTop: `${gs(6)}px solid ${suitOfCard(m).tint}`, padding: `${gs(9)}px ${gs(11)}px ${gs(10)}px` }}>
                      {backOf(m, lessonId, gs)}
                    </div>
                    {note && <span className={`block border-t border-line ${bad2 ? "text-bad" : "text-[#4b56a8]"}`} style={{ fontSize: gs(11.5), padding: `${gs(6)}px ${gs(11)}px` }}>{note}</span>}
                  </DragGhost>
                );
              }
              // The card itself, at the map's size, held where it was grabbed (as a copy is from the holding area); what
              // letting go would do, in a tag by the pointer.
              const what = moving.join ? (whyNoJoin(moving.id) ? "Can’t go in this bundle" : "Add to the bundle") : moving.onto ? "Make a group" : moving.trash ? "Drop to delete" : moving.to && moving.to !== lessonWith(moving.id)?.id ? (bad ? "Can’t go here" : `Move to ${lessons.find((l) => l.id === moving.to)?.title}`) : null;
              const sad = !!moving.trash || (!!moving.join && !!whyNoJoin(moving.id)) || (!!bad && !!moving.to && moving.to !== lessonWith(moving.id)?.id);
              const g = grabOff.current;
              return (
                <>
                  <DragGhost bare x={moving.x - g.x} y={moving.y - g.y} width={W} origin={`${g.x}px ${g.y}px`} onTilt={(t) => { ghostTilt.current = t; }}>
                    {/* A bundle comes whole: its cards fanned out of the top of its sleeve, as on the map. */}
                    <div className="relative" style={{ width: W, height: CARD_H }}>
                      {m.type === "group" && <Fan members={nodes.get(m.id)?.members ?? []} x={0} y={0} open={false} faded={false} />}
                      <div className="relative" style={{ width: W, height: CARD_H }}>{trayFace(m)}</div>
                      {/* Its tags go with it, on it as on the map: Hold (or Undealt, Edited), then Copy. */}
                      {(() => {
                        const ids = held ? [m.id, ...(nodes.get(m.id)?.members ?? []).map((c) => c.id)].filter((x) => held.has(x)) : [];
                        const word = !held || !ids.length || ids.every((x) => undecided?.has(x)) ? "" : ids[0] === m.id && !held.get(m.id) ? (undealt?.has(m.id) ? "Undealt" : "Hold") : "Edited";
                        const copy = freshCopy(m);
                        if (!word && !copy) return null;
                        const low = zoom >= 1 ? 0 : zoom >= 0.8 ? 0.8 : zoom >= 0.55 ? 0.55 : zoom >= 0.4 ? 0.4 : 0.26;
                        const f = low ? 11 / low : 11.5, u = f / 11.5;
                        const tag = "absolute z-20 rounded-full font-semibold shadow-[0_2px_6px_rgba(20,20,18,0.2)]";
                        const at = { top: -10 * u, fontSize: f, lineHeight: `${20 * u}px`, padding: `0 ${10 * u}px` };
                        return <>
                          {word && <span data-ghost-tag="hold" className={`${tag} ${word === "Edited" ? "border border-[#a0561f] bg-white text-[#8a4818]" : "bg-[#a0561f] text-white"}`} style={{ ...at, left: -8 * u }}>{word}</span>}
                          {copy && <span data-ghost-tag="copy" className={`${tag} bg-[#2f7b56] text-white`} style={{ ...at, left: -8 * u + (word ? tagW(word, u) + 4 * u : 0) }}>Copy</span>}
                        </>;
                      })()}
                    </div>
                  </DragGhost>
                  {what && (
                    <div className={`pointer-events-none absolute z-30 whitespace-nowrap rounded-full border bg-white font-medium shadow-[0_12px_30px_-14px_rgba(20,20,18,0.5)] ${sad ? "border-bad/40 text-bad" : "border-[#4b56a8]/40 text-[#4b56a8]"}`}
                      style={{ left: moving.x + 16 / zoom, top: moving.y + 18 / zoom, fontSize: 12 / zoom, padding: `${3 / zoom}px ${11 / zoom}px` }}>{what}</div>
                  )}
                </>
              );
            })()}
            <MapPop id={menu ? ("add" in menu ? `add-${menu.add}` : "into" in menu ? `into-${menu.into}` : `port-${menu.port.from}-${menu.port.q}-${menu.port.option}`) : null} anchor={menuAnchor} lift={menu && "port" in menu ? 24 : 0} over={!!menu && "add" in menu && !lessons.find((l) => l.id === menu.add)?.modules.length} tuck={!!menu && "add" in menu} onClose={() => setMenu(null)}
              className={menu ? ("add" in menu ? "w-[364px]" : "into" in menu || menu.port.q === DONE ? "w-[280px]" : "w-[348px]") : ""}>
            {menu && "add" in menu && (
              <div className="p-4">
                {/* (Who gets it is up to its Access, later: no line here saying so.) */}
                <div className="px-1 pb-4 text-[16px] font-semibold text-ink">Add a card</div>
                {kindPicker((t) => addCard(menu.add, t), (sc) => addCard(menu.add, "content", sc))}
              </div>
            )}
            {menu && "into" in menu && units.get(menu.into) && (
              <div className="p-2">
                <div className="px-2 pb-1 pt-0.5 text-[13px] font-medium text-ink">What opens {units.get(menu.into)!.title}</div>
                {into(menu.into).map((w) => (
                  <div key={`${w.from}-${w.q}-${w.option}`} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12.5px]">
                    <span className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: colorOf(w) }} />
                    <span className="min-w-0 flex-1 truncate">{whyOf(w)}{w.q === DONE ? "" : <span className="text-ink-3"> · {nameOf(w.from)}</span>}</span>
                    <button onClick={() => { setMenu(null); void cut(w); }} title="Delete this line" aria-label={`Delete the line from “${whyOf(w)}”`} className="press flex h-6 w-6 flex-none items-center justify-center rounded-md text-ink-3 hover:bg-lane hover:text-bad"><Icon name="trash" size={12} /></button>
                  </div>
                ))}
              </div>
            )}
            {menu && "port" in menu && menu.port.q === DONE && units.get(menu.port.from) && (() => {
              const u = units.get(menu.port.from)!, on = (u.next ?? []).map((id) => units.get(id)).filter((x): x is Unit => !!x);
              const rest = unitsFor(menu.port).filter((x) => !on.includes(x)), icon = u.kind === "week" ? "calendar" : "layers";
              return (
                <div className="p-2">
                  <div className="px-2 pb-0.5 pt-0.5 text-[13px] font-medium text-ink">After {u.title}</div>
                  <div className="px-2 pb-1.5 text-[11.5px] text-ink-3">Opens once a student has done every required card they have in it.</div>
                  {on.map((x) => (
                    <div key={x.id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12.5px]">
                      <Icon name={icon} size={12} className="flex-none text-[#59616f]" /><span className="min-w-0 flex-1 truncate">{x.title}</span>
                      <button onClick={() => { setMenu(null); void cut({ from: u.id, q: DONE, option: 0, to: x.id }); }} title={`Disconnect: everyone gets this ${u.kind}, unless something else opens it`} aria-label={`Disconnect “${x.title}”`} className="press flex h-6 w-6 flex-none items-center justify-center rounded-md text-ink-3 hover:bg-lane hover:text-bad"><Icon name="x" size={12} /></button>
                    </div>
                  ))}
                  <button onClick={() => void newUnit(menu.port, u.kind)} className="press mx-1 my-1 flex h-8 w-[calc(100%-8px)] items-center justify-center gap-1.5 rounded-lg border border-line bg-white text-[12.5px] text-ink-2 hover:border-line-strong hover:text-ink"><Icon name={icon} size={12} /> New {u.kind}</button>
                  <div className="max-h-60 overflow-auto">
                    {rest.map((x) => (
                      <button key={x.id} onClick={() => { void link(u.id, x.id); setMenu(null); }} className="press flex w-full items-center gap-2 truncate rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-lane"><Icon name={icon} size={12} className="flex-none text-ink-3" /><span className="truncate">{x.title}</span></button>
                    ))}
                  </div>
                </div>
              );
            })()}
            {menu && "port" in menu && menu.port.q !== DONE && (() => {
              const src = all.find((x) => x.m.id === menu.port.from)?.m;
              const isScore = menu.port.q === SCORE;
              const band = isScore && src ? bandsOf(src)[menu.port.option] : undefined;
              const q = !isScore ? src?.questions?.find((x) => x.id === menu.port.q) : undefined;
              const dealt = isScore ? (band?.next ? [band.next] : []) : q ? targetsOf(q, menu.port.option) : [];
              const others = targetsFor(menu.port).filter((x) => !dealt.includes(x.m.id));
              const fromLi = lessonIndex(lessonWith(menu.port.from).id);
              const later = lessons.slice(fromLi, fromLi + 4);
              const groups = lessons.map((l) => ({ l, cards: others.filter((x) => x.lessonId === l.id) })).filter((g) => g.cards.length);
              const into = menuLesson ?? lessons[fromLi].id;
              return (
                <div className="p-2">
                  <div className="px-2 pb-1.5 pt-0.5 text-[12px] font-medium text-ink">
                    {isScore ? `Score ${band ? bandLabel(band) : ""}` : `Answer ${letter(menu.port.option)}${q?.options[menu.port.option]?.trim() ? ` · “${plainMath(q.options[menu.port.option].trim())}”` : ""}`}
                  </div>
                  {menu.mode === "port" && dealt.length > 0 && (
                    <>
                      <div className="px-2 pb-1 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">{isScore ? "Deals" : dealt.length > 1 ? `Deals ${dealt.length}` : "Deals"}</div>
                      {dealt.map((id) => {
                        const c = all.find((x) => x.m.id === id)?.m, u = units.get(id);
                        return (
                          <div key={id} className="flex items-center gap-2 rounded-lg px-2 py-1 text-[12.5px]">
                            {u ? <Icon name={u.kind === "week" ? "calendar" : "layers"} size={12} className="flex-none text-[#4b56a8]" /> : <span className="h-3 w-2 flex-none rounded-[3px]" style={{ background: c ? suitOfCard(c).tint : INK }} />}
                            <span className="min-w-0 flex-1 truncate">{nameOf(id)}</span>
                            <button onClick={() => { const w = { ...menu.port, to: id } as Wire; if (dealt.length === 1) setMenu(null); void cut(w); }} title={u ? `Disconnect: everyone gets this ${u.kind}, unless another answer deals it` : "Disconnect: students who pick this no longer get it"} aria-label={`Disconnect “${nameOf(id)}”`}
                              className="press flex h-6 w-6 flex-none items-center justify-center rounded-md text-ink-3 hover:bg-lane hover:text-bad"><Icon name="x" size={12} /></button>
                          </div>
                        );
                      })}
                    </>
                  )}
                  <PortPicker key={`${menu.port.from}-${menu.port.q}-${menu.port.option}`}
                    into={into} intos={later.map((l, k) => ({ id: l.id, label: k === 0 ? "This lesson" : `${weekOf[l.id] ? `${weekOf[l.id]}: ` : ""}${l.title}` }))} onInto={setMenuLesson}
                    onKind={(t) => newCard(menu.port, t, into)}
                    saved={(onClose) => kindPicker((t) => { onClose(); void newCard(menu.port, t, into); }, (sc) => newCard(menu.port, "content", into, sc), true)}
                    existing={menu.mode === "port" ? others.map((x) => ({ m: x.m, lessonId: x.lessonId })) : []}
                    lessons={groups.map((g) => ({ id: g.l.id, label: `${weekOf[g.l.id] ? `${weekOf[g.l.id]} · ` : ""}${g.l.title}` }))}
                    wholes={menu.mode === "port" ? unitsFor(menu.port).filter((u) => !dealt.includes(u.id)).map((u) => ({ id: u.id, title: u.title, kind: u.kind })) : []}
                    also={dealt.length > 0}
                    onPick={(id) => { void wire(menu.port, id); setMenu(null); }} />
                  {menu.mode === "port" && dealt.length > 1 && (
                    <button onClick={() => { unwire(menu.port, null); setMenu(null); }} className="press mt-1 block w-full rounded-lg border-t border-line px-2 py-1.5 text-left text-[12.5px] text-bad hover:bg-lane">
                      Disconnect all (they go to everyone)
                    </button>
                  )}
                </div>
              );
            })()}
            </MapPop>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}

/** A path through these points at right angles, each corner rounded. */
/** A card's media on the map: its picture, video, recording or file (a video opens big), or its drawing. */
function MapArt({ m, tint, h, cover, onMedia }: { m: Module; tint: string; h: number; cover: string; onMedia?: (a: Attachment, el: HTMLElement, e: React.MouseEvent) => void }) {
  const first = heroOf(m);
  const yt = first?.kind === "link" ? videoEmbed(first.url)?.src.match(/youtube[^/]*\/embed\/([\w-]+)/)?.[1] : undefined;
  const open = (e: React.MouseEvent<HTMLElement>) => first && onMedia?.(first, e.currentTarget, e);
  // A picture is the card's cover: pressing it opens the card, like pressing anywhere else on it.
  // eslint-disable-next-line @next/next/no-img-element
  if (first?.kind === "image") return <img src={first.url} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: artPosition(m) }} />;
  if (first?.kind === "video" || yt) return (
    <button type="button" data-art onClick={open} aria-label={`Play the video on “${m.title}”`} className="group absolute inset-0 bg-[#dfe6ec]">
      {first?.kind === "video"
        ? <video src={`${first.url}#t=1.5`} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={`https://i.ytimg.com/vi/${yt}/hqdefault.jpg`} alt="" draggable={false} className="h-full w-full object-cover" />}
      <span className="absolute inset-0 flex items-center justify-center"><PlayDot /></span>
    </button>
  );
  if (first?.kind === "audio") return <div className="absolute inset-0"><Recording a={first} cover={cover} /></div>;
  if (first?.kind === "file") return (
    <a href={first.url} target="_blank" rel="noreferrer" data-art onClick={(e) => e.stopPropagation()} aria-label={`Open ${first.name || "the file"} on “${m.title}”`} className="absolute inset-0">
      <span className="flex h-full w-full items-center justify-center"><IconSheet m={m} tint={tint} h={h} /></span>
    </a>
  );
  return <span className="flex h-full w-full items-center justify-center"><IconSheet m={m} tint={tint} h={h} /></span>;
}

/** The rest of a card below its head and answers: the start of what to do. */
function CardRest({ m, far, lines }: { m: Module; far: boolean; lines: 4 | 8 }) {
  // A table reads as noise in a few lines of preview: it's left out.
  const body = plainText(m.body, { tables: false }).trim();
  if (far || !body) return <div className="min-h-0 flex-1" />;
  return (
    // The padding sits inside the clipped box, so a card whose answers fill it hides the preview instead of spilling.
    <div className="min-h-0 flex-1 overflow-hidden">
      <div className={`px-[18px] ${lines === 4 ? "text-center" : "text-left"}`}>
        {/* Line breaks kept (a heading, then its text), with blank lines between blocks closed up. */}
        <p className={`whitespace-pre-line text-[12px] leading-[1.45] text-ink-2 ${lines === 4 ? "line-clamp-4" : "line-clamp-[8]"}`}><MathText text={body.replace(/\n{2,}/g, "\n")} /></p>
      </div>
    </div>
  );
}

/** How wide a name is drawn (the map places things from numbers, so a signpost has to know). */
let pen: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();
function textW(t: string, size: number) {
  if (typeof document === "undefined") return t.length * size * 0.56;
  const key = `${size}|${t}`;
  let w = widths.get(key);
  if (w === undefined) {
    pen ??= document.createElement("canvas").getContext("2d");
    if (pen) pen.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
    w = pen?.measureText(t).width ?? t.length * size * 0.56;
    widths.set(key, w);
  }
  return w;
}

/**
 * A diamond to pull a line from. `k`: how much bigger it's drawn (zoomed out it grows); `box`: the most its button may
 * take, so it never reaches over the next answer's diamond (the answers' rows are 30 apart).
 */
function PortDot({ wired, readOnly, label, color = "#4b56a8", k = 1, box = 28, onPointerDown }: { wired: boolean; readOnly?: boolean; label: string; color?: string; k?: number; box?: number; onPointerDown: (e: React.PointerEvent) => void }) {
  const size = Math.min(20 * k, Math.max(20, box));
  return (
    <button
      onPointerDown={onPointerDown}
      disabled={readOnly}
      aria-label={label}
      className={`tree-port absolute top-1/2 z-10 flex -translate-y-1/2 touch-none items-center justify-center ${wired ? "" : "is-free"} ${readOnly ? "cursor-default" : "cursor-crosshair"}`}
      style={{ ["--port" as string]: color, width: size, height: size, right: -size / 2 - 1 }}
    >
      {/* (Drawn as big as fits in its button: turned, a diamond 12 across takes 17.) */}
      <Diamond size={12} fill={wired ? color : "#fff"} edge={wired ? color : "#b9bbc6"} className="transition-colors" style={{ scale: Math.min(k, size / 17) }} />
    </button>
  );
}

/** A lesson's name on the map: click it to rename, Enter or click away to keep, Esc to undo. */
function LessonName({ title, edit = title, label = "Lesson name", onRename }: { title: string; edit?: string; label?: string; onRename: (t: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = (keep: boolean) => {
    const t = draft?.trim();
    if (keep && t && t !== edit) onRename(t);
    setDraft(null);
  };
  if (draft === null) {
    return (
      <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setDraft(edit); }} title={`${title} (click to rename${label === "Lesson name" ? ", hold to move" : ""})`}
        className="-mx-1 min-w-0 truncate rounded-md px-1 font-semibold text-ink hover:bg-white/80">{title}</button>
    );
  }
  return (
    <input autoFocus value={draft} aria-label={label} maxLength={80}
      onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)} onBlur={() => done(true)}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); }}
      className="-mx-1 min-w-0 flex-1 rounded-md border border-line-strong bg-white px-1 font-semibold text-ink outline-none" />
  );
}

/**
 * The trash bin at the end of the map's toolbar: drag a card onto it to delete it (with its follow-ups); click it to see
 * what was deleted and put cards back.
 */
function TrashBin({ entries, hot, dragging, onRestore, onForget }: { entries: TrashEntry[]; hot: boolean; dragging: boolean; onRestore?: (e: TrashEntry) => void; onForget?: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  // "5 min ago" counts from when the list was opened, not from each render.
  const [now, setNow] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as globalThis.Node)) setOpen(false); };
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);
  const list = [...entries].reverse();
  const ago = (t: number) => { const m = Math.round((now - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  return (
    <div ref={box} className="pointer-events-auto relative">
      <button data-trash="1" data-olive="Trash: cards, lessons and weeks deleted from this course, kept 30 days, to bring back" onClick={() => { setNow(Date.now()); setOpen((v) => !v); }} aria-expanded={open} aria-label={`Trash${entries.length ? `, ${entries.length} deleted` : ""}`}
        data-tip={dragging ? "Drop here to delete" : "Trash"}
        className={`press relative grid h-7 w-7 place-items-center rounded-lg transition-[transform,background-color,color] duration-200 ${hot ? "scale-125 bg-bad text-white" : dragging ? "bg-bad/10 text-bad" : open ? "bg-lane text-ink" : "text-ink-2 hover:bg-lane hover:text-ink"}`}>
        <Icon name="trash" size={14} />
      </button>
      {open && (
        <div className="pop absolute bottom-10 right-0 z-30 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-line bg-white p-2 shadow-[0_24px_60px_-20px_rgba(20,20,18,0.45)]">
          <div className="px-2 pb-1.5 pt-0.5 text-[12px] font-medium text-ink">Deleted <span className="font-normal text-ink-3">· kept 30 days</span></div>
          {!list.length && <div className="px-2 pb-2 text-[12px] text-ink-3">Nothing here. Drag a card onto the trash to delete it; it waits here for 30 days in case you want it back.</div>}
          <div className="max-h-72 overflow-auto">
            {list.map((e) => {
              const n = e.lessons.reduce((k, l) => k + l.cards.filter((c) => c.m.type !== "group").length, 0);
              return (
                <div key={e.id} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-lane">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium text-ink">{e.title}</span>
                    <span className="block text-[11px] leading-snug text-ink-3">{e.unit ? `${e.unit.kind === "week" ? `Week, ${e.lessons.length} lesson${e.lessons.length === 1 ? "" : "s"}` : "Lesson"}${n ? `, ${n} card${n === 1 ? "" : "s"}` : ""}` : `${n > 1 ? `${n} cards · ` : ""}${e.lessons.map((l) => l.lessonTitle).join(", ")}`} · {ago(e.at)}{e.by ? ` by ${e.by}` : ""} · {daysLeft(e.at, now)}</span>
                  </span>
                  {onRestore && <button onClick={() => { onRestore(e); setOpen(false); }} className="press h-7 flex-none rounded-lg bg-[#eef0fb] px-2 text-[12px] font-medium text-[#4b56a8] hover:bg-[#e3e6f8]">Restore</button>}
                  {onForget && <button onClick={() => onForget(e.id)} aria-label={`Delete “${e.title}” for good`} title="Delete for good" className="press flex h-7 w-7 flex-none items-center justify-center rounded-lg text-ink-3 hover:bg-white hover:text-bad"><Icon name="x" size={12} /></button>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/** All the words on a card, for search: its title, text, questions, choices and explanations. */
function cardWords(m: Module): string {
  const qs = (m.questions ?? []).flatMap((q) => [q.text, ...(q.options ?? []), q.explain ?? "", ...(q.accept ?? [])]);
  return [m.title, plainText(m.body ?? ""), ...qs].join(" \n ");
}

/**
 * Find a card by any of its words. A box over the map's toolbar: type, then pick a result (or press Enter for the
 * first) to bring that card into view and open it. "/" opens it.
 */
function MapSearch({ cards, lessons, open, onOpen, onPick }: {
  cards: { m: Module; lessonId: string }[];
  lessons: Lesson[];
  open: boolean;
  onOpen: (v: boolean) => void;
  onPick: (lessonId: string, id: string) => void;
}) {
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length ? cards.map((c) => {
    const text = cardWords(c.m);
    const low = text.toLowerCase();
    if (!words.every((w) => low.includes(w))) return null;
    // A little of the text around the first word found, unless it's in the title.
    const inTitle = words.every((w) => c.m.title.toLowerCase().includes(w));
    const at = low.indexOf(words[0]);
    const snip = inTitle ? "" : `${at > 30 ? "…" : ""}${plainMath(text.slice(Math.max(0, at - 30), at + 60).replace(/\s+/g, " "))}…`;
    return { ...c, snip, score: inTitle ? 0 : 1 };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => a.score - b.score).slice(0, 8) : [];
  const lessonTitle = (id: string) => lessons.find((l) => l.id === id)?.title ?? "";
  if (!open) return (
    <button onClick={() => onOpen(true)} data-tip="Search  /" aria-label="Search cards"
      className="press grid h-7 w-7 place-items-center rounded-lg text-ink-2 hover:bg-lane hover:text-ink">
      <Icon name="search" size={14} />
    </button>
  );
  return (
    <div data-mist className="pointer-events-auto relative">
      <div className="flex h-7 w-56 items-center gap-1.5 rounded-lg bg-lane px-2">
        <Icon name="search" size={13} className="text-ink-3" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a card…" aria-label="Find a card"
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setQ(""); onOpen(false); } if (e.key === "Enter" && hits[0]) { onPick(hits[0].lessonId, hits[0].m.id); setQ(""); } }}
          onBlur={() => setTimeout(() => { if (!q) onOpen(false); }, 150)}
          className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none" />
        <button onClick={() => { setQ(""); onOpen(false); }} aria-label="Close search" className="text-ink-3 hover:text-ink"><Icon name="x" size={11} /></button>
      </div>
      {words.length > 0 && (
        <div data-mist className="pop absolute bottom-10 right-0 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-line bg-white p-1.5 shadow-[0_24px_60px_-20px_rgba(20,20,18,0.45)]">
          {hits.length ? hits.map((h) => (
            <button key={h.m.id} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(h.lessonId, h.m.id); setQ(""); }}
              className="press flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-lane">
              <span className="mt-1 h-3 w-2 flex-none rounded-[3px]" style={{ background: suitOfCard(h.m).tint }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium">{h.m.title || "Untitled card"}</span>
                <span className="block truncate text-[11.5px] text-ink-3">{lessonTitle(h.lessonId)}{h.snip ? ` · ${h.snip}` : ""}</span>
              </span>
            </button>
          )) : <p className="px-2 py-1.5 text-[12.5px] text-ink-3">No card has “{q.trim()}”.</p>}
        </div>
      )}
    </div>
  );
}

/** Who a some-students card goes to, in a few words: "2 groups and 1 student". */
function someOf(m: Module) {
  const g = groupsOf(m.audience).length, n = studentsOf(m.audience).length;
  const parts = [g ? `${g} group${g === 1 ? "" : "s"}` : "", n || !g ? `${n} student${n === 1 ? "" : "s"}` : ""].filter(Boolean);
  return parts.join(" and ");
}

/**
 * A card group's cards, fanned out of the top of its sleeve like a hand of cards: a wider fan for more cards (up to
 * seven shown). They rise out of the sleeve when it's made, and spread a little more on hover. Each card can be
 * clicked (it opens in the panel), dragged along the fan to put it somewhere else in the group, or held: the fan's
 * own cards wiggle and each gets a delete button (holding a card on the map wiggles the map's cards, not these).
 */
function Fan({ members, x, y, open, faded, adding, bad, act }: {
  members: Module[]; x: number; y: number; open: boolean; faded: boolean; adding?: Module; bad?: boolean;
  /** What a teacher can do with the fan's cards (none while zoomed out, read only, or a card is being dragged). */
  act?: {
    toCanvas: (cx: number, cy: number) => { x: number; y: number };
    onOpen: (id: string) => void;
    onReorder: (ids: string[]) => void;
    onDelete?: (m: Module) => void;
    /** Take one card out of the group (back into the lesson). */
    onTakeOut?: (m: Module) => void;
    onHot: (on: boolean) => void;
  };
}) {
  // A card being dragged along the fan: which, and the place it would go.
  // A card dragged along the fan (to its new place), or away from it (out of the group).
  const [drag, setDrag] = useState<{ id: string; to: number; out?: boolean } | null>(null);
  // Held: this fan's cards wiggle, each with a delete button, until a press anywhere else.
  const [jiggle, setJiggle] = useState(false);
  const fanRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!jiggle) return;
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement | null)?.closest("[data-fan-delete]")) setJiggle(false); };
    window.addEventListener("pointerdown", off, true);
    const els = [...(fanRef.current?.querySelectorAll<HTMLElement>("[data-fan-face]") ?? [])];
    const runs = reducedMotion() ? [] : els.map((el, i) => el.animate([{ rotate: "-2deg" }, { rotate: "2deg" }], { duration: 240, iterations: Infinity, direction: "alternate", easing: "ease-in-out", delay: -(i % 4) * 60 }));
    return () => { window.removeEventListener("pointerdown", off, true); runs.forEach((a) => a.cancel()); };
  }, [jiggle, members.length]);
  const order = (() => {
    const list = members.slice(0, 7);
    if (!drag) return list;
    const rest = list.filter((c) => c.id !== drag.id);
    rest.splice(drag.to, 0, list.find((c) => c.id === drag.id)!);
    return rest;
  })();
  // A card held over the sleeve joins the fan at its end; the group's own cards go see-through so it stands out.
  const shown = adding ? [...members.slice(0, 6), adding] : order;
  const n = shown.length;
  const spread = Math.min(9 * (n - 1), 42);
  const angle = (i: number) => (n === 1 ? 0 : -spread / 2 + (i * spread) / (n - 1));
  /** Press a card: a click opens it, a drag moves it along the fan, holding still shows the delete buttons. */
  function press(e: React.PointerEvent, id: string) {
    if (!act || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-fan-delete]")) return;
    e.stopPropagation();
    const list = members.slice(0, 7);
    const from = list.findIndex((c) => c.id === id);
    const start = { x: e.clientX, y: e.clientY };
    let moved = false, held = false, to = from, out = false;
    const hold = act.onDelete ? window.setTimeout(() => { held = true; setJiggle(true); navigator.vibrate?.(10); }, 520) : 0;
    // The cards turn about a point well below the fan (2.3 card heights under their tops), so the pointer's side
    // of the fan says which place it's over.
    const R = 128 * 2.3 * (open ? 1.3 : 1);
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      clearTimeout(hold);
      moved = true;
      const p = act.toCanvas(ev.clientX, ev.clientY);
      // Far from the fan: let go, and the card comes out of the group.
      out = !!act.onTakeOut && Math.hypot(p.x - (x + W / 2), p.y - (y - FAN / 2)) > 190;
      if (out) { to = from; setDrag({ id, to, out }); return; }
      const a = (Math.asin(Math.max(-1, Math.min(1, (p.x - (x + W / 2)) / R))) * 180) / Math.PI;
      let best = 0, gap = Infinity;
      for (let k = 0; k < list.length; k++) { const g = Math.abs(angle(k) - a); if (g < gap) { gap = g; best = k; } }
      to = best;
      setDrag({ id, to });
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      clearTimeout(hold);
      setDrag(null);
      if (ev.type !== "pointerup") return;
      if (moved) {
        if (out) { act.onTakeOut?.(list[from]); return; }
        if (to !== from) {
          const ids = members.map((c) => c.id).filter((x) => x !== id);
          ids.splice(to, 0, id);
          act.onReorder(ids);
        }
        return;
      }
      if (!held) act.onOpen(id);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }
  // A held group (not dealt yet) is only paler: its cards still open, move, and can be held to delete or take out.
  const live = !!act && !adding;
  return (
    <span ref={fanRef} className={`absolute z-0 transition-opacity ${live ? "" : "pointer-events-none"} ${open || drag ? "fan-open" : ""} ${faded ? `opacity-35 ${live ? "hover:opacity-100" : ""}` : ""}`} style={{ left: x, top: y - FAN + 4, width: W, height: FAN + 70 }}
      onPointerEnter={() => act?.onHot(true)} onPointerLeave={() => act?.onHot(false)}>
      {shown.map((c, i) => {
        const a = angle(i);
        const dragged = drag?.id === c.id;
        return (
          <span key={c.id} role={live ? "button" : undefined} aria-label={live ? `Open ${c.title || "this card"} (drag to move it in the bundle)` : undefined} aria-hidden={live ? undefined : true}
            data-fan-card={live ? c.id : undefined} onPointerDown={live ? (e) => press(e, c.id) : undefined}
            className={`fan-card absolute left-1/2 top-0 block rounded-[10px] border bg-white transition-opacity duration-200 ${live ? "cursor-pointer touch-none" : ""} ${dragged ? (drag?.out ? "!border-dashed !border-[#4b56a8] opacity-60" : "!border-[#4b56a8] ring-2 ring-[#4b56a8]/25") : ""} ${adding ? (c === adding ? `${bad ? "!border-bad" : "!border-[#4b56a8] ring-2 ring-[#4b56a8]/25"}` : "opacity-30") : ""} ${c.type === "group" ? "border-[#c9cdee] shadow-[3px_-3px_0_-1px_#fff,3px_-3px_0_0_#d9dcf1,6px_-6px_0_-1px_#fff,6px_-6px_0_0_#e3e5f5,0_6px_14px_-8px_rgba(20,20,18,0.45)]" : "border-line shadow-[0_6px_14px_-8px_rgba(20,20,18,0.45)]"}`}
            style={{ width: 92, height: 128, marginLeft: -46, "--a": `${a}deg`, "--d": `${i * 55}ms`, zIndex: dragged ? 20 : i } as React.CSSProperties}>
            <MiniFace m={c} />
            {live && jiggle && act.onTakeOut && (
              <button type="button" data-fan-delete onClick={(e) => { e.stopPropagation(); setJiggle(false); act.onTakeOut!(c); }} onPointerDown={(e) => e.stopPropagation()} aria-label={`Take ${c.title || "this card"} out of the bundle`} title="Take out of the bundle"
                className="pop absolute -right-2 -top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#4b56a8] text-white shadow-md hover:bg-[#3a4491]">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7" /><path d="M9 7h8v8" /></svg>
              </button>
            )}
            {live && jiggle && act.onDelete && (
              <button type="button" data-fan-delete onClick={(e) => { e.stopPropagation(); act.onDelete!(c); }} onPointerDown={(e) => e.stopPropagation()} aria-label={`Delete ${c.title || "this card"}`}
                className="pop absolute -left-2 -top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-[#6f6f6c] text-white shadow-md hover:bg-bad">
                <span className="block h-[2px] w-2.5 rounded-full bg-white" />
              </button>
            )}
          </span>
        );
      })}
      {drag?.out && <span className="pointer-events-none absolute left-1/2 top-[-34px] z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[11px] font-medium text-white">Let go to take it out of the bundle</span>}
      {!adding && members.length > n && <span className="pointer-events-none absolute -top-2 right-6 rounded-full bg-ink px-1.5 text-[10px] font-semibold text-white">+{members.length - n}</span>}
    </span>
  );
}

/**
 * What an answer's dot opens: a new card (Content, Question, or one of the saved cards; a new lesson or week is made by
 * dragging the line), or a card already made (a carousel of the course's cards, by week and lesson, with a search).
 */
function PortPicker({ into, intos, onInto, onKind, saved, existing, lessons, wholes, also, onPick }: {
  into: string; intos: { id: string; label: string }[]; onInto: (id: string) => void;
  onKind: (t: CardKind) => void;
  /** The saved cards (and kinds) to start from, opened under the carousel. */
  saved: (onClose: () => void) => React.ReactNode;
  existing: { m: Module; lessonId: string }[]; lessons: { id: string; label: string }[];
  wholes: { id: string; title: string; kind: "lesson" | "week" }[];
  /** It deals something already: what's picked is dealt too. */
  also: boolean;
  onPick: (id: string) => void;
}) {
  const [savedOpen, setSavedOpen] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q ? existing.filter((x) => (x.m.title || "Untitled card").toLowerCase().includes(q)) : filter === "all" ? existing : existing.filter((x) => x.lessonId === filter);
  const wholesShown = q ? wholes.filter((u) => u.title.toLowerCase().includes(q)) : filter === "wholes" ? wholes : [];
  const tile = "press flex h-[104px] w-[86px] flex-none snap-start flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-1 text-center text-[11.5px] font-medium text-ink-2 hover:-translate-y-px hover:border-line-strong hover:text-ink";
  const chip = (on: boolean) => `press h-6 flex-none rounded-full px-2.5 text-[11.5px] transition-colors ${on ? "bg-ink text-white" : "bg-lane text-ink-2 hover:bg-line"}`;
  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-2 px-2 pt-1">
        <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Add a new card</span>
      </div>
      {intos.length > 1 && (
        <div className="flex gap-1 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
          {intos.map((l) => <button key={l.id} onClick={() => onInto(l.id)} aria-pressed={into === l.id} className={chip(into === l.id)}>{l.label}</button>)}
        </div>
      )}
      <div className="flex snap-x gap-1.5 overflow-x-auto px-1 pb-1.5 pt-0.5 [scrollbar-width:thin]" role="group" aria-label="Add a new card">
        {FAMILIES.map((f) => (
          <button key={f.id} onClick={() => onKind(f.start)} className={tile} title={f.hint} aria-label={`New ${f.name} card`}>
            <span className="grid h-10 w-10 place-items-center rounded-lg text-white" style={{ background: suitOfKind(f.start).tint }}><Icon name={f.id === "content" ? "read" : "quiz"} size={18} /></span>{f.name}
          </button>
        ))}
        <button onClick={() => setSavedOpen((v) => !v)} aria-expanded={savedOpen} className={`${tile} ${savedOpen ? "!border-ink !text-ink" : ""}`}>
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-lane text-ink-2"><Icon name="star" size={17} /></span>Saved cards
        </button>
      </div>
      {savedOpen && <div className="mx-1 mb-1 rounded-xl border border-line p-1">{saved(() => setSavedOpen(false))}</div>}
      {(existing.length > 0 || wholes.length > 0) && (
        <>
          <div className="mt-1 border-t border-line px-2 pt-2 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">{also ? "Also deal one already made" : "Choose one already made"}</div>
          {!q && (
            <div className="flex gap-1 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
              <button onClick={() => setFilter("all")} aria-pressed={filter === "all"} className={chip(filter === "all")}>All cards</button>
              {lessons.map((l) => <button key={l.id} onClick={() => setFilter(l.id)} aria-pressed={filter === l.id} className={chip(filter === l.id)}>{l.label}</button>)}
              {wholes.length > 0 && <button onClick={() => setFilter("wholes")} aria-pressed={filter === "wholes"} className={chip(filter === "wholes")}>Whole lessons & weeks</button>}
            </div>
          )}
          <div className="flex min-h-[118px] snap-x gap-1.5 overflow-x-auto px-1 pb-1.5 pt-0.5 [scrollbar-width:thin]" role="group" aria-label="Cards already made">
            {wholesShown.map((u) => (
              <button key={u.id} onClick={() => onPick(u.id)} className={tile} title={u.title}>
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#eef0fb] text-[#4b56a8]"><Icon name={u.kind === "week" ? "calendar" : "layers"} size={17} /></span>
                <span className="line-clamp-2 leading-tight">{u.title}</span>
              </button>
            ))}
            {(filter === "wholes" && !q ? [] : shown).map((x) => {
              const suit = suitOfCard(x.m);
              return (
                <button key={x.m.id} onClick={() => onPick(x.m.id)} title={x.m.title || "Untitled card"}
                  className="press flex h-[112px] w-[82px] flex-none snap-start flex-col overflow-hidden rounded-[10px] border border-line bg-white text-left shadow-[0_4px_10px_-8px_rgba(20,20,18,0.45)] hover:-translate-y-px hover:border-line-strong">
                  <span className="flex h-[42px] flex-none items-center justify-center" style={{ background: cardColor(x.m)?.foil ? cardColor(x.m)!.cover : suit.tint }}><IconSheet m={x.m} tint={suit.tint} h={28} /></span>
                  <span className="truncate px-1.5 pt-1 text-center text-[7px] font-semibold uppercase tracking-[0.05em]" style={{ color: suit.tint }}>{faceMeta(x.m).name}</span>
                  <span className="line-clamp-3 px-1.5 text-center text-[10px] font-semibold leading-tight text-ink">{x.m.title || "Untitled card"}</span>
                </button>
              );
            })}
            {!wholesShown.length && !(filter === "wholes" && !q ? [] : shown).length && <span className="self-center px-2 text-[12px] text-ink-3">{q ? "No card by that name." : "Nothing here."}</span>}
          </div>
          <label className="mx-1 mb-1 flex h-8 items-center gap-2 rounded-lg border border-line bg-white px-2.5 focus-within:border-line-strong">
            <Icon name="search" size={13} className="text-ink-3" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search cards, lessons and weeks" aria-label="Search cards already made" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-ink-3" />
          </label>
        </>
      )}
    </div>
  );
}

/**
 * The card being dragged on the map, held in the hand (lib/jelly.ts): it lifts, trails the pointer a little and leans
 * with the hand's acceleration, tipping back as the hand starts and forward as it stops. It only turns, never skews, so
 * its words keep their shape. Its last tilt is handed on, so the card it lands as settles from it.
 */
function DragGhost({ x, y, width, onTilt, children, origin = "50% 20px", bare = false }: { x: number; y: number; width: number; onTilt: (deg: number) => void; children: React.ReactNode; origin?: string; bare?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<{ x: Spring; y: Spring; lean: Spring; lift: Spring; off: (() => void) | null } | null>(null);
  st.current ??= { x: new Spring(x, JELLY.follow.k, JELLY.follow.c), y: new Spring(y, JELLY.follow.k, JELLY.follow.c), lean: new Spring(0, JELLY.lean.k, JELLY.lean.c), lift: new Spring(0, 500, 2 * 0.6 * Math.sqrt(500)), off: null };
  const [startAt] = useState(() => `translate(${x}px, ${y}px) rotate(2deg)`);
  const tilt = useRef(onTilt);
  useEffect(() => { tilt.current = onTilt; });
  useEffect(() => {
    const s = st.current!;
    s.x.target = x;
    s.y.target = y;
    s.lift.target = 1;
    if (s.off) return;
    s.off = onFrame((dt) => {
      if (reducedMotion()) { s.x.snap(s.x.target); s.y.snap(s.y.target); s.lean.snap(0); s.lift.snap(0); }
      else {
        const v0 = s.x.v;
        s.x.step(dt); s.y.step(dt);
        s.lean.v += -0.05 * ((s.x.v - v0) / dt) * dt;
        s.lean.step(dt); s.lift.step(dt);
      }
      const deg = 2 + clamp(s.lean.x * 0.5, -6, 6);
      if (el.current) el.current.style.transform = `translate(${s.x.x}px, ${s.y.x}px) rotate(${deg}deg) scale(${1 + 0.04 * s.lift.x})`;
      tilt.current(Math.round(deg * 10) / 10);
      if (s.x.resting && s.y.resting && s.lean.resting && s.lift.resting) { s.off?.(); s.off = null; }
    });
  }, [x, y]);
  useEffect(() => () => { const s = st.current; s?.off?.(); if (s) s.off = null; }, []);
  return (
    <div ref={el} className={`pointer-events-none absolute left-0 top-0 z-30 rounded-[18px] ${bare ? "overflow-visible shadow-[0_2px_4px_rgba(20,20,18,0.06),0_30px_56px_-18px_rgba(20,20,18,0.55)]" : "overflow-hidden bg-white border border-[#4b56a8] shadow-[0_24px_50px_-18px_rgba(20,20,18,0.55)]"}`}
      style={{ width, transform: startAt, transformOrigin: origin }}>
      {children}
    </div>
  );
}
