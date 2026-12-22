"use client";
// zoom-safe: swipes only compare pointer distances with a few pixels. (See lib/zoom.ts.)

import { callName } from "@/lib/callname";
import { OUTPUT_MAX, RESPONSE_MAX } from "@/lib/limits";
import { Stamp } from "../Stamp";
import { MathText, hasMath } from "../MathText";
import { useEffect, useRef, useState } from "react";
import { EarlierFeedback } from "../FeedbackHistory";
import { useDropGuard } from "@/lib/filedrop";
import { op } from "@/lib/client";
import type { ConnectorInfo } from "@/lib/connectors/types";
import { useShortcuts } from "@/lib/shortcuts";
import { asked, dueOf, isOpen, optionOrder, gradedOf, scoredOf, isFree, isVote, unchecked } from "@/lib/grading";
import { toast } from "@/lib/toast";
import { setLeaveCheck } from "@/lib/leave";
import { attaching } from "@/lib/attaching";
import { StartedNote } from "@/components/cards/StartedNote";
import { Corners } from "@/components/teacher/CardLookMenu";
import { ANY_TRIES, triesFor } from "@/lib/branching";
import { TYPE_META, suitOfCard } from "@/lib/ui";
import { isNote, faceLabel, faceMeta, faceOf, familyOf, keepsVersions, kindOf, openPage, sharedDoc, writesOwn } from "@/lib/kinds";
import { ask } from "../Confirm";
import { docKey, groupFor, groupingOf, roleOn } from "@/lib/shared";
import { SharedDoc } from "../SharedDoc";
import { RichBodyEditor } from "../teacher/RichBodyEditor";
import { DocNotes } from "./DocNotes";
import { videoEmbed } from "@/lib/media";
import type { AnswerValue, Attachment, Course, Lesson, Module, PeerWork as PeerWorkT, Post, Progress, Question, Student } from "@/lib/types";
import { MediaView } from "../cards/Media";
import { GoogleCopyContext } from "../cards/GoogleFrame";
import { ownCopyIn } from "@/lib/media";
import { Icon, StatusIcon } from "../Icon";
import { ToolTray } from "../ToolTray";
import { WallBoard } from "../WallBoard";
import { AiNote } from "../AiNote";
import { CodeRun } from "../CodeBlock";
import { codeKey, pythonIn } from "@/lib/code";
import { CardForm } from "./CardForm";
import { FileAnswer, FileLink } from "./FileAnswer";
import { AllSetCheck } from "./AllSetCheck";
import { OpenedCards } from "./OpenedCards";
import { Checklist, HighlightableText, Playlist, Prompts, promptsToText, ReviewNote, UpdatesNote } from "./CardExtras";
import { RichText } from "../RichText";
import { isRich, plainText } from "@/lib/markdown";
import { WorkComposer } from "./WorkComposer";
import { CardShow } from "../CardShow";
import { FeedThread, OpeningPost, PageView, PeerWork, PostFirst } from "./PeerWork";
import { AsWas } from "../AsWas";

const WORK_TYPES = new Set(["explore", "practice", "submit", "reflect", "selfcheck"]);

export interface DetailProps {
  courseId: string;
  lessonId: string;
  studentId: string;
  module: Module;
  progress?: Progress;
  /** Classmates' handed-in work on this card (when the card shares it and this student has handed in). */
  peerWork?: PeerWorkT[];
  /** A discussion where you post first: how many have posted, before yours is in. */
  peersWaiting?: { n: number; names: string[] };
  posts: Post[];
  students: Student[];
  connectors: ConnectorInfo[];
  big: boolean;
  /** The card fills the window (the student pressed Full screen), and its writing box with it. */
  full?: boolean;
  onFull?: (v: boolean) => void;
  /** Closes the card; not finished, it saves what's written first and stays open if that fails (force: close anyway). */
  onClose: (completed?: boolean, force?: boolean) => void;
  onChanged: () => void;
  optimistic: (patch: Partial<Progress>) => void;
  course: Course;
  lesson: Lesson;
  weekTitle: string;
  mine: Record<string, Progress>;
  /** The card is one of a card group's: where it sits, and the group's next card to go to (none on the last). */
  group?: { title: string; index: number; total: number; next?: { title: string; go: () => void }; prev?: { title: string; go: () => void };
    /** The group's cards as pages, in order: each one's title, whether it's done, and how to turn to it. */
    pages?: { id: string; title: string; done: boolean; go: () => void }[];
    /** The group's Done: every page seen to at once (false: a page is left, and it's been turned to). */
    finish?: (skip?: string) => Promise<boolean>;
    /** The group has pages to hand in: its last button says this (and asks first). */
    submits?: "Hand in" | "Hand in again"; score?: number; opened?: string[]; part?: { title: string; score?: number; opened: string[] }; parts?: { title: string; score: number }[];
    /** A group with tries: which try this is, how many, the best score so far, and how to start the next. */
    tries?: { attempt: number; attempts: number; counted?: number; average?: boolean; retake?: () => void } };
}

/** The time now (for how long the hand-in fill has run). */
const clock = () => Date.now();

/** A card's "started" on its way to the server: what's saved after it waits for it, so a page turned past quickly is
 *  never put back to started by its own opening arriving late. */
const opening = new Map<string, Promise<unknown>>();
/** Near the limit, how much is left; past it, how much is over (in red: it won't save or hand in until it's shorter). */
function LengthLeft({ n, max }: { n: number; max: number }) {
  if (n < max * 0.9) return null;
  const over = n > max;
  return <p className={`mt-1.5 text-[12.5px] ${over ? "text-bad" : "text-ink-3"}`}>{over ? `${(n - max).toLocaleString("en-US")} characters too long: shorten it to save and hand it in` : `${(max - n).toLocaleString("en-US")} characters left`}</p>;
}
/** This page, and the order of its saves of a student's writing: the server ignores one that arrives after a later one. */
const TAB = Math.random().toString(36).slice(2, 10);
let saveSeq = 0;
/** The cards open on this page, by id: puts writing into its box (Use mine, pressed after the card was closed, or
 *  closed and opened again). */
const boxes = new Map<string, (w: Writing) => void>();
type Writing = { output: string; responses: string[] };
/** The page of a card group turned to last, so the next one slides in from the side it was turned to. */
let lastPage: { group: string; index: number } | null = null;
/** Typing somewhere: arrow keys and swipes are the text's, not for turning pages. */
const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true], [contenteditable=''], .ProseMirror, .cm-editor");

/** What's looked at comes first, in the teacher's order: pictures, videos, and links that play here. */
const shown = (a: Attachment) => a.kind === "image" || a.kind === "video" || (a.kind === "link" && !!videoEmbed(a.url));

