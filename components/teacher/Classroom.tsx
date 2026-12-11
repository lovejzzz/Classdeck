"use client";
// zoom-safe: scrolls from offsetLeft (page pixels); its drawer is drawn into <body>. (See lib/zoom.ts.)
import { InlineText } from "@/components/RichText";
import { held, pressedOlive } from "@/lib/hold";

import { AnswersList } from "./AnswersList";
import { ClassPicture } from "./ClassPicture";
import { marked } from "@/lib/numbers";
import Link from "next/link";
import { Stamp } from "../Stamp";
import { stamp } from "@/lib/time";
import { useEffect, useRef, useState } from "react";
import { ChangedSince, EarlierFeedback } from "../FeedbackHistory";
import { createPortal } from "react-dom";
import { invokeTool, op } from "@/lib/client";
import { asked, isOpen as openQ, unchecked, dueAt, fmtSec, isLate, wallProgress, gradedOf, scoredOf, isFree, isVote } from "@/lib/grading";
import type { ConnectorInfo } from "@/lib/connectors/types";
import { visibleModules } from "@/lib/profile";
import { awaitingFeedback, workState, isNote, faceMeta, faceOf, kindOf, reviewableCard, sharedDoc, openPage, submittedOf, waitsOn, writesOwn } from "@/lib/kinds";
import { FeedThread, PageView } from "../student/PeerWork";
import { docKey, givesFeedback, groupFor, groupingOf, roleOn, repliesNeeded, joined, version } from "@/lib/shared";
import { SharedDoc } from "../SharedDoc";
import { DocReview } from "./DocReview";
import { STATUS_LABEL, TYPE_META, suitOfCard } from "@/lib/ui";
import type { Attachment, CardGrade, CourseState, Lesson, Level, Module, Review, Skill } from "@/lib/types";
import { gradeNow, fmtGrade, gradeMax, readGrade } from "@/lib/gradeview";
import { download, toCsv } from "@/lib/download";
import { toast } from "@/lib/toast";
import { ask as confirm } from "../Confirm";
import { MarkedMedia } from "../Marks";
import { GoogleWhoseContext } from "../cards/GoogleFrame";
import { MathText } from "../MathText";
import { AttachMenu } from "../AttachMenu";
import { AiNote } from "../AiNote";
import { WorkText } from "../CodeBlock";
import { MediaView } from "../cards/Media";
import { Present } from "../Present";
import { WallBoard } from "../WallBoard";
import { RichText } from "../RichText";
import { Avatar, Icon, StatusIcon } from "../Icon";
import { FormAnswers, FormFill, FormTable } from "./ActivityForm";
import { DiscussionThread } from "./DiscussionThread";
import { averaged, countedOf, groupScore, leavesOf, parentOf, treeView, triedGroup, triesFor, scored } from "@/lib/branching";
import { AsWas } from "../AsWas";

/** The longest feedback note (the server keeps the same). */
const FEEDBACK_MAX = 5000;

/** How many names an attention card shows before “and N more”. */
const MANY = 6;

