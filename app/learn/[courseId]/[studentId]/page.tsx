"use client";

import { JELLY, springEasing } from "@/lib/jelly";
import { InlineText } from "@/components/RichText";
import { BackCloses } from "@/components/BackCloses";
import { AccountMenu } from "@/components/AccountMenu";
import { ConnectionBanner } from "@/components/ConnectionBanner";
import Link from "next/link";
import { STUDENT_SECTIONS, StudentTop, studentSection } from "@/components/student/StudentTop";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { CardBack, CardFace } from "@/components/cards/CardFace";
import { CardTable, type TableCard } from "@/components/cards/CardTable";
import { Burst } from "@/components/cards/Burst";
import { Lift } from "@/components/cards/Lift";
import { TiltCard } from "@/components/cards/TiltCard";
import { Avatar, Icon, StatusIcon } from "@/components/Icon";
import { HScroll } from "@/components/HScroll";
import { InboxCenter } from "@/components/InboxCenter";
import { Shortcuts } from "@/components/ShortcutHelp";
import { useRouter } from "next/navigation";
import { scrollToWeek, WeekNav } from "@/components/WeekNav";
import { CardDetail } from "@/components/student/CardDetail";
import { Pile } from "@/components/student/Pile";
import { useInbox } from "@/components/student/useInbox";
import { MarksContext } from "@/components/Marks";
import { SignInNeeded } from "@/components/SignInNeeded";
import { NeedsYou } from "@/components/student/NeedsYou";
import { dueOf } from "@/lib/grading";
import { dayRange, lessonDates, localDay, shortDate } from "@/lib/dates";
import { AllSetCheck } from "@/components/student/AllSetCheck";
import { CARD_SIZE } from "@/lib/cards";
import { op, setPreview, useConnectors, useCourse, useQuery } from "@/lib/client";
import { PreviewBar } from "@/components/student/PreviewBar";
import { toast } from "@/lib/toast";
import { suitOfCard } from "@/lib/ui";
import { keepsVersions } from "@/lib/kinds";
import type { Lesson, Module, Profile, Progress, Status } from "@/lib/types";
import { zoomOf } from "@/lib/zoom";
import { PackClosing, PackOpening, SealedPack, type PackInfo, type Repack } from "@/components/student/LessonPack";
import { reducedMotion } from "@/lib/spring";
import { mayLeave } from "@/lib/leave";
import { WeekChips, WeekList, type WeekItem } from "@/components/student/WeekList";

const narrowQuery = "(max-width: 639px)";
/** The time now (for how long ago a lesson was finished). */
const clock = () => Date.now();
function useNarrow() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(narrowQuery);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(narrowQuery).matches,
    () => false,
  );
}

function readOrder(key: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]");
  } catch {
    return [];
  }
}

interface LiftState {
  id: string;
  lessonId: string;
  from: DOMRect;
  open: boolean;
  completed: boolean;
  /** It was already done when it was opened: finishing it again isn't celebrated again. */
  wasDone?: boolean;
  /** The card it was opened from, so it can turn into the open card. */
  el?: HTMLElement;
  /** Opened from the big Up next card (which hides while it's open). */
  hero?: boolean;
}

const FIXED_PROFILE: Profile = { preset: "custom", density: "comfortable", horizon: "term", entry: "code" };