/** What's on the card once it's lifted out of the hand. */
export function CardDetail(p: DetailProps) {
  const { module: m } = p;
  // In a card group the cards are pages: ← → and swipes turn them; a page slides in from the side it was turned to.
  const [turn] = useState<"next" | "prev" | null>(() => (p.group && lastPage?.group === p.group.title && lastPage.index !== p.group.index ? (p.group.index > lastPage.index ? "next" : "prev") : null));
  const pageAt = p.group ? `${p.group.title}\n${p.group.index}` : "";
  useEffect(() => { if (p.group) lastPage = { group: p.group.title, index: p.group.index }; }, [pageAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const submitRef = useRef<() => unknown>(() => undefined);
  const meta = TYPE_META[m.type];
  // A discussion: a thread. What the teacher wrote is its opening post (not words on yours), each page is a post.
  const discussion = faceOf(m) === "discussion";
  // A card they didn't get, there only to give feedback on classmates' pages: nothing of their own to write or hand in.
  const reviewing = !!m.reviewOnly;
  // A Page with words to start from: their own, written as formatted text.
  const personal = writesOwn(m) && !discussion && !reviewing;
  // A Page a group (or the class) writes together, live.
  const shared = sharedDoc(m) && !reviewing;
  // A discussion: yours is posted among the others (right away, or once you've posted if you post first).
  const open = (openPage(m) || discussion) && !shared;
  const start = m.start ?? "";
  const sendNow = useRef<(() => Promise<unknown>) | null>(null);
  const [rewriting, setRewriting] = useState(false);
  const sharedKey = shared ? docKey(p.course, m, p.studentId) : null;
  // A group copy whose groups come from a sign-up poll: that poll (to pick a group on, before writing).
  const pollFor = m.grouping?.startsWith("gs-") ? p.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).find((x) => `gs-${x.id}` === m.grouping && x.signup) : undefined;
  const [output, setOutput] = useState(p.progress?.output ?? (personal ? start : ""));
  // A page the teacher started, not changed yet: a line in the box says so, and goes at the first change (then it's
  // simply theirs).
  const [openedUntouched] = useState(() => !!start.trim() && (p.progress?.output ?? start).trim() === start.trim());
  const teacherNote = openedUntouched && output.trim() === start.trim();
  // (Whether the folded question is open; see `folds`.)
  const [unfolded, setUnfolded] = useState(false);
  const prompts = m.prompts?.filter((x) => x.trim()) ?? [];
  const [responses, setResponses] = useState<string[]>(p.progress?.responses ?? []);
  const checklist = m.checklist?.filter((x) => x.trim()) ?? [];
  const [checks, setChecks] = useState<number[]>(p.progress?.checks ?? []);
  const [highlights, setHighlights] = useState(p.progress?.highlights ?? []);
  const [watched, setWatched] = useState<string[]>(p.progress?.watched ?? []);
  // The writing last sent to the server (null after a failed save), and whether "Done" is waiting on the server.
  const [savedText, setSavedText] = useState<string | null>(p.progress?.output ?? (personal ? start : ""));
  /** Whether the last save of their writing worked (closing without finishing waits for it). */
  const lastSent = useRef<Promise<boolean>>(Promise.resolve(true));
  // Saves of this card's writing still on their way to the server.
  const [inFlight, setInFlight] = useState(0);
  // Something written here has been saved: the line at the bottom says Saved from then on (Saving… while it goes).
  const [savedOnce, setSavedOnce] = useState(false);
  // Bumped when a save fails, so unsaved writing is tried again a little later without more typing.
  const [retry, setRetry] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const mustWatch = (m.playlist ?? []).filter((x) => !x.optional);
  const [now] = useState(() => Date.now());
  const due = p.progress?.status === "done" ? undefined : dueOf(m, now);
  const review = p.progress?.review;
  const kind = kindOf(m);
  // Only a Q&A card has a box to write in. A Content card is to take in (it gets a plain Done button), and a Choice
  // card is done once it's answered.
  const hasOutput = (!!meta.outputLabel && kind === "answer" && !shared && !reviewing) || personal;
  // Python in the answer (found, not marked): the box turns into a code box and gets a Run button.
  const code = hasOutput && !personal ? pythonIn(output) : "";
  // Writing in boxes of its own (a Page of prompts): what the card says folds in full screen too.
  const plainBox = hasOutput && !personal && !discussion && !open && !code;
  // Full screen is for writing: what the card says folds to one line over the page (a press opens it again).
  const folds = !!p.full && (personal || shared || plainBox) && !m.choice;
  // The Python on their own page (a ```python block, or lines that read as Python): run it under the page.
  const pageCode = personal && !m.choice ? pythonIn(output) : "";
  const doneOnly = familyOf(kind) === "content" && !personal && !shared && !reviewing;
  // A vote or a multiple-choice answer is the whole response: no recording or file box under it.
  const showWork = WORK_TYPES.has(m.type) && !m.choice && kind !== "choice" && !shared && !reviewing;
  // Recordings and files handed in on the student's other cards, to use again here (their best take, for feedback).
  const earlierTakes = showWork ? p.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).flatMap((x) => (x.id === m.id ? [] : (p.mine[x.id]?.work ?? []).filter((w) => w.kind !== "link").map((w) => ({ from: x.title, work: w })))).reverse().slice(0, 20) : [];
  const skills = (m.skills ?? []).map((id) => p.course.skills?.find((s) => s.id === id)?.name).filter(Boolean);
  const starred = !!p.progress?.starred;
  // When this card is one of several paths, the others, side by side.
  const paths = m.choice ? p.lesson.modules.filter((x) => x.choice?.slot === m.choice!.slot) : [];
  // Handed in: done, or waiting only on comments to classmates (the card then isn't done for the student yet).
  const handed = p.progress?.status === "done" || !!p.progress?.handedIn;
  // A page with no tries left (the teacher's Access → Due): it reads as it was handed in, until a revision is asked for.
  const triesN = triesFor(m), subsN = p.progress?.submissions?.length ?? (handed ? 1 : 0);
  // (A revision asked for after the last hand-in opens one more.)
  const lastAt = p.progress?.submissions?.at(-1)?.at ?? p.progress?.handedAt ?? 0;
  const revisingNow = review?.verdict === "revise" && review.at > lastAt;
  const spent = keepsVersions(m) && !reviewing && handed && !revisingNow && subsN >= triesN && triesN < ANY_TRIES;
  const posted = (open && handed && !rewriting) || spent;
  // Revising their own writing: the teacher's words sit right above the box, where the rewriting happens.
  const kb = useKeyboardInset();
  const revisingHere = revisingNow && !m.choice && !posted && (hasOutput || personal);
  // (Feedback posted in a discussion's thread is read there, as the teacher's reply; a revision asked for is shown here too.)
  const reviewEl = review && !m.choice && !(review.thread && review.verdict !== "revise" && review.grade === undefined && !review.levels)
    ? <ReviewNote review={review.thread && review.verdict !== "revise" ? { ...review, text: "Your teacher’s words are their reply under your post, below.", attachments: undefined } : review} note={!review.thread && isNote(p.progress)} big={p.big} skills={p.course.skills} levels={p.course.levels} grading={m.grade} />
    : null;
  // Their own copy of a Google file the card hands out goes into their work, and shows by the card's file (GoogleFrame's
  // CopyBox), not again among their files. Once posted, it's there to read.
  const copyHandIn = showWork ? {
    work: p.progress?.work ?? [],
    ...(posted ? {} : {
      add: async (a: Omit<Attachment, "id">) => {
        const r = await op<{ ok: boolean }>(p.courseId, { op: "addWork", studentId: p.studentId, moduleId: m.id, attachment: a });
        if (r.ok !== false) p.onChanged();
        return r.ok !== false;
      },
      remove: async (workId: string) => {
        await op(p.courseId, { op: "removeWork", studentId: p.studentId, moduleId: m.id, workId });
        p.onChanged();
      },
    }),
  } : null;
  const copyIds = new Set(showWork ? (m.attachments ?? []).map((a) => ownCopyIn(a, p.progress?.work ?? [])?.id).filter((x): x is string => !!x) : []);
  const filesShown = (p.progress?.work ?? []).filter((w) => !copyIds.has(w.id));
  // (Their own Page asks first, as its Submit button does; in a card group, the group's last button submits.)
  useShortcuts([{ keys: "mod+enter", label: keepsVersions(m) ? "Hand in" : "Mark done", run: () => (keepsVersions(m) && !reviewing ? void submitRef.current() : save("done")), enabled: hasOutput && !m.choice && !handed && !p.group }]);

  async function star() {
    const r = await op<{ ok: boolean; error?: string }>(p.courseId, { op: "star", studentId: p.studentId, moduleId: m.id, starred: !starred });
    if (!r.ok) return toast(r.error ?? "Couldn’t star", { icon: "star", tone: "plain" });
    p.optimistic({ starred: !starred });
    p.onChanged();
    toast(starred ? "Unstarred" : "Starred: find it under Starred at the top of your board", { icon: "star" });
  }


  const body = p.big ? "text-[17px]" : "text-[15px]";

  // Opening a card counts as starting it.
  useEffect(() => {
    if (!p.progress || p.progress.status === "todo") {
      p.optimistic({ status: "doing" });
      const started = op(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, status: "doing" });
      opening.set(m.id, started.catch(() => undefined));
      void started.then(p.onChanged);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id]);

  // Cards that ask for work can't be marked done empty. Reading cards (optional thoughts) can.
  const needsAnswer = ["explore", "practice", "submit", "reflect"].includes(m.type) && !m.questions?.length;
  const [nudge, setNudge] = useState(0);
  const untouched = personal && output.trim() === start.trim();
  const written = untouched ? false : prompts.length ? responses.some((r) => r?.trim()) : !!output.trim();
  const shake = (el: Element | null) =>
    el?.animate([{ transform: "translateX(0)" }, { transform: "translateX(-6px)" }, { transform: "translateX(5px)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }], { duration: 380, easing: "ease-out" });

  function toggleCheck(i: number) {
    const next = checks.includes(i) ? checks.filter((x) => x !== i) : [...checks, i].sort((a, b) => a - b);
    setChecks(next);
    p.optimistic({ checks: next });
    op(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, checks: next }).then(p.onChanged);
  }

  async function handInShared() {
    if (attaching() > 0) return void toast("A file is still uploading. Hand it in once it’s added.", { icon: "upload", tone: "plain" });
    // Handed in for the whole group: said first, by name (it can't be taken back by one of them alone).
    if (m.writers === "group") {
      const g = groupFor(p.course, m, p.studentId);
      // (No groups set: the class isn't one group to hand in for.)
      const others = (g && g.id !== "all" ? g.studentIds : []).filter((id) => id !== p.studentId).map((id) => { const n = p.students.find((x) => x.id === id)?.name; return n ? callName(n, p.students) : undefined; }).filter((x): x is string => !!x);
      if (others.length && !(await ask({ title: `Hand in “${m.title}” for all ${others.length + 1} of you?`, body: `${others.length > 1 ? `You, ${others.slice(0, -1).join(", ")} and ${others.at(-1)}` : `You and ${others[0]}`} get it handed in together, as it is now. Your teacher reads this version.`, confirm: "Hand in for all" }))) return;
    }
    setFinishing(true);
    const filling = startFill();
    // The words just typed first: what is handed in is what is on the screen.
    await sendNow.current?.();
    const r = await op<{ ok?: boolean; error?: string; handedIn?: number }>(p.courseId, { op: "handInShared", studentId: p.studentId, moduleId: m.id });
    setFinishing(false);
    if (r.ok === false) { setFill(""); return toast(r.error ?? "Couldn’t hand it in", { icon: "x", tone: "plain" }); }
    p.optimistic({ status: "done" });
    await p.onChanged();
    if (filling) await new Promise<void>((done) => endFill(done));
    if (!m.peers) p.onClose(true);
    else setFill("");
    if (!filling || m.writers === "class") toast(m.writers === "group" && (r.handedIn ?? 1) > 1 ? `Handed in “${m.title}” for your group` : m.writers === "class" ? `Done: “${m.title}”` : `Handed in “${m.title}”`);
  }

  // Their own Page or Worksheet keeps every hand-in (lib/kinds keepsVersions): Hand in, then Hand in again, asked first.
  // One action, one word: work for the teacher is handed in (never "submitted"); a discussion post is posted.
  const versioned = keepsVersions(m) && !reviewing;
  const submissions = p.progress?.submissions ?? [];
  // Handing in (not Done, not Post): the button fills with green while it goes, then says Handed in before the card closes.
  const doneText = versioned ? (handed || submissions.length ? (!revisingNow && triesN > 1 && triesN < ANY_TRIES ? `Hand in again (${Math.max(0, triesN - submissions.length)} left)` : "Hand in again") : "Hand in") : doneOnly ? (handed ? "Done" : meta.doneLabel) : review?.verdict === "revise" ? "Hand in again" : open ? "Post" : personal || (shared && m.writers === "group") ? "Hand in" : shared ? "Done" : meta.doneLabel;
  const handsIn = /^Hand in/.test(doneText);
  const [fill, setFill] = useState<"" | "go" | "done">("");
  const fillFrom = useRef(0);
  const startFill = (always = false) => { if (!handsIn && !always) return false; fillFrom.current = clock(); setFill("go"); return true; };
  /** Once it's in: wait for the green to reach the end, show Handed in, then go on. */
  const endFill = (then: () => void) => {
    setTimeout(() => { setFill("done"); setTimeout(then, 950); }, Math.max(0, 700 - (clock() - fillFrom.current)));
  };
  /** Undo a hand-in just made: the version goes (the teacher hasn't opened it yet). */
  async function undoHandIn(versions: number) {
    // (versions: how many there were then, so a version handed in since, in another tab, isn't the one taken back.)
    const r = await op<{ ok?: boolean; error?: string }>(p.courseId, { op: "removeSubmission", studentId: p.studentId, moduleId: m.id, submissionId: "last", versions });
    if (r.ok === false) toast(r.error ?? "Couldn’t take it back", { icon: "x", tone: "plain" });
    else toast(`Taken back. “${m.title}” isn’t handed in now.`, { icon: "reset", tone: "plain" });
    await p.onChanged();
  }
  // What's typed in the box this moment (for Use mine, after a clash with another device).
  const typedNow = useRef({ output, responses });
  useEffect(() => { typedNow.current = { output, responses }; });
  useEffect(() => {
    const put = (w: Writing) => { setOutput(w.output); setResponses(w.responses); };
    boxes.set(m.id, put);
    return () => { if (boxes.get(m.id) === put) boxes.delete(m.id); };
  }, [m.id]);
  /** Their own writing put back after a clash: into the card if it's open, else saved straight onto it. */
  async function putMineBack(mine: Writing, over: string): Promise<void> {
    const put = boxes.get(m.id);
    if (put) return put(mine);
    const again = (was: string) => ({ label: "Use mine", run: () => void putMineBack(mine, was) });
    const r = await op<{ ok?: boolean; error?: string; conflict?: boolean; output?: string }>(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, output: prompts.length ? promptsToText(prompts, mine.responses) : mine.output, ...(prompts.length ? { responses: mine.responses } : {}), was: over, tab: TAB, seq: ++saveSeq });
    if (r.ok === false) toast(r.conflict ? `“${m.title}” was changed on another device again.` : `Your writing on “${m.title}” isn’t saved yet.`, { icon: "x", tone: "plain", stay: true, action: again(r.output ?? over) });
    else toast(`Your writing is back on “${m.title}”`);
    await p.onChanged();
  }
  function save(status?: "done", stay = false) {
    // A file still uploading into this work: handed in now, it would be left out. Wait for it.
    if (status === "done" && attaching() > 0) {
      toast("A file is still uploading. Hand it in once it’s added.", { icon: "upload", tone: "plain" });
      return;
    }
    if (status === "done" && mustWatch.some((x) => !watched.includes(x.id))) {
      toast(`Watch the ${mustWatch.filter((x) => !watched.includes(x.id)).length} remaining video${mustWatch.filter((x) => !watched.includes(x.id)).length === 1 ? "" : "s"} first`, { icon: "video", tone: "plain" });
      const el = document.getElementById("playlist");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      shake(el);
      return;
    }
    if (status === "done" && checklist.length && checks.length < checklist.length) {
      toast(`Tick the last ${checklist.length - checks.length === 1 ? "step" : `${checklist.length - checks.length} steps`} on the checklist first`, { icon: "check", tone: "plain" });
      const el = document.getElementById("checklist");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      shake(el);
      return;
    }
    if (status === "done" && needsAnswer && !written && !(p.progress?.work?.length)) {
      setNudge((n) => n + 1);
      toast(personal && output.trim() ? "Write something on the page first" : "Write your answer or add a recording first", { icon: "practice", tone: "plain" });
      const el = document.getElementById(prompts.length ? `prompt-${Math.max(0, responses.findIndex((r) => !r?.trim()))}` : "output");
      el?.focus();
      shake(el);
      return;
    }
    const text = prompts.length ? promptsToText(prompts, responses) : output;
    // Too long to keep: nothing is cut, so it isn't saved or handed in until it's shorter (the box says by how much).
    if (text.length > OUTPUT_MAX || responses.some((r) => (r ?? "").length > RESPONSE_MAX)) {
      if (status) { toast("It’s too long to hand in. Shorten it first.", { icon: "x", tone: "plain" }); shake(document.getElementById("output")); }
      return Promise.resolve(false);
    }
    const patch = prompts.length ? { output: text, responses } : { output: text };
    // (What this page last had from the server: if another device or tab has saved newer writing since, the server
    // says so rather than this older copy being saved over it.)
    const was = savedText ?? p.progress?.output ?? "";
    const statusWas = p.progress?.status, responsesWas = p.progress?.responses;
    // Not saved: the page goes back to knowing only what the server has, so what's written here counts as not saved yet
    // (and is saved again, a little later, once it can be).
    const notSaved = (status?: "done") => p.optimistic({ output: was, ...(prompts.length ? { responses: responsesWas } : {}), ...(status ? { status: statusWas ?? "doing" } : {}) });
    p.optimistic(status ? { ...patch, status } : patch);
    setSavedText(text);
    setInFlight((n) => n + 1);
    const sent = (opening.get(m.id) ?? Promise.resolve()).then(() => op<{ ok?: boolean; error?: string; conflict?: boolean; output?: string; responses?: string[] }>(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, ...patch, status, was, tab: TAB, seq: ++saveSeq }));
    void sent.finally(() => setInFlight((n) => n - 1));
    // Newer writing from another device: shown here now, and what was typed here can be put back (Use mine).
    const conflict = (r: { conflict?: boolean; output?: string; responses?: string[] }) => {
      if (!r.conflict || typeof r.output !== "string") return false;
      // (What's in the box now, words typed while the save was on its way included.)
      const mine = { ...typedNow.current };
      setOutput(r.output);
      if (r.responses) setResponses(r.responses);
      setSavedText(r.output);
      setRetry(0);
      toast("This was changed on another device. Its newer writing is here now.", { icon: "reset", tone: "plain", stay: true, action: { label: "Use mine", run: () => void putMineBack(mine, r.output!) } });
      return true;
    };
    if (!status) {
      void sent.then((r) => { if (conflict(r)) return void p.onChanged(); if (r.ok === false) { notSaved(); setSavedText(null); setRetry((n) => n + 1); } else { setRetry(0); setSavedOnce(true); } p.onChanged(); });
      lastSent.current = sent.then((r) => r.ok !== false, () => false);
      return lastSent.current;
    }
    // Finishing waits for the server: if the save fails the card stays open with the work in it.
    setFinishing(true);
    const filling = !stay && startFill();
    const went = sent.then((r) => r.ok !== false, () => false);
    void sent.then((r) => {
      setFinishing(false);
      p.onChanged();
      if (conflict(r)) { setFill(""); return; }
      if (r.ok === false) {
        // (Not in: it doesn't show as handed in, and stays to write on.)
        notSaved("done");
        setFill("");
        setSavedText(null);
        setRetry((n) => n + 1);
        if (r.error && !/signed out|reach the server|server had a problem/i.test(r.error)) toast(r.error, { icon: "x", tone: "plain" });
        return;
      }
      // Classmates' pages come next: the card stays open on them.
      if (stay) return;
      const go = () => {
        if (m.peers) { setRewriting(false); setFill(""); } else p.onClose(true);
        // Their own work handed in can be taken back until the teacher opens it: no question first, an Undo after.
        if (versioned) { const n = (p.progress?.submissions?.length ?? 0) + 1; toast(`Handed in “${m.title}”`, { icon: "send", action: { label: "Undo", run: () => void undoHandIn(n) } }); }
        // (Otherwise the button already said it.)
        // (A discussion's post is posted, not handed in: one word for each thing done.)
        else if (!filling) toast(open ? `Posted “${m.title}”` : m.type === "submit" || personal ? `Handed in “${m.title}”` : `Finished “${m.title}”`);
      };
      if (filling) endFill(go); else go();
    });
    return went;
  }

  // Save while typing (a moment after the last keystroke), and warn before leaving with unsaved writing.
  const draftText = prompts.length ? promptsToText(prompts, responses) : output;
  // Changed since the last Submit (so there's something to submit again).
  const lastSub = submissions.at(-1);
  const changedSince = !lastSub || draftText.trim() !== (lastSub.output ?? "").trim() || (p.progress?.work ?? []).map((w) => w.id).join() !== (lastSub.work ?? []).map((w) => w.id).join();
  useEffect(() => { submitRef.current = () => submit(); });
  /** Hand in (or in again) their own Page or Worksheet. Nothing is asked first: it can be taken back (Undo, or Delete
   *  under Handed in) until the teacher opens it. */
  async function submit() {
    if (needsAnswer && !written && !p.progress?.work?.length) return save("done");
    save("done");
  }

  // The same card open in two tabs: writing saved in the other one shows here too, as long as nothing is waiting to
  // be saved here (so an old copy here can't be typed on and saved over the newer one). Not while this tab's own save
  // is on its way, when a copy read a moment earlier may still arrive.
  const serverText = p.progress?.output;
  useEffect(() => {
    if (serverText === undefined || serverText === savedText || inFlight > 0) return;
    if (draftText !== (savedText ?? "")) return;
    // Not while they're writing in it here: an older copy read a moment before their last save could still arrive.
    const el = typeof document !== "undefined" ? document.activeElement : null;
    if (el && (el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable) && document.visibilityState === "visible") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- taking in a newer copy from the server
    setOutput(serverText);
    if (p.progress?.responses) setResponses(p.progress.responses);
    setSavedText(serverText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverText]);
  const dirty = hasOutput && !m.choice && draftText !== (savedText ?? p.progress?.output ?? (personal ? start : ""));
  // Closing without finishing: the last save has to have worked, and anything written since is saved first. If it can't
  // be (no connection, too long), the card stays open with the writing in it, and they can close anyway on purpose.
  const leaveCheck = async () => {
    if (!hasOutput || m.choice) return true;
    const ok = await lastSent.current;
    if (ok && !dirty) return true;
    if (await (save() ?? Promise.resolve(true))) return true;
    const long = (prompts.length ? promptsToText(prompts, responses) : output).length > OUTPUT_MAX || responses.some((r) => (r ?? "").length > RESPONSE_MAX);
    toast(long ? "It’s too long to save. Shorten it before you close, or copy what you need." : "Your latest writing isn’t saved yet. Check your connection and try again.",
      { icon: "x", tone: "plain", action: { label: "Close anyway", run: () => p.onClose(false, true) } });
    return false;
  };
  const leaveRef = useRef(leaveCheck);
  useEffect(() => { leaveRef.current = leaveCheck; });
  useEffect(() => setLeaveCheck(() => leaveRef.current()), []);
  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => save(), retry ? 12000 : 1500);
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { clearTimeout(t); window.removeEventListener("beforeunload", warn); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftText, dirty, retry]);

  // Students only see tools that are ready to use; one that still needs a key from the site owner is left out.
  // Tools on cards were cut in the simplification; any still saved on a card stay out of sight.
  const tools: typeof m.tools = [];
  // Files dropped anywhere on the card go with what they hand in.
  const [zone, setZone] = useState<HTMLElement | null>(null);
  useDropGuard();

  // A page to read in a card group (nothing to write, tick or watch through): turning past it is reading it, so it has
  // no Done of its own; the group's back, dots and next are all it needs.
  const turnsDone = !!p.group && doneOnly && !hasOutput && !shared && !mustWatch.length && !checklist.length;
  // Turning a page or closing (Later, in a group): what's written is kept; a page to read counts as read.
  const read = () => { if (turnsDone && p.progress?.status !== "done") save("done", true); else if (dirty) save(); };
  const turnTo = (go?: () => void) => go && (() => { read(); go(); });
  const prevPage = turnTo(p.group?.prev?.go), nextPage = turnTo(p.group?.next?.go);
  useEffect(() => {
    if (!prevPage && !nextPage) return;
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || typing(e.target) || document.querySelector("[role=alertdialog]")) return;
      if (e.key === "ArrowRight" && nextPage) { e.preventDefault(); nextPage(); }
      if (e.key === "ArrowLeft" && prevPage) { e.preventDefault(); prevPage(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  // How a page of a card group is laid out, from what's on it (nothing to set): a picture and little else fills the
  // page; a few words alone are said big; everything else reads as it always does.
  const page = (() => {
    if (!p.group || m.choice || suitOfCard(m).id !== "content" || m.piece || m.model) return null;
    const words = plainText(m.body ?? "").trim(), media = (m.attachments ?? []).filter(shown);
    if (media.length === 1 && media[0].kind === "image" && words.length < 80) return "picture";
    if (!media.length && !(m.attachments ?? []).length && words && words.length <= 140 && !isRich(m.body) && !hasMath(m.body) && !/\n\s*\n|\n\s*[-*\d]/.test(m.body)) return "words";
    return null;
  })();

  return (
    <div ref={setZone} className={`relative grid ${tools.length && !m.choice ? "md:grid-cols-[1fr_20rem]" : ""} ${turn ? `page-in-${turn}` : ""}`}
      onTouchStart={p.group ? (e) => { swipe.current = typing(e.target) ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY }; } : undefined}
      onTouchEnd={p.group ? (e) => {
        const s0 = swipe.current; swipe.current = null;
        if (!s0) return;
        const dx = e.changedTouches[0].clientX - s0.x, dy = e.changedTouches[0].clientY - s0.y;
        if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
        if (dx < 0) nextPage?.(); else prevPage?.();
      } : undefined}>
      {/* A page of a card group keeps one height, so turning pages doesn't make the card jump. */}
      <div className={`min-w-0 p-6 sm:p-8 ${p.group ? "flex min-h-[min(74vh,620px)] flex-col" : ""}`}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.1em]" style={{ color: suitOfCard(m).tint }}>
              <Icon name={faceMeta(m).icon} size={13} strokeWidth={2} /> {discussion || m.look?.label ? faceLabel(m) : <>{suitOfCard(m).name}<span className="font-normal normal-case tracking-normal text-ink-3">· {faceMeta(m).name}</span></>}
              {m.personal && <span className="chip ml-1 h-5 normal-case tracking-normal">For you</span>}
            </div>
            <h2 className={`mt-2 font-semibold tracking-tight ${p.big ? "text-[28px]" : "text-[22px]"}`}>{m.title}</h2>
          </div>
          {!m.choice && !reviewing && (
            <button onClick={star} aria-pressed={starred} aria-label={starred ? "Unstar" : "Star this card"} title={starred ? "Starred: it's under Starred on your board" : "Star it to find it later under Starred"}
              className={`btn press -mt-1 h-9 w-9 justify-center px-0 ${starred ? "text-[#d39b1f]" : "btn-quiet"}`}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill={starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="M11.5 2.8a.6.6 0 0 1 1 0l2.6 5.3 5.8.8a.6.6 0 0 1 .3 1l-4.2 4.1 1 5.8a.6.6 0 0 1-.8.6L12 17.7l-5.2 2.7a.6.6 0 0 1-.8-.6l1-5.8-4.2-4.1a.6.6 0 0 1 .3-1l5.8-.8z" /></svg>
            </button>
          )}
          {p.onFull && (
            <button onClick={() => p.onFull!(!p.full)} aria-pressed={!!p.full} aria-label={p.full ? "Back to its size" : "Full screen"} title={p.full ? "Back to its size" : "Full screen"}
              className="btn btn-quiet press -mt-1 hidden h-9 w-9 justify-center px-0 lg:inline-flex"><Corners in={!!p.full} size={15} /></button>
          )}
          <button onClick={() => p.onClose()} aria-label={p.group ? "Close (it waits where you left it)" : "Close"} className="btn btn-quiet press -mr-2 -mt-1 h-9 w-9 justify-center px-0" autoFocus>
            <Icon name="x" size={17} />
          </button>
        </div>

        {(m.minutes || m.submitTo || skills.length > 0 || due) && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {due && <span className={`chip font-medium ${due.tone === "late" ? "bg-bad/10 text-bad" : due.tone === "soon" ? "bg-warn/10 text-warn" : ""}`}><Icon name="clock" size={12} />{due.label}</span>}
            {m.minutes && <span className="chip"><Icon name="clock" size={12} />{m.minutes} min</span>}
            {m.submitTo === "personal" && <span className="chip"><Icon name="board" size={12} />Keep on your personal board</span>}
            {skills.map((s) => <span key={s} className="chip bg-[#eef3f7] text-[#3d6f91]">{s}</span>)}
          </div>
        )}

        {/* Feedback posted in a discussion's thread is read there, as the teacher's reply (a revision asked for is shown here too). */}
        {!revisingHere && reviewEl}
        {/* Revising: the AI's words on the last version fold to one line (the teacher's are by the box, below). */}
        {revisingHere && p.progress?.ai?.state === "done" ? (
          <details className="mt-5 rounded-xl border border-line px-4 py-2.5 text-[13px] text-ink-2">
            <summary className="cursor-pointer select-none"><Icon name="sparkles" size={12} className="mr-1.5 inline" />AI feedback on your last version</summary>
            <div className="-mx-1 mt-2"><AiNote ai={p.progress.ai} work={p.progress.work} /></div>
          </details>
        ) : p.progress?.ai ? <AiNote ai={p.progress.ai} work={p.progress.work} again={handed && m.aiFeedback && p.progress.ai.state !== "working" && p.progress.updatedAt > p.progress.ai.at + 2000 ? () => save("done", true) : undefined} /> : m.aiFeedback && !reviewing && (
          <p className="mt-5 flex items-center gap-1.5 text-[12px] text-ink-3"><Icon name="sparkles" size={11} /> AI feedback when you hand in</p>
        )}
        {!m.choice && <EarlierFeedback earlier={p.progress?.earlier} />}
        {p.progress?.updates?.length ? <UpdatesNote updates={p.progress.updates} big={p.big} skills={p.course.skills} levels={p.course.levels} /> : null}

        {m.choice && (
          <section className="pop mt-5" aria-label="Pick your path">
            <div className="mb-3 flex items-center gap-2 text-[13.5px]">
              <Icon name="split" size={15} />
              <span className="font-medium">Pick your path</span>
              <span className="text-ink-3">· same goal, different support. You can do only one.</span>
            </div>
            <div className={`grid gap-3 ${paths.length > 1 ? "sm:grid-cols-2" : ""}`}>
              {paths.map((x) => (
                <div key={x.id} className={`flex flex-col rounded-xl border p-4 ${x.id === m.id ? "border-ink" : "border-line"}`}>
                  <div className="flex items-center gap-2">
                    <span className="chip h-6 bg-[#eef0fb] font-medium text-[#4b56a8]">{x.choice?.variant}</span>
                    {x.choice?.recommended && <span className="chip h-6 bg-ok/10 text-ok"><Icon name="check" size={11} />Your teacher recommends this</span>}
                    <span className="flex-1" />
                    {x.minutes && <span className="mono">{x.minutes} min</span>}
                  </div>
                  <div className="mt-2.5 text-[15px] font-medium">{x.title}</div>
                  <p className="mt-1.5 line-clamp-[8] flex-1 whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink-2">{plainText(x.body)}</p>
                  <button
                    onClick={async () => {
                      await op(p.courseId, { op: "chooseBranch", studentId: p.studentId, lessonId: p.lessonId, slot: x.choice!.slot, variant: x.choice!.variant });
                      toast(`You chose the ${x.choice!.variant} path`, { icon: "split" });
                      if (x.id !== m.id) p.onClose();
                      p.onChanged();
                    }}
                    className={`btn press mt-4 h-9 justify-center ${x.id === m.id ? "btn-dark" : "btn-ghost"}`}
                  >
                    Choose {x.choice?.variant}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {(() => {
          const lead = (
            <>
        {!m.choice && (m.attachments ?? []).filter(shown).map((a) => (
          <div key={a.id} className={page === "picture" ? "-mx-6 mt-5 sm:-mx-8 [&_img]:w-full [&_img]:rounded-none" : "mt-5"}><MediaView a={a} /></div>
        ))}

        {page === "words" ? (
          // A page of a few words: said big, in the middle, like a slide's one line.
          <p className="mx-auto mb-4 mt-10 max-w-[34rem] text-balance text-center text-[26px] font-semibold leading-snug tracking-tight text-ink sm:text-[32px]" data-prompt>{plainText(m.body)}</p>
        ) : m.body && !m.choice && (
          <>
            {/* data-prompt: words selected here can be quoted in a discussion post or reply. */}
            {folds && !unfolded ? (
              <button onClick={() => setUnfolded(true)} aria-expanded={false} title="Show all of it"
                className="press mt-5 flex w-full items-center gap-3 rounded-[10px] bg-lane px-3.5 py-2 text-left hover:bg-[#ecebe7]">
                <span className={`min-w-0 flex-1 truncate text-ink-2 ${p.big ? "text-[16px]" : "text-[14px]"}`}>{plainText(m.body).replace(/\s+/g, " ").trim()}</span>
                <span className="flex flex-none items-center gap-1 text-[12.5px] text-ink-3">Show <Icon name="chevron" size={13} /></span>
              </button>
            ) : <>
            {folds && (
              <button onClick={() => setUnfolded(false)} aria-expanded className="press mt-4 -mb-2 flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink-2">Fold <Icon name="chevron" size={13} className="rotate-180" /></button>
            )}
            <div className="mt-5" data-prompt>
              {/* Math is typeset; highlighting works on plain text, so a card with math shows it without highlights. */}
              {isRich(m.body) ? <RichText text={m.body} className={`leading-[1.7] text-[#353532] ${body}`} /> : hasMath(m.body) ? <div className={`whitespace-pre-wrap leading-[1.7] text-[#353532] ${body}`}><MathText text={m.body} /></div> : <HighlightableText text={m.body} highlights={highlights} className={`whitespace-pre-wrap leading-[1.7] text-[#353532] ${body}`}
                onChange={(h) => {
                  setHighlights(h);
                  p.optimistic({ highlights: h });
                  op(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, highlights: h }).then(p.onChanged);
                }} />}
            </div>
            </>}
          </>
        )}
        {!m.choice && (m.piece || m.model) && <CardShow m={m} className="mt-5" />}
            </>
          );
          // A discussion: what the card says is its opening post, pinned at the top of the thread.
          if (!discussion) return lead;
          return m.body || (m.attachments ?? []).some(shown) || m.piece || m.model ? <OpeningPost big={p.big}>{lead}</OpeningPost> : null;
        })()}

        {!m.choice && (m.attachments ?? []).some((a) => !shown(a)) && (
          <div className="mt-5 space-y-2">
            {/* (A Google file each student copies: on a card they hand work in on, their copy's link goes into it here.) */}
            <GoogleCopyContext.Provider value={copyHandIn}>
              {(m.attachments ?? []).filter((a) => !shown(a)).map((a) => (
                <MediaView key={a.id} a={a} />
              ))}
            </GoogleCopyContext.Provider>
          </div>
        )}

        {m.criteria && !m.choice && (
          <p className="mt-5 flex gap-2 text-[13px] text-ink-2"><Icon name="check" size={14} className="mt-0.5 flex-none text-ok" /><span><span className="font-medium text-ink">Done when: </span>{m.criteria}</span></p>
        )}


        {m.playlist?.length && !m.choice ? (
          <div className="mt-6">
            <Playlist items={m.playlist} watched={watched} big={p.big} onChange={(ids) => {
              setWatched(ids);
              p.optimistic({ watched: ids });
              op(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, watched: ids }).then(p.onChanged);
            }} />
          </div>
        ) : null}

        {checklist.length > 0 && !m.choice && (
          <div className="mt-6"><Checklist items={checklist} checks={checks} onToggle={toggleCheck} big={p.big} /></div>
        )}

        {m.form?.by === "student" && !m.choice && (
          <div className="mt-7">
            <CardForm key={`${m.id}-${p.progress?.form?.at ?? 0}`} courseId={p.courseId} studentId={p.studentId} m={m} progress={p.progress}
              skills={p.course.skills ?? []} levels={p.course.levels ?? []} big={p.big} onChanged={p.onChanged} />
          </div>
        )}

        {m.questions?.length ? <div className="mt-7"><Questions {...p} /></div> : null}
        {m.type === "wall" && (
          <div className="mt-7">
            {m.wall?.byGroup && <GroupLine course={p.course} m={m} me={p.studentId} />}
            <WallBoard courseId={p.courseId} me={p.studentId} module={m} posts={p.posts} students={p.students} onChanged={p.onChanged} roleOf={(id) => roleOn(p.course, m.wall?.byGroup ? m : undefined, id)} />
          </div>
        )}



        {/* Groups made by a sign-up poll the student hasn't answered yet: they pick a group first, so what they write
            goes in their group's copy (not one of their own, left behind when they join). */}
        {shared && sharedKey?.includes(":g:solo-") && pollFor && (
          <p className="mt-6 rounded-xl bg-lane px-4 py-3 text-[13.5px] text-ink-2">
            You write this with your group. Pick a group on <span className="font-medium text-ink">“{pollFor.title}”</span> first, then come back to write together.
          </p>
        )}
        {shared && sharedKey && !m.choice && !(sharedKey.includes(":g:solo-") && pollFor) && (
          <div className="mt-6">
            {m.writers === "group" && <GroupLine course={p.course} m={m} me={p.studentId} />}
            <div className="eyebrow mb-1.5">{m.writers === "class" || sharedKey.endsWith(":g:all") ? "The class’s page · everyone writes on it" : sharedKey.includes(":g:solo-") ? "Your page · you’re not in a group yet" : "Your group’s page · you write on it together"}</div>
            <SharedDoc tall={p.full ? "full" : true} fit={p.full ? "full" : true} sendNow={sendNow} courseId={p.courseId} docKey={sharedKey} template={start} name={p.course.students.find((x) => x.id === p.studentId)?.name ?? "A student"} />
            <DocNotes notes={p.progress?.notes ?? []} me="student" courseId={p.courseId} studentId={p.studentId} moduleId={m.id} onChanged={p.onChanged} names={Object.fromEntries(p.students.map((x) => [x.id, x.name]))} />
          </div>
        )}

        <AsWas list={p.progress?.asWas} />

        {/* What they wrote with a group they've since left: to read. */}
        {(m.earlier ?? []).map((md, i) => (
          <details key={i} className="mt-4 rounded-xl border border-line px-4 py-3">
            <summary className="cursor-pointer text-[13px] text-ink-2">What you wrote with your earlier group</summary>
            <RichText text={md} className="mt-3 text-[14px] leading-[1.7] text-ink-2" />
          </details>
        ))}

        {m.peersIn === "group" && !shared && !m.choice && <div className="mt-6 -mb-3"><GroupLine course={p.course} m={m} me={p.studentId} /></div>}

        {/* In a discussion, what you posted reads like everyone else's, until you change it. */}
        {posted && (
          <section className="mt-7 rounded-xl border border-ink/25 px-4 py-3" aria-label="Your post">
            <div className="flex items-center gap-2"><span className="flex-1 text-[13.5px] font-medium">You <Stamp at={p.progress?.handedAt} className="ml-1" /></span>
              {/* Once someone has seen it, it stays as it was posted (replying under it adds to it). */}
              {spent ? <span className="text-[12px] text-ink-3">Handed in</span> : p.progress?.seenAt && discussion
                ? <span className="flex items-center gap-1 text-[12px] text-ink-3" title="Others have seen your post, so it stays as it is."><Icon name="eye" size={12} /> Seen</span>
                : <button onClick={() => setRewriting(true)} className="btn btn-quiet press h-8 px-2.5 text-[12.5px]"><Icon name="pencil" size={12} /> Edit</button>}</div>
            {/* Rich like classmates see it (lib/pages.ts): a post written in the editor keeps its bold and lists. */}
            <PageView output={output} work={filesShown} rich={writesOwn(m)} edited={p.progress?.editedAt} whose="mine" />
            {m.peers === "comment" && <FeedThread courseId={p.courseId} m={m} to={p.studentId} name="your" notes={p.progress?.peerNotes ?? []} me={p.studentId} canStart={false} onChanged={p.onChanged} />}
            <DocNotes notes={p.progress?.notes ?? []} me="student" courseId={p.courseId} studentId={p.studentId} moduleId={m.id} onChanged={p.onChanged} names={Object.fromEntries(p.students.map((x) => [x.id, x.name]))} />
          </section>
        )}

        {personal && !m.choice && !posted && (
          <div className="mt-6">
            {revisingHere && <div className="-mt-1 mb-4">{reviewEl}</div>}
            <div className="eyebrow mb-1.5">Your page</div>
            <RichBodyEditor value={output} onChange={setOutput} tall={p.full ? "full" : true} fit={p.full ? "full" : true}
              note={teacherNote && <StartedNote />} placeholder="Write here." label={`Your page: ${m.title}`} />
            {pageCode && <div className="mt-3"><CodeRun code={pageCode} label="Run your code"
              onRan={(r) => void op(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, run: { key: codeKey(pageCode), output: r.output, error: r.error } })} /></div>}
            <DocNotes notes={p.progress?.notes ?? []} me="student" courseId={p.courseId} studentId={p.studentId} moduleId={m.id} onChanged={p.onChanged} names={Object.fromEntries(p.students.map((x) => [x.id, x.name]))} />
          </div>
        )}

        {hasOutput && !m.choice && !personal && !posted && (
          <div className="mt-7">
            {revisingHere && <div className="-mt-2 mb-4">{reviewEl}</div>}
            {prompts.length ? (
              <Prompts prompts={prompts} responses={responses} big={p.big} highlight={!!nudge}
                onChange={(i, v) => setResponses((r) => { const n = [...r]; n[i] = v; return n; })} onBlur={() => save()} />
            ) : (
              <>
                <label className="eyebrow mb-1.5 block" htmlFor="output">{discussion ? "Your post" : open ? "Your page" : meta.outputLabel}</label>
                <textarea
                  id="output"
                  autoFocus={rewriting}
                  value={output}
                  onChange={(e) => setOutput(e.target.value)}
                  onBlur={() => save()}
                  // Writing code: Tab indents (four spaces) instead of leaving the box.
                  onKeyDown={(e) => {
                    if (e.key !== "Tab" || e.shiftKey || !code) return;
                    e.preventDefault();
                    const t = e.currentTarget, a = t.selectionStart, b = t.selectionEnd;
                    setOutput(output.slice(0, a) + "    " + output.slice(b));
                    requestAnimationFrame(() => { t.selectionStart = t.selectionEnd = a + 4; });
                  }}
                  rows={p.big ? 4 : code ? 8 : open ? 3 : 5}
                  placeholder={discussion ? "Write your post." : "Write here."}
                  spellCheck={!code}
                  className={`field resize-y leading-relaxed ${code ? "font-mono text-[13px]" : ""} ${nudge && !output.trim() ? "border-warn/60" : ""} ${p.big ? "text-[16px]" : ""}`}
                />
                <LengthLeft n={output.length} max={OUTPUT_MAX} />
                {/* Code in the answer: run it here before handing in. The run is saved, so AI feedback knows what it did. */}
                {code && <CodeRun code={code} label="Run your code"
                  onRan={(r) => void op(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, run: { key: codeKey(code), output: r.output, error: r.error } })} />}
              </>
            )}
          </div>
        )}

        {showWork && !posted && (
          <div className="mt-5">
            <div className="eyebrow mb-2">
              {filesShown.length > 0 ? "Your files" : "Add a recording, file, or link"}
              {m.submitTo === "personal" ? " · saved to your personal board" : ""}
            </div>
            <WorkComposer courseId={p.courseId} studentId={p.studentId} moduleId={m.id} work={filesShown} mine={earlierTakes} zone={zone} onChanged={p.onChanged} aiWatches={m.aiWatches} />
          </div>
        )}

        {/* Classmates and this work: their comments on yours, and (once yours is in) what they handed in. */}
        {!posted && m.peers === "comment" && !!p.progress?.peerNotes?.length && (
          <section className="mt-6" aria-label="Feedback on your page">
            <h3 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-3">{shared ? "Feedback on your group’s page" : "Feedback on your page"}</h3>
            <FeedThread courseId={p.courseId} m={m} to={p.studentId} name="your" notes={p.progress.peerNotes} me={p.studentId} canStart={false} onChanged={p.onChanged} />
          </section>
        )}
        {reviewing && <p className="mt-6 rounded-xl bg-lane px-4 py-3 text-[13.5px] text-ink-2">Classmates who got this card wrote on it. Read what they handed in and give them feedback.</p>}
        {m.peers && p.peerWork && <PeerWork courseId={p.courseId} studentId={p.studentId} m={m} peers={p.peerWork} left={p.progress?.peerLeft} onChanged={p.onChanged} thread={discussion} />}
        {discussion && !p.peerWork && !shared && <PostFirst waiting={p.peersWaiting} />}

        {versioned && submissions.length > 0 && <Submitted list={submissions} courseId={p.courseId} studentId={p.studentId} moduleId={m.id} rich={writesOwn(m)} onChanged={p.onChanged} />}

        {(hasOutput || doneOnly || shared) && !m.choice && !p.group && !(sharedKey?.includes(":g:solo-") && pollFor) && (
          // Stays in view at the bottom of the card while you scroll through long content.
          // On a phone it's one row (Later is its clock), and it rides above the keyboard while typing.
          <div style={kb ? { bottom: kb - 12 } : undefined} className="sticky -bottom-3 z-10 -mx-6 -mb-6 mt-7 flex items-center gap-3 rounded-b-[inherit] border-t border-line bg-white px-6 pb-6 pt-3 sm:-bottom-8 sm:-mx-8 sm:-mb-8 sm:flex-wrap sm:px-8 sm:pb-11">
            {/* Once it's in, there's nothing to press: what they change still saves as they type. */}
            {/* What it says on the left; the buttons at the bottom right, the main one last (where Done always is). */}
            <span className="order-2 flex-1" />
            {open && handed && rewriting && <button onClick={() => { if (dirty) save(); setRewriting(false); }} className="btn btn-dark press order-4 h-9 px-4"><Icon name="check" size={14} /> Done editing</button>}
            {(!(handed && !doneOnly) || !!fill || versioned) && !spent && (
              <button onClick={() => (shared ? void handInShared() : versioned ? void submit() : save("done"))} disabled={finishing || !!fill || (versioned && handed && !changedSince)}
                title={versioned && handed && !changedSince ? "Change something to hand it in again" : undefined} data-fill={fill || undefined} className={`btn btn-dark press order-4 ${handsIn ? "handin disabled:opacity-100" : ""} ${versioned && handed && !changedSince && !fill ? "!opacity-40" : ""} ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}>
                {fill === "done" ? <><AllSetCheck size={15} delay={0} onGreen /> Handed in</> : <><Icon name={/^(Hand in|Post)/.test(doneText) ? "send" : "check"} size={14} /> {doneText}</>}
              </button>
            )}
            {!handed && (
              // Not now: close it without finishing (anything written is kept). It stays in your hand for later.
              <button onClick={() => p.onClose(false)} aria-label="Later" className={`btn btn-ghost press order-3 max-sm:w-9 max-sm:justify-center max-sm:px-0 ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`} title="Close it for now; it stays in your hand, not done">
                <Icon name="clock" size={14} /><span className="max-sm:hidden"> Later</span>
              </button>
            )}
            {checklist.length > 0 && !handed && (
              <span className={`mono order-1 text-[11.5px] ${checks.length === checklist.length ? "text-ok" : ""}`}>{checks.length}/{checklist.length} steps</span>
            )}
            {handed ? (
              doneOnly || fill ? null : (
                <span className="order-1 flex min-w-0 items-center gap-1.5 truncate text-[13px] text-ink-2" aria-live="polite">
                  <StatusIcon status="done" size={14} /> {versioned ? "Handed in" : open ? "Posted" : m.writers === "class" ? "Done" : m.type === "submit" || personal || (shared && m.writers === "group") ? "Handed in" : "Done"}
                  {shared && m.writers === "group" && p.progress?.handedBy && <span className="text-ink-3">by {p.progress.handedBy === p.studentId ? "you" : (() => { const n = p.students.find((x) => x.id === p.progress!.handedBy)?.name; return n ? callName(n, p.students) : "your group"; })()}</span>}
                  {!spent && <span className="text-ink-3">· {dirty || inFlight > 0 ? "Saving…" : retry ? "Not saved yet. Trying again…" : shared ? "Changes save as you type" : versioned && changedSince ? "Changes saved, not handed in yet" : "Saved"}</span>}
                  {!!p.progress?.peerLeft && <span className="text-[#a0561f]">· give feedback to {p.progress.peerLeft} more to finish</span>}
                </span>
              )
            ) : doneOnly ? null : (
              <span className={`order-1 text-[12.5px] ${retry ? "text-warn" : "text-ink-3 max-sm:hidden"}`} aria-live="polite">{retry ? "Not saved yet. Trying again…" : dirty || inFlight > 0 ? "Saving…" : savedOnce ? "Saved" : "Saves as you type"}<span className="[@media(pointer:coarse)]:hidden"> · {typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl"}↵ to finish</span></span>
            )}
          </div>
        )}
        {p.group && (
          // A card group's cards are pages, turned one after another: back, the pages as dots, and on to the next.
          <>
          <div className="h-6 flex-none" />
          <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-line pt-4">
            {p.group.prev && <button onClick={prevPage} aria-label={`Back: ${p.group.prev.title}`} title="Back (←)" className="btn btn-ghost press h-9 w-9 justify-center px-0"><Icon name="chevron" size={14} className="rotate-90" /></button>}
            {p.group.pages && p.group.pages.length > 1 && (
              <span className="flex flex-1 items-center gap-1.5 sm:flex-none" role="group" aria-label="Pages">
                {p.group.pages.map((x, k) => (
                  <button key={x.id} onClick={turnTo(x.go)} aria-label={`Page ${k + 1}: ${x.title}${x.done ? ", done" : ""}`} aria-current={k + 1 === p.group!.index ? "page" : undefined}
                    className={`press h-[7px] rounded-full transition-[width,background-color] duration-300 ${k + 1 === p.group!.index ? "w-5 bg-ink" : x.done ? "w-[7px] bg-ink-3" : "w-[7px] bg-line-strong hover:bg-ink-3"}`} />
                ))}
              </span>
            )}
            <span className={`flex-1 items-center gap-1.5 text-[12.5px] text-ink-3 ${p.group.pages && p.group.pages.length > 1 ? "hidden sm:flex" : "flex"}`}><Icon name="layers" size={13} />{p.group.title}{p.group.part && <> › {p.group.part.title}</>} · {p.group.index} of {p.group.total}{p.group.tries && p.group.tries.attempts > 1 ? ` · try ${p.group.tries.attempt} of ${p.group.tries.attempts}` : ""}</span>
            {p.group.part?.score !== undefined && (p.group.next || p.group.score === undefined) && (
              // The last card of a group inside the group: that group's own score.
              <span className="basis-full text-[13px] text-ink-2 sm:order-first">
                <span className="font-medium text-ink">{p.group.part.title} score {p.group.part.score}%.</span>{" "}
                {p.group.part.opened.length ? <>It opened {p.group.part.opened.map((t, i) => <span key={t}>{i ? ", " : ""}“{t}”</span>)} on your board.</> : null}
              </span>
            )}
            {!p.group.next && p.group.score !== undefined && (
              <span className="basis-full text-[13px] text-ink-2 sm:order-first">
                <span className="font-medium text-ink">Score {p.group.score}%.</span>{" "}
                {p.group.tries && p.group.tries.attempts > 1 && p.group.tries.counted !== undefined && (p.group.tries.average ? p.group.tries.attempt > 1 : p.group.tries.counted !== p.group.score) ? <span className="text-ink-3">{p.group.tries.average ? `The average of your tries is ${p.group.tries.counted}%, and that’s what counts. ` : `Your best is ${p.group.tries.counted}%, and that’s the one that counts. `}</span> : null}
                {p.group.parts?.length ? <span className="text-ink-3">({p.group.parts.map((x) => `${x.title} ${x.score}%`).join(" · ")}) </span> : null}
                {(() => { const all = [...new Set([...(p.group.part?.opened ?? []), ...(p.group.opened ?? [])])]; return all.length ? <>It opened {all.map((t, i) => <span key={t}>{i ? ", " : ""}“{t}”</span>)} on your board.</> : "Nothing extra to do: on to the next card."; })()}
              </span>
            )}
            {!p.group.next && p.group.score !== undefined && p.group.tries?.retake && p.group.tries.attempt < p.group.tries.attempts && p.group.tries.counted !== 100 && (
              <span className="flex basis-full flex-wrap items-center gap-2 sm:order-first">
                <button onClick={p.group.tries.retake} className="btn btn-ghost press h-8"><Icon name="reset" size={13} /> Try again ({p.group.tries.attempts - p.group.tries.attempt} left)</button>
                <span className="text-[12.5px] text-ink-3">{p.group.tries.average ? "The average of your tries counts, so another try can raise it or lower it." : "Your best try counts."} The answers to the ones you missed show after your last try.</span>
              </span>
            )}
            {p.group.next ? (
              <button onClick={nextPage} className="btn btn-dark press h-9 px-4"><span>Next<span className="hidden sm:inline">: {p.group.next.title}</span></span> <Icon name="arrow" size={13} /></button>
            ) : (
              <button disabled={finishing} onClick={async () => {
                if (attaching() > 0) return void toast("A file is still uploading. Hand it in once it’s added.", { icon: "upload", tone: "plain" });
                // This page first, as its own Done would (a page to write on needs something on it).
                if (hasOutput && needsAnswer && !written && !p.progress?.work?.length && !shared) return void save("done");
                const sub = p.group?.submits;
                if (sub && !(await ask(sub === "Hand in again"
                  ? { title: `Hand in “${p.group!.title}” again?`, body: "Pages you changed go to your teacher as new versions; the earlier ones stay. You can delete a version until your teacher opens it.", confirm: "Hand in again" }
                  : { title: `Hand in “${p.group!.title}”?`, body: "Your teacher will see your work in it. You can hand it in again later, and delete what you handed in until your teacher opens it.", confirm: "Hand in" }))) return;
                const handled = turnsDone || (hasOutput && !shared);
                // (This page's own writing has to be in first: offline, the card stays open with it, rather than
                // closing and leaving it behind.)
                if (turnsDone) read();
                else if (hasOutput && !shared) {
                  // (Not saved: said why, by save itself when it's something to fix on the page.)
                  const went = await save("done", true);
                  if (went !== true) { if (went === false) toast("This page isn’t saved yet. Check your connection, then hand it in again.", { icon: "x", tone: "plain" }); return; }
                }
                if (!p.group?.finish || (await p.group.finish(handled ? m.id : undefined))) p.onClose(true);
              }} className="btn btn-dark press h-9 px-4"><Icon name={p.group.submits ? "send" : "check"} size={14} /> {p.group.submits ?? "Done"}</button>
            )}
          </div>
          </>
        )}
      </div>

      {tools.length > 0 && !m.choice && (
        <aside className="min-w-0 border-t border-line bg-[#fafaf9] p-5 md:border-l md:border-t-0">
          <ToolTray
            tools={tools}
            connectors={p.connectors}
            context={{ courseId: p.courseId, lessonId: p.lessonId, studentId: p.studentId, moduleId: m.id }}
            onUse={hasOutput ? (t) => setOutput((o) => (o ? `${o}\n${t}` : t)) : undefined}
          />
        </aside>
      )}
    </div>
  );
}

function Questions(p: DetailProps) {
  const kb = useKeyboardInset();
  const { module: m, progress } = p;
  const set = asked(m);
  const total = set.length;
  // In a card group with tries, each question is answered once a try; the answers to missed ones show after the last.
  // (A card on its own with several questions has its own tries.)
  const own = m.scoreView;
  /** Another try: its answers go (votes stay), the cards they dealt stay. */
  async function retake() {
    setRestarting(true);
    const r = await op<{ ok?: boolean; error?: string }>(p.courseId, { op: "retakeGroup", studentId: p.studentId, moduleId: m.id });
    if (r.ok === false) toast(r.error ?? "Couldn’t start again", { icon: "reset", tone: "plain" });
    setDrafts({}); setOpened({}); setScoreOpened([]); setNear({}); setStep(0);
    await p.onChanged();
    setRestarting(false);
  }
  const tried = (p.group?.tries?.attempts ?? own?.attempts ?? 1) > 1;
  const graded = gradedOf(m).length;
  const [scoreOpened, setScoreOpened] = useState<{ id: string; title: string }[]>([]);
  const [restarting, setRestarting] = useState(false);
  const [pending, setPending] = useState<Record<string, AnswerValue>>({});
  const [drafts, setDrafts] = useState<Record<string, AnswerValue>>({});
  // The cards each question's answer just opened (said on the card, so they're easy to find, even after a wrong answer).
  const [opened, setOpened] = useState<Record<string, { id: string; title: string }[]>>({});
  // A short answer a spelling slip away: true the first time ("very close"), the accepted spelling the second; "no" once
  // they've said it isn't their word.
  const [near, setNear] = useState<Record<string, true | string>>(() => Object.fromEntries(Object.entries(progress?.near ?? {}).filter(([qid]) => progress?.first?.[qid] === undefined).map(([qid, v]) => [qid, v.word ?? true])));
  const answers: Record<string, AnswerValue> = { ...(progress?.answers ?? {}), ...pending };
  const results = progress?.results ?? {};
  const reveal = progress?.reveal ?? {};

  /** Card tree: an answer dealt new cards onto this student's board. */
  /** `shown`: the cards are shown here on this card (OpenedCards), so no note pops up as well. */
  function announceDealt(dealt?: { id: string; title: string; lesson?: string; unit?: string }[], shown = false) {
    if (!dealt?.length) return;
    const first = dealt[0];
    const text = dealt.some((d) => d.unit) ? `Opened ${dealt.map((d) => (d.unit ? d.title : `“${d.title}”`)).join(" and ")}` : dealt.length === 1 ? `New card${first.lesson ? ` in ${first.lesson}` : ""}: “${first.title}”`
      : dealt.length <= 3 ? `New cards: ${dealt.map((d) => `“${d.title}”`).join(dealt.length === 2 ? " and " : ", ")}` : `${dealt.length} new cards on your board`;
    const show = () => window.dispatchEvent(new CustomEvent("questhand:show-card", { detail: first.id }));
    // The board deals them into place (flying in once this card closes) and marks them New.
    window.dispatchEvent(new CustomEvent("questhand:dealt", { detail: dealt.map((d) => d.id) }));
    if (!shown) setTimeout(() => toast(text, { icon: "split", action: { label: "Show", run: show } }), 900);
  }

  // A card handed in all at once: what's picked and written waits (kept as it goes) for Hand in.
  const atEnd = m.showAt === "end" && !m.signupView;
  // Handed in with what's left only ones they could skip (and did): nothing more to hand in.
  const left = atEnd && progress?.status === "done" && set.every((q) => q.optional || progress?.answers?.[q.id] !== undefined) ? [] : set.filter((q) => progress?.answers?.[q.id] === undefined);
  // (A pick taken back here is null: nothing, not the copy kept before.)
  const valueOf = (q: Question): AnswerValue | undefined => (q.id in drafts ? drafts[q.id] ?? undefined : progress?.drafts?.[q.id]);
  /** A question they can skip: picking the same option again takes the pick back (here and in what's kept). */
  const unpick = (q: Question, oi: number) => {
    if (!q.optional || valueOf(q) !== oi) return false;
    const s = saving.current[q.id];
    if (s) { clearTimeout(s.t); delete saving.current[q.id]; }
    setDrafts((d) => ({ ...d, [q.id]: null as unknown as AnswerValue }));
    void op(p.courseId, { op: "draftAnswer", studentId: p.studentId, moduleId: m.id, qid: q.id, value: null, tab: TAB, seq: ++saveSeq });
    return true;
  };
  const given = (q: Question) => { const v = valueOf(q); return isOpen(q) || q.kind === "short" ? !!String(v ?? "").trim() : Array.isArray(v) ? v.length > 0 : typeof v === "number"; };
  const saving = useRef<Record<string, { t: ReturnType<typeof setTimeout>; v: AnswerValue }>>({});
  const keep = (qid: string, v: AnswerValue, wait = 700) => {
    setDrafts((d) => ({ ...d, [qid]: v }));
    const s = saving.current[qid];
    if (s) clearTimeout(s.t);
    saving.current[qid] = { v, t: setTimeout(() => { delete saving.current[qid]; void op(p.courseId, { op: "draftAnswer", studentId: p.studentId, moduleId: m.id, qid, value: v, tab: TAB, seq: ++saveSeq }); }, wait) };
  };
  // Closed with something just written: it's kept too.
  const flush = useRef(() => {});
  useEffect(() => { flush.current = () => { for (const [qid, { t, v }] of Object.entries(saving.current)) { clearTimeout(t); void op(p.courseId, { op: "draftAnswer", studentId: p.studentId, moduleId: m.id, qid, value: v, tab: TAB, seq: ++saveSeq }); } saving.current = {}; }; });
  useEffect(() => { const go = () => flush.current(); window.addEventListener("pagehide", go); return () => { window.removeEventListener("pagehide", go); go(); }; }, []);
  const [handing, setHanding] = useState(false);
  /** The sign-up group just joined here: your name hops into it. */
  const [joined, setJoined] = useState<number | null>(null);
  // Handing in: the button fills with green while it goes, then says Handed in.
  const [fill, setFill] = useState<"" | "go" | "done">("");
  const fillFrom = useRef(0);
  const startFill = (always = true) => { fillFrom.current = clock(); setFill("go"); return always; };
  const endFill = (then: () => void) => {
    setTimeout(() => { setFill("done"); setTimeout(then, 950); }, Math.max(0, 700 - (clock() - fillFrom.current)));
  };
  async function handIn() {
    // Handed in all at once can't be taken back: asked first (the only card here that asks).
    if (!(await ask({ title: "Hand in your answers?", body: own && own.attempts > 1 && own.attempt < own.attempts ? "You can’t change them after this. It uses one of your tries." : "You can’t change them after you hand them in.", confirm: "Hand in" }))) return;
    for (const { t } of Object.values(saving.current)) clearTimeout(t);
    saving.current = {};
    setHanding(true);
    startFill(true);
    const r = await op<{ ok: boolean; error?: string; dealt?: { id: string; title: string; lesson?: string }[]; groupDealt?: { id: string; title: string; lesson?: string }[] }>(p.courseId, { op: "handInAnswers", studentId: p.studentId, moduleId: m.id, answers: Object.fromEntries(left.map((q) => [q.id, valueOf(q)])) });
    if (!r.ok) { setFill(""); toast(r.error ?? "Couldn’t hand it in", { icon: "quiz", tone: "plain" }); }
    else await new Promise<void>((done) => endFill(done));
    announceDealt([...(r.dealt ?? []), ...(r.groupDealt ?? [])], !r.dealt?.length && (!r.groupDealt?.length || !!own));
    if (r.groupDealt?.length && own) setScoreOpened(r.groupDealt);
    await p.onChanged();
    setHanding(false);
    setFill("");
  }

  async function answer(qid: string, value: AnswerValue, more?: { mine?: boolean }) {
    const q = set.find((x) => x.id === qid)!;
    const s = saving.current[qid];
    if (s) { clearTimeout(s.t); delete saving.current[qid]; }
    setPending((x) => ({ ...x, [qid]: value }));
    const payload = q.kind === "short" || isOpen(q) ? { text: value } : q.kind === "multi" ? { multi: value } : q.kind === "order" ? { order: value } : { choice: value };
    const r = await op<{ ok: boolean; error?: string; near?: true | string; dealt?: { id: string; title: string; lesson?: string }[]; groupDealt?: { id: string; title: string; lesson?: string }[] }>(p.courseId, { op: "answer", studentId: p.studentId, moduleId: m.id, qid, ...payload, ...more });
    if (!r.ok) toast(r.error ?? "Couldn’t save that answer", { icon: "quiz", tone: "plain" });
    setNear((x) => { const n = { ...x }; if (r.near) n[qid] = r.near; else delete n[qid]; return n; });
    // Cards this answer dealt are said under it; cards the group's score dealt are said with the group's score.
    announceDealt([...(r.dealt ?? []), ...(r.groupDealt ?? [])], !r.groupDealt?.length || !!own);
    if (r.groupDealt?.length && own) setScoreOpened(r.groupDealt);
    if (r.dealt?.length) setOpened((x) => ({ ...x, [qid]: r.dealt! }));
    await p.onChanged();
    setPending((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== qid)));
  }

  const has = (v: AnswerValue | undefined) => v !== undefined && (Array.isArray(v) ? true : String(v).trim() !== "");
  // One question at a time (a card with several, not a Google Form's grid): the question, and one button at the bottom
  // that's always in the same place: Check (Hand in for an open one, Vote for a vote), then Next. Once it's all
  // answered (or handed in), every question shows again with how it went.
  const finished = progress?.status === "done" || (atEnd && !left.length);
  const stepping = set.length > 1 && !m.signupView && !set.some((q) => q.grid) && !finished;
  const [step, setStep] = useState(() => Math.max(0, set.findIndex((q) => progress?.answers?.[q.id] === undefined)));
  const at = Math.min(step, Math.max(0, set.length - 1));
  /** What's on a question now: picked, typed or put in order, not yet checked (or handed in). */
  const nowValue = (q: Question): AnswerValue | undefined => {
    if (q.kind === "order") return (drafts[q.id] ?? answers[q.id] ?? (atEnd ? valueOf(q) : undefined) ?? optionOrder(q, p.studentId, !isVote(m, q) && !isFree(m, q)).map((oi) => q.options[oi])) as AnswerValue;
    if (q.kind === "multi") return (drafts[q.id] ?? (atEnd ? valueOf(q) : answers[q.id]) ?? []) as AnswerValue;
    const v = q.id in drafts ? drafts[q.id] : atEnd ? valueOf(q) : answers[q.id];
    return typeof v === "string" ? v.trim() : v ?? undefined;
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const lockedOf = (q: Question) => (atEnd && (progress?.answers?.[q.id] !== undefined || !left.length)) || (isFree(m, q) && progress?.answers?.[q.id] !== undefined) || handing || results[q.id] === true || (tried && results[q.id] !== undefined && !(q.id in pending));
  const optBtn = (on: boolean, extra = "") => `press flex items-center gap-2.5 rounded-[10px] border px-3 text-left ${p.big ? "py-3.5 text-[16px]" : "py-2.5 text-[14px]"} ${extra || (on ? "border-ink bg-white" : "border-line bg-white hover:border-line-strong hover:bg-[#fafaf9]")}`;
  // The bar under the one question shown: back, where you are, and the one button (kept drafts are only touched when
  // something is typed or pressed).
  /* eslint-disable react-hooks/refs */
  const stepBar = !stepping ? null : (() => {
        const q = set[at], v = nowValue(q), lk = lockedOf(q);
        const sentQ = progress?.answers?.[q.id] !== undefined || q.id in pending;
        const ready = has(v as AnswerValue) && !(Array.isArray(v) && !v.length);
        const toCheck = !atEnd && (!sentQ || (!lk && !same(v, answers[q.id])));
        const last = at === set.length - 1;
        const word = isOpen(q) ? "Hand in" : isVote(m, q) || isFree(m, q) ? "Vote" : "Check";
        const r = results[q.id], checked = !atEnd && sentQ && !toCheck && r !== undefined && !(q.id in pending);
        const empty = left.filter((x) => !x.optional && !given(x));
        const big = p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4";
        return (
          // (In a bundle the bundle has the bar at the foot: this is a plain row under the question.)
          <div style={kb && !p.group ? { bottom: kb - 12 } : undefined} className={p.group ? "mt-5 flex items-center gap-3" : "sticky -bottom-3 z-10 -mx-6 -mb-6 flex items-center gap-3 rounded-b-[inherit] border-t border-line bg-white px-6 pb-6 pt-3 sm:-bottom-8 sm:-mx-8 sm:-mb-8 sm:px-8 sm:pb-8"}>
            <button onClick={() => setStep(at - 1)} disabled={at === 0} aria-label="Previous question" className="btn btn-quiet press h-9 w-9 flex-none justify-center px-0 disabled:opacity-30"><Icon name="chevron" size={14} className="rotate-90" /></button>
            <span className="flex items-center gap-1.5">
              {set.map((x, i) => {
                const tone = i === at ? "w-5 bg-ink" : results[x.id] === true ? "w-2 bg-ok" : results[x.id] === false ? "w-2 bg-bad" : progress?.answers?.[x.id] !== undefined || (atEnd && given(x)) ? "w-2 bg-ink-3" : "w-2 bg-line-strong";
                return <button key={x.id} onClick={() => setStep(i)} aria-label={`Question ${i + 1}`} aria-current={i === at ? "step" : undefined} className={`h-2 rounded-full transition-all duration-300 ${tone}`} />;
              })}
            </span>
            <span className="mono text-[12px] text-ink-3">{at + 1} / {set.length}</span>
            {checked && <span className={`pop flex items-center gap-1 text-[13px] ${r ? "text-ok" : "text-bad"}`}><Icon name={r ? "check" : "x"} size={14} strokeWidth={2.2} />{r ? "Right" : "Not quite"}</span>}
            {!atEnd && sentQ && r === undefined && !(q.id in pending) && <span className="text-[12.5px] text-ink-3">{isOpen(q) ? "Handed in" : "Your vote is in"}</span>}
            <span className="flex-1" />
            {toCheck ? (
              <button onClick={() => void answer(q.id, v as AnswerValue)} disabled={!ready || q.id in pending} className={`btn btn-dark press ${big}`}><Icon name={isOpen(q) ? "send" : "check"} size={14} /> {q.id in pending ? "Checking…" : word}</button>
            ) : atEnd && last ? (
              <button onClick={() => void handIn()} disabled={empty.length > 0 || handing} data-fill={fill || undefined} title={empty.length ? `${empty.length} still to answer` : undefined} className={`btn btn-dark press handin ${handing ? "disabled:opacity-100" : ""} ${big}`}>{fill === "done" ? <><AllSetCheck size={15} delay={0} onGreen /> Handed in</> : "Hand in"}</button>
            ) : !last ? (
              <button onClick={() => setStep(at + 1)} className={`btn ${atEnd ? "btn-dark" : sentQ ? "btn-dark" : "btn-ghost"} press ${big}`}>{atEnd || sentQ ? "Next" : "Skip"} <Icon name="arrow" size={13} /></button>
            ) : null}
          </div>
        );
  })();
  /* eslint-enable react-hooks/refs */

  return (
    <div className="space-y-6">
      {/* eslint-disable-next-line react-hooks/refs -- kept drafts are touched only when something is typed or pressed */}
      {set.map((q, qi) => {
        if (stepping && qi !== at) return null;
        // (Skipped on a card that's handed in: closed too.)
        const sent = progress?.answers?.[q.id] !== undefined || q.id in pending || (atEnd && !left.length);
        const skipped = sent && progress?.answers?.[q.id] === undefined && !(q.id in pending);
        const picked = atEnd && !sent ? valueOf(q) : answers[q.id];
        // (Picked again after checking: what's picked now isn't checked yet, so it's not marked.)
        const showResult = !(q.id in pending) && has(picked) && results[q.id] !== undefined && (!stepping || atEnd || !(q.id in drafts) || same(drafts[q.id], answers[q.id]));
        const right = results[q.id];
        const rv = reveal[q.id];
        // The right answer, shown after the last try of a group with tries.
        const keyIn = !!rv && (rv.answer !== undefined || !!rv.answerSet || !!rv.order || !!rv.accept);
        const locked = (atEnd && sent) || (isFree(m, q) && sent) || handing || right === true || (tried && right !== undefined && !(q.id in pending));
        // Questions with a right answer are always mixed per student, so the answer isn’t always the first option. Polls keep the teacher’s order.
        const vote = isVote(m, q), free = isFree(m, q), tally = m.tallies?.[q.id];
        const order = q.scale ? q.options.map((_, i) => i) : optionOrder(q, p.studentId, !vote && !free);
        // A row of a grid (from a Google Form): its row label, then a box for each column; the columns' names over the first row.
        if (q.grid) {
          const first = set[qi - 1]?.grid !== q.grid, multi = q.kind === "multi";
          const cur = (atEnd && !sent ? valueOf(q) : answers[q.id]) as number | number[] | undefined;
          const on = (oi: number) => (multi ? Array.isArray(cur) && cur.includes(oi) : cur === oi);
          const pick = (oi: number) => {
            if (locked || sent) return;
            const next: AnswerValue = multi ? (on(oi) ? (cur as number[]).filter((x) => x !== oi) : [...((cur as number[] | undefined) ?? []), oi]) : oi;
            if (atEnd) { if (multi || !unpick(q, oi)) keep(q.id, next, 0); } else void answer(q.id, next);
          };
          const cols = `minmax(7rem,1.4fr) repeat(${q.options.length}, minmax(3.2rem,1fr))`;
          return (
            <div key={q.id} className={first ? "" : "-mt-6"} data-grid-row>
              {first && <p className={`mb-2 font-medium ${p.big ? "text-[18px]" : "text-[15px]"}`}><MathText text={q.grid} />{set.some((x) => x.grid === q.grid && !x.optional) && <span className="ml-1 text-bad" title="Must be answered" aria-label="must be answered">*</span>}{multi && <span className="ml-2 text-[12px] font-normal text-ink-3">Choose all that apply</span>}</p>}
              {first && <div className="grid items-end gap-1 px-1 pb-1 text-center text-[12px] text-ink-3" style={{ gridTemplateColumns: cols }}><span />{q.options.map((o, oi) => <span key={oi}><MathText text={o} /></span>)}</div>}
              <div className="grid items-center gap-1 rounded-[10px] border border-line bg-white px-1 py-1.5" style={{ gridTemplateColumns: cols }}>
                <span className={`px-2 ${p.big ? "text-[16px]" : "text-[14px]"}`}><MathText text={q.text} /></span>
                {q.options.map((o, oi) => (
                  <button key={oi} onClick={() => pick(oi)} disabled={locked || sent} aria-pressed={on(oi)} aria-label={`${q.grid}, ${q.text}: ${o}`} className="press mx-auto flex h-8 w-8 items-center justify-center rounded-full hover:bg-lane disabled:hover:bg-transparent">
                    <span className={`flex h-4 w-4 items-center justify-center border ${multi ? "rounded" : "rounded-full"} ${on(oi) ? "border-ink bg-ink text-white" : "border-line-strong"}`}>{on(oi) && (multi ? <Icon name="check" size={10} strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-white" />)}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        }
        return (
          <fieldset key={q.id}>
            <legend className={`font-medium ${p.big ? "text-[18px]" : "text-[15px]"}`}>
              {/* One question: no number. With no words of its own, the card's title asks it. */}
              {set.length > 1 && <span className="mono mr-2">{String(qi + 1).padStart(2, "0")}</span>}
              <MathText text={q.text.trim() || (set.length > 1 ? m.title : "")} />
              {q.kind === "multi" && <span className="ml-2 text-[12px] font-normal text-ink-3">Choose all that apply</span>}
              {/* (When some may be left out, as on a Google Form: the ones that must be answered get a *.) */}
              {!q.optional && set.some((x) => x.optional) && <span className="ml-1 text-bad" title="Must be answered" aria-label="must be answered">*</span>}
            </legend>

            {isOpen(q) ? (() => {
              const draft = String(sent ? answers[q.id] ?? "" : valueOf(q) ?? "");
              return skipped ? null : sent ? (
                <div className="mt-2.5">
                  <p className={`whitespace-pre-wrap break-words rounded-[10px] border px-3.5 py-2.5 leading-relaxed ${p.big ? "text-[16px]" : "text-[14px]"} ${right === true ? "border-ok/50 bg-ok/[0.05]" : right === false ? "border-bad/45 bg-bad/[0.04]" : "border-line bg-[#fafaf9]"}`}>{q.input === "file" ? <FileLink value={draft} /> : draft}</p>
                  <p className={`mt-1.5 flex items-center gap-1 text-[12.5px] ${right === true ? "text-ok" : right === false ? "text-bad" : "text-ink-3"}`}>
                    {right === undefined ? (q.collect ? "Handed in." : "Handed in. Your teacher will check it.") : <><Icon name={right ? "check" : "x"} size={14} strokeWidth={2.2} /> {right ? "Right" : "Not right"}</>}
                  </p>
                </div>
              ) : (
                <div className="mt-2.5">
                  {q.input === "file" ? <FileAnswer value={draft} disabled={handing} onChange={(v) => keep(q.id, v, 0)} />
                  : q.input ? <input type={q.input} value={draft} onChange={(e) => keep(q.id, e.target.value, q.input === "number" ? 700 : 0)} disabled={handing} aria-label={`Answer to question ${qi + 1}`} inputMode={q.input === "number" ? "decimal" : undefined}
                    className={`field ${q.input === "number" ? "w-40" : "w-auto"} ${p.big ? "h-12 text-[16px]" : "h-10 text-[14px]"}`} />
                  : <textarea value={draft} onChange={(e) => keep(q.id, e.target.value)} maxLength={5000} rows={3} disabled={handing} placeholder="Write your answer" aria-label={`Answer to question ${qi + 1}`}
                    className={`field w-full resize-y py-2.5 leading-relaxed [field-sizing:content] min-h-[5rem] ${p.big ? "text-[16px]" : "text-[14px]"}`} />}
                  {/* (Bottom right, where every card's next step is.) */}
                  {!atEnd && !stepping && <div className="mt-3 flex justify-end"><button onClick={() => void answer(q.id, draft.trim())} disabled={!draft.trim() || q.id in pending} className={`btn btn-dark press ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}>Hand in</button></div>}
                </div>
              );
            })() : q.kind === "short" ? (() => {
              const draft = String(drafts[q.id] ?? (typeof picked === "string" ? picked : ""));
              return (
                <form className="mt-2.5 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) answer(q.id, draft.trim()); }}>
                  <input value={draft} disabled={locked}
                    onChange={(e) => (atEnd ? keep(q.id, e.target.value) : setDrafts((d) => ({ ...d, [q.id]: e.target.value })))}
                    placeholder="Type your answer" aria-label={`Answer to question ${qi + 1}`}
                    className={`field ${p.big ? "h-12 text-[16px]" : "h-10"} ${showResult ? (right ? "border-ok/50 bg-ok/[0.04]" : "border-bad/45") : ""}`} />
                  {!locked && !atEnd && !stepping && <button className="btn btn-ghost press h-10 flex-none" disabled={!draft.trim()}>Check</button>}
                  {showResult && <span className={`pop flex items-center ${right ? "text-ok" : "text-bad"}`}><Icon name={right ? "check" : "x"} size={16} strokeWidth={2.2} /></span>}
                </form>
              );
            })() : q.kind === "multi" ? (() => {
              const cur = (drafts[q.id] ?? picked ?? []) as number[];
              const key = (rv?.answerSet ?? []) as number[];
              const toggle = (oi: number) => {
                const next = cur.includes(oi) ? cur.filter((x) => x !== oi) : [...cur, oi];
                if (atEnd) keep(q.id, next, 0); else setDrafts((d) => ({ ...d, [q.id]: next }));
              };
              return (
                <div className="mt-2.5">
                  <div className="grid gap-2">
                    {order.map((oi) => {
                      const on = cur.includes(oi);
                      const tone = keyIn && key.length ? (key.includes(oi) ? (on ? "border-ok/50 bg-ok/[0.06]" : "border-dashed border-ok/60 bg-white") : on ? "border-bad/45 bg-bad/[0.05]" : "") : on && locked && showResult ? (right ? "border-ok/50 bg-ok/[0.06]" : "border-bad/45 bg-bad/[0.05]") : "";
                      return (
                        <button key={oi} onClick={() => !locked && toggle(oi)} disabled={locked} aria-pressed={on} className={optBtn(on, tone)}>
                          <span className={`flex h-4 w-4 flex-none items-center justify-center rounded border ${on ? "border-ink bg-ink text-white" : "border-line-strong"}`}>{on && <Icon name="check" size={10} strokeWidth={3} />}</span>
                          <span className="flex-1"><MathText text={q.options[oi]} /></span>
                        </button>
                      );
                    })}
                  </div>
                  {!locked && !atEnd && !stepping && (
                    // Where Done comes once it's answered: the bottom right, the same button.
                    <div className="mt-4 flex items-center gap-2">
                      {showResult && <span className={`pop flex items-center gap-1 text-[13px] ${right ? "text-ok" : "text-bad"}`}><Icon name={right ? "check" : "x"} size={14} strokeWidth={2.2} />{right ? "Right" : ""}</span>}
                      <button onClick={() => answer(q.id, cur)} disabled={!cur.length} className={`btn btn-dark press ml-auto ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}><Icon name="check" size={14} /> {free ? "Vote" : "Check"}</button>
                    </div>
                  )}
                  {locked && showResult && (right || keyIn) && <p className={`pop mt-1.5 flex items-center gap-1 text-[13px] ${right ? "text-ok" : "text-bad"}`}><Icon name={right ? "check" : "x"} size={14} strokeWidth={2.2} /> {right ? "Right" : "Not right"}</p>}
                </div>
              );
            })() : q.kind === "order" ? (() => {
              const cur = ((drafts[q.id] ?? picked) as string[] | undefined) ?? order.map((oi) => q.options[oi]);
              const move = (i: number, d: number) => {
                const j = i + d;
                if (j < 0 || j >= cur.length || locked) return;
                const next = [...cur];
                [next[i], next[j]] = [next[j], next[i]];
                if (atEnd) keep(q.id, next, 0); else setDrafts((x) => ({ ...x, [q.id]: next }));
              };
              const correct = rv?.order;
              return (
                <div className="mt-2.5">
                  <ol className="space-y-1.5">
                    {cur.map((t, i) => (
                      <li key={t} className={`flex items-center gap-2 rounded-[10px] border bg-white px-2 py-1.5 transition-transform ${correct ? (correct[i] === t ? "border-ok/50" : "border-bad/45") : "border-line"} ${p.big ? "text-[16px]" : "text-[14px]"}`}>
                        <span className="mono w-5 text-center">{i + 1}</span>
                        <span className="flex-1"><MathText text={t} /></span>
                        {!locked && (
                          <span className="flex">
                            <button onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move “${t}” up`} className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-lane disabled:opacity-25"><Icon name="chevron" size={14} className="rotate-180" /></button>
                            <button onClick={() => move(i, 1)} disabled={i === cur.length - 1} aria-label={`Move “${t}” down`} className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-lane disabled:opacity-25"><Icon name="chevron" size={14} /></button>
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                  {!locked && !atEnd && !stepping && (
                    <div className="mt-2 flex items-center gap-2">
                      <button onClick={() => answer(q.id, cur)} className="btn btn-ghost press h-8">Check</button>
                      {showResult && <span className={`pop flex items-center gap-1 text-[13px] ${right ? "text-ok" : "text-bad"}`}><Icon name={right ? "check" : "x"} size={14} strokeWidth={2.2} /></span>}
                    </div>
                  )}
                  {locked && showResult && <p className={`pop mt-1.5 flex items-center gap-1 text-[13px] ${right ? "text-ok" : "text-bad"}`}><Icon name={right ? "check" : "x"} size={14} strokeWidth={2.2} /> {right ? "Right" : "Not right"}</p>}
                  {correct && !right && <p className="rise mt-1.5 text-[12.5px] text-ink-2">Correct order: {correct.join(" → ")}</p>}
                </div>
              );
            })() : m.signupView ? (
              // A sign-up: each option is a group. Pick one to join it (and pick another to move, until the groups are locked).
              <div className="mt-2.5 grid gap-2">
                {q.options.map((opt, oi) => {
                  const v = m.signupView!;
                  const mine = v.mine === oi;
                  const full = !!v.max && v.counts[oi] >= v.max && !mine;
                  return (
                    <button key={oi} onClick={() => { if (mine) return; setJoined(oi); void answer(q.id, oi); }} disabled={v.locked || full || q.id in pending} aria-pressed={mine}
                      className={`press flex flex-col items-stretch gap-1.5 rounded-xl border px-3.5 py-3 text-left transition-colors disabled:cursor-not-allowed ${mine ? "border-[#4b56a8]/50 bg-[#eef0fb]" : full ? "border-line bg-lane/60 opacity-60" : "border-line bg-white hover:border-line-strong"}`}>
                      <span className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 font-medium"><MathText text={opt} /></span>
                        <span className={`mono text-[12px] ${full ? "text-bad" : "text-ink-3"}`}>{v.counts[oi]}{v.max ? `/${v.max}` : ""}</span>
                      </span>
                      {(() => {
                        // Who's in it, as names; yours is You (it hops in when you join).
                        const others = (v.names?.[oi] ?? []).filter((n, i, all) => !(mine && n === v.me && all.indexOf(n) === i));
                        if (!others.length && !mine) return null;
                        return (
                          <span className="flex flex-wrap gap-1">
                            {others.map((n, i) => <span key={i} className="chip h-[22px] bg-lane text-[11.5px] text-ink-2">{n}</span>)}
                            {mine && <span key={`you-${joined === oi}`} className={`chip h-[22px] bg-[#dfe3f7] text-[11.5px] font-medium text-[#4b56a8] ${joined === oi ? "name-hop" : ""}`}>You</span>}
                          </span>
                        );
                      })()}
                      {mine ? null : full ? <span className="text-[11.5px] text-bad">Full</span> : null}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={q.scale ? "mt-2.5 flex flex-wrap items-center gap-2" : "mt-2.5 grid gap-2"}>
                {q.scale?.low && <span className="text-[12.5px] text-ink-3">{q.scale.low}</span>}
                {order.map((oi) => {
                  const opt = q.options[oi];
                  // A poll: pick (pick it again to clear it), then submit. Once in, the vote can't change.
                  const voted = vote && progress?.answers?.[q.id] !== undefined;
                  const isPicked = stepping && !atEnd && !vote && !free ? (q.id in drafts ? drafts[q.id] : picked) === oi : free && !sent ? valueOf(q) === oi : vote ? (voted ? progress!.answers![q.id] === oi : valueOf(q) === oi) : picked === oi;
                  const isKey = keyIn && rv?.answer === oi && !isPicked;
                  let tone = "";
                  if (vote) tone = isPicked ? "border-[#4b56a8]/50 bg-[#eef0fb]" : voted ? "border-line bg-white opacity-60" : "";
                  else if (isPicked && showResult) tone = right ? "border-ok/50 bg-ok/[0.06]" : "border-bad/45 bg-bad/[0.05] shake";
                  else if (isKey) tone = "border-dashed border-ok/60 bg-white";
                  return (
                    <button key={`${oi}-${isPicked && showResult && !vote ? (right ? "y" : "n") : ""}`}
                      onClick={() => (atEnd ? !sent && !unpick(q, oi) && keep(q.id, oi, 0) : free ? setDrafts((d) => ({ ...d, [q.id]: oi })) : vote ? !voted && setDrafts((d) => { const n = { ...d }; if (n[q.id] === oi) delete n[q.id]; else n[q.id] = oi; return n; }) : stepping ? !locked && setDrafts((d) => ({ ...d, [q.id]: oi })) : answer(q.id, oi))}
                      disabled={vote ? voted : locked} aria-pressed={isPicked} className={`${optBtn(isPicked, tone)} ${q.scale ? "min-w-11 justify-center" : ""}`}>
                      {!q.scale && <span className={`flex h-4 w-4 flex-none items-center justify-center rounded-full border ${isPicked ? "border-ink bg-ink" : "border-line-strong"}`}>
                        {isPicked && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </span>}
                      <span className={q.scale ? "" : "min-w-0 flex-1"}><MathText text={opt} /></span>
                      {isPicked && showResult && !vote && <span className={`pop ${right ? "text-ok" : "text-bad"}`}><Icon name={right ? "check" : "x"} size={15} strokeWidth={2.2} /></span>}
                      {isPicked && voted && <span className="text-[11.5px] font-medium text-[#4b56a8]">Your vote</span>}
                      {isKey && <span className="text-[11.5px] text-ok">Answer</span>}
                    </button>
                  );
                })}
                {q.scale?.high && <span className="text-[12.5px] text-ink-3">{q.scale.high}</span>}
              </div>
            )}
            {vote && !atEnd && !stepping && !m.signupView && (!q.kind || q.kind === "choice") && progress?.answers?.[q.id] === undefined && (
              <div className="mt-4 flex items-center gap-3">
                <span className="text-[12.5px] text-ink-3">{typeof drafts[q.id] === "number" ? "You can't change it once it's in." : "Pick one. Pick it again to clear it."}{m.anonymous ? " Anonymous: no one, your teacher included, sees how you voted." : ""}</span>
                <button onClick={() => { const v = drafts[q.id]; if (typeof v === "number") answer(q.id, v); }} disabled={typeof drafts[q.id] !== "number" || q.id in pending}
                  className={`btn btn-dark press ml-auto ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}><Icon name="check" size={14} /> {q.id in pending ? "Sending…" : "Vote"}</button>
              </div>
            )}
            {/* (One question at a time, the vote line above isn't shown: that it's anonymous still is.) */}
            {vote && stepping && m.anonymous && progress?.answers?.[q.id] === undefined && <p className="mt-3 text-[12.5px] text-ink-3">Anonymous: no one, your teacher included, sees how you voted.</p>}
            {/* Nothing's right or wrong here: it's picked, then voted. */}
            {free && !atEnd && !stepping && q.kind !== "multi" && !sent && <div className="mt-4 flex justify-end"><button onClick={() => { const v = drafts[q.id]; if (typeof v === "number") void answer(q.id, v); }} disabled={typeof drafts[q.id] !== "number"} className={`btn btn-dark press ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}><Icon name="check" size={14} /> Vote</button></div>}
            {m.signupView && (
              <p className="mt-2 text-[12.5px] text-ink-3">
                {m.signupView.locked ? "The groups are set." : m.signupView.mine === undefined ? "Pick the group you want to join." : "You can switch until your teacher locks the groups."}
              </p>
            )}
            {/* The class's votes held back by the teacher: after the due date, or not shown. */}
            {vote && !m.signupView && progress?.answers?.[q.id] !== undefined && !tally && m.showResults && (
              <p className="mt-3 rounded-xl bg-lane px-3 py-2.5 text-[12.5px] text-ink-2">{m.showResults === "due" && m.due ? `How the class voted shows after ${new Date(`${m.due}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}.` : "Your teacher will share how the class voted."}</p>
            )}
            {vote && !m.signupView && progress?.answers?.[q.id] !== undefined && tally && (() => {
              // How the class voted, once you have.
              const all = Math.max(1, tally.reduce((a, b) => a + b, 0));
              return (
                <div className="rise mt-3 space-y-1.5 rounded-xl bg-lane p-3">
                  <div className="text-[12px] text-ink-3">How the class voted · {tally.reduce((a, b) => a + b, 0)} vote{tally.reduce((a, b) => a + b, 0) === 1 ? "" : "s"}</div>
                  {q.options.map((o, oi) => (
                    <div key={oi} className="flex items-center gap-2 text-[12.5px]">
                      <span className="w-28 flex-none truncate text-ink-2"><MathText text={o} /></span>
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full bg-[#4b56a8] transition-[width] duration-700 ease-[var(--ease-out)]" style={{ width: `${(100 * (tally[oi] ?? 0)) / all}%` }} /></span>
                      <span className="mono w-8 text-right">{tally[oi] ?? 0}</span>
                    </div>
                  ))}
                </div>
              );
            })()}

            {showResult && !right && tried && !vote && !keyIn && (
              <>
                <p className="rise mt-1.5 text-[12.5px] text-bad">Not quite. <span className="text-ink-3">The right answers show after your last try.</span></p>
                {opened[q.id] && <OpenedCards cards={opened[q.id]} course={p.course} caption="This one will help" />}
              </>
            )}
            {showResult && !right && !tried && !vote && !locked && (!q.kind || q.kind === "choice" || q.kind === "short") && (
              opened[q.id] ? (
                <>
                  <p className="rise mt-1.5 text-[12.5px] text-ink-2"><span className="text-bad">Not quite.</span> Look at the card below, then have another go here.</p>
                  <OpenedCards cards={opened[q.id]} course={p.course} caption="This one will help" />
                </>
              ) : (
                <p className="rise mt-1.5 text-[12.5px] text-bad">{p.group || own ? "Not quite. Try again if you like: the score counts your first answer." : "Not quite. Try again if you like: your first answer is the one that counts."}</p>
              )
            )}
            {q.kind === "short" && near[q.id] && results[q.id] === undefined && !(q.id in pending) && (
              near[q.id] === true ? (
                <p className="rise mt-1.5 text-[12.5px] text-warn">Very close. Check your spelling: this one didn’t count.</p>
              ) : near[q.id] !== "no" && (
                <div className="rise mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-lane px-3 py-2 text-[13px]">
                  <span>Is this your word? <span className="font-medium">{near[q.id]}</span></span>
                  <button onClick={() => { const w = near[q.id] as string; setDrafts((x) => ({ ...x, [q.id]: w })); void answer(q.id, w, { mine: true }); }} className="btn btn-dark press ml-auto h-8 px-3 text-[12.5px]">Yes, that’s my word</button>
                  <button onClick={() => setNear((x) => ({ ...x, [q.id]: "no" }))} className="btn btn-ghost press h-8 px-3 text-[12.5px]">No</button>
                </div>
              )
            )}
            {skipped && <p className="mt-1.5 text-[12.5px] text-ink-3">Skipped</p>}
            {/* Right now, after a first answer that wasn't: the score goes by the first, so it's said here (the total
                would otherwise read one short of the ticks). */}
            {showResult && right && !vote && !free && !stepping && progress?.first?.[q.id] === false && <p className="mt-1.5 text-[12.5px] text-ink-3">Right now · your first answer is the one that counts, and it wasn’t</p>}
            {/* A vote, or a right answer, that dealt cards: say which, so they're easy to find. */}
            {opened[q.id] && (vote || free || (showResult && right)) && <OpenedCards cards={opened[q.id]} course={p.course} caption={opened[q.id].length > 1 ? "Cards just for you" : "A card just for you"} />}
            {keyIn && q.kind === "short" && !right && rv?.accept && (
              <p className="rise mt-1.5 text-[12.5px] text-ink-2">Accepted answer: <span className="font-medium text-ok">{rv.accept}</span></p>
            )}
            {(showResult || keyIn) && rv?.explain && (
              <p className="rise mt-2 flex gap-2 rounded-lg bg-lane px-3 py-2 text-[13px] leading-relaxed text-ink-2">
                <Icon name="sparkles" size={13} className="mt-[3px] flex-none text-ink-3" /><span><span className="font-medium text-ink">Why: </span><MathText text={rv.explain} /></span>
              </p>
            )}
          </fieldset>
        );
      })}
      {stepBar}
      {/* Answered one at a time, and every question can be skipped: a way to finish without answering (no score). */}
      {!atEnd && !m.poll && set.length > 0 && set.every((q) => q.optional) && progress?.status !== "done" && !Object.keys(progress?.answers ?? {}).length && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
          <span className="text-[12.5px] text-ink-3">You can skip these questions.</span>
          <button disabled={handing} onClick={async () => {
            setHanding(true);
            const r = await op<{ ok?: boolean; error?: string }>(p.courseId, { op: "setProgress", studentId: p.studentId, moduleId: m.id, status: "done" });
            if (r.ok === false) toast(r.error ?? "Couldn’t finish it", { icon: "quiz", tone: "plain" });
            await p.onChanged();
            setHanding(false);
          }} className={`btn btn-ghost press ml-auto ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}>Skip and finish</button>
        </div>
      )}
      {atEnd && left.length > 0 && !stepping && (() => {
        const empty = left.filter((q) => !q.optional && !given(q));
        return (
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <span className="text-[12.5px] text-ink-3">{empty.length ? `${left.filter((q) => !q.optional).length - empty.length} of ${left.filter((q) => !q.optional).length} answered` : fill === "done" ? "" : "You can change your answers until you hand in."}</span>
            <button onClick={() => void handIn()} disabled={empty.length > 0 || handing} data-fill={fill || undefined} className={`btn btn-dark press handin ml-auto ${handing ? "disabled:opacity-100" : ""} ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}>{fill === "done" ? <><AllSetCheck size={15} delay={0} onGreen /> Handed in</> : "Hand in"}</button>
          </div>
        );
      })()}
      {/* Back on a card whose answers opened cards before: they're shown again (no NEW now), and open straight away. */}
      {(() => {
        const now = new Set([...Object.values(opened).flat(), ...scoreOpened].map((c) => c.id));
        const before = [...new Map((m.paths ?? []).filter((x) => x.to && !now.has(x.to)).map((x) => [x.to!, { id: x.to!, title: x.title ?? "" }])).values()];
        return before.length > 0 && <OpenedCards cards={before} course={p.course} fresh={false} caption={before.length > 1 ? "Cards just for you" : "A card just for you"} />;
      })()}
      {m.poll && (m.signupView ? m.signupView.mine !== undefined : set.every((q) => progress?.answers?.[q.id] !== undefined)) && (
        // All voted: the card is done (closing it ticks it too); Done just closes it.
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-3"><StatusIcon status="done" size={13} /> {m.signupView ? `You’re in ${m.questions?.[0]?.options[m.signupView.mine!] ?? "a group"}` : "Your vote is in"}</span>
          <button onClick={() => p.onClose(true)} className={`btn btn-dark press ml-auto ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}><Icon name="check" size={14} /> Done</button>
        </div>
      )}
      {/* Not answered yet: Done is there from the start, greyed out; pressed, it says what's left. It lights up (the rows
          below) once everything is answered. */}
      {(() => {
        if (atEnd || p.group || !set.length || set.every((q) => q.optional)) return null;
        const voted = m.signupView ? m.signupView.mine !== undefined : set.every((q) => progress?.answers?.[q.id] !== undefined);
        if (m.poll ? voted : progress?.status === "done") return null;
        const left = set.filter((q) => !q.optional && progress?.answers?.[q.id] === undefined).length;
        const say = m.poll ? (m.signupView ? "Pick a group first" : left > 1 ? `Vote on the ${left} questions first` : "Vote first") : left > 1 ? `Answer the ${left} questions first` : left === 1 && set.length > 1 ? "Answer the last question first" : "Answer the question first";
        return (
          <div className="flex items-center gap-3">
            <button aria-disabled="true" onClick={() => toast(say, { icon: "quiz", tone: "plain" })} title={say}
              className={`btn btn-dark press ml-auto cursor-not-allowed opacity-35 ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}><Icon name="check" size={14} /> Done</button>
          </div>
        );
      })()}
      {/* Answered: what happened on the left, and Done (it closes the card) at the bottom right. */}
      {!graded && !m.poll && progress?.status === "done" && (
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-3"><StatusIcon status="done" size={13} /> {set.every((q) => isVote(m, q)) ? "Your votes are in" : set.length > 1 ? "Your answers are in" : "Your answer is in"}</span>
          {/* Retries (the teacher's Access → Due): answer it all again. Cards these answers dealt stay yours. */}
          {own && own.attempt < own.attempts && <button disabled={restarting} onClick={() => void retake()} className="btn btn-ghost press h-8" title="Cards your answers already opened stay yours"><Icon name="reset" size={13} /> Try again ({own.attempts >= 99 ? "as often as you like" : `${own.attempts - own.attempt} left`})</button>}
          {!p.group && <button onClick={() => p.onClose(true)} className={`btn btn-dark press ml-auto ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}><Icon name="check" size={14} /> Done</button>}
        </div>
      )}
      {graded > 0 && progress?.status === "done" && (
        <div className="pop text-[14px]">
          <span className="flex w-full flex-wrap items-center gap-2">
            {(progress?.score ?? 0) >= graded ? <StatusIcon status="done" size={15} /> : <Icon name="quiz" size={15} className="text-ink-3" />}
            {unchecked(m, progress).length > 0 ? <span>{progress?.score ?? 0} of {scoredOf(m, progress).length} right so far<span className="text-ink-3"> · {unchecked(m, progress).length} for your teacher to check</span></span> : own?.score === undefined && !scoredOf(m, progress).length ? <span className="text-ink-2">Handed in</span> : <>Score {own?.score !== undefined ? <span className="font-mono">{own.score}%</span> : <span className="font-mono">{progress?.score ?? 0} / {scoredOf(m, progress).length}</span>}</>}
            {own && own.attempts > 1 && <span className="whitespace-nowrap text-[12.5px] text-ink-3">· try {own.attempt} of {own.attempts}{own.counted !== undefined && own.attempt > 1 ? `, ${own.average ? "average" : "best"} ${own.counted}%` : ""}</span>}
            {!p.group && <button onClick={() => p.onClose(true)} className={`btn btn-dark press ml-auto ${p.big ? "h-11 px-5 text-[15px]" : "h-9 px-4"}`}><Icon name="check" size={14} /> Done</button>}
          </span>
          {scoreOpened.length > 0 && <OpenedCards cards={scoreOpened} course={p.course} caption="Your score opened this" />}
          {/* Nothing to try again for once every answer is right. */}
          {/* (No score at all, every question skipped: a try is still theirs to use, once nothing waits for the teacher.) */}
          {own && own.attempt < own.attempts && (own.score === undefined || own.score < 100 || unchecked(m, progress).length > 0) && (
            <span className="mt-2.5 flex flex-wrap items-center gap-2">
              <button disabled={restarting} onClick={() => void retake()} className="btn btn-ghost press h-8"><Icon name="reset" size={13} /> Try again ({own.attempts >= 99 ? "as often as you like" : `${own.attempts - own.attempt} left`})</button>
              <span className="text-[12.5px] text-ink-3">{own.average ? "The average of your tries counts." : "Your best try counts."}{unchecked(m, progress).length > 0 ? " Trying again now, the answers your teacher hasn’t checked count as not right for this try." : ""}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}


/** On a card done in groups: who's in the student's group, with the roles the teacher gave (theirs first). */
function GroupLine({ course, m, me }: { course: Course; m: Module; me: string }) {
  const g = groupingOf(course, m)?.groups.find((x) => x.studentIds.includes(me));
  if (!g) return null;
  const name = (id: string) => (id === me ? "You" : course.students.find((s) => s.id === id)?.name ?? "");
  const ids = [me, ...g.studentIds.filter((x) => x !== me)];
  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-2">
      <span className="font-medium text-ink">{g.name}</span>
      {ids.map((id) => (
        <span key={id} className="inline-flex items-center gap-1 rounded-full bg-lane px-2 py-0.5">
          {name(id)}{g.roles?.[id] && <span className="font-medium text-[#4b56a8]">· {g.roles[id]}</span>}
        </span>
      ))}
    </div>
  );
}


/** What a student submitted on their own Page or Worksheet, newest first: each version opens to show what was sent.
 *  One their teacher hasn't opened yet can be deleted; once opened, it stays. */
function Submitted({ list, courseId, studentId, moduleId, rich, onChanged }: { list: import("@/lib/types").Submission[]; courseId: string; studentId: string; moduleId: string; rich?: boolean; onChanged: () => unknown }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <section className="mt-6" aria-label="What you handed in">
      <h3 className="text-[12.5px] font-medium text-ink-2">Handed in</h3>
      <ul className="mt-2 space-y-1.5">
        {[...list].reverse().map((v, i) => {
          const n = list.length - i;
          return (
            <li key={v.id} className="rounded-lg border border-line bg-white">
              <div className="flex items-center gap-2 px-3 py-1.5 text-[12.5px]">
                <button onClick={() => setOpenId((o) => (o === v.id ? null : v.id))} aria-expanded={openId === v.id} className="press flex min-w-0 flex-1 items-center gap-2 py-0.5 text-left">
                  <Icon name="chevron" size={11} className={`flex-none text-ink-3 transition-transform ${openId === v.id ? "" : "-rotate-90"}`} />
                  <span className="font-medium text-ink">{list.length > 1 ? `Version ${n}` : "Your work"}</span>
                  <Stamp at={v.at} className="text-ink-3" />
                </button>
                {v.seenAt ? <span className="flex items-center gap-1 text-ink-3"><Icon name="eye" size={12} /> Seen by your teacher</span> : (
                  <button onClick={async () => {
                    if (!(await ask({ title: list.length > 1 ? `Delete version ${n}?` : "Delete what you handed in?", body: list.length > 1 ? "Your teacher hasn’t opened it yet. It’s gone for good; your other versions stay." : "Your teacher hasn’t opened it yet. It’s gone for good, and the card isn’t handed in any more. What you wrote stays on the page.", confirm: "Delete", danger: true }))) return;
                    const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "removeSubmission", studentId, moduleId, submissionId: v.id });
                    if (r.ok === false) toast(r.error ?? "Couldn’t delete it", { icon: "x", tone: "plain" });
                    else toast(list.length > 1 ? `Deleted version ${n}` : "Deleted what you handed in", { icon: "trash", tone: "plain" });
                    await onChanged();
                  }} className="btn btn-quiet press h-7 px-2 text-[12px] hover:!text-bad"><Icon name="trash" size={12} /> Delete</button>
                )}
              </div>
              {openId === v.id && <div className="border-t border-line px-3 pb-3"><PageView whose="mine" output={v.output} work={v.work} rich={rich} /></div>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** How far a phone's on-screen keyboard covers the page from the bottom (0 when there's none). iOS doesn't shorten the
 *  page for it (Android does, with the viewport's interactive-widget), so a bar at the bottom is lifted by this much. */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!vv) return;
    // (Pinch-zoomed, the visible part is smaller with no keyboard: only a field being typed in counts.)
    const typing = () => { const a = document.activeElement as HTMLElement | null; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName)); };
    const read = () => { const h = Math.round(window.innerHeight - vv.height - vv.offsetTop); setInset(h > 80 && vv.scale < 1.05 && typing() ? h : 0); };
    vv.addEventListener("resize", read); vv.addEventListener("scroll", read);
    return () => { vv.removeEventListener("resize", read); vv.removeEventListener("scroll", read); };
  }, []);
  return inset;
}