export function Classroom({
  courseId, state, lesson, connectors, sel, setSel, onMessage, readOnly = false, drawerOnly = false, workOnly = false, onOpen, onNext, extraExports = [],
}: {
  /** Show only the work picked and your feedback on it, in the page (the Students tab's main view). */
  workOnly?: boolean;
  /** Open a student's work (from the overview: a name, a cell of the table). */
  onOpen?: (s: { sid: string; mid: string }) => void;
  /** After feedback is given here: go to the next piece of work (the Students tab's list decides which). */
  onNext?: (justDone: { sid: string; mid: string }) => void;
  /** Show only the window with a student's work on a card (the Students tab's student view opens work there). */
  drawerOnly?: boolean;
  /** More choices for the Export menu (the whole course's grades). */
  extraExports?: [string, () => void][];
  /** A co-teacher who can only view: they see the class's work but don't give feedback, remind or fill in forms. */
  readOnly?: boolean;
  /** Open a conversation with a student (for cards with nothing to give feedback on). */
  onMessage?: (studentId: string) => void;
  courseId: string; state: CourseState; lesson: Lesson; connectors: ConnectorInfo[];
  sel: { sid: string; mid: string } | null; setSel: (s: { sid: string; mid: string } | null) => void;
}) {
  const { course, progress, toolUse } = state;
  const visible = Object.fromEntries(course.students.map((s) => [s.id, new Set(visibleModules(lesson, s.id, state.choices[s.id], treeView(course.weeks, progress[s.id]), course).map((m) => m.id))]));
  // The cards students do: a card group is a frame around its cards, not a card of its own.
  const cards = lesson.modules.filter((m) => m.type !== "group");
  /** A student's group on a card, for feedback to the group: its name and members, and whether they wrote one worksheet. */
  const groupOnCard = (m: Module, sid: string) => {
    const shared = sharedDoc(m) && m.writers === "group";
    const hasGroups = !!(m.grouping || course.groups?.length || course.groupings?.length);
    const g = hasGroups ? groupFor(course, m, sid) : undefined;
    if (!g || g.id === "all" || g.studentIds.length < 2) return undefined;
    // Feedback to the whole group goes to those who handed it in (the server sends it to them alone): list just them.
    const ids = shared ? g.studentIds : g.studentIds.filter((id) => id === sid || progress[id]?.[m.id]?.status === "done");
    if (!shared && ids.length < 2) return undefined;
    return { name: g.name, members: ids.map((id) => course.students.find((x) => x.id === id)?.name).filter((x): x is string => !!x), shared };
  };
  // A student's group is worth showing only once the course has a discussion run in groups (or several groups).
  const usesGroups = course.weeks.some((w) => w.lessons.some((l) => l.modules.some((m) => !!m.wall?.byGroup))) || (course.groups?.length ?? 0) > 1;
  const groupName = (sid: string) => (usesGroups ? course.groups?.find((g) => g.studentIds.includes(sid))?.name ?? "" : "");

  // —— who needs attention in this lesson ——
  const DAY = 86400000;
  // "Now" is fixed when the view opens; the page polls, so it never drifts far.
  const [now] = useState(() => Date.now());
  // Attention cards showing every name, not only the first MANY.
  const [allOf, setAllOf] = useState<Set<string>>(new Set());
  // A student's cards for this lesson; while they haven't picked a path, the versions count once.
  // A student's cards in this lesson, with their progress (`counted`: leave out optional cards, for "cards done").
  const statusIn = (sid: string, counted = false) => {
    const mine = visibleModules(lesson, sid, state.choices[sid], treeView(course.weeks, progress[sid]), course).filter((m) => !counted || !m.optional);
    const seen = new Set<string>();
    return mine
      .filter((m) => !m.choice || (!seen.has(m.choice.slot) && (seen.add(m.choice.slot), true)))
      .map((m) => progress[sid]?.[m.id]);
  };
  // Students who have cards in this lesson (cards dealt only to others leave some with none).
  const inLesson = course.students.filter((st) => statusIn(st.id).length > 0);
  const notStarted = inLesson.filter((st) => joined(st) && statusIn(st.id).every((p) => !p || p.status === "todo"));
  // Invited by email and not in yet: listed apart (a reminder can't reach them; the invitation can).
  const notJoined = inLesson.filter((st) => !joined(st));
  // The class's numbers leave out the demo students (the teacher's own tests), unless they're all there is.
  const real = inLesson.some((st) => !st.demo) ? inLesson.filter((st) => !st.demo) : inLesson;
  const stalled = course.students.filter((st) => {
    const ps = statusIn(st.id).filter(Boolean);
    const doing = ps.filter((p) => p!.status === "doing");
    const latest = Math.max(0, ...ps.map((p) => p!.updatedAt));
    return doing.length > 0 && now - latest > 2 * DAY;
  });
  const unpicked = (lesson.choiceSlots ?? []).length
    ? course.students.filter((st) => !notStarted.includes(st) && (lesson.choiceSlots ?? []).some((slot) => !state.choices[st.id]?.[slot]))
    : [];
  // Peer review on a discussion (it asks each student to reply to classmates): who's waiting for replies, who owes them.
  const peerWalls = lesson.modules.filter((m) => m.type === "wall" && (m.wall?.replies ?? 0) > 0);
  const wallPosts = (state.posts ?? []).filter((p) => peerWalls.some((m) => m.id === p.moduleId) && p.studentId !== "teacher");
  const fromClassmate = (p: (typeof wallPosts)[number]) => (p.comments ?? []).some((c) => c.from !== p.studentId && c.from !== "teacher");
  const wallWaiting = (sid: string) => wallPosts.find((p) => p.studentId === sid && !fromClassmate(p))?.moduleId;
  const wallOwing = (sid: string) => peerWalls.find((m) => wallPosts.some((p) => p.moduleId === m.id && p.studentId === sid) && !wallProgress(wallPosts, m.id, sid, repliesNeeded(course, m, sid, (id) => !!visible[id]?.has(m.id))).done)?.id;
  // The same for Pages classmates give feedback on: whose has none yet, and who has given less than the card asks.
  const peerPages = lesson.modules.filter((m) => kindOf(m) === "answer" && m.peers === "comment" && m.writers !== "class");
  const inOn = (m: Module, sid: string) => visible[sid].has(m.id) && progress[sid]?.[m.id]?.status === "done";
  const sameGroup = (m: Module, a: string, b: string) => { const g = groupFor(course, m, a); return !!g && g.id !== "all" && g.studentIds.includes(b); };
  const othersOn = (m: Module, sid: string) => (givesFeedback(m, sid) ? pagesFor(m, sid) : []);
  const pagesFor = (m: Module, sid: string) => course.students.filter((x) => x.id !== sid && inOn(m, x.id) && !(m.writers === "group" && sameGroup(m, sid, x.id)) && (m.peersIn !== "group" || m.writers === "group" || groupFor(course, m, sid)?.studentIds.includes(x.id)));
  const pageKey = (m: Module, sid: string) => (m.writers === "group" ? groupFor(course, m, sid)?.id : undefined) ?? sid;
  const pageWaiting = (sid: string) => peerPages.find((m) => inOn(m, sid) && course.students.some((x) => othersOn(m, x.id).some((y) => y.id === sid)) && !progress[sid][m.id].peerNotes?.some((n) => n.by !== "teacher" && !n.replyTo))?.id;
  const pageOwing = (sid: string) => peerPages.find((m) => {
    if (!m.peerReplies || !inOn(m, sid)) return false;
    const others = othersOn(m, sid), all = new Set(others.map((x) => pageKey(m, x.id)));
    const given = new Set(others.filter((x) => progress[x.id][m.id].peerNotes?.some((n) => n.by === sid)).map((x) => pageKey(m, x.id)));
    return given.size < Math.min(m.peerReplies, all.size);
  })?.id;
  const waitingCell = (sid: string) => wallWaiting(sid) ?? pageWaiting(sid), owingCell = (sid: string) => wallOwing(sid) ?? pageOwing(sid);
  const waiting = course.students.filter((st) => !!waitingCell(st.id));
  const owing = course.students.filter((st) => !!owingCell(st.id));
  const lateCard = (sid: string) => lesson.modules.find((m) => visible[sid].has(m.id) && isLate(m, progress[sid]?.[m.id], now, course.students.find((x) => x.id === sid)?.joinedAt))?.id;
  // A student who hasn't joined the class yet (invited by email, no account linked) isn't overdue: they're not in yet.
  const overdue = course.students.filter((st) => joined(st) && !!lateCard(st.id));
  // Finished written work the teacher hasn't responded to yet.
  const reviewable = (m: Module) => reviewableCard(m);
  const toReviewCell = (sid: string) => lesson.modules.find((m) => visible[sid].has(m.id) && waitsOn(m, progress[sid]?.[m.id]))?.id;
  // A group's worksheet is one piece of work: it's listed once, under the group's name.
  const groupWork = (sid: string) => {
    const mid = toReviewCell(sid);
    const m = mid ? lesson.modules.find((x) => x.id === mid) : undefined;
    return m && sharedDoc(m) && m.writers === "group" ? groupFor(course, m, sid) : undefined;
  };
  const toReview = (() => {
    const seen = new Set<string>();
    return course.students.filter((st) => {
      if (!toReviewCell(st.id)) return false;
      const g = groupWork(st.id);
      const key = g ? `${toReviewCell(st.id)}:${g.id}` : st.id;
      return seen.has(key) ? false : (seen.add(key), true);
    });
  })();
  const firstVisible = (sid: string) => lesson.modules.find((m) => visible[sid].has(m.id))?.id;
  // A card group finished (its best try), under half right.
  const inner = parentOf(lesson.modules);
  const lowCell = (sid: string) => lesson.modules.find((m) => {
    const pr = progress[sid]?.[m.id];
    // A group inside a group is judged by the outer group's score, which holds the same answers.
    if (scored(m) && !inner.has(m.id) && (m.type === "group" ? leavesOf(m, lesson.modules) : [m]).some((c) => visible[sid].has(c.id))) {
      const g = groupScore(m, lesson.modules, progress[sid] ?? {});
      const c = countedOf(pr, m);
      const best = averaged(m) ? c ?? (g.done ? g.pct ?? 0 : -1) : Math.max(g.done ? g.pct ?? 0 : -1, c ?? -1);
      return best >= 0 && best < 50;
    }
    return false;
  })?.id;
  const low = course.students.filter((st) => !!lowCell(st.id));
  const attention: { key: string; icon: string; tint: string; title: string; hint: string; who: typeof course.students; cell: (sid: string) => string | undefined }[] = [
    { key: "late", icon: "clock", tint: "var(--color-bad)", title: "Overdue", hint: "A card past its due date isn’t done.", who: overdue, cell: lateCard },
    { key: "review", icon: "message", tint: "#287670", title: readOnly ? "Ready for feedback" : "Ready for your feedback", hint: "Finished work you haven’t reviewed yet.", who: toReview, cell: toReviewCell },
    { key: "low", icon: "quiz", tint: "var(--color-warn)", title: "Low quiz scores", hint: "Under half right on a quiz or bundle here.", who: low, cell: (sid) => { const id = lowCell(sid); const g = lesson.modules.find((m) => m.id === id); return g?.type === "group" ? leavesOf(g, lesson.modules).find((c) => visible[sid].has(c.id))?.id : id; } },
    { key: "start", icon: "clock", tint: "var(--color-ink-2)", title: "Haven’t started", hint: "No card opened in this lesson yet.", who: notStarted, cell: firstVisible },
    { key: "invited", icon: "user", tint: "var(--color-ink-3)", title: "Haven’t joined yet", hint: "Invited by email; they haven’t signed in to the class. Send the invitation again from Invite students.", who: notJoined, cell: () => undefined },
    { key: "stall", icon: "timer", tint: "var(--color-warn)", title: "Stalled", hint: "Started, but nothing new for 2+ days.", who: stalled, cell: (sid) => lesson.modules.find((m) => progress[sid]?.[m.id]?.status === "doing")?.id },
    { key: "wait", icon: "message", tint: "#ae502f", title: "Waiting for feedback", hint: "No classmate has given them feedback yet.", who: waiting, cell: waitingCell },
    { key: "owe", icon: "studio", tint: "#367195", title: "Owe feedback", hint: "Gave feedback to fewer classmates than the card asks (fewer in a small group).", who: owing, cell: owingCell },
    ...(unpicked.length ? [{ key: "path", icon: "split", tint: "#4b56a8", title: "Haven’t picked a path", hint: "Working, but no Guided/Stretch choice yet.", who: unpicked, cell: firstVisible }] : []),
  ];
  const totals = real.reduce(
    (acc, st) => {
      const ps = statusIn(st.id, true);
      acc.cards += ps.length;
      acc.done += ps.filter((p) => p?.status === "done").length;
      return acc;
    },
    { cards: 0, done: 0 },
  );

  function exportAll() {
    const all = marked(course.weeks).flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => ({ w, l, m }))));
    const head = ["Student", "Group", ...all.map((x) => `${x.w.title.split(" · ")[0]} · ${x.m.title}`)];
    const rows = course.students.map((st) => [
      st.name, groupName(st.id),
      ...all.map(({ m }) => {
        const pr = progress[st.id]?.[m.id];
        return pr ? (pr.status === "done" ? "Done" : pr.status === "doing" ? "In progress" : "") : "";
      }),
    ]);
    download(`${course.title} - all weeks.csv`, toCsv([head, ...rows]), "text/csv");
  }


  function exportCsv() {
    const head = ["Student", "Group", ...cards.map((m) => m.title)];
    const rows = course.students.map((st) => [
      st.name,
      groupName(st.id),
      ...cards.map((m) => {
        if (!visible[st.id].has(m.id)) return "";
        const pr = progress[st.id]?.[m.id];
        const status = pr?.status ?? "todo";
        const best = pr?.score;
        return `${status === "done" ? "Done" : status === "doing" ? "In progress" : "Not started"}${gradedOf(m).length && best !== undefined ? ` (${best}/${scoredOf(m, pr).length})` : ""}`;
      }),
    ]);
    download(`${course.title} - ${lesson.title}.csv`, toCsv([head, ...rows]), "text/csv");
  }
  const selModule = sel && lesson.modules.find((m) => m.id === sel.mid);
  const selProgress = sel && progress[sel.sid]?.[sel.mid];
  const selStudent = sel && course.students.find((s) => s.id === sel.sid);
  /** A worksheet a group writes together is one piece of work: its first member stands for the group. */
  const sharedGroup = (m: Module, sid: string) => {
    const g = sharedDoc(m) && m.writers === "group" ? groupFor(course, m, sid) : undefined;
    return g && g.id !== "all" && g.studentIds.length > 1 ? g : undefined;
  };
  const handedIn = (m: Module, sid: string) => { const p = progress[sid]?.[m.id]; return !!p && (p.status === "done" || !!p.handedAt || !!p.reopened || p.review?.verdict === "revise"); };
  /** Who has a card, for the switcher: who needs feedback first, then who's revising, has had it, and hasn't handed in. */
  const peopleOn = (m: Module) => {
    const seen = new Set<string>();
    const all = course.students.filter((st) => visible[st.id].has(m.id)).filter((st) => {
      const g = sharedGroup(m, st.id);
      return !g || (!seen.has(g.id) && (seen.add(g.id), true));
    });
    if (!reviewable(m)) return all;
    const rank = { needs: 0, revising: 1, done: 2, started: 3, none: 4 };
    return all.map((st, i) => ({ st, i, r: rank[workState(progress[st.id]?.[m.id], m).key] })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.st);
  };
  const inline = workOnly;
  const open = (x: { sid: string; mid: string }) => (onOpen ? onOpen(x) : setSel(x));
  // The order is kept as it was when the card was opened, so no one moves under the pointer as feedback is given.
  const [order, setOrder] = useState<{ mid: string; ids: string[] } | null>(null);
  if (selModule && order?.mid !== selModule.id) setOrder({ mid: selModule.id, ids: peopleOn(selModule).map((st) => st.id) });
  if (!selModule && order) setOrder(null);
  const people = selModule ? (() => {
    const list = peopleOn(selModule), at = (id: string) => { const i = order?.mid === selModule.id ? order.ids.indexOf(id) : -1; return i < 0 ? 1e6 : i; };
    return [...list].sort((a, b) => at(a.id) - at(b.id));
  })() : [];
  const isSel = (sid: string) => !!sel && (sel.sid === sid || (!!selModule && !!sharedGroup(selModule, sid) && sharedGroup(selModule, sid)!.id === sharedGroup(selModule, sel.sid)?.id));
  const selAt = people.findIndex((st) => isSel(st.id));
  /** After giving feedback, open the next student whose finished work on this card is still waiting for it. */
  function nextWaiting(justDone: string) {
    if (!sel) return;
    const order = [...people.slice(selAt + 1), ...people.slice(0, Math.max(0, selAt))];
    const next = order.find((st) => st.id !== justDone && !!selModule && waitsOn(selModule, progress[st.id]?.[sel.mid]));
    if (next) setSel({ sid: next.id, mid: sel.mid });
    else toast("No more work needs feedback on this card", { icon: "check", tone: "ok" });
  }
  function stepStudent(d: number) {
    if (!sel || !people.length) return;
    const next = people[(selAt + d + people.length) % people.length];
    if (next) setSel({ sid: next.id, mid: sel.mid });
  }
  /** Another card of this lesson: the same student if they handed it in, else whoever is waiting on it. */
  function openCard(mid: string) {
    const m = lesson.modules.find((x) => x.id === mid);
    if (!m || !sel) return;
    const list = peopleOn(m);
    const to = (visible[sel.sid].has(mid) && handedIn(m, sel.sid) ? sel.sid : undefined) ?? (list.find((st) => waitsOn(m, progress[st.id]?.[mid])) ?? list[0])?.id;
    if (to) setSel({ sid: to, mid });
  }
  // The lesson's cards with work to look at, for going from one to another in the window.
  const workCards = lesson.modules.filter((m) => reviewable(m) && peopleOn(m).some((st) => handedIn(m, st.id)));
  const waitingOn = (m: Module) => peopleOn(m).filter((st) => waitsOn(m, progress[st.id]?.[m.id])).length;
  const othersWaiting = selModule && sel ? people.filter((st) => !isSel(st.id) && waitsOn(selModule, progress[st.id]?.[selModule.id])).length : 0;
  // The student picked is kept in view in the switcher.
  const strip = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = strip.current, on = row?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row && on) row.scrollLeft = on.offsetLeft - row.clientWidth / 2 + on.clientWidth / 2;
  }, [sel?.sid, sel?.mid]);
  // Opened: the window has the keyboard; closed, it goes back where it was. The page behind doesn't scroll.
  const isOpen = !!(sel && selModule && selStudent) && drawerOnly;
  useEffect(() => {
    if (!isOpen) return;
    const before = document.activeElement as HTMLElement | null;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    windowRef.current?.focus();
    return () => { document.body.style.overflow = was; before?.focus?.(); };
  }, [isOpen]);
  useEffect(() => {
    if (!sel) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // Something open over the window (a menu, a question, a picture) has its own keys.
      if (e.defaultPrevented) return;
      if (e.key === "Escape") { if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) t.blur(); else if (drawerOnly && !held()) setSel(null); return; }
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|AUDIO|VIDEO)$/.test(t.tagName) || t.closest("[role=menu], [role=slider], [data-media]")) return;
      const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
      if (d && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); stepStudent(d); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // A student's work on one card, in a window over the page: everyone who has the card along the top, the work on the
  // left, and the feedback beside it (below it on a phone).
  const hasReview = !!(selModule && !readOnly && reviewable(selModule));
  // A discussion is answered under the student's post, in the thread, rather than in a panel beside it.
  const talk = !!selModule && faceOf(selModule) === "discussion";
  const reviewParts = (inl: boolean) => sel && selModule && selStudent ? (
    <>
              {selProgress?.review && selProgress.output && <ChangedSince review={selProgress.review} now={selProgress.output} />}
              <AsWas list={selProgress?.asWas} teacher />
              <EarlierFeedback earlier={selProgress?.earlier} teacher edit={{ courseId, studentId: sel.sid, moduleId: sel.mid }} />
              {selProgress?.ai && <AiNote ai={selProgress.ai} teacher work={selProgress.work} />}
              <ReviewBox key={`${sel.sid}-${sel.mid}-${selProgress?.review?.at ?? 0}-${awaitingFeedback(selProgress ?? undefined)}`}
                fresh={awaitingFeedback(selProgress ?? undefined)} note={isNote(selProgress ?? undefined)} more={waitingOn(selModule) > (awaitingFeedback(selProgress ?? undefined) ? 1 : 0)} group={groupOnCard(selModule, sel.sid)} courseId={courseId} studentId={sel.sid} moduleId={sel.mid} name={selStudent.name} inline={inl} thread={inl && selModule.peers === "comment"} threadAnswers={(id) => answersUnder(selProgress?.peerNotes ?? [], id)} review={selProgress?.review} done={selProgress?.status === "done"}
                skills={selModule.skills?.length ? (course.skills ?? []).filter((sk) => selModule.skills!.includes(sk.id)) : course.skills ?? []} rateOpen={!!selModule.skills?.length} levels={course.levels ?? []} grading={selModule.grade} onNext={() => (onNext ? onNext({ sid: sel.sid, mid: sel.mid }) : nextWaiting(sel.sid))} />
    </>
  ) : null;
  const workView = sel && selModule && selStudent ? (
          <>
            <div className="flex h-14 flex-none items-center gap-2 pl-4 pr-2.5 sm:pl-5">
              <span className="flex-none" style={{ color: suitOfCard(selModule).tint }}><Icon name={faceMeta(selModule).icon} size={15} /></span>
              {!inline && workCards.length > 1 && workCards.some((m) => m.id === selModule.id) ? (
                // The lesson's other cards with work handed in are one choice away.
                <span className="relative flex min-w-0 flex-1 items-center">
                  <select value={selModule.id} onChange={(e) => openCard(e.target.value)} aria-label="Card" className="min-w-0 max-w-full cursor-pointer appearance-none truncate rounded-lg bg-transparent py-1 pl-1 pr-7 text-[15px] font-semibold hover:bg-lane">
                    {workCards.map((m) => { const n = waitingOn(m); return <option key={m.id} value={m.id}>{m.title || "Untitled card"}{n ? ` · ${n} waiting` : ""}</option>; })}
                  </select>
                  <Icon name="chevron" size={12} className="pointer-events-none -ml-5 flex-none text-ink-3" />
                </span>
              ) : <h3 className="min-w-0 flex-1 truncate pl-1 text-[15px] font-semibold">{selModule.title}{inline && <span className="ml-2 text-[12.5px] font-normal text-ink-3">{lesson.title}</span>}</h3>}
              {/* Who else is waiting, and a press goes to them: the one open already says so in the strip below. */}
              {reviewable(selModule) && (othersWaiting > 0
                ? <button onClick={() => nextWaiting(sel.sid)} title="Go to the next one" className="press relative flex h-8 flex-none items-center gap-1.5 whitespace-nowrap rounded-full bg-[#e5484d]/10 px-3 text-[12.5px] font-medium text-[#b3262c] hover:bg-[#e5484d]/15"><span className="h-2 w-2 rounded-full bg-[#e5484d]" />{othersWaiting}<span className="max-sm:sr-only"> more waiting</span></button>
                : waitingOn(selModule) === 0 && people.some((st) => handedIn(selModule, st.id)) ? <span className="relative flex flex-none items-center gap-1 whitespace-nowrap text-[12.5px] text-ok"><Icon name="check" size={12} /><span className="max-sm:sr-only"> All caught up</span></span> : null)}
              <Link href={`/learn/${courseId}/${selStudent.id}?preview=1`} target="_blank" title={`What ${sharedGroup(selModule, sel.sid)?.name ?? selStudent.name} sees`} className="btn btn-quiet press h-8 flex-none px-2 text-[12.5px]"><span className="max-sm:sr-only">Their view</span> <Icon name="external" size={12} /></Link>
              {!inline && <button onClick={() => setSel(null)} aria-label="Close" className="btn btn-quiet press h-8 w-8 flex-none justify-center px-0"><Icon name="x" size={15} /></button>}
            </div>
            {inline && people.length < 2 ? <div className="flex-none border-b border-line" /> : <div className="flex flex-none items-center gap-1 border-b border-line px-2 pb-2.5 sm:px-3">
              <button onClick={() => stepStudent(-1)} disabled={people.length < 2} aria-label="Previous student (←)" title="Previous student (←)" className="btn btn-quiet press h-8 w-7 flex-none justify-center px-0 disabled:opacity-30"><Icon name="chevron" size={13} className="rotate-90" /></button>
              <div ref={strip} role="group" aria-label="Students" className="relative flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-0.5 py-1 [scrollbar-width:thin]">
                {people.map((st) => {
                  const g = sharedGroup(selModule, st.id);
                  const p = progress[st.id]?.[selModule.id];
                  const on = isSel(st.id), rv = reviewable(selModule);
                  const label = g?.name ?? st.name;
                  const ws = workState(p, selModule), late = rv && (ws.key === "none" || ws.key === "started") && joined(st) && isLate(selModule, p, now);
                  const state = !rv ? STATUS_LABEL[p?.status ?? "todo"] : late ? "Overdue" : !joined(st) && ws.key === "none" ? "Not joined yet" : ws.label;
                  const tint = !rv ? "text-ink-3" : ws.key === "needs" || late ? "text-[#b3262c]" : ws.key === "revising" ? "text-warn" : ws.key === "done" ? "text-ok" : "text-ink-3";
                  return (
                    <button key={st.id} onClick={() => setSel({ sid: st.id, mid: selModule.id })} aria-pressed={on} aria-label={`${label}, ${state}`} data-state={ws.key}
                      className={`press flex h-12 flex-none items-center gap-2 rounded-xl border pl-2 pr-3 text-left ${on ? "border-ink bg-white shadow-[inset_0_0_0_1px_var(--color-ink)]" : "border-line bg-white hover:border-line-strong"}`}>
                      <span className="relative flex-none">
                        {g ? <span className="grid h-7 w-7 place-items-center rounded-full bg-lane text-ink-2"><Icon name="users" size={14} /></span> : <Avatar name={st.name} size={28} />}
                        {rv && ws.key === "needs" && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#e5484d] ring-2 ring-white" />}
                      </span>
                      <span className="min-w-0">
                        <span className={`block max-w-[8.5rem] truncate text-[12.5px] leading-tight ${on ? "font-semibold" : ""}`}>{label}</span>
                        <span className={`block whitespace-nowrap text-[11.5px] leading-tight ${tint}`}>{state}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
              <button onClick={() => stepStudent(1)} disabled={people.length < 2} aria-label="Next student (→)" title="Next student (→)" className="btn btn-quiet press h-8 w-7 flex-none justify-center px-0 disabled:opacity-30"><Icon name="chevron" size={13} className="-rotate-90" /></button>
            </div>}
            <div key={`${sel.sid}-${sel.mid}`} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${hasReview && !talk ? "lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:overflow-hidden lg:grid-rows-[minmax(0,1fr)]" : ""}`}>
            <div className="p-5 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain" data-work>
            {inline && !reviewable(selModule) && (
              // A card with nothing to give feedback on: the class on it, as faces; under it, the one picked.
              <section aria-label="The class on this card" className="mb-5 border-b border-line pb-5">
                <h4 className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">The class on this card</h4>
                <ClassPicture m={selModule} who={peopleOn(selModule)} progress={progress} sel={sel.sid} onPick={(sid) => setSel({ sid, mid: selModule.id })} />
              </section>
            )}
            {/* Who this is and where they are: the strip above (or the class list beside it) already says. */}
            {selProgress?.ratings && Object.keys(selProgress.ratings).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">{course.skills?.map((sk) => selProgress.ratings![sk.id] && <span key={sk.id} className="chip">{sk.name} · {selProgress.ratings![sk.id]}</span>)}</div>
            )}
            {faceOf(selModule) !== "discussion" && selProgress?.work?.length ? <div className="mt-3 space-y-4">{selProgress.work.map((a) => <div key={a.id}><div className="mb-1 text-[12px] text-ink-3">{a.name}</div><GoogleWhoseContext.Provider value="theirs"><MarkedMedia a={a} /></GoogleWhoseContext.Provider></div>)}</div> : null}
            {!readOnly && selProgress?.status !== "done" && <RemindButton courseId={courseId} ids={[selStudent.id]} names={selStudent.name} moduleId={selModule.id} text={`Reminder: “${selModule.title}”${selModule.due ? " is due soon" : ""}. Open it when you can.`} />}
            {selModule.due && (
              <p className={`mt-2 text-[12.5px] ${isLate(selModule, selProgress ?? undefined, now) ? "text-bad" : "text-ink-3"}`}>
                Due {new Date(dueAt(selModule.due)).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}{isLate(selModule, selProgress ?? undefined, now) ? " · late" : ""}
                {selProgress?.status === "done" && selProgress.handedAt ? <HandedIn at={selProgress.handedAt} due={dueAt(selModule.due)} /> : null}
              </p>
            )}
            {selModule.checklist?.length ? (
              <ul className="mt-3 space-y-1 text-[13px]">
                {selModule.checklist.filter((x) => x.trim()).map((t, i) => {
                  const on = selProgress?.checks?.includes(i);
                  return <li key={i} className={`flex items-start gap-2 ${on ? "" : "text-ink-3"}`}><span className={`mt-[3px] flex h-3.5 w-3.5 flex-none items-center justify-center rounded border ${on ? "border-ok bg-ok text-white" : "border-line-strong"}`}>{on && <Icon name="check" size={9} strokeWidth={3} />}</span>{t}</li>;
                })}
              </ul>
            ) : null}
            {selProgress?.rehearsals?.length ? (
              <div className="mt-3 flex flex-wrap items-center gap-1 text-[12px] text-ink-3">
                <Icon name="timer" size={12} /> Timed runs{selModule.timer ? ` (target ${fmtSec(selModule.timer)})` : ""}:
                {selProgress.rehearsals.map((x, i) => <span key={i} className={`rounded-full px-1.5 font-mono text-[11px] ${selModule.timer && Math.abs(x - selModule.timer) <= selModule.timer * 0.1 ? "bg-ok/10 text-ok" : "bg-lane text-ink-2"}`}>{fmtSec(x)}</span>)}
              </div>
            ) : null}
            {selProgress?.highlights?.length ? (
              <div className="mt-3 space-y-1.5">
                <div className="text-[12px] text-ink-3">Highlighted</div>
                {selProgress.highlights.map((h, i) => (
                  <p key={i} className="border-l-2 border-[#f0cf62] pl-2.5 text-[13px] leading-snug">
                    “{selModule.body.slice(h.start, h.end).trim()}”{h.note && <span className="block text-[12.5px] text-ink-3">{h.note}</span>}
                  </p>
                ))}
              </div>
            ) : null}
            {sharedDoc(selModule) && (() => {
              // A shared copy: the live document (the teacher can watch it being written, and write in it too).
              const key = docKey(course, selModule, sel!.sid);
              return key ? (
                <LiveCopy key={key} startOpen={!selProgress?.output} label={selModule.writers === "class" ? "The class’s page, live" : "This group’s page, live"}>
                  <SharedDoc courseId={courseId} docKey={key} template={selModule.start ?? ""} name="Teacher" readOnly={readOnly} />
                </LiveCopy>
              ) : null;
            })()}
            {faceOf(selModule) === "discussion" ? (
              // A discussion: the whole thread, as on the card, at this student's post.
              <div className="mt-4 first:mt-0"><DiscussionThread m={selModule} courseId={courseId} students={course.students} progress={progress} focus={sel.sid} of={peopleOn(selModule).length} showOpening readOnly={readOnly} onChanged={() => {}} under={hasReview ? reviewParts(true) : undefined} /></div>
            ) : selProgress?.output && (writesOwn(selModule) || sharedDoc(selModule)) ? (
              // Their own copy of a Text card: formatted, and open to comments on any passage.
              readOnly ? <div className="mt-3 rounded-lg bg-lane px-3.5 py-3"><RichText text={selProgress.output} className="text-[13.5px] leading-relaxed" /></div> : <DocReview doc={selProgress.output} notes={selProgress.notes ?? []} courseId={courseId} studentId={sel!.sid} moduleId={selModule.id} onChanged={() => {}} names={Object.fromEntries(course.students.map((x) => [x.id, x.name]))} />
            ) : selProgress?.output ? (
              <WorkText text={selProgress.output} className="mt-3 rounded-lg bg-lane px-3.5 py-3 text-[13.5px] leading-relaxed" />
            ) : (
              // A shared doc is written in its live copy above; what's said here is about the copy handed in.
              !selModule.questions && kindOf(selModule) !== "content" && <p className="mt-3 text-[13px] text-ink-3">{sharedDoc(selModule) ? "Not handed in yet. Once it is, you can comment on any passage of the copy they hand in." : "Nothing written yet."}</p>
            )}
            {/* Classmates' feedback on this page, and the teacher's among it: any of it can be answered or deleted. */}
            {faceOf(selModule) !== "discussion" && selModule.peers === "comment" && selModule.writers !== "class" && (!!selProgress?.peerNotes?.length || handedIn(selModule, sel.sid)) && (
              <FeedThread courseId={courseId} m={selModule} to={sel.sid} name={sharedGroup(selModule, sel.sid)?.name ?? selStudent.name} me="teacher" readOnly={readOnly} canStart={openPage(selModule)} onChanged={() => {}}
                notes={(selProgress?.peerNotes ?? []).map((n) => ({ ...n, name: course.students.find((x) => x.id === n.by)?.name, stale: (selModule.writers !== "group" && !!n.on && n.on !== version(selProgress?.output ?? "")) || undefined }))} />
            )}
            {(() => {
              // A card in a group with tries: which try the student is on, and the score that counts (best or average).
              const tg = triedGroup(selModule.id, lesson.modules);
              const tp = tg ? progress[sel!.sid]?.[tg.id] : undefined;
              if (!tg || !tp) return null;
              const counted = countedOf(tp, tg);
              return <p className="mt-3 text-[12.5px] text-ink-3">“{tg.title}”: try {Math.min(tp.attempt ?? 1, triesFor(tg))} of {triesFor(tg)}{counted !== undefined ? ` · ${averaged(tg) ? "average" : "best"} ${counted}%` : ""}. These are the answers of the try they’re on.</p>;
            })()}
            {selModule.questions && (
              <AnswersList key={`${sel!.sid}-${sel!.mid}`} courseId={courseId} studentId={sel!.sid} m={selModule} p={selProgress ?? undefined} readOnly={readOnly} onChanged={() => {}} />
            )}
            {selModule.form?.by === "student" && <FormAnswers m={selModule} progress={selProgress ?? undefined} skills={course.skills ?? []} levels={course.levels ?? []} />}
            {!readOnly && selModule.form && selModule.form.by !== "student" && (
              <FormFill key={`${sel.sid}-${sel.mid}-form`} courseId={courseId} studentId={sel.sid} name={selStudent.name} m={selModule} skills={course.skills ?? []} levels={course.levels ?? []}
                prev={selProgress?.updates?.find((u) => u.id === `form:${selModule.id}`)} onNext={() => stepStudent(1)} />
            )}
            {/* Feedback is for work handed in (an open answer, a worksheet). Reading, choices and discussions have none to
                review; a message says anything else. */}
            {!reviewable(selModule) && onMessage && (
              <div className="mt-6 flex items-center gap-3 border-t border-line pt-5 text-[12.5px] text-ink-3">
                <span className="flex-1">{kindOf(selModule) === "discussion" ? "Reply in the discussion, or write to them yourself." : kindOf(selModule) === "content" ? "Nothing to hand in on this card." : selModule.writers === "class" ? "The whole class writes one copy together, so there’s no copy of their own to give feedback on." : "Checked by the card itself."}</span>
                <button onClick={() => onMessage(sel.sid)} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="message" size={12} /> <span className="max-w-[10rem] truncate">Message {selStudent.name}</span></button>
              </div>
            )}
            {readOnly && reviewable(selModule) && selProgress?.review && (
              <p className="mt-6 border-t border-line pt-5 text-[13px] text-ink-2"><span className="font-medium">{selProgress.review.verdict === "revise" ? "Asked for a revision" : "Feedback given"}</span>{selProgress.review.text ? `: ${selProgress.review.text}` : ""}</p>
            )}
            </div>
            {hasReview && !talk && (
              <div className="border-t border-line bg-[#fafaf9] p-5 [--fb:#fafaf9] lg:min-h-0 lg:[&_textarea]:min-h-[10rem] lg:overflow-y-auto lg:overscroll-contain lg:border-l lg:border-t-0 flex flex-col [&>section:last-child]:flex-1 [&>section:first-child]:mt-0 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0" data-feedback>
              {reviewParts(false)}
              </div>
            )}
            </div>
          </>
  ) : null;
  // As a window over the page only from a student's own page; the whole class has it in the page (Feedback).
  const drawer = workView && drawerOnly ? createPortal(
          <div className="fade fixed inset-0 z-40 flex items-center justify-center bg-ink/30 sm:p-6" onMouseDown={(e) => { if (e.target !== e.currentTarget || pressedOlive(e.clientX, e.clientY)) return; if (!held()) setSel(null); }}>
          <div ref={windowRef} tabIndex={-1} style={{ outline: "none" }} role="dialog" aria-modal="true" id="class-detail" aria-label="Student work"
            className={`pop flex h-full w-full flex-col overflow-hidden bg-white shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)] outline-none sm:h-[min(90vh,900px)] sm:rounded-2xl ${hasReview ? "sm:max-w-[68rem]" : "sm:max-w-[48rem]"}`}>
            {workView}
          </div>
          </div>,
          document.body,
  ) : null;
  // Only the panel: the Students tab shows a student of its own and opens their work here.
  if (drawerOnly) return <>{drawer}</>;

  const toggle = (
    <div className="flex items-center gap-3">
      <p className="flex-1 text-[13px] text-ink-3">{lesson.goal || "Where each student is in this lesson. Click anything to see the work."}</p>
      <ExportMenu items={[
        ["This lesson (CSV)", exportCsv],
        ["All weeks (CSV)", exportAll],
        ...extraExports,
      ]} />
    </div>
  );

  // The work picked, and your feedback on it, sitting in the page.
  if (inline) return workView ? (
    <div className="card flex min-w-0 flex-col overflow-hidden lg:h-[calc(100dvh-11rem)] lg:min-h-[32rem]" id="class-detail" aria-label="Student work">
      {workView}
    </div>
  ) : null;

  return (
    <div className="space-y-6">
      {toggle}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Cards done", `${totals.cards ? Math.round((totals.done / totals.cards) * 100) : 0}%`, `${totals.done} of ${totals.cards}`],
          ["Started", `${real.filter((st) => joined(st) && !notStarted.includes(st)).length}/${real.length}`, "students"],
        ].map(([k, v, sub], i) => (
          <div key={k} className="rise card px-4 py-3" style={{ "--i": i } as React.CSSProperties}>
            <div className="text-[12px] text-ink-3">{k}</div>
            <div className="mt-1 flex items-baseline gap-2"><span className="font-mono text-[22px]">{v}</span><span className="text-[12px] text-ink-3">{sub}</span></div>
          </div>
        ))}
      </div>

      <section aria-label="Needs attention">
        <h3 className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">Needs attention</h3>
        {attention.every((a) => a.who.length === 0) ? (
          <div className="pop card flex items-center gap-2 px-4 py-3 text-[13.5px]">{course.students.length ? <><StatusIcon status="done" size={15} /> Everyone is on track for this lesson.</> : <span className="text-ink-2">Nothing to show until students join.</span>}</div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {attention.filter((a) => a.who.length).map((a, i) => (
              <div key={a.key} className="rise card p-4" style={{ "--i": i } as React.CSSProperties}>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-lane" style={{ color: a.tint }}><Icon name={a.icon} size={14} /></span>
                  <span className="flex-1 text-[13.5px] font-medium">{a.title}</span>
                  <span className="font-mono text-[18px]">{a.who.length}</span>
                </div>
                <p className="mt-1.5 text-[12.5px] text-ink-3">{a.hint}</p>
                {!readOnly && (a.key === "late" || a.key === "start" || a.key === "stall") && (
                  <RemindButton courseId={courseId} ids={a.who.map((st) => st.id)} names={a.who.length === 1 ? a.who[0].name : `${a.who.length} students`}
                    text={a.key === "late" ? "You have a card past its due date. Can you finish it today?" : a.key === "start" ? `Time to start “${lesson.title}”. Open your first card when you can.` : "Pick up where you left off when you have a moment."} />
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {/* A big class: the first few names, the rest one click away (not a wall of 200 names). */}
                  {(allOf.has(a.key) ? a.who : a.who.slice(0, MANY)).map((st) => (
                    <button key={st.id}
                      onClick={() => {
                        const mid = a.cell(st.id);
                        if (mid) open({ sid: st.id, mid });
                      }}
                      className="press inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-white pl-1 pr-2.5 text-[12.5px] hover:border-line-strong">
                      {(() => { const g = a.key === "review" ? groupWork(st.id) : undefined; return g ? <><Icon name="users" size={13} className="ml-1 text-ink-3" />{g.name}</> : <><Avatar name={st.name} size={20} />{st.name}</>; })()}
                    </button>
                  ))}
                  {a.who.length > MANY && (
                    <button onClick={() => setAllOf((x) => { const n = new Set(x); if (n.has(a.key)) n.delete(a.key); else n.add(a.key); return n; })}
                      className="press inline-flex h-7 items-center rounded-full px-2.5 text-[12.5px] text-ink-2 hover:bg-lane hover:text-ink">
                      {allOf.has(a.key) ? "Show fewer" : `and ${a.who.length - MANY} more`}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <div className="card overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 border-b border-line bg-white px-4 py-3 text-left text-[12px] font-normal text-ink-3">Student</th>
              {cards.map((m) => {
                const who = course.students.filter((s) => visible[s.id].has(m.id));
                const done = who.filter((s) => progress[s.id]?.[m.id]?.status === "done").length;
                return (
                  <th key={m.id} className="min-w-[6.5rem] border-b border-line px-2 py-3 text-left font-normal">
                    <div className="flex items-center gap-1.5" style={{ color: suitOfCard(m).tint }}>
                      <Icon name={faceMeta(m).icon} size={13} />
                    </div>
                    <div className="mt-1.5 max-w-28 truncate text-[12.5px] font-medium text-ink" title={m.title}>{m.title}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <div className="h-1 w-12 overflow-hidden rounded-full bg-lane">
                        <div className="h-full rounded-full bg-ok transition-[width] duration-700" style={{ width: `${who.length ? (done / who.length) * 100 : 0}%` }} />
                      </div>
                      <span className="mono text-[11px]">{done}/{who.length}</span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {course.students.map((s) => (
              <tr key={s.id} className="group">
                <td className="sticky left-0 z-10 whitespace-nowrap border-b border-line/70 bg-white px-2.5 py-1.5 sm:px-4 group-last:border-b-0">
                  <Link href={`/learn/${courseId}/${s.id}?preview=1`} target="_blank" className="inline-flex items-center gap-2 font-medium hover:underline" title="See this student’s view">
                    <Avatar name={s.name} size={20} />
                    <span className="max-w-[6.5rem] truncate sm:max-w-[14rem]">{s.name}</span>
                  </Link>
                  {s.demo && <span className="chip ml-2 h-5 bg-[#fff2c7] text-[10.5px] font-medium text-[#7a5a00]">Demo</span>}
                  {groupName(s.id) && <span className="ml-2 text-[11px] text-ink-3">{groupName(s.id)}</span>}
                </td>
                {cards.map((m) => {
                  if (!visible[s.id].has(m.id)) return <td key={m.id} className="border-b border-line/70 px-2 py-1.5 group-last:border-b-0"><span className="block h-8 rounded-lg hatch" /></td>;
                  const p = progress[s.id]?.[m.id];
                  const status = p?.status ?? "todo";
                  const tools = toolUse[s.id]?.[m.id];
                  const active = sel?.sid === s.id && sel.mid === m.id;
                  const shown = p?.score;
                  // A poll has no right answer: no score.
                  const hasScore = gradedOf(m).length > 0 && shown !== undefined && status === "done";
                  const late = isLate(m, p, now, s.joinedAt);
                  const rv = p?.review;
                  return (
                    <td key={m.id} className="border-b border-line/70 px-2 py-1.5 group-last:border-b-0">
                      <button
                        onClick={() => open({ sid: s.id, mid: m.id })}
                        aria-label={`${s.name}, ${m.title}, ${STATUS_LABEL[status]}`}
                        className={`press flex h-8 w-full items-center gap-1.5 rounded-lg px-2 transition-colors duration-500 ${active ? "bg-ink text-white" : late ? "bg-bad/[0.06] hover:bg-bad/[0.1]" : status === "done" ? "bg-ok/[0.07] hover:bg-ok/[0.12]" : status === "doing" ? "bg-warn/[0.07] hover:bg-warn/[0.12]" : "hover:bg-lane"}`}
                      >
                        <StatusIcon status={status} size={13} />
                        {hasScore && <span className={`font-mono text-[11.5px] ${active ? "text-white" : "text-ink-2"}`}>{shown}/{scoredOf(m, p).length}</span>}
                        <span className="flex-1" />
                        {late && <span className={`font-mono text-[10.5px] font-medium ${active ? "text-white" : "text-bad"}`}>late</span>}
                        {m.form && (m.form.by === "student" ? p?.form : p?.updates?.some((u) => u.id === `form:${m.id}`)) && <span title={m.form.by === "student" ? "They sent the form" : "You filled in the form"} className={active ? "text-white/80" : "text-[#3d6f91]"}><Icon name="text" size={11} /></span>}
                        {waitsOn(m, p) && <span title="Needs your feedback" className="h-2 w-2 rounded-full bg-[#e5484d]" />}
                        {rv && reviewable(m) && !waitsOn(m, p) && <span title={rv.verdict === "revise" ? "You asked for a revision" : "You gave feedback"} className={active ? "text-white/80" : rv.verdict === "revise" ? "text-warn" : "text-ok"}><Icon name={rv.verdict === "revise" ? "reset" : "message"} size={11} /></span>}
                        {tools ? <span className={`flex items-center gap-0.5 font-mono text-[11px] ${active ? "text-white/70" : "text-ink-3"}`}><Icon name="tool" size={10} />{tools}</span> : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {drawer}

      {lesson.modules.filter((m) => m.questions?.length).map((m) => (
        <section key={m.id} className="card p-5">
          <h3 className="flex items-center gap-2 text-[14px] font-medium">
            <span style={{ color: suitOfCard(m).tint }}><Icon name={faceMeta(m).icon} size={14} /></span>
            {m.title}<span className="font-normal text-ink-3">· {gradedOf(m).length ? "correct by question" : m.signup ? "who joined" : asked(m).some((q) => isFree(m, q)) ? "answers" : "votes"}</span>
          </h3>
          <div className="mt-4 space-y-2.5">
            {m.questions!.map((q, i) => {
              const free = isFree(m, q);
              if (isVote(m, q) || free) {
              // A poll: how many chose each option (nothing is right or wrong).
              const votes = course.students.flatMap((s) => { const a = progress[s.id]?.[m.id]?.answers?.[q.id]; return Array.isArray(a) ? (a as number[]) : typeof a === "number" ? [a] : []; });
              return (
                <div key={q.id}>
                  {m.questions!.length > 1 && <p className="mb-1.5 text-[13px]"><span className="mono mr-2">{String(i + 1).padStart(2, "0")}</span><MathText text={q.text.trim()} /></p>}
                  {q.options.map((o, oi) => {
                    const n = votes.filter((v) => v === oi).length;
                    return (
                      <div key={oi} className="grid items-center gap-3 py-0.5 text-[13px] sm:grid-cols-[1.5rem_1fr_10rem_6rem]">
                        <span className="mono text-ink-3">{String.fromCharCode(65 + oi)}</span>
                        <span className="truncate"><MathText text={o} /></span>
                        <div className="h-1.5 overflow-hidden rounded-full bg-lane">
                          <div className="h-full rounded-full bg-[#4b56a8]/70 transition-[width] duration-700" style={{ width: `${votes.length ? (n / (free ? Math.max(1, course.students.filter((s) => progress[s.id]?.[m.id]?.answers?.[q.id] !== undefined).length) : votes.length)) * 100 : 0}%` }} />
                        </div>
                        <span className="mono text-right">{n} {m.signup || free ? (n === 1 ? "student" : "students") : n === 1 ? "vote" : "votes"}</span>
                      </div>
                    );
                  })}
                </div>
              );
              }
              const all = course.students.map((s) => progress[s.id]?.[m.id]?.results?.[q.id]).filter((x) => x !== undefined);
              const rate = all.length ? all.filter(Boolean).length / all.length : 0;
              return (
                <div key={q.id} className="grid items-center gap-3 text-[13px] sm:grid-cols-[1.5rem_1fr_10rem_6rem]">
                  <span className="mono">{String(i + 1).padStart(2, "0")}</span>
                  <span className="truncate"><MathText text={q.text.trim() || m.title} /></span>
                  <div className="h-1.5 overflow-hidden rounded-full bg-lane">
                    <div className={`h-full rounded-full transition-[width] duration-700 ${rate < 0.6 ? "bg-bad/70" : "bg-ok"}`} style={{ width: `${rate * 100}%` }} />
                  </div>
                  <span className="mono text-right">{(() => { const wait = openQ(q) ? course.students.filter((s) => unchecked(m, progress[s.id]?.[m.id]).some((x) => x.id === q.id)).length : 0; return all.length ? `${Math.round(rate * 100)}% · ${all.length}${wait ? ` (+${wait} to check)` : ""}` : wait ? `${wait} to check` : "No answers yet"; })()}</span>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {lesson.modules.filter((m) => m.form?.by === "student").map((m) => (
        <FormTable key={m.id} m={m} students={course.students} progress={progress} skills={course.skills ?? []} canSee={(sid) => visible[sid].has(m.id)} />
      ))}

      {lesson.modules.filter((m) => kindOf(m) === "answer" && m.writers !== "class").map((m) => (
        <PagePanel key={m.id} courseId={courseId} module={m} state={state} readOnly={readOnly} aiReady={!!connectors.find((c) => c.id === "ai")?.configured} has={(sid) => visible[sid].has(m.id)} />
      ))}

      {lesson.modules.filter((m) => m.type === "wall").map((m) => (
        <WallPanel key={m.id} courseId={courseId} module={m} state={state} readOnly={readOnly} aiReady={!!connectors.find((c) => c.id === "ai")?.configured} />
      ))}
    </div>
  );
}

/**
 * Everyone's work on a Page, in one place: read it together, present it, have the AI sum it up, and (when classmates
 * give feedback) take part. Shown once two people or groups have handed in.
 */
function PagePanel({ courseId, module: m, state, aiReady, readOnly = false, has }: { courseId: string; module: Module; state: CourseState; aiReady: boolean; readOnly?: boolean; has: (sid: string) => boolean }) {
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [open, setOpen] = useState(false);
  const { course, progress } = state;
  const seen = new Set<string>();
  const pages = course.students.filter((s) => has(s.id) && progress[s.id]?.[m.id]?.status === "done").flatMap((s) => {
    const g = m.writers === "group" ? groupFor(course, m, s.id) : undefined;
    if (g && g.id !== "all") { if (seen.has(g.id)) return []; seen.add(g.id); }
    // What they submitted (the last version, on a card that keeps them), not what they've written since.
    const pr = progress[s.id][m.id], sb = submittedOf(m, pr);
    return [{ id: s.id, name: g && g.id !== "all" ? g.name : s.name, p: { ...pr, output: sb.output, work: sb.work }, unseen: pr.submissions?.some((v) => !v.seenAt) }];
  }).sort((a, b) => (a.p.handedAt ?? 0) - (b.p.handedAt ?? 0));
  // Opened: what's shown here is seen (students can't delete those versions now).
  const unseenIds = open && !readOnly ? pages.filter((x) => x.unseen).map((x) => x.id).join() : "";
  useEffect(() => {
    for (const sid of unseenIds ? unseenIds.split(",") : []) void op(courseId, { op: "seeSubmissions", studentId: sid, moduleId: m.id });
  }, [unseenIds]); // eslint-disable-line react-hooks/exhaustive-deps
  if (pages.length < 2) return null;
  const mates = m.peers === "comment", rich = writesOwn(m) || sharedDoc(m);
  const notes = pages.reduce((n, x) => n + (x.p.peerNotes?.length ?? 0), 0);
  const nameOf = (id: string) => (id === "teacher" ? "Teacher" : course.students.find((s) => s.id === id)?.name ?? "A classmate");
  const said = (x: (typeof pages)[number]) => [x.p.output?.trim(), ...(x.p.work ?? []).map((w) => (w.transcript ? `(recording) ${w.transcript}` : `(${w.kind}${w.name ? `: ${w.name}` : ""})`))].filter(Boolean).join("\n");
  async function summarize() {
    setBusy(true);
    setError(null);
    const text = `Card: ${m.title}\nTask: ${m.body}\n\nWhat students made:\n${pages.map((x, i) => `${i + 1}. ${said(x)}`).join("\n\n")}`.slice(0, 24000);
    const reply = await invokeTool({ courseId, connector: "ai", action: "summarize", input: { text } });
    setBusy(false);
    if (reply.ok && reply.result.render === "text") setSummary(reply.result.text);
    else if (!reply.ok) setError(reply.error);
  }
  const line = `${pages.length} ${m.writers === "group" ? "groups" : "students"} ${openPage(m) ? "posted" : "handed in"}${mates ? ` · ${notes} piece${notes === 1 ? "" : "s"} of feedback` : ""}`;
  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[#a0561f]"><Icon name={faceMeta(m).icon} size={15} /></span>
        <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="min-w-0 flex-1 text-left">
          <span className="block truncate text-[14px] font-medium">{m.title}</span>
          <span className="block text-[12.5px] text-ink-3">{line}</span>
        </button>
        {open && <button onClick={() => setPresenting(true)} className="btn btn-dark press h-8"><Icon name="play" size={12} /> Present</button>}
        {open && aiReady && <button onClick={summarize} disabled={busy} className="btn btn-ghost press h-8"><Icon name="sparkles" size={13} /> {busy ? "Reading…" : "Summary"}</button>}
        {open && <button onClick={() => download(`${m.title}.csv`, toCsv([["Who", "Handed in", "What they made", "Attachments", "Feedback"], ...pages.map((x) => [x.name, x.p.handedAt ? new Date(x.p.handedAt).toISOString() : "", x.p.output ?? "", (x.p.work ?? []).map((a) => a.url).join(" "), (x.p.peerNotes ?? []).map((n) => `${nameOf(n.by)}: ${n.text}`).join(" | ")])]), "text/csv")} className="btn btn-ghost press h-8"><Icon name="download" size={13} /> CSV</button>}
        <button onClick={() => setOpen((v) => !v)} aria-label={open ? "Fold" : `Everyone’s work on ${m.title}`} className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="chevron" size={13} className={open ? "rotate-180" : ""} /></button>
      </div>
      {error && <p className="rise mt-3 rounded-lg border border-bad/20 bg-bad/5 px-3 py-2 text-[13px] text-bad">{error}</p>}
      {busy && <div className="skeleton mt-3 h-20" />}
      {summary && <div className="rise mt-3 rounded-lg bg-lane px-4 py-3 text-[13.5px] leading-relaxed"><RichText text={summary} /></div>}
      {open && (
        <ul className="mt-4 space-y-3">
          {pages.map((x) => (
            <li key={x.id} className="rounded-xl border border-line px-4 py-3">
              <div className="flex items-center gap-2"><Avatar name={x.name} size={24} /><span className="text-[13.5px] font-medium">{x.name}</span><Stamp at={x.p.handedAt} /></div>
              <PageView output={x.p.output} work={x.p.work} rich={rich} edited={x.p.editedAt} />
              {mates && <FeedThread courseId={courseId} m={m} to={x.id} name={x.name} me="teacher" readOnly={readOnly} canStart={openPage(m)} onChanged={() => {}}
                notes={(x.p.peerNotes ?? []).map((n) => ({ ...n, name: nameOf(n.by), stale: (m.writers !== "group" && !!n.on && n.on !== version(x.p.output ?? "")) || undefined }))} />}
            </li>
          ))}
        </ul>
      )}
      {presenting && <Present title={m.title} subtitle={course.title} code={course.joinCode} slides={pages.map((x) => ({ id: x.id, author: x.name, text: x.p.output ?? "", work: x.p.work }))} onClose={() => setPresenting(false)} />}
    </section>
  );
}

function WallPanel({ courseId, module: m, state, aiReady, readOnly = false }: { courseId: string; module: Module; state: CourseState; aiReady: boolean; readOnly?: boolean }) {
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const { course } = state;
  const posts = state.posts.filter((p) => p.moduleId === m.id);
  const name = (id: string) => (id === "teacher" ? "Teacher" : course.students.find((s) => s.id === id)?.name ?? "");
  const pending = posts.filter((p) => p.approved === false).length;
  // Folded until opened (a discussion's whole feed would push everything else down the page), unless posts wait for approval.
  const [open, setOpen] = useState(pending > 0);
  const replies = posts.reduce((n, p) => n + (p.comments?.length ?? 0), 0);
  const writers = [...new Set(posts.map((p) => p.studentId))].filter((id) => id !== "teacher");

  async function summarize() {
    setBusy(true);
    setError(null);
    const text = `Wall topic: ${m.title}\nTeacher prompt: ${m.body}\n\nStudent posts:\n${posts.map((p, i) => `${i + 1}. ${p.text}`).join("\n")}`;
    const reply = await invokeTool({ courseId, connector: "ai", action: "summarize", input: { text } });
    setBusy(false);
    if (reply.ok && reply.result.render === "text") setSummary(reply.result.text);
    else if (!reply.ok) setError(reply.error);
  }

  function exportCsv() {
    const rows = [["Author", "Anonymous", "Posted", "Text", "Attachments", "Votes", "Likes", "Comments", "Approved"]].concat(
      posts.map((p) => [name(p.studentId), p.anonymous ? "yes" : "", new Date(p.createdAt).toISOString(), p.text, (p.work ?? []).map((a) => a.url).join(" "), String(p.votes?.length ?? 0), String(p.likes?.length ?? 0), (p.comments ?? []).map((c) => `${name(c.from)}: ${[c.text, ...(c.work ?? []).map((w) => w.url)].filter(Boolean).join(" ")}`).join(" | "), p.approved === false ? "no" : "yes"]),
    );
    download(`${m.title} - wall.csv`, toCsv(rows), "text/csv");
  }

  if (!open) return (
    <section className="card flex flex-wrap items-center gap-3 p-4">
      <span style={{ color: TYPE_META.wall.tint }}><Icon name="discuss" size={15} /></span>
      <button onClick={() => setOpen(true)} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[14px] font-medium">{m.title}</span>
        <span className="block text-[12.5px] text-ink-3">
          {posts.length ? `${posts.length} post${posts.length === 1 ? "" : "s"} · ${replies} repl${replies === 1 ? "y" : "ies"} · ${writers.length} of ${course.students.length} students posted` : "No posts yet"}
          {pending > 0 && <span className="text-warn"> · {pending} waiting for approval</span>}
        </span>
      </button>
      <button onClick={() => setOpen(true)} className="btn btn-ghost press h-8"><Icon name="chevron" size={12} /> Open the discussion</button>
    </section>
  );

  return (
    <section className="card p-5">
      <WallBoard
        courseId={courseId}
        me="teacher"
        teacher
        readOnly={readOnly}
        module={m}
        posts={state.posts}
        students={course.students}
        onChanged={() => {}}
        groupName={(id) => groupingOf(course, m)?.groups.find((g) => g.id === id)?.name ?? "A group"}
        roleOf={(id) => (m.wall?.byGroup ? roleOn(course, m, id) : undefined)}
        header={
          <div className="mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex flex-1 items-center gap-2 text-[14px] font-medium">
                <span style={{ color: TYPE_META.wall.tint }}><Icon name="discuss" size={14} /></span>
                {m.title}<span className="mono">{posts.length}</span>
                {pending > 0 && <span className="chip h-5 bg-warn/10 text-[11px] text-warn">{pending} waiting for approval</span>}
              </h3>
              <button onClick={() => setPresenting(true)} disabled={!posts.length} className="btn btn-dark press h-8"><Icon name="play" size={12} /> Present</button>
              {aiReady && <button onClick={summarize} disabled={busy || posts.length === 0} className="btn btn-ghost press h-8"><Icon name="sparkles" size={13} /> {busy ? "Reading…" : "Summary"}</button>}
              <button onClick={exportCsv} disabled={!posts.length} className="btn btn-ghost press h-8"><Icon name="download" size={13} /> CSV</button>
              <button onClick={() => setOpen(false)} aria-label="Fold the discussion" title="Fold" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="chevron" size={13} className="rotate-180" /></button>
            </div>
            
            {error && <p className="rise mt-3 rounded-lg border border-bad/20 bg-bad/5 px-3 py-2 text-[13px] text-bad">{error}</p>}
            {busy && <div className="skeleton mt-3 h-20" />}
            {summary && <div className="rise mt-3 rounded-lg bg-lane px-4 py-3 text-[13.5px] leading-relaxed"><RichText text={summary} /></div>}
          </div>
        }
      />
      {presenting && (
        <Present
          title={m.title}
          subtitle={course.title}
          code={course.joinCode}
          slides={posts
            .filter((p) => p.approved !== false)
            .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || ((b.votes?.length ?? 0) - (a.votes?.length ?? 0)) || a.createdAt - b.createdAt)
            .map((p) => ({ id: p.id, author: p.anonymous ? "Anonymous" : name(p.studentId), text: p.text, work: p.work, votes: p.votes?.length, likes: p.likes?.length }))}
          onClose={() => setPresenting(false)}
        />
      )}
    </section>
  );
}

function ExportMenu({ items }: { items: [string, () => void][] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Closes on a tap or click anywhere else, or Escape, not only when the mouse leaves.
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", off);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", off); window.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="btn btn-ghost press h-8"><Icon name="download" size={13} /> Export <Icon name="chevron" size={12} /></button>
      {open && (
        <div className="pop absolute right-0 top-10 z-20 w-56 rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.35)]">
          {items.map(([label, fn]) => (
            <button key={label} onClick={() => { setOpen(false); fn(); }} className="press block w-full rounded-lg px-3 py-2 text-left text-[13px] hover:bg-lane">{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

const drafts = new Map<string, { text: string; rubric: Record<string, number>; files: Attachment[]; back: boolean }>();

/**
 * The teacher's feedback on one piece of work. To write: a note, files, and Submit; tick "Ask for a revision" to send the
 * card back. Once sent it's shown as sent, to change (Edit) or delete; work handed in again starts a new, empty note.
 */
/** How many answers sit under a note in a thread (answers to answers too). */
const answersUnder = (notes: { id: string; replyTo?: string }[], id: string) => {
  const gone = new Set([id]);
  for (let more = true; more;) { more = false; for (const n of notes) if (n.replyTo && gone.has(n.replyTo) && !gone.has(n.id)) { gone.add(n.id); more = true; } }
  return gone.size - 1;
};

export function ReviewBox({ courseId, studentId, moduleId, name, review, done, skills, levels, onNext, rateOpen = false, group, fresh = false, note = false, more = false, grading, inline = false, thread = false, threadAnswers }: {
  /** Posted in the thread: how many answers sit under that reply (they go with it). */
  threadAnswers?: (id: string) => number;
  /** Under the student's post in a discussion's thread, rather than in a panel of its own. */
  inline?: boolean;
  /** It can go in the thread as your reply, for the class to see (the default), or to them only. */
  thread?: boolean;
  /** The card is graded: a grade goes with the feedback (points out of its total, or a percentage). */
  grading?: CardGrade;
  /** What's there was only a note, sent before anything was handed in. */
  note?: boolean;
  /** Other students' work on this card needs feedback. */
  more?: boolean;
  /** Work handed in that needs feedback: a new round, so the note starts empty. */
  fresh?: boolean;
  /**
   * The student's group on this card. `shared`: the group wrote one worksheet, so feedback always goes to all of them.
   * Otherwise each member did their own work, and the teacher can choose to send the same feedback to the whole group.
   */
  group?: { name: string; members: string[]; shared: boolean };
  courseId: string; studentId: string; moduleId: string; name: string; review?: Review; done: boolean; skills: Skill[]; rateOpen?: boolean; levels: Level[]; onNext?: () => void }) {
  // Feedback begun but not sent is kept while the page is open, so going to another student and back loses nothing.
  const draftKey = `${courseId}:${moduleId}:${studentId}:${review?.at ?? 0}:${fresh ? "new" : ""}`;
  const kept = drafts.get(draftKey);
  const sent = !!review && !fresh;
  const [editing, setEditing] = useState(!!kept && sent);
  const writing = !sent || editing;
  const [start, setStart] = useState({ text: sent ? review.text : "", rubric: sent ? review.levels ?? {} : {}, files: sent ? review.attachments ?? [] : [], back: sent && review.verdict === "revise" });
  const [text, setText] = useState(kept?.text ?? start.text);
  const [rubric, setRubric] = useState<Record<string, number>>(kept?.rubric ?? start.rubric);
  const [zone, setZone] = useState<HTMLElement | null>(null);
  const [files, setFiles] = useState<Attachment[]>(kept?.files ?? start.files);
  const [back, setBack] = useState(kept?.back ?? start.back);
  // The grade, as typed (a graded card only).
  const [grade, setGrade] = useState(sent && review.grade !== undefined ? String(grading ? gradeNow(grading, review) : review.grade) : "");
  const badGrade = !!grading && grade.trim() !== "" && readGrade(grading, grade.trim()) === undefined;
  // (What it opened with isn't a draft; only a change to it is.)
  useEffect(() => {
    if (text !== start.text || rubric !== start.rubric || files !== start.files || back !== start.back) drafts.set(draftKey, { text, rubric, files, back });
    else drafts.delete(draftKey);
  }, [draftKey, start, text, rubric, files, back]);
  // Edit starts from the feedback as it is now (it may have been changed since this opened).
  function edit() {
    const now = { text: review?.text ?? "", rubric: review?.levels ?? {}, files: review?.attachments ?? [], back: review?.verdict === "revise" };
    setGrade(review?.grade !== undefined ? String(grading ? gradeNow(grading, review) : review.grade) : "");
    setStart(now); setText(now.text); setRubric(now.rubric); setFiles(now.files); setBack(now.back); setRating(rateOpen || Object.keys(now.rubric).length > 0); setEditing(true);
  }
  function cancel() { setText(start.text); setRubric(start.rubric); setFiles(start.files); setBack(start.back); setEditing(false); }
  const [busy, setBusy] = useState(false);
  // Rating skills is optional: open when the card names its skills or levels were already given.
  const [rating, setRating] = useState(rateOpen || Object.keys(kept?.rubric ?? start.rubric).length > 0);
  const [toGroup, setToGroup] = useState(false);
  // (Asking for a revision in a discussion is between the teacher and the student: ticking it ticks "Only … sees it" too,
  // unless the teacher has set that one themself.)
  const [only, setOnly] = useState(false);
  const [onlyTouched, setOnlyTouched] = useState(false);
  const posting = thread && done && !sent && !only;
  const whole = !!group && (group.shared || toGroup);
  const who = whole ? group!.name : name;
  // Asking for a revision makes sense once there's work (handed in, or already being revised).
  const canReturn = done || (sent && review.verdict === "revise");
  const empty = !text.trim() && !files.length && !Object.values(rubric).some(Boolean) && !grade.trim();
  const blocked = busy || badGrade || (back ? !text.trim() && !files.length : !done && !sent && empty) || (!done && sent && empty);
  async function submit() {
    if (blocked) return;
    setBusy(true);
    const verdict = back ? "revise" : "good";
    const r = await op<{ ok: boolean; error?: string; reviewed?: number }>(courseId, { op: "review", studentId, moduleId, verdict, text, levels: rubric, attachments: files, toGroup: whole || undefined, thread: posting || undefined, ...(grading ? { grade: grade.trim() } : {}), ...(sent ? { edit: review.at } : {}) });
    setBusy(false);
    if (r.ok === false) return toast(r.error ?? "Couldn’t save", { icon: "x", tone: "bad" });
    drafts.delete(draftKey);
    const many = (r.reviewed ?? 1) > 1 ? ` (${r.reviewed} students)` : "";
    toast(sent ? "Feedback changed" : back ? `Sent back to ${who} for a revision${many}` : posting ? "Posted in the thread" : `Sent to ${who}${many}`, { icon: back ? "reset" : "check" });
    if (sent) { setEditing(false); return; }
    // Marking down a list of work: go straight on to the next one waiting (not a teammate who just got this feedback).
    if (done && !whole) onNext?.();
  }
  async function remove() {
    // (Posted in a discussion's thread, it goes from there too, with any answers under it.)
    const inThread = !!review?.thread;
    const answers = inThread ? threadAnswers?.(review!.thread!) ?? 0 : 0;
    const also = inThread ? ` It goes from the discussion too${answers ? `, with the ${answers === 1 ? "answer" : `${answers} answers`} under it` : ""}.` : "";
    if (!(await confirm({ title: "Delete this feedback?", body: (review?.verdict === "revise" ? "The card won’t be waiting for a revision any more." : "The student won’t see it any more.") + also, confirm: "Delete", danger: true }))) return;
    setBusy(true);
    const r = await op<{ ok: boolean; error?: string }>(courseId, { op: "review", studentId, moduleId, clear: true });
    setBusy(false);
    if (r.ok === false) return toast(r.error ?? "Couldn’t delete it", { icon: "x", tone: "bad" });
    drafts.delete(draftKey);
    toast("Feedback deleted", { icon: "trash" });
  }
  if (!writing) {
    const asked = review.verdict === "revise";
    return (
      <section ref={setZone} aria-label="Your feedback" className={inline ? "relative mt-3 flex flex-col" : "relative mt-6 flex flex-col border-t border-line pt-5"}>
        {!inline && <span className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">{group?.shared ? "Feedback to the group" : "Your feedback"}</span>}
        <div className={`rounded-xl border border-line bg-white px-3.5 py-2.5 ${inline ? "" : "mt-2"}`} data-sent>
          <div className="flex items-center gap-1 text-[12.5px]">
            <span className={`flex items-center gap-1.5 font-medium ${asked ? "text-warn" : note ? "text-ink-2" : "text-ok"}`}><Icon name={asked ? "reset" : note ? "message" : "check"} size={12} />{asked ? "Asked for a revision" : note ? "Note sent" : "Feedback given"}</span>
            <span className="text-ink-3">· {review.thread ? "in the thread" : inline ? `only ${group?.shared ? group.name : name} sees it` : stamp(review.at)}</span>
            <span className="flex-1" />
            <button onClick={edit} disabled={busy} className="btn btn-quiet press h-7 px-2 text-[12px]">Edit</button>
            <button onClick={remove} disabled={busy} className="btn btn-quiet press h-7 px-2 text-[12px] hover:!text-bad">Delete</button>
          </div>
          {grading && review.grade !== undefined && <p className="mt-1.5 font-mono text-[15px] font-semibold">{fmtGrade(grading, gradeNow(grading, review)!)}</p>}
          {review.thread ? null : review.text ? <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed"><InlineText text={review.text} /></p> : !review.attachments?.length && !review.levels ? <p className="mt-1 text-[13px] text-ink-3">No words, marked as seen.</p> : null}
          {review.levels && <div className="mt-2 flex flex-wrap gap-1">{Object.entries(review.levels).map(([k, v]) => <span key={k} className="chip h-5 bg-lane text-[11px]">{skills.find((x) => x.id === k)?.name ?? k} · {levels.find((l) => l.n === v)?.name ?? v}</span>)}</div>}
          {!review.thread && review.attachments?.map((a) => <div key={a.id} className="mt-2"><MediaView a={a} /></div>)}
        </div>
        {!done && <p className="mt-2 text-[12px] text-ink-3">{asked ? `Waiting for ${group?.shared ? group.name : name} to hand in again.` : `${group?.shared ? group.name : name} hasn’t handed this in yet.`}</p>}
        {more && onNext && <div className="mt-auto flex justify-end pt-4"><button onClick={onNext} className="btn btn-dark press h-9 px-4">Next student <Icon name="arrow" size={12} /></button></div>}
      </section>
    );
  }
  return (
    <section aria-label="Your feedback" className={inline ? "mt-3 flex flex-col" : "mt-6 flex flex-col border-t border-line pt-5"}>
      {!inline && <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-ink-3">{whole ? "Feedback to the group" : "Your feedback"}</div>}
      {skills.length > 0 && levels.length > 0 && !rating && (
        <button onClick={() => setRating(true)} className="btn btn-quiet press mb-2 h-7 px-2 text-[12px]"><Icon name="plus" size={12} /> Rate skills</button>
      )}
      {skills.length > 0 && levels.length > 0 && rating && (
        <div className="mb-3 space-y-2" aria-label="Rubric">
          {skills.map((sk) => (
            <div key={sk.id}>
              <div className="mb-1 text-[12.5px] text-ink-2">{sk.name}</div>
              <div className="grid grid-cols-4 gap-1">
                {levels.map((lv) => {
                  const on = rubric[sk.id] === lv.n;
                  return (
                    <button key={lv.n} onClick={() => setRubric((r) => ({ ...r, [sk.id]: on ? 0 : lv.n }))} aria-pressed={on} title={lv.description}
                      className={`press rounded-md border px-1 py-1.5 text-center text-[11.5px] leading-tight ${on ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-line-strong"}`}>
                      <span className="block font-mono text-[10.5px] opacity-70">{lv.n}</span>{lv.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      {group && !sent && !(inline && !group.shared) && (
        // Who the feedback reaches: a group's own worksheet always goes to the group; individual work, the teacher's choice.
        // (Not under a post in a discussion: a reply there is to that one post.)
        group.shared ? (
          <p className="mb-2 rounded-lg bg-[#eef0fb] px-3 py-2 text-[12.5px] text-[#4b56a8]"><span className="font-medium">{group.name}</span> wrote this together: your feedback and comments go to all of them ({group.members.join(", ")}).</p>
        ) : (
          <label className="mb-2 flex items-start gap-2 text-[12.5px] text-ink-2">
            <input type="checkbox" checked={toGroup} onChange={(e) => setToGroup(e.target.checked)} className="mt-0.5 accent-[#4b56a8]" />
            <span>Send the same feedback to everyone in <span className="font-medium text-ink">{group.name}</span> who handed this in <span className="text-ink-3">({group.members.join(", ")})</span></span>
          </label>
        )
      )}
      {grading && (
        // The grade, in the card's terms: points out of its total, or a percentage.
        <label className="mb-3 flex items-center gap-2 text-[13px]">
          <span className="text-ink-2">Grade</span>
          <input value={grade} onChange={(e) => setGrade(e.target.value)} inputMode="decimal" aria-label={grading.by === "points" ? `Grade out of ${grading.out}` : "Grade, as a percentage"} placeholder="–"
            className={`field h-9 w-20 py-0 text-center font-mono text-[15px] ${badGrade ? "border-bad text-bad" : ""}`} />
          <span className="font-mono text-[13px] text-ink-3">{grading.by === "points" ? `/ ${grading.out}` : "%"}</span>
          {badGrade && <span className="text-[12px] text-bad">0 to {gradeMax(grading)}</span>}
        </label>
      )}
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={FEEDBACK_MAX} placeholder={whole ? `What ${who} did well, and one thing to try next` : `What ${name} did well, and one thing to try next`} aria-label={whole ? "Feedback for the group" : "Feedback for the student"} className="field resize-y leading-relaxed"
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); } }} />
      {text.length > FEEDBACK_MAX - 500 && <p className="mt-1 text-right font-mono text-[11px] text-ink-3">{FEEDBACK_MAX - text.length} characters left</p>}
      {files.length > 0 && (
        <div className="mt-2 space-y-2">
          {files.map((a) => (
            <div key={a.id} className="rounded-xl border border-line p-2">
              <div className="mb-1 flex items-center gap-2 text-[12px] text-ink-3"><span className="min-w-0 flex-1 truncate">{a.name}</span>
                <button onClick={() => setFiles((f) => f.filter((x) => x.id !== a.id))} aria-label={`Remove ${a.name ?? "file"}`} className="hover:text-bad"><Icon name="x" size={12} /></button></div>
              <MediaView a={a} />
            </div>
          ))}
        </div>
      )}
      {files.length < 3 && !inline && (
        <div className="mt-2">
          <AttachMenu compact teacher zone={zone} label="Record how you’d play or say it, so they can hear it." onAdd={(a) => setFiles((f) => (f.length < 3 ? [...f, { ...a, id: `fb-${Math.random().toString(36).slice(2, 9)}` }] : f))} />
        </div>
      )}
      {!done && !sent && <p className="mt-2 text-[12px] text-ink-3">{who} hasn’t handed this in yet, but can read what you send.</p>}
      {inline ? (
        // Under the post, one row: what to add, who sees it, and Submit.
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          {files.length < 3 && <AttachMenu compact teacher zone={zone} label="Record how you’d play or say it, so they can hear it." onAdd={(a) => setFiles((f) => (f.length < 3 ? [...f, { ...a, id: `fb-${Math.random().toString(36).slice(2, 9)}` }] : f))} />}
          <span className="flex-1" />
          {thread && done && !sent && (
            <label className="flex min-w-0 cursor-pointer items-center gap-2 text-[13px]">
              <input type="checkbox" checked={only} onChange={(e) => { setOnly(e.target.checked); setOnlyTouched(true); }} className="h-4 w-4 flex-none accent-ink" /><span className="max-w-[14rem] truncate">Only {who} sees it</span>
            </label>
          )}
          {canReturn && (
            <label className="flex min-w-0 cursor-pointer items-center gap-2 text-[13px]">
              <input type="checkbox" checked={back} onChange={(e) => { setBack(e.target.checked); if (thread && done && !sent && !onlyTouched) setOnly(e.target.checked); }} className="h-4 w-4 flex-none accent-ink" />Ask for a revision
            </label>
          )}
          {sent && <button onClick={cancel} disabled={busy} className="btn btn-quiet press h-9 px-3">Cancel</button>}
          <button onClick={() => void submit()} disabled={blocked} title={back && !text.trim() && !files.length ? "Say what to revise first" : undefined} className="btn btn-dark press h-9 px-4 disabled:opacity-40">{busy ? "Sending…" : sent ? "Save" : "Submit"}</button>
        </div>
      ) : (
      <div className="sticky bottom-0 z-[1] mt-auto pt-4">
        <div className="flex items-center gap-2 border-t border-line bg-[var(--fb,#fff)] py-3">
          {canReturn && (
            <label className="flex min-w-0 cursor-pointer items-center gap-2 text-[13px]">
              <input type="checkbox" checked={back} onChange={(e) => setBack(e.target.checked)} className="h-4 w-4 flex-none accent-ink" />Ask for a revision
            </label>
          )}
          <span className="flex-1" />
          {sent && <button onClick={cancel} disabled={busy} className="btn btn-quiet press h-9 px-3">Cancel</button>}
          <button onClick={() => void submit()} disabled={blocked} title={back && !text.trim() && !files.length ? "Say what to revise first" : undefined} className="btn btn-dark press h-9 px-4 disabled:opacity-40">{busy ? "Sending…" : sent ? "Save" : "Submit"}</button>
        </div>
      </div>
      )}
    </section>
  );
}