export default function LearnPage() {
  const { courseId, studentId } = useParams<{ courseId: string; studentId: string }>();
  // Student View (a teacher testing as this student): set before the course is read, so every request is a test.
  // From the router, not window.location: arriving by a link, the address bar still shows the page we came from.
  const params = useSearchParams();
  const testing = params.has("preview");
  if (typeof window !== "undefined") setPreview(testing ? studentId : null);
  const { state, error, refresh, needAuth } = useCourse(courseId, studentId);
  const { connectors } = useConnectors(courseId);
  const query = useQuery();
  const narrow = useNarrow();
  const router = useRouter();
  const inbox = useInbox(state?.course, studentId, state?.progress[studentId], state?.nudges, state?.posts, state?.peerWork);
  const [view, setView] = useState<"hand" | "done">("hand");
  const [lift, setLift] = useState<LiftState | null>(null);
  // Full screen for an open card: more room to write; remembered in this browser, like the teacher's editor.
  // (Read on first render: nothing drawn depends on it until a card opens, after the page is up.)
  const [full, setFullState] = useState(() => { try { return typeof window !== "undefined" && localStorage.getItem("card-full") === "1"; } catch { return false; } });
  const setFull = (v: boolean) => { setFullState(v); try { localStorage.setItem("card-full", v ? "1" : ""); } catch { /* only for now */ } };
  // What's up next as a card opened: kept until it closes, so answering doesn't swap the card at the top behind it.
  const [nextKept, setNextKept] = useState<{ open: boolean; next: { l: string; m: string } | null } | null>(null);
  const [local, setLocal] = useState<Record<string, Partial<Progress>>>({});
  const [orderTick, setOrderTick] = useState(0);
  const [bump, setBump] = useState(0);
  const els = useRef(new Map<string, HTMLElement>());
  const pileRef = useRef<HTMLButtonElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const [openWeeks, setOpenWeeks] = useState<Set<string>>(new Set());
  // The week Today shows, when it isn't this week (picked in the weeks down the left edge).
  const [viewWeek, setViewWeek] = useState<string | null>(null);
  const [viewLesson, setViewLesson] = useState<string | null>(null);
  // Today (the next card and today's lesson) or All cards (every week); #all in the address keeps All cards on a reload.
  // (Coming from My board, ?view=all asks for All cards: a #hash on a link between pages can arrive after the page has started.)
  const [home, setHome] = useState<"today" | "all">(() => (params.get("view") === "all" || (typeof window !== "undefined" && window.location.hash === "#all") ? "all" : "today"));
  useEffect(() => {
    const want = home === "all" ? "#all" : "";
    const q = new URLSearchParams(window.location.search); q.delete("view");
    const search = q.toString() ? `?${q}` : "";
    if (window.location.hash !== want || window.location.search !== search) history.replaceState(history.state, "", window.location.pathname + search + want);
  }, [home]);
  const [burst, setBurst] = useState<{ x: number; y: number; colors: string[]; key: number } | null>(null);
  /** The lesson whose last card just landed: its count turns over into a tick (its cards hop as it does). */
  const [rowDone, setRowDone] = useState<string | null>(null);
  const rowDoneAt = useRef<{ id: string; at: number } | null>(null);
  const hopped = useRef(new Set<string>());
  const [now] = useState(() => Date.now());
  // A lesson starts as a sealed pack of its cards; opened once (on this device), it's a row from then on. A lesson
  // with anything done in it counts as opened. (components/student/LessonPack.tsx)
  const packKey = `packs:${courseId}:${studentId}`;
  const [opened, setOpened] = useState<Set<string>>(() => (typeof window === "undefined" ? new Set() : new Set(readOrder(packKey))));
  const [opening, setOpening] = useState<{ lessonId: string; from: DOMRect; shown: boolean } | null>(null);
  /** Lessons opened just now: their rows don't deal their cards in again. */
  const [unsealed, setUnsealed] = useState<Set<string>>(new Set());
  /** Opened with Reduce motion: its row fades in where the pack was. */
  const [fadeRow, setFadeRow] = useState<string | null>(null);
  /** Start over (Student View): the opened lessons on screen go back into their packs (their rows hidden meanwhile). */
  const [resealing, setResealing] = useState<{ ids: Set<string>; groups: Repack[] } | null>(null);
  const markOpened = (id: string) => setOpened((o) => {
    if (o.has(id)) return o;
    const next = new Set(o).add(id);
    try { localStorage.setItem(packKey, JSON.stringify([...next])); } catch {}
    return next;
  });

  const course = state && {
    ...state.course,
    weeks: state.course.weeks.filter((w) => w.lessons.length),
  };
  const isPreview = query?.get("preview") === "1";
  // Student View opened from the course map: on the week the map was on (when this student has it), once.
  const mapWeekDone = useRef(false);
  useEffect(() => {
    if (!isPreview || mapWeekDone.current || !state) return;
    mapWeekDone.current = true;
    const want = query?.get("lesson");
    const w = want ? state.course.weeks.find((x) => !x.shelf && x.lessons.some((l) => l.id === want)) : undefined;
    if (!w || w.lessons.some((l) => l.id === state.course.currentLessonId)) return;
    requestAnimationFrame(() => { setViewWeek(w.id); setViewLesson(want); });
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(`[data-row="${want}"]`)?.scrollIntoView({ block: "center" }))));
  }, [isPreview, state, query]);
  // Every course is laid out the same way now: the whole term, comfortable cards, any card open in any order.
  const profile = course ? FIXED_PROFILE : undefined;

  // A card in the address when the page loads (a reload while it was open, or a link to it) opens again, once the course is in.
  // A link to one card (from the board, an email…). Read from the router: on a move within the site the browser's
  // address hasn't changed yet when the page first draws.
  const [linkedCard] = useState<string | null>(() => params.get("card"));
  const restoring = !!linkedCard;
  const linkUsed = useRef(false);
  useEffect(() => {
    const asked = linkedCard;
    // A link to a bundle opens its first card on this student's board (the bundle itself isn't a card to open).
    const deck = asked ? course?.weeks.flatMap((w) => w.lessons).flatMap((l) => (l.decks ?? []).map((d) => ({ d, l }))).find(({ d }) => d.id === asked) : undefined;
    const id = deck ? deck.d.members.find((mid) => deck.l.modules.some((m) => m.id === mid)) ?? asked : asked;
    // In Student View too (a teacher clicking a card on the student's board): there the address doesn't follow the
    // open card, so the link is cleared once it's used.
    if (!id || !course || linkUsed.current) return;
    linkUsed.current = true;
    const lesson = course.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((m) => m.id === id));
    if (!lesson) { router.replace(window.location.pathname, { scroll: false }); return; }
    const w = window.innerWidth, h = window.innerHeight;
    // Once the board has drawn, so the card rises over it.
    setTimeout(() => setLift({ id, lessonId: lesson.id, from: new DOMRect(w / 2 - 90, h / 2 - 126, 180, 252), open: true, completed: false, wasDone: state?.progress[studentId]?.[id]?.status === "done" }), 0);
    if (isPreview) router.replace(`${window.location.pathname}?preview=1`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course, isPreview]);

  // An answer just dealt a card (maybe in a later lesson): unfold its week, bring it into view, and make it glow.
  useEffect(() => {
    const show = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const wk = state?.course.weeks.find((w) => w.lessons.some((l) => l.modules.some((m) => m.id === id)));
      if (wk) setOpenWeeks((s) => new Set(s).add(wk.id));
      if (!els.current.get(id)) setHome("all");
      setLift((l) => (l ? { ...l, open: false } : l));
      setTimeout(() => {
        const el = els.current.get(id);
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
        el.classList.add("dealt-glow");
        setTimeout(() => el.classList.remove("dealt-glow"), 3600);
      }, 450);
    };
    window.addEventListener("questhand:show-card", show);
    return () => window.removeEventListener("questhand:show-card", show);
  }, [state]);


  // Cards an answer just dealt: marked New until opened, and dealt into place on the board with a short flight once
  // the card that dealt them closes (or at once, if no card is open).
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const toDeal = useRef<string[]>([]);
  // Dealt but not on the board yet: they come in with their flight, so nothing shows behind the open card, and nothing
  // is there before it lands.
  const [held, setHeld] = useState<Set<string>>(new Set());
  const heldNow = useRef(held);
  useEffect(() => { heldNow.current = held; }, [held]);
  /** Puts the held cards on the board, then deals them in once it has drawn them. */
  const flipFrom = useRef<Map<string, DOMRect> | null>(null);
  // Cards coming in now: they grow into their place themselves (not the table's deal from below, which the row would
  // cut off until the cards beside had already moved).
  const [arriving, setArriving] = useState<Set<string>>(new Set());
  // The lesson just finished: once its row is on screen (Today, or All cards), its cards hop one after another, like a
  // hand being squared up, as its count turns over into a tick.
  useEffect(() => {
    if (!rowDone || hopped.current.has(`${rowDone}:${home}`)) return;
    const t = setTimeout(() => {
      const l = course?.weeks.flatMap((w) => w.lessons).find((x) => x.id === rowDone);
      const cards = l ? l.modules.filter((m) => !m.optional).map((m) => els.current.get(m.id)).filter((el): el is HTMLElement => !!el?.isConnected) : [];
      if (!cards.length) return;
      hopped.current.add(`${rowDone}:${home}`);
      // Out of sight (All cards opens at the top): brought into view first.
      const seen = cards.some((el) => { const r = el.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight; });
      if (!seen) cards[0].scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      if ((document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
      cards.forEach((el, i) => el.animate(
        [{ transform: "translateY(0)" }, { transform: `translateY(-12px) rotate(${i % 2 ? 2 : -2}deg)`, offset: 0.4 }, { transform: "translateY(0)" }],
        { duration: 480, delay: (seen ? 0 : 450) + i * 90, easing: "ease-in-out", composite: "add" }));
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowDone, home]);
  function dealHeld(ids: string[], wait: number) {
    setTimeout(() => {
      // Where each run of cards sits now, so the ones after a new card can slide over (rather than jump).
      flipFrom.current = new Map([...document.querySelectorAll<HTMLElement>("[data-seg]")].map((el) => [el.dataset.seg!, el.getBoundingClientRect()]));
      setArriving(new Set(ids));
      setHeld((h) => { const n = new Set(h); ids.forEach((id) => n.delete(id)); return n; });
      deal(ids);
      setTimeout(() => setArriving(new Set()), 1200);
    }, wait);
  }
  const liftOpen = useRef(false);
  useEffect(() => { liftOpen.current = !!lift; }, [lift]);
  // As the held cards go onto the board (still hidden, until their flight lands), the cards after them slide over to
  // make room, rather than jumping.
  useLayoutEffect(() => {
    const was = flipFrom.current;
    if (!was) return;
    flipFrom.current = null;
    if ((document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    // On a spring, each a beat after the one before it, so the push runs along the row (lib/jelly.ts).
    const { easing, ms } = springEasing(JELLY.lean.k, JELLY.lean.c * 1.4);
    let n = 0;
    document.querySelectorAll<HTMLElement>("[data-seg]").forEach((el) => {
      const a = was.get(el.dataset.seg!);
      // (A new run of cards: its cards grow into place themselves.)
      if (!a) return;
      // (Moved on the screen; the slide is in the page's own pixels, which a bigger text size zooms: lib/zoom.ts.)
      const b = el.getBoundingClientRect(), k = zoomOf(el), dx = (a.left - b.left) / k, dy = (a.top - b.top) / k;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: ms, easing, delay: Math.min(n++, 5) * 40, fill: "backwards" });
    });
  }, [held]);
  function deal(ids: string[], again = false) {
    // A card dealt into a lesson that isn't on screen (Today shows only today's lesson): to All cards, where it is.
    if (!again && ids.some((id) => !els.current.get(id))) {
      setTimeout(() => { if (ids.some((id) => !els.current.get(id))) { setHome("all"); setTimeout(() => deal(ids, true), 200); } else deal(ids, true); }, 60);
      return;
    }
    const targets = ids.map((id) => els.current.get(id)).filter((x): x is HTMLElement => !!x);
    if (!targets.length) return;
    // The table deals each new card in itself (face down from below, then turned over) while the cards after it slide
    // over; once it has landed, it glows.
    targets[0].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    setTimeout(() => targets.forEach((el) => { el.classList.add("dealt-glow"); setTimeout(() => el.classList.remove("dealt-glow"), 3600); }), 900);
  }
  useEffect(() => {
    const on = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail ?? [];
      setFresh((f) => new Set([...f, ...ids]));
      setHeld((h) => new Set([...h, ...ids]));
      if (liftOpen.current) toDeal.current.push(...ids);
      else dealHeld(ids, 300);
    };
    window.addEventListener("questhand:dealt", on);
    return () => window.removeEventListener("questhand:dealt", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);


  // A card an answer opened, pressed on the card that opened it: that card closes, the new one lands in its place on the
  // board (if it has only just been dealt), and then it opens.
  useEffect(() => {
    const go = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const lesson = state?.course.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((m) => m.id === id));
      // A whole lesson or week: shown on the board.
      if (!lesson) { window.dispatchEvent(new CustomEvent("questhand:show-card", { detail: id })); return; }
      const wk = state?.course.weeks.find((w) => w.lessons.includes(lesson));
      if (wk) setOpenWeeks((s) => new Set(s).add(wk.id));
      const dealing = heldNow.current.has(id);
      setLift((l) => (l ? { ...l, open: false } : l));
      const t0 = performance.now();
      let switched = false;
      const tryOpen = () => {
        const el = els.current.get(id);
        const waiting = liftOpen.current || heldNow.current.has(id) || !el;
        if (waiting && performance.now() - t0 < 5000) {
          if (!el && !liftOpen.current && !heldNow.current.has(id) && !switched) { switched = true; setHome("all"); }
          setTimeout(tryOpen, 100);
          return;
        }
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        // Once it has grown into its place (a card just dealt), or straight away.
        setTimeout(() => {
          setFresh((f) => (f.has(id) ? new Set([...f].filter((x) => x !== id)) : f));
          setLift({ id, lessonId: lesson.id, from: el.getBoundingClientRect(), open: true, completed: false, el, wasDone: state?.progress[studentId]?.[id]?.status === "done" });
        }, dealing ? 750 : 120);
      };
      setTimeout(tryOpen, dealing ? 300 : 120);
    };
    window.addEventListener("questhand:open-card", go);
    return () => window.removeEventListener("questhand:open-card", go);
  }, [state, studentId]);

  if (needAuth && !state) return <SignInNeeded who="student" courseId={courseId} next={`/learn/${courseId}/${studentId}`} />;
  if (error && !state) return <Centered><span className="flex flex-col items-start gap-5">{error}<Link href="/" className="btn btn-ghost press h-9 px-4">Your courses</Link></span></Centered>;
  if (!course || !profile) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-10" aria-busy="true" aria-label="Loading">
        <div className="skeleton h-4 w-40" />
        <div className="skeleton mt-3 h-7 w-64" />
        <div className="mt-10 flex justify-center gap-3">
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-[252px] w-[180px]" style={{ rotate: `${(i - 2) * 4}deg` }} />)}
        </div>
      </div>
    );
  }
  const student = course.students.find((s) => s.id === studentId);
  if (!student) return <Centered>There’s no student with that name in this class.</Centered>;

  // The Shelf (cards kept all term, lib/shelf.ts) isn't a lesson of the timetable: never today's, never "next".
  const shelfLesson = course.weeks.find((w) => w.shelf)?.lessons.find((l) => l.modules.length);
  const lessons = course.weeks.filter((w) => !w.shelf).flatMap((w) => w.lessons);
  const current = lessons.find((l) => l.id === course.currentLessonId) ?? lessons[0];
  if (!current) return <Centered>Your teacher hasn’t set up a lesson yet.</Centered>;

  const server = state.progress[studentId] ?? {};
  const mine: Record<string, Progress> = { ...server };
  for (const [id, patch] of Object.entries(local)) mine[id] = { ...(server[id] ?? { status: "todo", updatedAt: 0 }), ...patch };
  const statusOf = (id: string): Status => mine[id]?.status ?? "todo";
  // The teacher asked for another go and the student hasn't finished it again yet.
  const revising = (id: string) => mine[id]?.review?.verdict === "revise" && statusOf(id) !== "done";
  const big = profile.density === "spacious";
  const handMode = profile.horizon === "lesson";
  const size = narrow ? CARD_SIZE.mobile : CARD_SIZE[profile.density];

  const optimistic = (moduleId: string, patch: Partial<Progress>) => setLocal((l) => ({ ...l, [moduleId]: { ...l[moduleId], ...patch } }));
  // Local changes are dropped only once the server's copy has been fetched; if that fails, they stay on screen.
  const synced = async () => {
    if (await refresh()) setLocal({});
  };
  /** Another try at a card group with tries: its questions start over, from its first card. */
  async function retakeGroup(groupId: string, title: string, average?: boolean, lessonId?: string) {
    const r = await op<{ ok?: boolean; error?: string; attempt?: number; first?: string }>(courseId, { op: "retakeGroup", studentId, moduleId: groupId });
    if (r.ok === false) { toast(r.error ?? "Couldn’t start again", { icon: "reset", tone: "plain" }); return; }
    await synced();
    toast(`Try ${r.attempt} of “${title}”. ${average ? "The average of your tries counts." : "Your best try counts."}`, { icon: "reset" });
    if (r.first && lessonId) setLift((l) => (l ? { ...l, id: r.first! } : l));
  }

  function open(lessonId: string, id: string, el: HTMLElement) {
    markOpened(lessonId);
    setFresh((f) => (f.has(id) ? new Set([...f].filter((x) => x !== id)) : f));
    setLift({ id, lessonId, from: el.getBoundingClientRect(), open: true, completed: false, el, hero: el === heroRef.current, wasDone: statusOf(id) === "done" });
  }
  /** Open a card from a list (Needs you): from its own place on the page if it has one, else from the Up next card. */
  function openFromList(lessonId: string, mid: string) {
    reveal(mid, (el) => open(lessonId, mid, el), heroRef.current);
  }
  function close(completed = false, force = false) {
    const shut = () => setLift((l) => (l ? { ...l, open: false, completed } : l));
    // Not finished (Later, ✕, Esc, Back): what they wrote is saved first; if it can't be, the card stays open.
    if (completed || force) shut();
    else void mayLeave().then((ok) => { if (ok) shut(); });
  }

  const toCard = (l: Lesson, m: Module, i: number): TableCard => {
    // Nothing is locked: "today" already says what comes first.
    const locked = false;
    const status = statusOf(m.id);
    return {
      id: m.id,
      label: `${m.title}, ${status === "done" ? "done" : locked ? "locked" : status === "doing" ? "in progress" : "not started"}`,
      front: <CardFace m={m} status={status} index={i} total={l.modules.length} personal={m.personal || !!m.dealtFor} big={big && !narrow} due={dueOf(m, now)} badge={m.reviewOnly && status !== "done" ? "Give feedback" : revising(m.id) ? "Revise" : (fresh.has(m.id) && status !== "done") || (inbox.newCards.has(m.id) && status === "todo") ? "New" : m.dealtFor && status !== "done" ? "For you" : m.optional && status !== "done" ? "Optional" : undefined} />,
      back: <CardBack locked={locked} />,
      faceDown: locked,
      locked,
    };
  };
  const onLockedTap = () => toast("Finish the cards before this one first", { icon: "lock", tone: "plain" });
  /** A lesson's cards in runs: loose cards, and each card group's cards together (in lesson order). */
  const segmentsOf = (l: Lesson) => {
    const deckOf = new Map((l.decks ?? []).flatMap((d) => d.members.map((id) => [id, d] as const)));
    const out: { key: string; deck?: NonNullable<Lesson["decks"]>[number]; cards: Module[] }[] = [];
    for (const m of l.modules) {
      if (held.has(m.id)) continue;
      const d = deckOf.get(m.id);
      const last = out[out.length - 1];
      if (last && last.deck === d) last.cards.push(m);
      else out.push({ key: d ? d.id : `loose-${m.id}`, deck: d, cards: [m] });
    }
    return out;
  };

  // —— hand mode: today's lesson as a hand of cards plus the done pile ——
  const handKey = `order:${courseId}:${studentId}:${current.id}`;
  void orderTick;
  const saved = typeof window === "undefined" ? [] : readOrder(handKey);
  const byOrder = (list: Module[]) =>
    [...list].sort((a, b) => {
      const ia = saved.indexOf(a.id);
      const ib = saved.indexOf(b.id);
      return (ia < 0 ? 999 + current.modules.indexOf(a) : ia) - (ib < 0 ? 999 + current.modules.indexOf(b) : ib);
    });
  const inHand = byOrder(current.modules.filter((m) => statusOf(m.id) !== "done"));
  const done = current.modules.filter((m) => statusOf(m.id) === "done").sort((a, b) => (mine[a.id]?.updatedAt ?? 0) - (mine[b.id]?.updatedAt ?? 0));
  // Cards that count toward progress: an unpicked set of paths counts once, as the first version.
  // Optional cards don't count toward a lesson's progress.
  const countable = (l: Lesson) => l.modules.filter((m, i) => !m.optional && (!m.choice || l.modules.findIndex((x) => x.choice?.slot === m.choice!.slot) === i));
  const doneCount = (l: Lesson) => countable(l).filter((m) => statusOf(m.id) === "done").length;

  // The next card to play: something already started, else the first open card today, else the next week's first.
  const currentWeek = course.weeks.find((w) => w.lessons.some((l) => l.id === current.id)) ?? course.weeks[0];
  // Start over (Student View) is for the week on screen: the one picked on the left, else this week.
  const resetWeek = (home === "today" && viewWeek ? course.weeks.find((w) => w.id === viewWeek) : undefined) ?? currentWeek;
  const weeksShown = profile.horizon === "week" ? [currentWeek] : state.course.weeks.filter((w) => !w.shelf && w.lessons.length);
  // A discussion you've posted on, with no classmate's post left to reply to yet: you're waiting on others, so it
  // isn't your next card (it would hold up everything after it). It comes back once someone posts.
  const waitingOnClass = (m: Module) => {
    if (m.type !== "wall" || statusOf(m.id) === "done") return false; // (a Page counts as done while there is no one to answer)
    const posts = state.posts.filter((x) => x.moduleId === m.id);
    if (!posts.some((x) => x.studentId === studentId)) return false;
    return posts.filter((x) => x.studentId !== studentId).every((x) => x.comments?.some((c) => c.from === studentId));
  };
  const playable = (l: Lesson) => l.modules.filter((m) => statusOf(m.id) !== "done" && !waitingOnClass(m));
  /** A lesson in a later week whose day hasn't come, not begun: it opens then. (In Student View every week is open to the
   *  teacher, with no waiting for its day.) */
  const weekNo = (l: Lesson) => course.weeks.findIndex((w) => w.lessons.some((x) => x.id === l.id));
  const notYet = (l: Lesson) => !isPreview && !!l.date && l.date > localDay() && weekNo(l) > weekNo(current) && !l.modules.some((m) => server[m.id] || local[m.id]);
  const liveNext = (() => {
    // A revision the teacher asked for comes first, whichever lesson it's in.
    for (const l of lessons) {
      const r = playable(l).find((x) => revising(x.id));
      if (r) return { lesson: l, m: r };
    }
    // Then anything overdue, in any lesson (earliest first).
    for (const l of lessons) {
      const late = playable(l).find((x) => x.due && dueOf(x, now)?.tone === "late");
      if (late) return { lesson: l, m: late };
    }
    const today = playable(current);
    // Then what's late, then what's already started, then today's next card.
    const m = today.find((x) => x.due && dueOf(x, now)?.tone === "late") ?? today.find((x) => statusOf(x.id) === "doing") ?? today[0];
    if (m) return { lesson: current, m };
    // Today's done: catch up on earlier lessons before getting ahead.
    const at = lessons.indexOf(current);
    for (const l of [...lessons.slice(0, at), ...lessons.slice(at + 1)]) {
      // (Not one whose day hasn't come: the weeks down the left say it opens then.)
      if (notYet(l)) continue;
      const first = playable(l)[0];
      if (first) return { lesson: l, m: first };
    }
  })();
  if (!!lift !== !!nextKept?.open) setNextKept(lift ? { open: true, next: liveNext ? { l: liveNext.lesson.id, m: liveNext.m.id } : null } : null);
  const upNext = (() => {
    const k = nextKept?.next, l = k && lessons.find((x) => x.id === k.l), m = l && l.modules.find((x) => x.id === k.m);
    return l && m ? { lesson: l, m } : liveNext;
  })();

  /** A card waiting on the student outside today's lesson: started, dealt by their own answers, to revise, or overdue. */
  const openForYou = (m: Module) => !held.has(m.id) && statusOf(m.id) !== "done" && !waitingOnClass(m)
    && (statusOf(m.id) === "doing" || !!m.dealtFor || revising(m.id) || dueOf(m, now)?.tone === "late");
  const nothingYet = lessons.every((l) => l.modules.length === 0);
  // Why this is the card to play now.
  const nextReason = !upNext ? "" : revising(upNext.m.id) ? "Your teacher asked for a revision" : dueOf(upNext.m, now)?.tone === "late" ? "Overdue" : statusOf(upNext.m.id) === "doing" ? "Pick up where you left off" : upNext.lesson.id === current.id ? "Up next" : lessons.indexOf(upNext.lesson) < lessons.indexOf(current) ? "Catch up" : currentWeek.lessons.includes(upNext.lesson) ? "Next lesson" : "Get ahead";
  // The weeks down the left edge (components/student/WeekList.tsx): each lesson's done count; an earlier lesson with cards
  // left is "behind"; a lesson in a later week whose day hasn't come says when it opens.
  const weekItems: WeekItem[] = weeksShown.map((w) => {
    const later = weeksShown.indexOf(w) > weeksShown.indexOf(currentWeek);
    return {
      id: w.id,
      label: w.title.split(" · ")[0],
      lessons: w.lessons.filter((l) => l.modules.length).map((l) => ({
        id: l.id, title: l.title, n: doneCount(l), t: countable(l).length, today: l.id === current.id,
        behind: lessons.indexOf(l) < lessons.indexOf(current),
        // (In Student View every week is open to the teacher: no waiting for its day. Answers still deal what they deal.)
        opens: later && notYet(l) ? shortDate(l.date!) : undefined,
      })),
    };
  }).filter((w) => w.lessons.length);
  function pickWeek(weekId: string, lessonId: string) {
    setHome("today");
    setViewWeek(weekId === currentWeek.id ? null : weekId);
    setViewLesson(lessonId);
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(`[data-row="${lessonId}"]`)?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" })));
  }
  function goHome(k: "today" | "all") {
    setHome(k);
    window.scrollTo({ top: 0 });
  }
  /** Open a card from where it is on screen, or, when it isn't (it's in another lesson), from the given element or the middle of the screen. */
  function reveal(id: string, go: (el: HTMLElement, l: Lesson, id: string) => void, from?: HTMLElement | null) {
    const l = lessons.find((x) => x.modules.some((m) => m.id === id));
    if (!l) return;
    const el = els.current.get(id) ?? from;
    if (el) return go(el, l, id);
    setFresh((f) => (f.has(id) ? new Set([...f].filter((x) => x !== id)) : f));
    setLift({ id, lessonId: l.id, from: new DOMRect(innerWidth / 2 - 90, innerHeight / 2 - 126, 180, 252), open: true, completed: false, wasDone: statusOf(id) === "done" });
  }

  // [ and ] step through the week rows.
  function jumpWeek(d: number) {
    const sections = weeksShown.map((w) => document.getElementById(`week-${w.id}`)).filter(Boolean) as HTMLElement[];
    const y = 120;
    const idx = sections.findIndex((el) => el.getBoundingClientRect().top > y + 4);
    const cur = idx < 0 ? sections.length - 1 : Math.max(0, idx - 1);
    const target = weeksShown[Math.max(0, Math.min(weeksShown.length - 1, cur + d))];
    if (!target) return;
    setOpenWeeks((o) => new Set(o).add(target.id));
    scrollToWeek(target.id);
  }

  const openLesson = lift ? lessons.find((l) => l.id === lift.lessonId) : undefined;
  const openModule = lift && openLesson?.modules.find((m) => m.id === lift.id);
  // A card in a card group: its place in the group, and the group's next card on this student's board.
  const openGroup = (() => {
    const d = openModule ? openLesson?.decks?.find((x) => x.members.includes(openModule.id)) : undefined;
    if (!d || !openModule || !openLesson) return undefined;
    const ids = d.members.filter((id) => openLesson.modules.some((m) => m.id === id));
    const i = ids.indexOf(openModule.id);
    const nm = openLesson.modules.find((m) => m.id === ids[i + 1]);
    // Once the group's done: its score and the cards that score opened, said on its last card.
    const opened = (d.paths ?? []).filter((x) => x.to).map((x) => [...lessons.flatMap((l) => l.modules), ...course.weeks, ...lessons].find((m) => m.id === x.to)?.title).filter((t): t is string => !!t);
    // A group inside it: its name on each of its cards, and its own score on its last card once it's done.
    const titleOf = (id?: string) => [...lessons.flatMap((l) => l.modules), ...course.weeks, ...lessons].find((m) => m.id === id)?.title;
    const openedBy = (ps?: { to?: string }[]) => (ps ?? []).filter((x) => x.to).map((x) => titleOf(x.to)).filter((t): t is string => !!t);
    const pt = d.parts?.find((x) => x.members.includes(openModule.id));
    const ptIds = pt ? pt.members.filter((id) => ids.includes(id)) : [];
    const part = pt ? { title: pt.title, score: pt.done && ptIds[ptIds.length - 1] === openModule.id ? pt.score : undefined, opened: openedBy(pt.paths) } : undefined;
    const parts = nm ? undefined : d.parts?.filter((x) => x.done && x.score !== undefined).map((x) => ({ title: x.title, score: x.score as number }));
    const tries = d.attempts && d.attempts > 1 ? { attempt: d.attempt ?? 1, attempts: d.attempts, counted: d.counted, average: d.average, retake: () => retakeGroup(d.id, d.title, d.average, openLesson.id) } : undefined;
    const pm = openLesson.modules.find((m) => m.id === ids[i - 1]);
    const to = (id: string) => () => setLift((l) => (l ? { ...l, id } : l));
    // Its cards are pages, turned one after another (dots, arrows, swipes): each with where it's done.
    const pages = ids.map((id) => ({ id, title: titleOf(id) ?? "", done: statusOf(id) === "done", go: to(id) }));
    // Done, on the last page, is the whole group's: pages to read count as read, pages written on are handed in. A page
    // still to answer or write on is turned to instead, with a word on what's left. (`skip`: the open page, already
    // seen to by the card itself.)
    const finish = async (skip?: string) => {
      const left: string[] = [], mark: string[] = [];
      for (const id of ids) {
        if (id === skip) continue;
        const c = openLesson.modules.find((m) => m.id === id);
        const pr = mine[id];
        // A page that keeps versions is submitted again if it changed (the server keeps the same work once).
        if (c && keepsVersions(c) && statusOf(id) === "done") { if (pr?.output?.trim() || pr?.work?.length) mark.push(id); continue; }
        if (statusOf(id) === "done") continue;
        if (c && suitOfCard(c).id === "content") mark.push(id);
        else if (pr?.output?.trim() || pr?.work?.length) mark.push(id);
        else left.push(id);
      }
      if (left.length) {
        toast(left.length === 1 ? `“${titleOf(left[0]) || "A page"}” isn’t done yet` : `${left.length} pages aren’t done yet, starting with “${titleOf(left[0]) || "this one"}”`, { icon: "layers", tone: "plain" });
        setLift((l) => (l ? { ...l, id: left[0] } : l));
        return false;
      }
      mark.forEach((id) => optimistic(id, { status: "done" }));
      const went = await Promise.all(mark.map((id) => op<{ ok?: boolean }>(courseId, { op: "setProgress", studentId, moduleId: id, status: "done" })));
      void synced();
      // (Offline, say: it stays open, with nothing lost, rather than closing as if it had gone in.)
      if (went.some((r) => r.ok === false)) { toast("It isn’t all handed in yet. Check your connection, then try again.", { icon: "x", tone: "plain" }); return false; }
      return true;
    };
    // With pages to hand in, the group's last button submits them (and asks first): Submit, then Re-submit.
    const handIns = ids.map((id) => openLesson.modules.find((m) => m.id === id)).filter((c): c is Module => !!c && keepsVersions(c));
    const submits = !handIns.length ? undefined : handIns.every((c) => mine[c.id]?.submissions?.length || statusOf(c.id) === "done") ? "Hand in again" as const : "Hand in" as const;
    return { title: d.title, index: i + 1, total: ids.length, pages, finish, submits, prev: pm ? { title: pm.title, go: to(pm.id) } : undefined, next: nm ? { title: nm.title, go: to(nm.id) } : undefined, score: d.done ? d.score : undefined, opened, part, parts, tries };
  })();
  const openWeek = openLesson && course.weeks.find((w) => w.lessons.includes(openLesson));

  /** A lesson's cards on the table (not those still on their way in). */
  const cardsOf = (l: Lesson) => l.modules.filter((m) => !held.has(m.id));
  const isSealed = (l: Lesson) => !l.shelf && !opened.has(l.id) && opening?.lessonId !== l.id && cardsOf(l).length > 0 && !cardsOf(l).some((m) => server[m.id] || local[m.id]);
  const packInfo = (l: Lesson): PackInfo => {
    const wk = course.weeks.find((w) => w.lessons.includes(l));
    return { eyebrow: wk ? wk.title.split(" · ")[0] : "Lesson", title: l.title, date: l.date ? shortDate(l.date) : undefined, count: cardsOf(l).length, tints: cardsOf(l).map((m) => suitOfCard(m).tint), cover: l.pack, opening: l.opening };
  };
  /** After Start over: the week's lessons are sealed packs again; other weeks stay opened, as they would. */
  async function resealAll() {
    const mine = new Set(resetWeek.lessons.map((l) => l.id));
    const left = new Set([...opened].filter((id) => !mine.has(id)));
    try { if (left.size) localStorage.setItem(packKey, JSON.stringify([...left])); else localStorage.removeItem(packKey); } catch {}
    setOpened(left);
    setUnsealed((u) => new Set([...u].filter((id) => !mine.has(id))));
    setFadeRow(null);
    setLocal({});
    await refresh();
  }
  function startOver() {
    // What's on screen comes from the server again at once, not after the packs close: until then Today's Play and
    // "Next" still offered cards the test had been dealt (and opening one put it back on the board).
    setLocal({});
    void refresh();
    const groups: Repack[] = [], ids = new Set<string>();
    if (!reducedMotion()) for (const l of resetWeek.lessons) {
      if (isSealed(l)) continue;
      const ms = cardsOf(l), rects = ms.map((m) => els.current.get(m.id)?.getBoundingClientRect() ?? null);
      if (!ms.length || rects.some((r) => !r) || rects[0]!.bottom < 0 || rects[0]!.top > window.innerHeight) continue;
      const z = rects[0]!.width / size.w;
      groups.push({ info: packInfo(l), faces: ms.map((m) => toCard(l, m, l.modules.indexOf(m)).front), cards: rects as DOMRect[], at: { left: rects[0]!.left, top: rects[0]!.top - 12 * z, zoom: z } });
      ids.add(l.id);
      if (groups.length >= 4) break;
    }
    if (groups.length) setResealing({ ids, groups });
    else void resealAll();
  }
  function openPack(l: Lesson, el: HTMLElement) {
    setUnsealed((u) => new Set(u).add(l.id));
    if (reducedMotion()) { setFadeRow(l.id); markOpened(l.id); return; }
    setOpening({ lessonId: l.id, from: el.getBoundingClientRect(), shown: false });
  }

  /** One lesson as a row of cards, scrolling sideways on its own when it has many. */
  const lessonRow = (l: Lesson) => {
    const isToday = l.id === current.id;
    const sealed = isSealed(l);
    const packOpening = opening?.lessonId === l.id ? opening : null;
    const ahead = !!l.date && l.date > localDay();
    const rowWidth = Math.max(l.modules.length, 1) * (size.w + 14) - 14;
    return (
      <HScroll key={l.id}>
      <div className="w-max pb-1 pt-2 sm:pb-4 sm:pt-3" style={{ paddingInline: "max(1rem, calc((100vw - 72rem) / 2 + 1rem))" }}>
      <div className="scroll-ml-6" data-row={l.id}>
        <div className="flex flex-wrap items-center gap-2 text-[13px]" style={{ maxWidth: Math.max(rowWidth, 280) }}>
          {l.shelf ? <span className="rounded-md border border-line-strong bg-white px-2 text-[12.5px] font-semibold leading-[22px]" title="Cards you keep all term">Shelf</span> : <span className="font-medium">{l.title}</span>}
          {/* Where the class is, unless its day hasn’t come yet (a course that starts next week): then it says when. */}
          {isToday && !ahead && <span className="chip h-5 bg-ok/10 text-[11px] text-ok"><span className="h-1.5 w-1.5 rounded-full bg-ok" />Today</span>}
          {l.date && (!isToday || ahead) && <span className="text-[12px] text-ink-3">{shortDate(l.date)}</span>}
          {(() => {
            const n = doneCount(l), t = countable(l).length;
            // Finished: a green count with a tick (it turns over as the last card lands; not before, while it flies back).
            const landing = !!lift?.completed && !lift.wasDone && lift.lessonId === l.id;
            return t > 0 && n === t && !landing
              ? <span className="chip h-5 gap-1 bg-ok/10 text-[11px] text-ok"><AllSetCheck key={rowDone === l.id ? "now" : "before"} size={12} delay={0.55} still={rowDone !== l.id} />{n}/{t}</span>
              : <span className="mono">{landing ? Math.max(0, n - 1) : n}/{t}</span>;
          })()}
        </div>
        {l.goal && !isToday && <p className="mt-1 text-[12.5px] text-ink-3" style={{ maxWidth: Math.min(Math.max(rowWidth, 280), 576) }}>{l.goal}</p>}
        {sealed ? (
          <div className="pt-3"><SealedPack info={packInfo(l)} size={size} onOpen={(el) => openPack(l, el)} /></div>
        ) : l.modules.length ? (
          // Cards in a card group sit together in a frame with the group's name (and score, once done).
          // (Just unsealed: hidden while the pack's cards fly to it; with Reduce motion it fades in.)
          <div className={`flex items-start gap-4 ${fadeRow === l.id ? "lp-row-in" : ""}`} style={(packOpening && !packOpening.shown) || resealing?.ids.has(l.id) ? { opacity: 0, pointerEvents: "none" } : undefined}>
            {segmentsOf(l).map((seg) => {
              const table = (
                <CardTable
                  cards={seg.cards.map((m) => toCard(l, m, l.modules.indexOf(m)))}
                  layout="row"
                  size={size}
                  gap={14}
                  idle={false}
                  draggable={false}
                  deal={!unsealed.has(l.id)}
                  hiddenId={lift?.id}
                  entering={arriving}
                  register={(id, el) => (el ? els.current.set(id, el) : els.current.delete(id))}
                  onActivate={(id, el) => open(l.id, id, el)}
                  onLockedTap={onLockedTap}
                  ariaLabel={seg.deck ? `${l.title}: ${seg.deck.title}` : l.title}
                />
              );
              if (!seg.deck) return <div key={seg.key} data-seg={seg.key}>{table}</div>;
              return (
                <div key={seg.key} data-seg={seg.key} className="rounded-[22px] border border-[#4b56a8]/25 bg-[#eef0fb]/60 px-3 pb-0.5 pt-2.5">
                  <div className="flex items-center gap-2 px-1 text-[12px]">
                    <Icon name="layers" size={12} className="text-[#4b56a8]" />
                    <span className="font-medium text-ink">{seg.deck.title}</span>
                    <span className="text-ink-3">{seg.cards.length} cards</span>
                    {seg.deck.done && (seg.deck.counted ?? seg.deck.score) !== undefined && <span className="chip h-5 bg-white text-[11px] text-[#4b56a8]">Score {seg.deck.counted ?? seg.deck.score}%</span>}
                    {seg.deck.attempts && seg.deck.attempts > 1 && (seg.deck.attempt ?? 1) > 1 && <span className="text-ink-3">Try {seg.deck.attempt} of {seg.deck.attempts}{seg.deck.counted !== undefined ? ` · ${seg.deck.average ? "average" : "best"}` : ""}</span>}
                    {seg.deck.done && seg.deck.score !== undefined && seg.deck.attempts && (seg.deck.attempt ?? 1) < seg.deck.attempts && seg.deck.counted !== 100 && (
                      <button onClick={() => retakeGroup(seg.deck!.id, seg.deck!.title, seg.deck!.average)} className="press ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] text-[#4b56a8] hover:bg-white"><Icon name="reset" size={11} /> Try again ({seg.deck.attempts - (seg.deck.attempt ?? 1)} left)</button>
                    )}
                  </div>
                  {table}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="hatch mt-5 flex items-center justify-center text-[12.5px] text-ink-3" style={{ width: size.w, height: size.h }}>No cards yet</div>
        )}
        {packOpening && (
          <PackOpening
            key={l.id}
            from={packOpening.from}
            seed={l.id}
            info={packInfo(l)}
            size={size}
            faces={cardsOf(l).map((m) => toCard(l, m, l.modules.indexOf(m)).front)}
            targets={() => cardsOf(l).map((m) => els.current.get(m.id)?.getBoundingClientRect() ?? null)}
            onReveal={() => { markOpened(l.id); setOpening((o) => (o ? { ...o, shown: true } : o)); }}
            onDone={() => setOpening(null)}
          />
        )}
      </div>
      </div>
      </HScroll>
    );
  };

  return (
    <MarksContext.Provider value={{ courseId, me: studentId, marks: state.marks ?? [], names: Object.fromEntries(course.students.map((s) => [s.id, s.name])), refresh: synced }}>
    <main data-student-page className="flex-1 overflow-x-hidden">
      {!isPreview && <ConnectionBanner needAuth={needAuth} error={error} signInHref={`/learn/${courseId}`} />}
      {isPreview && <PreviewBar courseId={courseId} studentId={studentId} students={course.students} onReset={startOver} week={resetWeek.lessons.flatMap((l) => l.modules.map((m) => m.id))} weekName={resetWeek.title.split(" · ")[0]} />}
      {resealing && <PackClosing groups={resealing.groups} size={size} onDone={async () => { await resealAll(); requestAnimationFrame(() => setResealing(null)); }} />}

      {handMode && (
      <div className="mx-auto max-w-6xl px-4 pt-8">
        <header className="rise flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-full sm:basis-auto">
            <div className="eyebrow flex items-center gap-2 whitespace-nowrap"><Avatar name={student.name} size={18} />{course.title}{course.subtitle ? ` · ${course.subtitle}` : ""} · {student.name}</div>
            <h1 className={`mt-2 font-semibold tracking-tight ${big ? "text-[30px]" : "text-[24px]"}`}>
              {handMode ? current.title : profile.horizon === "week" ? "This week" : "This term"}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Link href={`/learn/${courseId}/${studentId}/board${isPreview ? "?preview=1" : ""}`} className="btn btn-ghost press h-8"><Icon name="board" size={13} /> My board</Link>
            <InboxCenter
              courseId={courseId}
              courseTitle={course.title}
              notes={inbox.notes.map((n) => ({ ...n, cat: studentSection(n.id) })).filter((n) => n.cat !== "teacher")}
              sections={STUDENT_SECTIONS}
              muteKey="notify-off:student:v2"
              noMessages={isPreview}
              emptyText="You’re all caught up"
              onClear={inbox.clear}
              onPick={(n) => {
                // "m:<card>" or, for a reply in a discussion, "m:<card>#<reply>"; feedback "r:<card>:<when>"; answers checked "c:<card>:<when>"; a due reminder "d:<card>:soon|late".
                if (!/^[mrcd]:/.test(n.id)) return;
                const id = n.id.slice(2).split("#")[0].split(":")[0];
                setTimeout(() => {
                  const el = els.current.get(id);
                  const l = lessons.find((x) => x.modules.some((m) => m.id === id));
                  if (el && l) open(l.id, id, el);
                }, 80);
              }}
            />
            {handMode && (
              <>
                <div className="h-1.5 w-32 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={done.length} aria-valuemax={current.modules.length} aria-label="Progress">
                  <div className="h-full rounded-full bg-ok transition-[width] duration-700 ease-out" style={{ width: `${current.modules.length ? (done.length / current.modules.length) * 100 : 0}%` }} />
                </div>
                <span className="mono">{done.length}/{current.modules.length}</span>
              </>
            )}
          </div>
        </header>
      </div>
      )}

      {handMode ? (
        <div className="mx-auto max-w-6xl px-4">
          <div className="mt-6 flex items-center gap-2">
            {view === "done" && (
              <button onClick={() => setView("hand")} className="btn btn-ghost press h-8"><Icon name="back" size={13} /> Back to your hand</button>
            )}
            <span className="text-[13px] text-ink-3">
              {view === "hand"
                ? inHand.length ? "Tap a card to play it, or drag it up out of your hand. Drag sideways to rearrange." : ""
                : `${done.length} finished card${done.length === 1 ? "" : "s"}`}
            </span>
          </div>
          <div className="mt-2 flex flex-col items-stretch gap-6 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              {view === "hand" && inHand.length === 0 ? (
                <div className="flex h-[300px] flex-col items-center justify-center gap-2 text-center">
                  <AllSetCheck size={40} />
                  <span className="allset-words mt-2 text-[17px] font-medium">You’ve played every card in this lesson.</span>
                  <span className="allset-words text-[13px] text-ink-3">Nice work. Your finished cards are in the pile.</span>
                </div>
              ) : (
                <CardTable
                  key={`${current.id}-${view}`}
                  cards={(view === "hand" ? inHand : done).map((m) => toCard(current, m, current.modules.indexOf(m)))}
                  layout={profile.density === "compact" ? "grid" : "fan"}
                  size={size}
                  hiddenId={lift?.id}
                  register={(id, el) => (el ? els.current.set(id, el) : els.current.delete(id))}
                  onActivate={(id, el) => open(current.id, id, el)}
                  onPlay={view === "hand" ? (id, el) => open(current.id, id, el) : undefined}
                  onLockedTap={onLockedTap}
                  onReorder={(ids) => {
                    try {
                      localStorage.setItem(handKey, JSON.stringify(ids));
                    } catch {}
                    setOrderTick((x) => x + 1);
                  }}
                  ariaLabel="Your hand"
                />
              )}
            </div>
            <div className="flex justify-end pb-6">
              <Pile ref={pileRef} top={done[done.length - 1]} count={done.length} bump={bump} size={size} onOpen={() => setView("done")} />
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* —— The top: the course, the three places (Today, All cards, My board), and the bell —— */}
          <section data-week-edge className="mx-auto max-w-6xl px-4 pt-5">
            <StudentTop courseId={courseId} studentId={studentId} title={course.title} preview={isPreview} place={home} onPlace={goHome}>
                <Shortcuts
                  list={[
                    { keys: "n", label: "Open the next card", run: () => upNext && heroRef.current && open(upNext.lesson.id, upNext.m.id, heroRef.current), enabled: !!upNext && !lift && home === "today" },
                    { keys: "t", label: "Today", run: () => goHome("today"), enabled: !lift },
                    { keys: "a", label: "All cards", run: () => goHome("all"), enabled: !lift },
                    { keys: "b", label: "My board", run: () => router.push(`/learn/${courseId}/${studentId}/board${isPreview ? "?preview=1" : ""}`), enabled: !lift },
                    { keys: "[", label: "Previous week", run: () => jumpWeek(-1), enabled: home === "all" && weeksShown.length > 1 && !lift },
                    { keys: "]", label: "Next week", run: () => jumpWeek(1), enabled: home === "all" && weeksShown.length > 1 && !lift },
                  ]}
                  extra={[{ keys: "←", label: "Move between cards" }, { keys: "mod+enter", label: "Mark the open card done" }, { keys: "escape", label: "Close a card" }]}
                />
                <InboxCenter
                  courseId={courseId}
                  courseTitle={course.title}
                  notes={inbox.notes.map((n) => ({ ...n, cat: studentSection(n.id) })).filter((n) => n.cat !== "teacher")}
                  sections={STUDENT_SECTIONS}
                  muteKey="notify-off:student:v2"
                  noMessages={isPreview}
                  emptyText="You’re all caught up"
                  onClear={inbox.clear}
                  onPick={(n) => {
                    // "m:<card>" or, for a reply in a discussion, "m:<card>#<reply>"; feedback "r:<card>:<when>"; answers checked "c:<card>:<when>"; a due reminder "d:<card>:soon|late".
                    if (!/^[mrcd]:/.test(n.id)) return;
                    reveal(n.id.slice(2).split("#")[0].split(":")[0], (el, l, id) => open(l.id, id, el));
                  }}
                />
                {!isPreview && <AccountMenu inboxElsewhere />}
            </StudentTop>
          </section>

          <WeekList weeks={weekItems} viewing={home === "today" && viewWeek ? viewWeek : currentWeek.id} here={currentWeek.id} picked={(home === "today" ? viewLesson : null) ?? current.id} shelf={shelfLesson ? countable(shelfLesson).length || shelfLesson.modules.length : undefined}
            onPick={pickWeek} onShelf={() => { setHome("today"); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("shelf")?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" }))); }} />
          {home === "today" && (
            <>
              {/* —— Today: the one card to play now, and what else needs you —— */}
              <section className="rise mx-auto max-w-6xl px-4">
                {!upNext && !nothingYet ? (() => {
                  // Nothing left to play: a line instead of an empty card, with the day the next lesson opens when it's still to
                  // come (everything open is done, so a lesson with no day yet isn't named).
                  const at = lessons.indexOf(current), next = lessons.slice(at + 1).find((l) => l.modules.length);
                  const days = lessonDates(course), nextDay = next ? days.get(next.id)?.date : undefined;
                  const dated = days.size > 0;
                  const when = next && nextDay && nextDay > localDay() ? `${next.title} opens ${new Date(`${nextDay}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}.` : "";
                  return (
                    <div className="mt-10 sm:mt-12">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
                        <AllSetCheck size={big ? 48 : 44} />
                        <div className="allset-words min-w-0 flex-1">
                          <h1 className={`font-semibold tracking-tight ${big ? "text-[34px]" : "text-[26px] sm:text-[30px]"}`}>{dated ? "You’re all set for this week" : "You’re all set for now"}</h1>
                          <p className="mt-1 text-[15px] text-ink-2">Every card in {current.title} is done.{when ? ` ${when}` : ""}</p>
                        </div>
                        <Link href={`/learn/${courseId}/${studentId}/board${isPreview ? "?preview=1" : ""}`} className="allset-words btn btn-ghost press h-9 flex-none px-4"><Icon name="board" size={13} /> My board</Link>
                      </div>
                      <div className="mt-5 max-w-xl overflow-hidden rounded-2xl border border-line bg-white empty:hidden">
                        <NeedsYou rows skip={undefined} state={state} studentId={studentId}
                          onOpen={openFromList} />
                      </div>
                    </div>
                  );
                })() : (
                <div className="mt-8 flex flex-col items-center gap-8 sm:mt-10 sm:flex-row sm:items-center sm:gap-14">
                  <div className="flex-none">
                    {upNext ? (
                      <TiltCard
                        ref={heroRef}
                        w={narrow ? CARD_SIZE.comfortable.w : CARD_SIZE.spacious.w}
                        h={narrow ? CARD_SIZE.comfortable.h : CARD_SIZE.spacious.h}
                        label={`Up next: ${upNext.m.title}`}
                        hidden={lift?.id === upNext.m.id && !!lift.hero}
                        onClick={() => heroRef.current && open(upNext.lesson.id, upNext.m.id, heroRef.current)}
                      >
                        <CardFace m={upNext.m} big={!narrow} status={statusOf(upNext.m.id)} index={upNext.lesson.modules.indexOf(upNext.m)} total={upNext.lesson.modules.length} personal={upNext.m.personal} due={dueOf(upNext.m, now)} badge={revising(upNext.m.id) ? "Revise" : undefined} />
                      </TiltCard>
                    ) : (
                      <div className={`pop flex h-[252px] w-[180px] flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed p-4 text-center ${nothingYet ? "border-line-strong" : "border-ok/50 bg-ok/[0.04]"}`}>
                        {nothingYet ? <Icon name="layers" size={22} className="text-ink-3" /> : <StatusIcon status="done" size={24} />}
                      </div>
                    )}
                  </div>
                  <div className="w-full min-w-0 max-w-xl flex-1">
                    {nothingYet ? (
                      <div className="text-center sm:text-left">
                        <h1 className="text-[30px] font-semibold tracking-tight">No cards yet</h1>
                        <p className="mt-2 text-[15px] text-ink-2">Your teacher hasn’t added any cards. Check back soon.</p>
                      </div>
                    ) : (
                      <>
                        {/* Today as a short list: today's lesson, the card to play now if it's elsewhere, and anything
                            else that needs them (to revise, overdue, to catch up), a row each. */}
                        <h1 className={`font-semibold tracking-tight ${big ? "text-[34px]" : "text-[26px] sm:text-[30px]"}`}>Today</h1>
                        <div className="mt-4 divide-y divide-line rounded-2xl border border-line bg-white">
                          {(() => {
                            const total = countable(current).length, n = doneCount(current);
                            const todayDone = total > 0 && n >= total;
                            const here = upNext && upNext.lesson.id === current.id;
                            const play = upNext && (
                              <button onClick={() => heroRef.current && open(upNext.lesson.id, upNext.m.id, heroRef.current)} className="btn btn-dark press h-9 flex-none px-4 text-[13.5px]">
                                {revising(upNext.m.id) ? "Revise it" : statusOf(upNext.m.id) === "doing" ? "Continue" : "Play"} <Icon name="arrow" size={12} />
                              </button>
                            );
                            return (
                              <>
                                <div className="flex items-center gap-3 px-4 py-3.5">
                                  {todayDone ? <StatusIcon status="done" size={18} /> : <span className="h-[18px] w-[18px] flex-none rounded-full border-[1.5px] border-line-strong" />}
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[14.5px] font-medium">{current.title}</span>
                                    <span className="block truncate text-[12.5px] text-ink-3">{todayDone ? "Today’s lesson is done" : here ? `${nextReason === "Up next" ? "Next" : nextReason}: ${upNext.m.title}` : "Today’s lesson"}</span>
                                  </span>
                                  <span className="mono flex-none text-[12px]">{n}/{total}</span>
                                  {here && play}
                                  {!here && !todayDone && playable(current)[0] && (
                                    <button onClick={() => { const mid = playable(current)[0].id; reveal(mid, (el) => open(current.id, mid, el), heroRef.current); }} className="btn btn-ghost press h-9 flex-none px-3 text-[13px]">Start <Icon name="arrow" size={12} /></button>
                                  )}
                                </div>
                                {upNext && !here && (
                                  <div className="px-4 py-3.5">
                                    <div className="flex items-center gap-3">
                                      <span className={`h-[18px] w-[18px] flex-none rounded-full border-[1.5px] ${revising(upNext.m.id) || dueOf(upNext.m, now)?.tone === "late" ? "border-warn" : "border-line-strong"}`} />
                                      <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[14.5px] font-medium">{upNext.m.title}</span>
                                        <span className={`block truncate text-[12.5px] ${revising(upNext.m.id) || dueOf(upNext.m, now)?.tone === "late" ? "text-warn" : "text-ink-3"}`}>{nextReason} · {upNext.lesson.title}</span>
                                      </span>
                                      {play}
                                    </div>
                                    {revising(upNext.m.id) && mine[upNext.m.id]?.review?.text && <p className="mt-2 pl-[30px] text-[13px] leading-relaxed text-ink-2">Your teacher: “<InlineText text={mine[upNext.m.id]!.review!.text!} />”</p>}
                                  </div>
                                )}
                                {!upNext && <p className="px-4 py-3 text-[13px] text-ink-2">Every card is done. Your work is on My board.</p>}
                              </>
                            );
                          })()}
                          <NeedsYou rows skip={upNext?.m.id} state={state} studentId={studentId}
                            onOpen={openFromList} />
                        </div>
                      </>
                    )}
                  </div>
                </div>
                )}
                <div className="mt-10 border-t border-line" />
              </section>
              {/* Today's lesson, its cards in a row; under it, any other lesson with a card open for you now: one you've
                  started, one your answers dealt you, one to revise or overdue, or where the card to play next is. */}
              {/* This week's lessons (or the week picked on the left), then any other lesson with a card open for you
                  now, then the Shelf. */}
              {(() => {
                const shown = weeksShown.find((w) => w.id === viewWeek && w.id !== currentWeek.id);
                const week = shown ?? currentWeek;
                const rows = week.lessons.filter((l) => l.modules.length || l.id === current.id);
                const others = shown ? [] : lessons.filter((l) => !rows.some((x) => x.id === l.id) && (upNext?.lesson.id === l.id || l.modules.some((m) => openForYou(m))));
                return (
                  <div className="space-y-1 pb-16 pt-2 sm:space-y-2">
                    <div className="mx-auto max-w-6xl px-4"><WeekChips weeks={weekItems} viewing={week.id} onPick={pickWeek} /></div>
                    {shown && (
                      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 pt-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{shown.title.split(" · ")[0]}</span>
                        <button onClick={() => { setViewWeek(null); setViewLesson(null); window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }); }} className="btn btn-ghost press h-7 px-2.5 text-[12px]"><Icon name="back" size={12} /> Back to this week</button>
                      </div>
                    )}
                    {rows.map(lessonRow)}
                    {others.map(lessonRow)}
                    {shelfLesson && <div id="shelf" className="scroll-mt-20 pt-2">{lessonRow(shelfLesson)}</div>}
                  </div>
                );
              })()}
            </>
          )}

          {home === "all" && (
          <>

          {/* —— Week navigator —— */}
          {weeksShown.length > 1 && (
            <WeekNav
              className="top-0 mt-8"
              weeks={weeksShown.map((w) => {
                // Counted the way each lesson counts its cards (a path's versions once), so the totals agree.
                return { id: w.id, label: w.title.split(" · ")[0], done: w.lessons.reduce((n, l) => n + doneCount(l), 0), total: w.lessons.reduce((n, l) => n + countable(l).length, 0), current: w.lessons.some((l) => l.id === current.id) };
              })}
              onPick={(id) => {
                setOpenWeeks((o) => new Set(o).add(id));
                scrollToWeek(id);
              }}
            />
          )}

          <div className="mt-6 space-y-4 pb-16 sm:space-y-8">
            {weeksShown.map((week, at) => {
              const ms = week.lessons.flatMap((l) => l.modules);
              const finished = ms.length > 0 && ms.every((m) => statusOf(m.id) === "done");
              const isNow = week.lessons.some((l) => l.id === current.id);
              const folded = finished && !isNow && !openWeeks.has(week.id);
              return (
                <section key={week.id} id={`week-${week.id}`} aria-label={week.title} className="scroll-mt-20">
                  {/* (Versions of a week come after the same days.) */}
                  {at > 0 && week.breakBefore && weeksShown[at - 1].breakBefore?.from !== week.breakBefore.from && (
                    <p data-no-class className="mx-auto mb-4 flex max-w-6xl items-center gap-3 px-4 text-[13px] text-ink-3 sm:mb-8"><span className="h-px flex-1 bg-line" />No class · {dayRange(week.breakBefore.from, week.breakBefore.to)}<span className="h-px flex-1 bg-line" /></p>
                  )}
                  <div className="mx-auto flex max-w-6xl items-center gap-3 px-4">
                    {/* The week tabs above already say "Week 1": the heading is the week's own name, when it has one. */}
                    <h2 className={`text-[13px] font-medium ${isNow ? "text-ink" : "text-ink-2"}`}>{week.title.split(" · ").slice(1).join(" · ") || week.title}</h2>
                    {finished && !isNow && (
                      <button onClick={() => setOpenWeeks((o) => { const n = new Set(o); if (n.has(week.id)) n.delete(week.id); else n.add(week.id); return n; })} className="btn btn-quiet press h-6 px-2 text-[11.5px]">
                        {folded ? "Show cards" : "Fold"}
                      </button>
                    )}
                  </div>
                  {folded ? (
                    <div className="mx-auto max-w-6xl px-4">
                      <button
                        onClick={() => setOpenWeeks((o) => new Set(o).add(week.id))}
                        className="group mt-3 flex items-center gap-5 rounded-2xl p-2 text-left"
                        aria-label={`${week.title}: all ${ms.length} cards done. Show cards`}
                      >
                        <span className="relative block h-[119px] w-[85px] flex-none">
                          {[2, 1, 0].map((i) => (
                            <span key={i} className="absolute inset-0 transition-transform duration-500 ease-[var(--ease-spring)]"
                              style={{ transform: `translate(${i * 4}px, ${i * -3}px) rotate(${(i - 1) * 4}deg)`, zIndex: 3 - i }}>
                              <span className="block h-[252px] w-[180px] origin-top-left scale-[0.4722]">
                                <CardFace m={ms[Math.min(i, ms.length - 1)]} status="done" />
                              </span>
                            </span>
                          ))}
                        </span>
                        <span>
                          <span className="flex items-center gap-1.5 text-[14px] font-medium"><StatusIcon status="done" size={14} /> All {ms.length} cards done</span>
                          <span className="mt-1 block text-[12.5px] text-ink-3 group-hover:text-ink-2">{week.lessons.map((l) => l.title).join(" · ")} · Show cards</span>
                        </span>
                      </button>
                    </div>
                  ) : (
                    // One row per lesson: a week's lessons stack, each scrolling sideways on its own when it has many cards.
                    <div className="mt-1 space-y-1 sm:space-y-2">
                        {week.lessons.map(lessonRow)}
                    </div>
                  )}
                </section>
              );
            })}
            {shelfLesson && <section id="shelf" aria-label="Shelf" className="scroll-mt-20">{lessonRow(shelfLesson)}</section>}
          </div>
          </>
          )}
        </>
      )}

      {burst && <Burst key={burst.key} seed={burst.key} x={burst.x} y={burst.y} colors={burst.colors} onDone={() => setBurst(null)} />}

      {!isPreview && <BackCloses name="card" restore={restoring} value={lift?.open ? lift.id : null} onBack={() => close()} />}
      {lift && openModule && (
        <Lift
          from={lift.from}
          open={lift.open}
          source={lift.el}
          landingSource={() => (lift.completed && !handMode ? els.current.get(lift.id) ?? null : null)}
          label={openModule.title}
          wide={full ? "lg:max-w-none" : undefined}
          onBackdrop={() => close()}
          landing={() => {
            if (lift.completed && handMode && pileRef.current) return pileRef.current.getBoundingClientRect();
            // Not finished (Later, ✕, Esc): rewind into where it came from, the card or the button that opened it.
            if (!lift.completed) return lift.el?.isConnected ? lift.el.getBoundingClientRect() : lift.from;
            return els.current.get(lift.id)?.getBoundingClientRect() ?? null;
          }}
          // Finished for the first time: as it lands in its place, it bursts (as if it hit the table).
          onLand={() => {
            if (!lift.completed || lift.wasDone) return;
            const target = handMode ? pileRef.current : els.current.get(lift.id);
            const r = target?.getBoundingClientRect();
            if (r) setBurst({ x: r.left + r.width / 2, y: r.top + r.height / 2, colors: [suitOfCard(openModule).tint, "#247b46", "#f2c94c", "#1b1b1a"], key: Date.now() });
            // The last card of its lesson: the lesson's cards hop one after another, like a hand being squared up.
            const l = lessons.find((x) => x.id === lift.lessonId);
            const ids = l && !handMode ? countable(l).map((m) => m.id) : [];
            if (ids.length && ids.every((id) => id === lift.id || statusOf(id) === "done")) {
              rowDoneAt.current = { id: l!.id, at: clock() };
              setRowDone(l!.id);
            }
          }}
          onGone={() => {
            if (lift.completed && handMode) setBump((b) => b + 1);
            setLift(null);
            // Cards this one dealt fly into place now that it's closed (after the board redraws with them).
            const queued = toDeal.current.splice(0);
            if (queued.length) {
              // A lesson just finished: its row has its moment first (it hops, its count turns into a tick), then the
              // cards it opened are dealt.
              const just = !!rowDoneAt.current && clock() - rowDoneAt.current.at < 3000;
              dealHeld(queued, just ? 1500 : 250);
            }
          }}
        >
          <CardDetail
            key={openModule.id}
            group={openGroup}
            courseId={courseId}
            lessonId={lift.lessonId}
            studentId={studentId}
            module={openModule}
            progress={mine[openModule.id]}
            peerWork={state.peerWork?.[openModule.id]}
            peersWaiting={state.peersWaiting?.[openModule.id]}
            posts={state.posts}
            students={course.students}
            connectors={connectors}
            big={big}
            full={full}
            onFull={setFull}
            onClose={close}
            onChanged={synced}
            optimistic={(patch) => optimistic(openModule.id, patch)}
            course={course}
            lesson={openLesson!}
            weekTitle={openWeek?.title ?? ""}
            mine={mine}
          />
        </Lift>
      )}
    </main>
    </MarksContext.Provider>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <p className="flex flex-1 items-center justify-center p-10 text-ink-2">{children}</p>;
}

/** A one-time, dismissible tip about the less obvious ways to move around. */