/** Send an in-app reminder to one or more students (they see it on their page and as a notification). */
function RemindButton({ courseId, ids, names, moduleId, text }: { courseId: string; ids: string[]; names: string; moduleId?: string; text: string }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState(text);
  if (!ids.length) return null;
  return open ? (
    <form className="rise mt-3 flex gap-1.5" onSubmit={async (e) => {
      e.preventDefault();
      const r = await op<{ ok: boolean; error?: string; sent?: number }>(courseId, { op: "nudge", studentIds: ids, text: msg, moduleId });
      if (r.ok === false) return toast(r.error ?? "Couldn’t send", { icon: "x", tone: "bad" });
      setOpen(false);
      toast(`Reminder sent to ${names}`, { icon: "clock" });
    }}>
      <input autoFocus value={msg} onChange={(e) => setMsg(e.target.value)} aria-label="Reminder message" className="field h-8 py-0 text-[12.5px]" />
      <button className="btn btn-dark press h-8 flex-none">Send</button>
    </form>
  ) : (
    <button onClick={() => setOpen(true)} className="btn btn-quiet press mt-2 h-7 px-2 text-[12px]"><Icon name="clock" size={12} /> Remind {ids.length > 1 ? `all ${ids.length}` : names}</button>
  );
}

/**
 * A group's live document, folded or open. Only open is it connected: students see "Teacher is here" only while the
 * teacher actually has it open, not while it sits folded under a hand-in.
 */
function LiveCopy({ startOpen, label, children }: { startOpen: boolean; label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details className="mt-3 rounded-lg border border-line px-3 py-2" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-[12.5px] font-medium text-ink-2">{label}</summary>
      {open && <div className="mt-2">{children}</div>}
    </details>
  );
}

/** On a card with a due date: when it was handed in, and how late if it was. */
function HandedIn({ at, due }: { at: number; due: number }) {
  const late = at > due ? Math.max(1, Math.ceil((at - due) / 86400000)) : 0;
  return <span className={late ? "text-bad" : "text-ink-3"}> · handed in {stamp(at)}{late ? `, ${late} day${late === 1 ? "" : "s"} late` : ", on time"}</span>;
}
