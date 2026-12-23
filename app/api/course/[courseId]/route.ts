import { shownFiles } from "@/lib/media";
import { OUTPUT_MAX, RESPONSE_MAX } from "@/lib/limits";
import { gradeMax, readGrade } from "@/lib/gradeview";
import { isPackCover } from "@/lib/packcovers";
import { isPackOpening } from "@/lib/openings/list";
import { gradeRows } from "@/lib/gradebook";
import { certificates } from "@/lib/certificate";
import { verified } from "@/lib/verify";
import { startAiFeedback, videoAi } from "@/lib/aifeedback";
import { mergeLesson, moveAnswers, type LessonBase } from "@/lib/merge";
import { publicOrigin } from "@/lib/origin";
import { canBeStudent, isThatStudent, canTeach, DEMO, getSession, teacherOf, startSession, unauthorized, canSeeTeacher, roleOf, teacherAccessHint } from "@/lib/auth";
import { cloneLesson, cloneWeek } from "@/lib/clone";
import { findLesson, uid, visibleModules, wallOf } from "@/lib/profile";
import { db, endPreview, forgetInPreview, inPreview, logEvent, reset, runPreview, save } from "@/lib/store";
import { mentionsIn, plainText } from "@/lib/markdown";
import { randomCode, safeUrl } from "@/lib/uploads";
import { isCoverColor, isMotif } from "@/lib/coverlib";
import { CoverError, drawCover, suggestCovers } from "@/lib/covers";
import { pinOf } from "@/lib/docnotes";
import { settleCopy } from "@/lib/copymark";
import { trimTalk } from "@/lib/talk";
import { zoneStore } from "@/lib/duezone";
import { anonFollowUps, anonymousCards, hideVotes, markAnon, resultsOpen, voteCounts } from "@/lib/anonpoll";
import { hasOpen, isCorrect, isFree, isOpen, asked, gradedOf, nearWord, norm, rightOf, isVote, unchecked, mixedOrder, wallProgress } from "@/lib/grading";
import { lessonNumbers, marked, nextNumber, numberIn } from "@/lib/numbers";
import { addDays, breaks, daysBetween, lessonDates, weekStarts } from "@/lib/dates";
import { foldWeeks } from "@/lib/cardmodel";
import { faceOf, familyOf, keepsVersions, kindOf, kindWeeks, reviewableCard, unfinished, writesOwn } from "@/lib/kinds";
import { quizWeeks, quizzesToGroups } from "@/lib/quizgroups";
import { markFinished } from "@/lib/flow";
import { leadsTo, keepBack, syncBundles, portsInto, unitsIn, canBranch, countedOf, averaged, cardsOf, cleanCourseWiring, deals, wiresOf, dealsByScore, groupScore, groupsAbove, leavesOf, orphansOf, parentOf, pathsFor, SCORE, scoreCount, scored, scoresIn, triedGroup, triesFor } from "@/lib/branching";
import { mailReady, sendInvite, takeAllowance } from "@/lib/mail";
import { inviteUrl, issueInvite, postUpdate, revokeInvites } from "@/lib/hooks";
import { docKey, entryOf, setText } from "@/lib/collab";
import { earlierPages, findModule, groupsBefore, groupsChanged, onBoard, treeOf, writersHaving } from "@/lib/board";
import { noteRemoved, placeInGroups, takeBackSeat } from "@/lib/seats";
import { setDueZone } from "@/lib/grading";
import { holdCards, overlay, same, type Held, withHeld } from "@/lib/held";
import { dealtBack, deleteCards, discardedBack, putInTrash, restoreEntry, rewireUnit, unitEntry } from "@/lib/trash";
import { markCopied } from "@/lib/copied";
import { newShelf, shelfOf, tidyShelf } from "@/lib/shelf";
import { retriable } from "@/lib/retries";
import { readCourseFile } from "@/lib/coursefile";
import { begun, feedbackLeft, keepWriters, notesFor, othersPages, pageText, peerWorkFor, reviewOnly, seesPages, sharers as sharersOf } from "@/lib/pages";
import { cleanAttachment, cleanCard } from "@/lib/cleancard";
import { DEFAULT_GROUPING, DEMO_PREFIX, DEMO_STUDENTS, demoStudent, givesFeedback, groupFor, isDemoStudent, nameGroups, nextDemoName, repliesNeeded, signupGroupId, signupGroupingId, syncSignup, version } from "@/lib/shared";

import type { AnswerValue, Attachment, Course, ExternalUpdate, FormPart, CourseState, Lesson, Module, Post, Progress, ProgressMap, Question, Student, TrashEntry, Week } from "@/lib/types";

/** A question as students receive it: no answer key, no accepted answers, no explanation. */
// "order" questions go out alphabetised, so the correct order never reaches the browser.
const publicQuestion = (q: Question): Question => ({ id: q.id, kind: q.kind, poll: q.poll, free: isFree({}, q) || (!q.kind || q.kind === "choice" || q.kind === "multi" ? false : undefined), text: q.text, options: q.kind === "short" || q.kind === "open" ? [] : q.kind === "order" ? mixedOrder(q.options, q.id) : q.options, mixed: q.kind === "order" || undefined,
  // (From a Google Form: how it's shown and answered; nothing here gives an answer away.)
  scale: q.scale, grid: q.grid, input: q.input, collect: q.collect, optional: q.optional });

type Ctx = { params: Promise<{ courseId: string }> };

/** Operations a student performs on their own behalf (body.studentId). */
const STUDENT_OPS = new Set([
  "feel", "setProgress", "uptake", "chooseBranch", "addWork", "renameWork", "removeWork", "rate", "star", "answer",
  "draftAnswer", "handInAnswers", "retakeGroup", "rehearse", "fillForm", "editPost",
  "messageTeacher", "readMyMessages", "docReply", "handInShared", "peerNote", "removePeerNote", "removeSubmission",
  "seePosts", "editPeerNote",
]);

const AUTO_LESSON = /^Lesson \d+$/;
/** A week called only by its number ("Week 3"). */
const STRUCTURAL = new Set(["toShelf", "offShelf", "trashRestore", "addLesson", "addWeek", "duplicateLesson", "duplicateWeek", "insertWeek", "insertWeeks", "insertLesson", "deleteLesson", "deleteWeek", "moveLesson", "moveWeek", "renameWeek"]);

/** Lessons still named "Lesson N" take their place in the course as their number; named lessons keep their names. */
/** Who deleted something, when it wasn't the teacher by hand: an AI's name, said by the tool that asked. */
const byOf = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 40) : undefined);

function renumberLessons(course: Course) {
  const numbers = lessonNumbers(course.weeks);
  for (const w of course.weeks) for (const l of w.lessons) if (AUTO_LESSON.test(l.title)) l.title = `Lesson ${numbers.get(l.id)!.n}`;
}


/** The cards just dealt to a student, for the "new card" message, with the lesson each is in. */
const titles = (course: Course, ids: string[], studentId: string) => {
  // A whole lesson or week is said once, by its name, rather than card by card.
  const units = unitsIn(course.weeks), open = ids.map((id) => units.get(id)).filter((u) => !!u), weeks = new Set(open.map((u) => u.id));
  const said = open.filter((u) => u.kind === "week" || !weeks.has(u.week)), inside = new Set(said.flatMap((u) => u.cards));
  const shown = said.length ? boardTitles(course, studentId) : new Map<string, string>();
  return [
    ...said.map((u) => ({ u, first: u.cards.find((id) => onBoard(course, studentId, id) && findModule(course, id)?.mod.type !== "group") })).filter((x) => x.first).map(({ u, first }) => ({ id: first!, title: shown.get(u.id) ?? u.title, unit: u.kind, lessonId: findModule(course, first!)!.lesson.id, lesson: "" })),
    ...cardTitles(course, ids.filter((id) => !inside.has(id))),
  ];
};
const cardTitles = (course: Course, ids: string[]) => ids.map((id) => findModule(course, id)).filter((x): x is { lesson: Lesson; mod: Module } => !!x).map((x) => ({ id: x.mod.id, title: x.mod.title, lessonId: x.lesson.id, lesson: x.lesson.title }));
/** A poll's votes: how many students picked each choice of its question (their first vote, as it stands). */
const talliesOf = (course: Course, m: Module, mine?: Progress): Record<string, number[]> | undefined => {
  // (For a student: only the questions they've voted on. Seeing how the class voted first would sway their vote.)
  const votes = asked(m).filter((q) => isVote(m, q) && (!mine || mine.answers?.[q.id] !== undefined));
  if (!votes.length) return undefined;
  return Object.fromEntries(votes.map((q) => {
    const counts = q.options.map(() => 0);
    for (const st of course.students) {
      const v = db().progress[course.id]?.[st.id]?.[m.id]?.answers?.[q.id];
      for (const i of Array.isArray(v) ? (v as number[]) : typeof v === "number" ? [v] : []) if (i >= 0 && i < counts.length) counts[i]++;
    }
    return [q.id, counts];
  }));
};
/** A card's own score and tries, as the student sees them. (In a group with tries, they're the group's.) */
const scoreView = (m: Module, modules: Module[], p?: Progress) => {
  if (m.type === "group") return undefined;
  // A Choices card without a score, with retries: just its tries.
  if (!scored(m)) return m.type === "practice" && retriable(m, modules) && triesFor(m) > 1 ? { attempts: triesFor(m), attempt: Math.min(p?.attempt ?? 1, triesFor(m)) } : undefined;
  const alone = !parentOf(modules).has(m.id), n = alone ? triesFor(m) : 1, s = p?.dealt?.[SCORE];
  return { score: typeof s === "number" ? s : undefined, attempts: n, attempt: Math.min(p?.attempt ?? 1, n), ...(n > 1 ? { counted: countedOf(p, m) } : {}), ...(averaged(m) ? { average: true } : {}) };
};
/** The course's tree as one student sees it. */
/** Replies a student owes on a discussion, counting only classmates who have the card. */
const needed = (course: Course, m: Module, sid: string) => repliesNeeded(course, m, sid, (id) => onBoard(course, id, m.id));

/**
 * A lesson's cards on a student's board, with those they didn't get but give feedback on (a Page whose Access lets the
 * whole class give feedback, once someone has handed in): in their places, marked reviewOnly.
 */
function withReviews(course: Course, l: Lesson, shown: Module[], sid: string): Module[] {
  if (!shown.length) return shown;
  const ids = new Set(shown.map((m) => m.id));
  const extra = l.modules.filter((m) => m.peersAll && !ids.has(m.id) && reviewOnly(course, m, sid, true));
  if (!extra.length) return shown;
  const at = new Map(l.modules.map((m, i) => [m.id, i]));
  return [...shown, ...extra.map((m) => ({ ...m, reviewOnly: true }))].sort((a, b) => at.get(a.id)! - at.get(b.id)!);
}

/** What a student receives: only their cards, no answer keys, no version labels, their own work. */
function forStudent(full: Course, studentId: string, chosen: Record<string, string>): Course {
  const out = boardOf(full, studentId, chosen);
  // A lesson with nothing in it for them yet isn't shown. When that's today's, the next one that has cards is (or the
  // one before). A course with nothing at all stays as it is, and says so.
  // (The Shelf is never today's lesson: lib/shelf.ts.)
  const all = out.weeks.filter((w) => !w.shelf).flatMap((w) => w.lessons), kept = (l: Lesson) => l.modules.length > 0;
  // Nothing for them yet: the course's outline, but not weeks and lessons kept back or not theirs yet (their names
  // would give away what's coming, or what's meant for others).
  if (!all.some(kept)) {
    const units = unitsIn(full.weeks), tree = treeOf(full, studentId);
    const closed = (id: string) => (tree.own?.has(id) || !!units.get(id)?.off) && !tree.dealt.has(id);
    const open = out.weeks.filter((w) => !closed(w.id)).map((w) => ({ ...w, off: undefined, next: undefined, lessons: w.lessons.filter((l) => !closed(l.id)).map((l) => ({ ...l, off: undefined, next: undefined })) })).filter((w) => w.lessons.length);
    // (Nothing open at all: one plain, empty week, so the page has somewhere to say there's nothing yet.)
    const first = out.weeks[0], l0 = first?.lessons[0];
    return { ...out, weeks: open.length || !first || !l0 ? open : [{ ...first, title: "Week 1", off: undefined, next: undefined, lessons: [{ ...l0, title: "Lesson 1", goal: undefined, off: undefined, next: undefined, modules: [] }] }], ...(open.length || !l0 ? {} : { currentLessonId: l0.id }) };
  }
  const numbers = lessonNumbers(full.weeks);
  const i = all.findIndex((l) => l.id === out.currentLessonId);
  // (Today's is another version of a lesson this student has: theirs.)
  const twin = i >= 0 && !kept(all[i]) ? all.find((l) => kept(l) && numbers.get(l.id)?.n === numbers.get(all[i].id)?.n) : undefined;
  // (Today's isn't theirs yet, because of a path: the one they have before it, to finish or choose in.)
  const units = unitsIn(full.weeks), tree = treeOf(full, studentId), at = i >= 0 ? units.get(all[i].id) : undefined;
  const shut = !!at && !kept(all[i]) && [at.id, at.week].some((id) => (tree.own?.has(id) || units.get(id)?.off) && !tree.dealt.has(id));
  const today = twin ?? (shut ? all.slice(0, i).reverse().find(kept) : undefined) ?? all.slice(Math.max(0, i)).find(kept) ?? all.slice(0, Math.max(0, i)).reverse().find(kept)!;
  // A student who has one version of a week sees its plain number; the circled ones tell apart those they have both of.
  const own = out.weeks.map((w) => ({ ...w, off: undefined, next: undefined, lessons: w.lessons.filter(kept).map((l) => ({ ...l, off: undefined, next: undefined, n: numbers.get(l.id)!.n })) })).filter((w) => w.lessons.length);
  const weeks = marked(own);
  const names = new Map(weeks.flatMap((w) => [[w.id, w.title] as const, ...w.lessons.map((l) => [l.id, l.title] as const)]));
  for (const w of weeks) w.lessons = w.lessons.map((l) => (l.opened ? { ...l, opened: { id: l.opened.id, title: names.get(l.opened.id) ?? l.title } } : l));
  return { ...out, currentLessonId: today.id, weeks };
}
/** The names of a student's weeks and lessons as they see them. */
const boardTitles = (course: Course, studentId: string) => new Map(forStudent(course, studentId, db().choices[course.id]?.[studentId] ?? {}).weeks.flatMap((w) => [[w.id, w.title] as const, ...w.lessons.map((l) => [l.id, l.title] as const)]));
function boardOf(course: Course, studentId: string, chosen: Record<string, string>): Course {
  const tree = treeOf(course, studentId);
  const visible = new Set(course.weeks.flatMap((w) => w.lessons.flatMap((l) => visibleModules(l, studentId, chosen, tree, course).map((m) => m.id))));
  // A card group is on the board when its cards are (it has paths out by score, like a card).
  // (A group with groups in it: when any of their cards is.)
  for (const w of course.weeks) for (const l of w.lessons) for (const g of l.modules) if (g.type === "group" && leavesOf(g, l.modules).some((c) => visible.has(c.id))) visible.add(g.id);
  const prog = db().progress[course.id]?.[studentId] ?? {};
  // Cards a vote deals (a poll's choice): said "Your vote opened a new card", not "answer".
  const byVote = new Set(wiresOf(cardsOf(course.weeks).map((c) => c.m)).filter((w) => { const f = findModule(course, w.from)?.mod; return !!f && asked(f).some((q) => q.id === w.q && isVote(f, q)); }).map((w) => w.to));
  const owner = course.ownerId ? db().users[course.ownerId] : undefined;
  const paths = pathsFor(course.weeks, prog, tree, visible, course.openPaths);
  const dates = lessonDates(course), starts = weekStarts(course), gaps = breaks(course);
  return {
    ...course,
    // Students never receive the class passcode, the tools key, classmates' emails, or the co-teachers; nor the students
    // the teacher took out of the class (their emails and grades), nor the class code (that's the teacher's to give).
    access: undefined,
    people: undefined,
    removed: undefined,
    joinCode: "",
    ownerId: undefined,
    trash: undefined,
    waiting: undefined,
    students: course.students.map(({ id, name }) => ({ id, name })),
    myGrade: (() => {
      const set = course.students.find((x) => x.id === studentId)?.grade;
      const pct = gradeRows({ course, progress: db().progress[course.id] ?? {}, choices: db().choices[course.id] ?? {} } as unknown as CourseState, Date.now()).find((r) => r.st.id === studentId)?.gradePct;
      return set || pct !== undefined ? { set, pct } : undefined;
    })(),
    certificate: course.certificate && (() => {
      const st = certificates({ course, progress: db().progress[course.id] ?? {}, choices: db().choices[course.id] ?? {} }).get(studentId);
      // Earned by their work just now: kept from here on.
      if (st?.earned && !st.given && !st.earnedAt && course.certificate) { (course.certificate.earned ??= {})[studentId] = Date.now(); save(course.id); }
      return { percent: course.certificate.percent, mine: st ? { earned: st.earned, done: st.done, total: st.total, at: st.given ?? st.earnedAt } : undefined };
    })(),
    // A sign-up poll that hides who's in each group: a student learns only their own place in those groups.
    groupings: (() => {
      const hidden = new Set(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.filter((m) => m.signup && m.signup.names === false).map((m) => signupGroupingId(m.id)))));
      return course.groupings?.map((gs) => (hidden.has(gs.id) ? { ...gs, groups: gs.groups.map((g) => ({ ...g, studentIds: g.studentIds.filter((x) => x === studentId), roles: g.roles?.[studentId] ? { [studentId]: g.roles[studentId] } : undefined })) } : gs));
    })(),
    weeks: course.weeks.map((w) => ({
      ...w,
      copied: undefined,
      date: starts.get(w.id)?.date,
      breakBefore: gaps.get(w.id),
      lessons: w.lessons.map((l) => ({
        ...l,
        copied: undefined,
        // Its date as the teacher sees it, worked out over the whole course when it hasn't one of its own.
        date: dates.get(l.id)?.date,
        branches: {},
        opened: tree.own?.has(w.id) ? { id: w.id, title: "" } : tree.own?.has(l.id) ? { id: l.id, title: "" } : undefined,
        // Students see each outermost group as one frame of its cards (a group inside it adds its cards in its place).
        decks: l.modules.filter((g) => g.type === "group" && visible.has(g.id) && !parentOf(l.modules).has(g.id)).map((g) => ({
          id: g.id, title: g.title, members: leavesOf(g, l.modules).map((c) => c.id).filter((id) => visible.has(id)),
          done: prog[g.id]?.status === "done" || undefined, score: typeof prog[g.id]?.dealt?.[SCORE] === "number" ? (prog[g.id]!.dealt![SCORE] as number) : undefined,
          // Tries need a score (questions); a try the teacher has since taken away shows as the last one.
          ...(triesFor(g) > 1 && scoreCount(g, l.modules) > 0 ? { attempts: triesFor(g), attempt: Math.min(prog[g.id]?.attempt ?? 1, triesFor(g)), counted: countedOf(prog[g.id], g), ...(averaged(g) ? { average: true } : {}) } : {}),
          paths: paths.get(g.id),
          // Its groups inside, each with its own score once it's done (the cards that score opened, too).
          parts: (() => {
            const inner = (g.members ?? []).map((id) => l.modules.find((m) => m.id === id)).filter((m): m is Module => !!m && m.type === "group" && visible.has(m.id));
            return inner.length ? inner.map((ig) => ({
              id: ig.id, title: ig.title, members: leavesOf(ig, l.modules).map((c) => c.id).filter((id) => visible.has(id)),
              done: prog[ig.id]?.status === "done" || undefined, score: typeof prog[ig.id]?.dealt?.[SCORE] === "number" ? (prog[ig.id]!.dealt![SCORE] as number) : undefined,
              paths: paths.get(ig.id),
            })) : undefined;
          })(),
        })),
        modules: withReviews(course, l, visibleModules(l, studentId, chosen, tree, course), studentId).map((m) => ({
          ...m,
          ...TEACHERS_ONLY,
          bands: undefined,
          dealtFor: tree.dealt.has(m.id) && tree.own?.has(m.id) ? (byVote.has(m.id) ? "vote" : true) : undefined,
          // AI feedback is on only while the teacher has AI connected; students learn whether it watches video.
          aiFeedback: (m.aiFeedback && !!owner?.ai) || undefined,
          aiWatches: (m.aiFeedback && !!videoAi(owner)) || undefined,
          // (How the class voted: once they've voted, unless the teacher shows it after the due date, or not at all.)
          tallies: resultsOpen(m) ? talliesOf(course, m, prog[m.id] ?? {} as Progress) : undefined,
          scoreView: scoreView(m, l.modules, prog[m.id]),
          // (A page's tries: how many times it can be handed in, for its Re-submit. Choices cards carry theirs in scoreView.)
          attempts: keepsVersions(m) && triesFor(m) > 1 ? triesFor(m) : undefined, scoring: undefined,
          // A discussion that asks for replies: how many this student needs (fewer in a small group).
          repliesNeeded: m.type === "wall" && m.wall?.replies ? needed(course, m, studentId) : undefined,
          // What they wrote with a group they're no longer in: to read.
          earlier: (() => { const list = earlierPages(course, m, studentId); return list.length ? list : undefined; })(),
          signupView: m.signup && m.poll ? (() => {
            const gs = course.groupings?.find((g) => g.id === signupGroupingId(m.id));
            const groups = (m.questions?.[0]?.options ?? []).map((_, i) => gs?.groups.find((g) => g.id === signupGroupId(m.id, i))?.studentIds ?? []);
            // In Student View the course's groups aren't changed (it's a test), so the test student's pick shows from their answer.
            const picked = prog[m.id]?.answers?.[m.questions?.[0]?.id ?? ""];
            if (inPreview() && typeof picked === "number" && groups[picked] && !groups.some((ids) => ids.includes(studentId))) groups[picked] = [...groups[picked], studentId];
            const nameOf = (id: string) => course.students.find((x) => x.id === id)?.name ?? "";
            const mine = groups.findIndex((ids) => ids.includes(studentId));
            return { counts: groups.map((ids) => ids.length), names: m.signup.names === false ? undefined : groups.map((ids) => ids.map(nameOf)), max: m.signup.max, mine: mine >= 0 ? mine : undefined, me: m.signup.names === false ? undefined : nameOf(studentId), locked: m.signup.locked };
          })() : undefined,
          paths: paths.get(m.id),
          audience: { kind: "all" as const },
          peersBy: undefined,
          personal: m.audience?.kind !== "all" && !m.choice && !m.picked && !m.reviewOnly,
          questions: asked(m).length ? asked(m).map(publicQuestion) : undefined,
          // A Google file made into this card is the card now: its link isn't shown.
          attachments: shownFiles(m),
        })),
      })),
    })),
  };
}

/** Student View: the key of a teacher's test as one student (their sign-in, the course, the student). */
const previewKey = (session: { key: string }, courseId: string, studentId: string) => `${session.key}:${courseId}:${studentId}`;
/** What a teacher may do while testing as a student: what the student does. Nothing a teacher does alone. */
const PREVIEW_OPS = new Set([...STUDENT_OPS, "addPost", "comment", "react", "addMark", "removeMark"]);
/** Student View's blank student: in no class list, only in the test's sandbox. */
const TEST_STUDENT = { id: "s-test", name: "Test student" };
/** Student View's demo student: every course has one, in no class list or grades; their progress is kept between tests. */
const DEMO_STUDENT = { id: "s-demo", name: "Demo student" };
const testStudentFor = (sid: string) => (sid === TEST_STUDENT.id ? TEST_STUDENT : sid === DEMO_STUDENT.id ? DEMO_STUDENT : undefined);

/** A card's fields that are the teachers' own: never sent to a student or a guest link (the note for the AI can hold
 *  a rubric or the answer; reviewers are co-teachers' emails). */
const TEACHERS_ONLY = { aiNote: undefined, speakerNotes: undefined, shelfFrom: undefined, madeFrom: undefined, reviewers: undefined, aiAssistant: undefined, collected: undefined, fromBundle: undefined, sources: undefined, versions: undefined } as const;

/** A copy of lessons in the same course: a card in them that only an answer (or score) outside them deals has no wire in
 *  the copy, and would go to everyone. Those copies wait on Hold instead, for the teacher to connect and deal. */
function holdUnwiredCopies(course: Course, d: ReturnType<typeof db>, courseId: string, src: Lesson[], copies: Lesson[], by?: string): number {
  const inside = new Set(src.flatMap((l) => l.modules.map((m) => m.id)));
  const dealtFromOutside = new Set(wiresOf(cardsOf(course.weeks).map((c) => c.m)).filter((w) => inside.has(w.to) && !inside.has(w.from)).map((w) => w.to));
  if (!dealtFromOutside.size) return 0;
  let n = 0;
  src.forEach((l, k) => {
    const copy = copies[k];
    if (!copy) return;
    const ids = new Set(l.modules.flatMap((m, i) => (dealtFromOutside.has(m.id) && copy.modules[i] ? [copy.modules[i].id] : [])));
    if (!ids.size) return;
    const units = holdCards([{ ...copy, modules: copy.modules.filter((m) => ids.has(m.id)) }], () => uid("h-"), by);
    copy.modules = copy.modules.filter((m) => !ids.has(m.id));
    d.held[courseId] = [...(d.held[courseId] ?? []), ...units];
    n += ids.size;
  });
  return n;
}

/** After a lesson or week is deleted: cards elsewhere that only its cards dealt (a help card in a later lesson, say)
 *  would go to everyone. They go into the trash with it, in an entry of their own (restore brings them back). */
function followUpsGo(course: Course, d: ReturnType<typeof db>, courseId: string, before: Module[], by?: string): string[] {
  const orphans = [...orphansOf(before, cardsOf(course.weeks).map((c) => c.m))];
  if (!orphans.length) return [];
  const r = deleteCards(course, d.held[courseId], orphans, () => uid("t-"), by);
  const after = new Map(r.lessons.map((l) => [l.id, l]));
  for (const w of course.weeks) w.lessons = w.lessons.map((l) => after.get(l.id) ?? l);
  if (r.held.length) d.held[courseId] = r.held; else delete d.held[courseId];
  putInTrash(course, r.entry);
  return orphans;
}

/** Moving lessons or weeks so that a card would come after the answer or score that deals it: the wire couldn't stay
 *  (wires only point forward), and the card would go to everyone. What breaks, said, or null if nothing does. */
function wiresLostBy(before: Week[], after: Week[], held: Held[]): string | null {
  const count = (ws: Week[]) => wiresOf(cardsOf(ws).map((c) => c.m)).length;
  const was = count(before);
  const trial = structuredClone(after);
  cleanCourseWiring(trial, held);
  if (count(trial) >= was) return null;
  return "That would put a card before the answer or score that opens it, and it would go to everyone. Move the card that opens it too, or take that path off first.";
}

// (Each request in its own place for its course's time zone: lib/duezone.)
export function GET(request: Request, ctx: Ctx) { return zoneStore.run({}, () => getCourse(request, ctx)); }
async function getCourse(request: Request, { params }: Ctx) {
  const { courseId } = await params;
  const query = new URL(request.url).searchParams;
  const as = query.get("as");
  // Student View: the teacher sees the course as this student, from the test's sandbox.
  if (as && query.get("preview") !== null) {
    const course = db().courses[courseId];
    const session = getSession(request);
    if (!course) return Response.json({ error: "No such course" }, { status: 404 });
    if (!session || !canTeach(session, course)) return unauthorized("teacher");
    if (!testStudentFor(as) && !course.students.some((s) => s.id === as)) return Response.json({ error: "That student isn’t in this class" }, { status: 404 });
    // A demo student on the class list is the teacher's own: what they do is real (kept, and in Students), not a sandbox.
    if (isDemoStudent(as)) return view(request, courseId);
    return runPreview(previewKey(session, courseId, as), courseId, () => view(request, courseId), testStudentFor(as), as === DEMO_STUDENT.id);
  }
  return view(request, courseId);
}

/** The course as the person asking may see it (the whole course for its teachers, one student's board for them). */
function view(request: Request, courseId: string): Response {
  const d = db();
  const course = d.courses[courseId];
  if (!course) return Response.json({ error: "No such course" }, { status: 404 });
  // (Anything given anonymously since, marked before it's shown: lib/anonpoll markAnon.)
  if (markAnon(course, d.progress[courseId] ?? {})) save(courseId);
  // Due dates end at midnight in the course's time zone (lib/grading).
  setDueZone(course.timeZone);
  // Demo students added in 0.1.71 had made-up names: they're Demo Student A and B now.
  for (const st of course.students) { const ds = st.demo ? demoStudent(st.id) : undefined; if (ds && st.id === ds.was && st.name !== ds.name) st.name = ds.name; }
  const query = new URL(request.url).searchParams;
  const as = query.get("as");
  // Read-only guest view: course content only, no students, no work.
  const guest = query.get("guest");
  if (guest !== null) {
    if (!course.access?.guestToken || guest !== course.access.guestToken) return Response.json({ error: "This guest link has been turned off" }, { status: 403 });
    const view: CourseState = {
      course: {
        ...course, students: [], groups: [], groupings: undefined, joinCode: "", access: undefined, waiting: undefined, people: undefined, ownerId: undefined, trash: undefined, removed: undefined,
        // Cards made for one student stay private; shared and path cards are shown without who they're for.
        weeks: marked(course.weeks).filter((w) => !w.off).map((w) => ({ ...w, lessons: w.lessons.filter((l) => !l.off).map((l) => ({ ...l, branches: {}, modules: l.modules.filter((m) => m.audience?.kind !== "student" && !unfinished(m)).map((m) => ({ ...m, ...TEACHERS_ONLY, attachments: shownFiles(m), bands: undefined, peersBy: undefined, audience: m.audience?.kind === "branch" ? m.audience : { kind: "all" as const }, questions: asked(m).length ? asked(m).map(publicQuestion) : undefined })) })) })),
      },
      progress: {}, posts: [], toolUse: {}, events: [], choices: {}, marks: [], uptake: {}, nudges: [],
    };
    return Response.json(view);
  }
  const session = getSession(request);
  // Someone who added themselves and is waiting to be let in sees only that.
  const waiting = as ? course.waiting?.find((s) => s.id === as) : undefined;
  if (waiting && canBeStudent(session, course, as!)) {
    return Response.json({ error: `Thanks, ${waiting.name}. Your teacher needs to let you into ${course.title}. This page opens your board as soon as they do.`, waiting: true }, { status: 403 });
  }
  // A signed-in student whose place in the class is gone (the teacher removed them): said so, not "signed out".
  if (as && session?.kind === "teacher" && !course.students.some((s) => s.id === as) && !course.waiting?.some((s) => s.id === as) && !roleOf(session, course)) {
    return Response.json({ error: `You’re no longer in ${course.title}. If that’s a mistake, ask your teacher to add you again.`, removed: true }, { status: 404 });
  }
  if (as ? !canBeStudent(session, course, as) : !canSeeTeacher(session, course)) return as ? unauthorized("student") : unauthorized("teacher", undefined, teacherAccessHint(session, course));
  if (as && !course.students.some((s) => s.id === as)) return Response.json({ error: "You’re not on this class list. Ask your teacher to add you." }, { status: 404 });
  // Finished some other way (a file, a page written together): what that opens is here the next time they look.
  if (as && markFinished(course, as).length) save(courseId);
  const all = d.progress[courseId] ?? {};
  const choices = d.choices[courseId] ?? {};
  const toolUse: CourseState["toolUse"] = {};
  for (const e of d.toolLog[courseId] ?? []) {
    if (as && e.studentId !== as) continue;
    const row = (toolUse[e.studentId] ??= {});
    row[e.moduleId] = (row[e.moduleId] ?? 0) + 1;
  }
  let progress: ProgressMap = all;
  if (as) {
    const own: Record<string, Progress> = {};
    const unitIds = new Set(course.weeks.flatMap((w) => [w.id, ...w.lessons.map((l) => l.id)]));
    for (const [mid, p] of Object.entries(all[as] ?? {})) {
      const found = findModule(course, mid);
      if (!found && unitIds.has(mid)) continue;
      const mod = found?.mod;
      const view: Progress = { ...p };
      // AI feedback that failed isn't shown to students: nor is why (a service's own error words).
      if (p.ai?.state === "error" && isThatStudent(session, course, as)) view.ai = { state: "error", at: p.ai.at };
      // Explanations once they've been earned: for a question answered right. In a card group with tries, a missed
      // question's answer (and its explanation) shows after the last try, so the next try isn't just copying.
      if (mod?.questions?.length) {
        const reveal: NonNullable<Progress["reveal"]> = {};
        const top = found ? triedGroup(mod.id, found.lesson.modules) : undefined;
        const tp = top ? all[as]?.[top.id] : undefined;
        // Handed in all at once: what's right shows then (or, with tries, after the last).
        const atEnd = mod.showAt === "end" && p.status === "done" && asked(mod).every((q) => p.answers?.[q.id] !== undefined) && !top;
        const lastDone = atEnd || !!top && typeof tp?.dealt?.[SCORE] === "number" && (tp.attempt ?? 1) >= triesFor(top);
        for (const q of mod.questions) {
          const earned = p.results?.[q.id] === true || (lastDone && p.first?.[q.id] !== undefined && !isOpen(q));
          if (!earned) continue;
          reveal[q.id] = {
            explain: q.explain || undefined,
            ...(lastDone ? {
              answer: !q.kind || q.kind === "choice" ? q.answer : undefined,
              answerSet: q.kind === "multi" ? q.answerSet : undefined,
              order: q.kind === "order" ? q.options : undefined,
              accept: q.kind === "short" ? q.accept?.[0] : undefined,
            } : {}),
          };
        }
        view.reveal = reveal;
      }
      // Classmates' comments on this work, with their names. And a card that asks for comments on classmates isn't
      // done for the student until they've written them (the teacher still sees it handed in).
      if (p.peerNotes?.length && mod) view.peerNotes = notesFor(course, p.peerNotes, pageText(course, mod, as, p), as);
      if (mod && p.status === "done") {
        const left = feedbackLeft(course, mod, as);
        if (left > 0) { view.status = "doing"; view.handedIn = true; view.peerLeft = left; }
        // Done with what was asked, having given some: kept, so a classmate handing in later doesn't make it unfinished
        // again. (Someone with nobody to answer yet hasn't given any: they still owe one once someone hands in.)
        else if (mod.peers === "comment" && mod.peerReplies && !p.peerMet && othersPages(course, mod, as).some((x) => all[x.sid]?.[mod.id]?.peerNotes?.some((n) => n.by === as))) { p.peerMet = true; save(courseId); }
      }
      own[mid] = view;
    }
    // Cards there only to give feedback: done once they've given what the card asks (at least one).
    for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) {
      if (!m.peersAll || own[m.id] || !reviewOnly(course, m, as)) continue;
      const pages = othersPages(course, m, as);
      const given = pages.filter((x) => all[x.sid]?.[m.id]?.peerNotes?.some((n) => n.by === as)).length;
      const left = Math.max(0, Math.min(Math.max(1, m.peerReplies ?? 0), pages.length) - given);
      own[m.id] = { status: left ? (given ? "doing" : "todo") : "done", updatedAt: 0, ...(m.peerReplies ? { peerLeft: left } : {}) };
    }
    progress = { [as]: own };
    // A teacher looking as a real student doesn't see how they voted on an anonymous poll either.
    if (!course.students.find((s) => s.id === as)?.demo && !isThatStudent(session, course, as)) progress = hideVotes(course, progress);
  } else progress = hideVotes(course, all);
  // Classmates' pages on cards that share them: right away, or once this student has handed in their own.
  let peerWork: CourseState["peerWork"];
  let peersWaiting: CourseState["peersWaiting"];
  if (as) {
    for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) {
      if (!givesFeedback(m, as)) continue;
      // (A card they didn't get, there only to give feedback: the pages are what it's for.)
      const only = !onBoard(course, as, m.id);
      if (only && !reviewOnly(course, m, as)) continue;
      if (only) { (peerWork ??= {})[m.id] = peerWorkFor(course, m, as); continue; }
      // A discussion where you post first: only how many have posted (and who), not what, until yours is in.
      if (!seesPages(m, all[as]?.[m.id])) {
        if (m.peers === "comment" && faceOf(m) === "discussion") {
          const them = othersPages(course, m, as);
          (peersWaiting ??= {})[m.id] = { n: them.length, names: them.slice(0, 3).map((x) => course.students.find((st) => st.id === x.sid)?.name ?? "A classmate") };
        }
        continue;
      }
      (peerWork ??= {})[m.id] = peerWorkFor(course, m, as);
    }
  }
  const allPosts = d.posts[courseId] ?? [];
  // Students don't see others' posts that await approval, or who wrote an anonymous post.
  // In a discussion by groups, a student sees their own group's posts (and the teacher's posts for everyone).
  const inMyFeed = (p: Post) => {
    if (!p.groupId || p.studentId === as) return true;
    const mod = findModule(course, p.moduleId)?.mod;
    return groupFor(course, mod, as!)?.id === p.groupId;
  };
  // Nor posts of a discussion that isn't theirs.
  const theirs = new Map<string, boolean>();
  const has = (mid: string) => { if (!theirs.has(mid)) theirs.set(mid, onBoard(course, as!, mid)); return theirs.get(mid)!; };
  const posts: Post[] = as
    ? allPosts
        .filter((p) => (p.approved !== false || p.studentId === as) && has(p.moduleId) && inMyFeed(p))
        .map((p) => ({ ...p, mine: p.studentId === as, studentId: p.anonymous && p.studentId !== as && p.studentId !== "teacher" ? "" : p.studentId }))
    : allPosts;
  // Cards an anonymous poll dealt: to the teacher, nothing that says who has them (no activity, tool use or name on a post).
  const anonDealt = as ? new Set<string>() : anonFollowUps(course);
  // (And, for good, the cards a student's own anonymous vote dealt them: lib/anonpoll markAnon.)
  const secret = (sid: string | undefined, mid: string | undefined) => !as && !!mid && (anonDealt.has(mid) || (!!sid && !!all[sid]?.[mid]?.anonCard));
  const anySecret = anonDealt.size > 0 || (!as && Object.values(all).some((row) => Object.values(row).some((p) => p.anonCard)));
  const hush = <T extends { moduleId: string; studentId?: string },>(list: T[], who: (x: T) => T) => (anySecret ? list.map((x) => (secret(x.studentId, x.moduleId) ? who(x) : x)) : list);
  // The open demo shows no one's address, and no one waiting (its class list is made up).
  const shown = course.id === DEMO && !as ? { ...course, waiting: undefined, students: course.students.map(({ email: _e, ...x }) => x) } : course;
  const state: CourseState = {
    course: as ? forStudent(course, as, choices[as] ?? {}) : shown,
    progress,
    posts: hush(posts, (p) => ({ ...p, studentId: p.studentId === "teacher" ? p.studentId : "", anonymous: true })),
    toolUse: anySecret ? Object.fromEntries(Object.entries(toolUse).map(([sid, row]) => [sid, Object.fromEntries(Object.entries(row).filter(([mid]) => !secret(sid, mid)))])) : toolUse,
    events: as ? [] : (d.events[courseId] ?? []).filter((e) => !e.moduleId || !secret(e.studentId, e.moduleId)).slice(-80),
    choices: as ? { [as]: choices[as] ?? {} } : choices,
    marks: as ? (d.marks[courseId] ?? []).filter((mk) => visibleWork(course, as).has(mk.attachmentId)) : (d.marks[courseId] ?? []),
    uptake: as ? { [as]: d.uptake[courseId]?.[as] ?? {} } : (d.uptake[courseId] ?? {}),
    nudges: (d.nudges[courseId] ?? []).filter((n) => !as || n.studentId === as),
    ...(peerWork ? { peerWork } : {}),
    ...(peersWaiting ? { peersWaiting } : {}),
  };
  if (!as) {
    // An anonymous poll: its counts, since who voted what isn't sent.
    const anon = anonymousCards(course);
    if (anon.length) state.pollTallies = Object.fromEntries(anon.map((m) => [m.id, voteCounts(course, m, all)]));
    // …and the cards its choices dealt: how many have each, and how many finished it.
    if (anonDealt.size) state.anonDealt = Object.fromEntries([...anonDealt].map((id) => {
      // (Demo students count only in a course that has no one else, as elsewhere.)
      const with_ = course.students.filter((st) => (!st.demo || course.students.every((x) => x.demo)) && onBoard(course, st.id, id));
      return [id, { has: with_.length, done: with_.filter((st) => all[st.id]?.[id]?.status === "done").length }];
    }));
    const owner = course.ownerId ? d.users[course.ownerId] : undefined;
    if (canTeach(session, course)) state.held = d.held[courseId] ?? [];
    state.me = { role: roleOf(session, course) ?? (course.id === DEMO ? "owner" : "viewer"), owner: owner ? { name: owner.name, email: owner.email, picture: owner.picture } : undefined, mail: mailReady(), email: teacherOf(session)?.email,
      begun: course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).filter((m) => m.kind === "answer" && begun(course, m)).map((m) => m.id) };
  }
  // Visitors to the open demo get a light session so they can upload recordings there.
  const headers: Record<string, string> = !session && course.id === DEMO ? { "Set-Cookie": startSession({ kind: "demo" }, 7) } : {};
  return Response.json(state, { headers });
}

/** Recordings a student may see and comment on: their own work. */
function visibleWork(course: Course, studentId: string): Set<string> {
  const d = db();
  const ids = new Set<string>();
  for (const p of Object.values(d.progress[course.id]?.[studentId] ?? {})) for (const w of p.work ?? []) ids.add(w.id);
  return ids;
}

/** Keys that would reach an object's prototype; dropped from every request body. */
const UNSAFE_KEY = /^(__proto__|constructor|prototype)$/;

export function POST(request: Request, ctx: Ctx) { return zoneStore.run({}, () => postCourse(request, ctx)); }
async function postCourse(request: Request, { params }: Ctx) {
  const { courseId } = await params;
  let body: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    body = JSON.parse(await request.text(), (k, v) => (UNSAFE_KEY.test(k) ? undefined : v));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
  } catch {
    return Response.json({ ok: false, error: "That request didn’t make sense" }, { status: 400 });
  }
  if (body.op === "reset") {
    if (courseId !== "demo") return Response.json({ ok: false, error: "Only the demo course can be restored" }, { status: 400 });
    reset();
    return Response.json({ ok: true });
  }
  // Student View: a teacher trying the course as a student. Only the student's own actions, run in the test's
  // sandbox, so no grade, post or notification is real. "endPreview" starts the test over.
  if (body.preview === true || body.op === "endPreview") {
    const course = db().courses[courseId];
    const session = getSession(request);
    if (!course) return Response.json({ error: "No such course" }, { status: 404 });
    if (!session || !canTeach(session, course)) return unauthorized("teacher");
    const sid = typeof body.studentId === "string" ? body.studentId : typeof body.as === "string" ? body.as : "";
    if (!testStudentFor(sid) && !course.students.some((s) => s.id === sid)) return Response.json({ ok: false, error: "That student isn’t in this class" }, { status: 400 });
    if (body.op === "endPreview") {
      // Only some cards (Start over: the lesson or week on screen), or everything (Start all over, in Students).
      const only = Array.isArray(body.cards) ? new Set(body.cards.map(String).slice(0, 2000)) : null;
      // Starting over as a demo student clears their real work.
      if (isDemoStudent(sid)) {
        const d = db();
        if (only) {
          const mine = d.progress[courseId]?.[sid];
          if (mine) for (const id of only) delete mine[id];
          const ch = d.choices[courseId]?.[sid] as Record<string, unknown> | undefined;
          if (ch) for (const k of Object.keys(ch)) if (only.has(k) || only.has(k.split(":")[0])) delete ch[k];
          if (d.posts[courseId]) d.posts[courseId] = d.posts[courseId].filter((x) => !(x.studentId === sid && only.has(x.moduleId)));
        } else {
          delete d.progress[courseId]?.[sid];
          delete d.choices[courseId]?.[sid];
        }
        save(courseId);
        return Response.json({ ok: true });
      }
      if (only) forgetInPreview(previewKey(session, courseId, sid), courseId, sid, only, sid === DEMO_STUDENT.id);
      else endPreview(previewKey(session, courseId, sid), courseId, sid === DEMO_STUDENT.id);
      return Response.json({ ok: true });
    }
    if (!PREVIEW_OPS.has(body.op)) return Response.json({ ok: false, error: "That isn’t something a student does, so it can’t be tried in Student View" }, { status: 400 });
    // react and comment name the student in `who`; the rest in `studentId`.
    if ((body.op === "react" || body.op === "comment") && body.who !== sid) return Response.json({ ok: false, error: "In Student View you act as the student you picked" }, { status: 400 });
    if (isDemoStudent(sid)) return change(request, courseId, body);
    return runPreview(previewKey(session, courseId, sid), courseId, () => change(request, courseId, body), testStudentFor(sid), sid === DEMO_STUDENT.id);
  }
  return change(request, courseId, body);
}

/** A discussion post someone else has seen: it stays as it was posted (a revision the teacher asks for opens it again). */
const postSeen = (p: Progress, m?: Module) => !!m && faceOf(m) === "discussion" && p.status === "done" && !!p.seenAt;
const SEEN_POST = "Others have seen your post, so it stays as it is.";

/** One change to the course, from the teacher or a student (checked here). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function change(request: Request, courseId: string, body: Record<string, any>): Promise<Response> {
  const d = db();
  const course = d.courses[courseId];
  if (!course) return Response.json({ error: "No such course" }, { status: 404 });
  // Due dates end at midnight in the course's time zone (lib/grading).
  setDueZone(course.timeZone);
  // Who may do this? Student actions need that student's session (or the course's teacher);
  // everything else is the teacher's.
  const session = getSession(request);
  const actor: string | undefined =
    body.op === "react" || body.op === "comment" ? body.who
    : STUDENT_OPS.has(body.op) || body.op === "addPost" || body.op === "addMark" || body.op === "removeMark" ? body.studentId
    : undefined;
  if (actor && actor !== "teacher") {
    if (!course.students.some((st) => st.id === actor)) return Response.json({ ok: false, error: "No such student" }, { status: 400 });
    if (!canBeStudent(session, course, actor)) return unauthorized("student");
  } else if (!canTeach(session, course)) return unauthorized("teacher");
  const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });
  // Ids in the request must be real: a card in this course, a student in this class.
  const isStudent = (sid: unknown) => typeof sid === "string" && course.students.some((st) => st.id === sid);
  // (A teacher posts in a discussion as "teacher", and changes or deletes those posts as "teacher": v0.6.62, editing one's
  // own post was refused as "No such student", in the discussion's own Edit too.)
  const teacherPost = (body.op === "addPost" || (body.op === "editPost" && canTeach(session, course))) && body.studentId === "teacher";
  if (body.studentId !== undefined && body.studentId !== null && !teacherPost && !isStudent(body.studentId)) return fail("No such student");
  if (body.moduleId !== undefined && body.moduleId !== null && body.moduleId !== "" && !(typeof body.moduleId === "string" && findModule(course, body.moduleId))) return fail("This card was changed or removed by your teacher. Close it and look at your board again.");
  // A student only acts on cards that are on their own board.
  if (actor && actor !== "teacher" && typeof body.moduleId === "string" && body.moduleId && !canTeach(session, course) && !onBoard(course, actor, body.moduleId)
    // (A card there only to give feedback: feedback, and nothing else.)
    && !(["peerNote", "removePeerNote", "seePosts"].includes(body.op) && reviewOnly(course, findModule(course, body.moduleId)!.mod, actor))) return fail("That card isn’t on your board");
  // React, reply and editing a post name the post: the same rule, by the card it's on.
  if (actor && actor !== "teacher" && ["react", "comment", "editPost"].includes(body.op) && !canTeach(session, course)) {
    const post = (d.posts[courseId] ?? []).find((p) => p.id === (body.op === "react" ? body.id : body.postId));
    if (post && !onBoard(course, actor, post.moduleId)) return fail("That card isn’t on your board");
    if (post?.groupId && post.studentId !== actor && groupFor(course, findModule(course, post.moduleId)?.mod, actor)?.id !== post.groupId) return fail("That’s in another group");
  }
  const groupsWere = groupsBefore(course);
  // What answers and scores deal whole lessons and weeks now, to see what loses its way in.
  let toHold: Lesson[] | null = null;
  // What was duplicated: the copy, and the name of what it's a copy of.
  /** A card's score (and its groups') again, after the teacher said something about an open answer: known, or not any more. */
  const rescore = (found: { lesson: Lesson; mod: Module }, sid: string) => {
    const p = mine(sid, found.mod.id), mods = found.lesson.modules;
    p.score = found.mod.poll ? asked(found.mod).filter((x) => p.results?.[x.id]).length : rightOf(found.mod, p);
    p.updatedAt = Date.now();
    for (const gid of [...(scored(found.mod) ? [found.mod.id] : []), ...groupsAbove(found.mod.id, parentOf(mods))]) {
      const g = mods.find((x) => x.id === gid);
      if (!g) continue;
      const gp = mine(sid, g.id), sc = groupScore(g, mods, d.progress[courseId]?.[sid] ?? {});
      if (sc.done && sc.pct !== undefined) { (gp.dealt ??= {})[SCORE] = sc.pct; if (g !== found.mod) { gp.score = sc.right; gp.status = "done"; } }
      else if (gp.dealt) { delete gp.dealt[SCORE]; if (g !== found.mod && gp.status === "done") gp.status = "doing"; }
    }
  };
  /** A card's open answers back in the student's hand, to change (or, taken back, handed in as they were). */
  const reopen = (found: { lesson: Lesson; mod: Module }, sid: string, back = false) => {
    const p = mine(sid, found.mod.id);
    for (const q of asked(found.mod).filter(isOpen)) {
      const from = back ? p.drafts?.[q.id] : p.answers?.[q.id];
      if (from === undefined) continue;
      if (back) { if (String(from).trim()) { (p.answers ??= {})[q.id] = from; delete p.drafts![q.id]; } }
      else { (p.drafts ??= {})[q.id] = from; delete p.answers![q.id]; delete p.results?.[q.id]; delete p.first?.[q.id]; p.checkedAt = undefined; }
    }
    rescore(found, sid);
  };
  let copyOf: { id: string; from: string } | null = null;
  /** Lessons are gone: what's on Hold in them goes too (it would turn up in another lesson). */
  const dropHeld = (gone: Set<string>) => {
    const left = (d.held[courseId] ?? []).map((h) => ({ ...h, cards: Object.fromEntries(Object.entries(h.cards).filter(([, c]) => !gone.has(c.lesson))) })).filter((h) => Object.keys(h.cards).length);
    if (left.length) d.held[courseId] = left; else delete d.held[courseId];
  };
  const heldIn = (lessons: Lesson[]) => (d.held[courseId] ?? []).map((h) => ({ ...h, cards: Object.fromEntries(Object.entries(h.cards).filter(([, c]) => lessons.some((l) => l.id === c.lesson))) }));
  const startsWere = weekStarts(course), datesWere = lessonDates(course);
  const portsWere = STUDENT_OPS.has(body.op) ? new Map() : portsInto(course.weeks);
  const prog = (d.progress[courseId] ??= {});
  // Anonymous polls someone has voted on: they stay anonymous (students were told no one sees their vote).
  const anonVoted = STUDENT_OPS.has(body.op) ? [] : anonymousCards(course).filter((m) => Object.values(voteCounts(course, m, prog)).some((n) => n.some((x) => x > 0))).map((m) => m.id);
  const mine = (sid: string, mid: string): Progress => {
    if (!isStudent(sid) || !findModule(course, mid)) throw new Error("Unknown student or card");
    const row = Object.hasOwn(prog, sid) ? prog[sid] : (prog[sid] = {});
    return Object.hasOwn(row, mid) ? row[mid] : (row[mid] = { status: "todo", updatedAt: Date.now() });
  };
  let extra: Record<string, unknown> = {};
  /** Take a student off the class list, and out of every group: the course's, the ones made on cards and by sign-up polls, and a raised hand. */
  function dropStudent(gone: string) {
    course!.students = course!.students.filter((x) => x.id !== gone);
    // Off the lists of cards picked for some students, and off the pinned works (their work itself stays saved).
    for (const w of course!.weeks) for (const l of w.lessons) for (const m of l.modules) {
      const a = m.audience;
      if (a?.kind !== "student" || !(a.studentIds ?? [a.studentId]).includes(gone)) continue;
      a.studentIds = (a.studentIds ?? [a.studentId]).filter((x): x is string => !!x && x !== gone);
      a.studentId = a.studentIds[0] ?? "";
    }
    if (d.pins[courseId]) delete d.pins[courseId][gone];
    course!.groups = course!.groups?.map((g) => ({ ...g, studentIds: g.studentIds.filter((x) => x !== gone) }));
    for (const gs of course!.groupings ?? []) for (const g of gs.groups) g.studentIds = g.studentIds.filter((x) => x !== gone);
  }
  /** Whose progress shares one piece of work with this student's: everyone who writes a group's page, or just them. */
  const sharers = (mod: Module, sid: string) => sharersOf(course!, mod, sid);
  /** Everything a (demo) student did: their progress, choices and posts. */
  function clearWork(sid: string) {
    delete d.progress[courseId]?.[sid];
    delete d.choices[courseId]?.[sid];
    if (d.posts[courseId]) d.posts[courseId] = d.posts[courseId].filter((x) => x.studentId !== sid);
  }


  try {
  // Managing who else can see or edit the course is for its owner alone.
  if (body.op === "setPeople" && roleOf(session, course) !== "owner") return Response.json({ ok: false, error: "Only the course’s owner can change who has access" }, { status: 403 });
  // The open demo is shared by every visitor: its class list is made up, and no one's real address goes on it.
  if (course.id === DEMO && /^(letIn|addStudentEmails|emailInvites|setAccess|newJoinCode|setPeople)$/.test(String(body.op))) return Response.json({ ok: false, error: "The demo’s class is made up, so this is off here. In your own course it works." }, { status: 403 });
  switch (body.op) {
    case "setPeople": {
      const raw = Array.isArray(body.people) ? body.people : [];
      const seen = new Set<string>();
      const ownerEmail = course.ownerId ? d.users[course.ownerId]?.email.toLowerCase() : undefined;
      course.people = raw.flatMap((x: { email?: unknown; role?: unknown; at?: unknown }) => {
        const email = String(x?.email ?? "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120 || seen.has(email) || email === ownerEmail) return [];
        seen.add(email);
        return [{ email, role: x?.role === "viewer" ? "viewer" : "editor", at: typeof x?.at === "number" ? x.at : Date.now() } as const];
      }).slice(0, 50);
      if (!course.people?.length) course.people = undefined;
      break;
    }
    // —— teacher ——
    case "setProfile":
      course.profile = body.profile;
      break;
    case "formResponse": {
      // The teacher fills in a card's form for one student. Filling it again replaces their earlier answers.
      const found = findModule(course, body.moduleId);
      const st = course.students.find((x) => x.id === body.studentId);
      const form = found?.mod.form;
      if (!found || !form) return fail("This card has no form");
      if (form.by === "student") return fail("Students fill in this card’s form themselves");
      if (!st) return fail("No such student");
      const a = (body.answers ?? {}) as Record<string, unknown>;
      const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
      const has = (x: FormPart) => form.parts.includes(x);
      const levels: Record<string, number> = {};
      if (has("levels")) for (const sk of course.skills ?? []) {
        const v = Number((a.levels as Record<string, unknown> | undefined)?.[sk.id]);
        if (v >= 1 && v <= 4) levels[sk.id] = v;
      }
      const sv = Number(a.score);
      const links = has("links") ? str(a.links, 4000).split(/\s+/).filter((u) => safeUrl(u) && /^https:\/\//i.test(u)).slice(0, 8).map((url) => ({ url: url.slice(0, 1000) })) : [];
      const answers = (form.questions ?? []).filter((q) => q.text.trim()).map((q) => {
        const v = str((a.questions as Record<string, unknown> | undefined)?.[q.id], 2000);
        const opts = (q.options ?? []).map((o) => o.trim()).filter(Boolean);
        return { q: q.text.trim(), a: opts.length ? (opts.includes(v) ? v : "") : v };
      }).filter((x) => x.a);
      const up: ExternalUpdate = {
        id: `form:${found.mod.id}`, source: form.title.trim() || `${found.mod.title} feedback`, at: Date.now(),
        text: has("feedback") ? str(a.feedback, 3000) || undefined : undefined,
        next: has("next") ? str(a.next, 1000) || undefined : undefined,
        levels: Object.keys(levels).length ? levels : undefined,
        score: has("score") && a.score !== "" && a.score !== undefined && a.score !== null && Number.isFinite(sv) ? { value: sv, max: form.max } : undefined,
        links: links.length ? links : undefined,
        answers: answers.length ? answers : undefined,
      };
      const status = has("status") && (a.status === "done" || a.status === "revise") ? a.status : "";
      const r = postUpdate(courseId, st, found.mod, up, status);
      if (r.error) return fail(r.error);
      break;
    }
    case "setTimeZone": {
      // —— teacher —— The course's time zone, from the teacher's own computer (set once, when it has none).
      const tz = String(body.timeZone ?? "").slice(0, 60);
      try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { return fail("Not a time zone"); }
      if (!course.timeZone || body.force === true) course.timeZone = tz;
      break;
    }
    case "letIn": {
      // Students who added themselves: let them in (into the smallest group) or turn them away.
      const ids = new Set((Array.isArray(body.studentIds) ? body.studentIds : [body.studentId]).map(String));
      const picked = (course.waiting ?? []).filter((s) => ids.has(s.id));
      course.waiting = (course.waiting ?? []).filter((s) => !ids.has(s.id));
      if (!course.waiting.length) course.waiting = undefined;
      if (body.allow) {
        for (const st of picked) {
          // Already on the list by this email and not joined: that place becomes theirs, rather than a second one.
          const acct = st.userId ? d.users[st.userId] : undefined;
          const seat = st.email && acct && verified(acct) ? course.students.find((x) => !x.userId && x.email?.toLowerCase() === st.email!.toLowerCase()) : undefined;
          if (seat) {
            if (!course.students.some((x) => x !== seat && x.name.trim().toLowerCase() === st.name.trim().toLowerCase())) seat.name = st.name;
            seat.userId = st.userId;
            seat.joinedAt = st.joinedAt ?? Date.now();
            continue;
          }
          // Names are unique in a class; should one have been taken meanwhile, a number tells them apart.
          const taken = (n: string) => course.students.some((x) => x.name.trim().toLowerCase() === n.trim().toLowerCase());
          if (taken(st.name)) { let k = 2; while (taken(`${st.name} ${k}`)) k++; st.name = `${st.name} ${k}`; }
          // (Someone removed before, coming back: their old place, with their work.)
          // (By email only for a confirmed address: an unconfirmed one could be anyone's.)
          const back = takeBackSeat(course, { userId: st.userId, email: acct && verified(acct) ? st.email : undefined });
          if (back) st.id = back.id;
          course.students.push(st);
          placeInGroups(course, st.id);
        }
      } else for (const st of picked) if (d.pins[courseId]) delete d.pins[courseId][st.id];
      extra = { count: picked.length };
      break;
    }
    case "emailInvites": {
      // Email students on this course's list their own sign-in link, in Questhand's name. Fixed wording only.
      const me = session?.kind === "teacher" && session.userId ? d.users[session.userId] : undefined;
      if (!me || course.id === DEMO) return fail("Sign in as a teacher to send invitations", 403);
      // (Mail in Questhand's name goes out only from an account whose own address is confirmed.)
      if (!verified(me)) return fail("Confirm your email address first (Settings), then send invitations", 403);
      if (!mailReady()) return fail("Sending email isn’t set up on this site yet");
      const want = new Set((Array.isArray(body.studentIds) ? body.studentIds : []).map(String));
      const to = course.students.filter((st) => want.has(st.id) && st.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(st.email));
      const allowed = takeAllowance(me.id, to.length);
      const origin = publicOrigin(request);
      let sent = 0;
      for (const st of to.slice(0, allowed)) {
        if (await sendInvite(st.email!, { course: course.title, teacher: me.name, link: inviteUrl(origin, courseId, issueInvite(st)) })) {
          st.invitedAt = Date.now();
          sent++;
        }
      }
      extra = { sent, failed: Math.min(to.length, allowed) - sent, overLimit: to.length - allowed };
      break;
    }
    case "setupLinks": {
      // Invitation links for students on the list not yet linked to an account (or the ones asked for). Opening one
      // signed in links that account to the student. Earlier links keep working (up to a few per student).
      const want = Array.isArray(body.studentIds) ? new Set(body.studentIds.map(String)) : null;
      const origin = publicOrigin(request);
      extra = {
        links: course.students.filter((st) => (want ? want.has(st.id) : !st.userId)).map((st) => ({ id: st.id, name: st.name, email: st.email, link: inviteUrl(origin, courseId, issueInvite(st)) })),
      };
      break;
    }
    case "setCurrentLesson":
      if (findLesson(course, body.lessonId) && !findLesson(course, body.lessonId)!.shelf) course.currentLessonId = body.lessonId;
      break;
    case "setEnabledConnectors":
      course.enabledConnectors = body.ids;
      break;
    case "addStudents": {
      // One name per line (or comma-separated). Duplicates of existing names are skipped.
      const names: string[] = String(body.names ?? "").split(/[\n,]/).map((x: string) => x.trim()).filter(Boolean).slice(0, 200);
      // Someone waiting to be let in has their name already.
      const have = new Set([...course.students, ...(course.waiting ?? [])].map((x) => x.name.toLowerCase()));
      // (Someone removed before, added again by name: their old place back, with their work.)
      const added = names.filter((n) => !have.has(n.toLowerCase()) && (have.add(n.toLowerCase()), true)).map((n) => takeBackSeat(course, { name: n }) ?? { id: uid("s-"), name: n.slice(0, 60) });
      course.students.push(...added);
      // Each new student into the smallest group (the class's, and each set the teacher made).
      for (const st of added) placeInGroups(course, st.id);
      extra = { added: added.length };
      break;
    }
    case "addStudentEmails": {
      // Students invited by email: each gets a place on the class list, named from their address until they change it.
      // Nothing is emailed; the teacher shares the class link themselves.
      const emails: string[] = (Array.isArray(body.emails) ? body.emails : String(body.emails ?? "").split(/[\s,;]+/))
        .map((x: unknown) => String(x ?? "").trim().toLowerCase()).filter((x: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) && x.length <= 120).slice(0, 200);
      const haveEmail = new Set(course.students.map((x) => x.email?.toLowerCase()).filter(Boolean));
      const haveName = new Set([...course.students, ...(course.waiting ?? [])].map((x) => x.name.toLowerCase()));
      const added: Student[] = [];
      for (const email of emails) {
        if (haveEmail.has(email)) continue;
        haveEmail.add(email);
        let name = email.split("@")[0].split(/[._\-+]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ").slice(0, 60) || email;
        // Two people with the same name: tell them apart by their address.
        if (haveName.has(name.toLowerCase())) name = email.slice(0, 60);
        haveName.add(name.toLowerCase());
        // (Someone removed before, added again by email: their old place back, with their work.)
        const back = takeBackSeat(course, { email });
        added.push(back ? { ...back, email } : { id: uid("s-"), name, email });
      }
      course.students.push(...added);
      for (const st of added) placeInGroups(course, st.id);
      extra = { added: added.length };
      break;
    }
    case "renameStudent": {
      const st = course.students.find((x) => x.id === body.studentId);
      const name = String(body.name ?? "").trim().slice(0, 60);
      // Names are unique in a class (classmates find each other by name).
      if (st && name && [...course.students, ...(course.waiting ?? [])].some((x) => x.id !== st.id && x.name.trim().toLowerCase() === name.toLowerCase())) return fail(`Another student is already called ${name}`);
      if (st && name) st.name = name;
      break;
    }
    case "removeStudent": {
      const sid = String(body.studentId ?? "");
      // A demo student's work goes with them (a real student's stays saved).
      const demo = course.students.some((x) => x.id === sid && x.demo);
      const leaving = course.students.find((x) => x.id === sid);
      if (leaving) noteRemoved(course, leaving);
      dropStudent(sid);
      if (demo) clearWork(sid);
      break;
    }
    case "setDemoStudents": {
      // On: Demo Student A and B, if the class has no demo students yet. Off: every demo student, with their work.
      if (body.on) {
        if (course.students.some((x) => x.demo)) break;
        for (const ds of DEMO_STUDENTS) {
          if ([...course.students, ...(course.waiting ?? [])].some((x) => x.name.toLowerCase() === ds.name.toLowerCase())) return fail(`A student in this class is already called ${ds.name}`);
          // Not put in the class's own groups: a test student shouldn't change a real group's work or goals.
          course.students.push({ id: ds.id, name: ds.name, demo: true });
        }
      } else {
        for (const st of course.students.filter((x) => x.demo)) { dropStudent(st.id); clearWork(st.id); }
      }
      break;
    }
    case "addDemoStudent": {
      // One more demo student, named by the teacher (or Demo Student C, D, …).
      const names = [...course.students, ...(course.waiting ?? [])].map((x) => x.name);
      const name = String(body.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60) || nextDemoName(names);
      if (names.some((x) => x.toLowerCase() === name.toLowerCase())) return fail(`A student in this class is already called ${name}`);
      if (course.students.filter((x) => x.demo).length >= 30) return fail("A class can have up to 30 demo students");
      const id = uid(DEMO_PREFIX);
      course.students.push({ id, name, demo: true });
      extra = { studentId: id };
      break;
    }
    case "renameWeek": {
      const w = course.weeks.find((x) => x.id === body.weekId);
      if (w && String(body.title ?? "").trim()) w.title = String(body.title).trim().slice(0, 80);
      break;
    }
    case "autoGroup": {
      // Split the class into balanced groups of at most `size` (default 6), keeping existing group ids where possible.
      const size = Math.max(2, Math.min(10, Number(body.size) || 6));
      const ids = course.students.map((x) => x.id);
      const n = Math.max(1, Math.ceil(ids.length / size));
      const old = course.groups ?? [];
      course.groups = Array.from({ length: n }, (_, i) => ({
        id: old[i]?.id ?? uid("g-"),
        name: old[i]?.name ?? `Studio ${String.fromCharCode(65 + i)}`,
        studentIds: ids.filter((_, k) => k % n === i),
      }));
      break;
    }
    case "setSkills": {
      // The skills students practise and are rated on, and the four level names. Existing skills keep their ids,
      // so ratings and reviews already given still line up; a removed skill is also taken off every card.
      const raw = Array.isArray(body.skills) ? body.skills : [];
      const seen = new Set<string>();
      const skills = raw.slice(0, 10).map((x: { id?: unknown; name?: unknown }) => {
        const name = String(x?.name ?? "").trim().slice(0, 40);
        let id = typeof x?.id === "string" && /^[\w-]{1,40}$/.test(x.id) && !UNSAFE_KEY.test(x.id) ? x.id : uid("sk-");
        if (seen.has(id)) id = uid("sk-");
        seen.add(id);
        return { id, name };
      }).filter((x: { name: string }) => x.name);
      if (!skills.length) return fail("Keep at least one skill");
      if (Array.isArray(body.levels)) {
        if (body.levels.length !== 4) return fail("There are always four levels");
        course.levels = body.levels.map((l: { name?: unknown; description?: unknown; use?: unknown }, i: number) => ({
          n: i + 1,
          name: String(l?.name ?? "").trim().slice(0, 30) || `Level ${i + 1}`,
          description: String(l?.description ?? "").trim().slice(0, 200),
          use: String(l?.use ?? course.levels?.[i]?.use ?? "").trim().slice(0, 200),
        }));
      }
      const keep = new Set(skills.map((x: { id: string }) => x.id));
      course.skills = skills;
      for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) if (m.skills) {
        m.skills = m.skills.filter((id) => keep.has(id));
        if (!m.skills.length) m.skills = undefined;
      }
      break;
    }
    // The map's trash bin: cards deleted together, kept to put back.
    case "trashPut": {
      const e = body.entry;
      if (!e || typeof e.id !== "string" || !Array.isArray(e.lessons) || !Array.isArray(e.inbound)) return fail("Nothing to keep");
      if (JSON.stringify(e).length > 300_000) return fail("Too much to keep in the trash");
      const entry = { id: e.id.slice(0, 40), at: Date.now(), title: String(e.title ?? "").slice(0, 120), lessons: e.lessons, inbound: e.inbound, ...(e.held === true ? { held: true } : {}) };
      { const dropped = putInTrash(course, entry); if (dropped.length) extra = { trashFull: dropped }; }
      break;
    }
    case "deleteCards": {
      // —— teacher —— Cards (each with the follow-ups only it deals) into the trash, done here rather than in the page:
      // for a teacher's AI. What was on Hold for them goes with them.
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 200);
      const have = new Set(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))));
      const missing = ids.filter((id) => !have.has(id));
      if (!ids.length || missing.length) return fail(missing.length ? `No such card: ${missing.join(", ")}` : "Nothing to delete");
      const r = deleteCards(course, d.held[courseId], ids, () => uid("t-"), byOf(body.by));
      const after = new Map(r.lessons.map((l) => [l.id, l]));
      for (const w of course.weeks) w.lessons = w.lessons.map((l) => after.get(l.id) ?? l);
      if (r.held.length) d.held[courseId] = r.held; else delete d.held[courseId];
      putInTrash(course, r.entry);
      cleanCourseWiring(course.weeks, d.held[courseId] ?? []);
      // A lesson or week only a deleted card dealt is kept back, not opened to everyone.
      keepBack(course.weeks, portsWere);
      extra = { trashId: r.entry.id, title: r.entry.title, cards: r.entry.lessons.reduce((n, l) => n + l.cards.length, 0) };
      break;
    }
    case "trashRestore": {
      // —— teacher —— Put something from the trash back where it was (a lesson or week on the server; the map puts
      // cards back itself, with Undo).
      const e = (course.trash ?? []).find((x) => x.id === body.id);
      if (!e) return fail("That isn’t in the trash any more");
      // (What the page put in the trash is checked again on the way back, like any card from outside.)
      const clean = (m: unknown) => (m && typeof m === "object" && typeof (m as Module).id === "string" ? cleanCard(m as Module) : null);
      const checked: TrashEntry = { ...e, lessons: e.lessons.map((p) => ({ ...p, cards: p.cards.flatMap((x) => { const m = clean(x.m); return m ? [{ ...x, m }] : []; }) })) };
      if (e.unit?.kind === "lesson") checked.unit = { ...e.unit, lesson: { ...e.unit.lesson, modules: e.unit.lesson.modules.flatMap((m) => clean(m) ?? []) } };
      if (e.unit?.kind === "week") checked.unit = { ...e.unit, week: { ...e.unit.week, lessons: e.unit.week.lessons.map((l) => ({ ...l, modules: l.modules.flatMap((m) => clean(m) ?? []) })) } };
      const r = restoreEntry(course, d.held[courseId], checked, () => uid("h-"));
      if ("error" in r) return fail(r.error);
      if (r.held.length) d.held[courseId] = r.held; else delete d.held[courseId];
      course.trash = (course.trash ?? []).filter((x) => x.id !== e.id);
      if (!course.trash.length) course.trash = undefined;
      renumberLessons(course);
      cleanCourseWiring(course.weeks, d.held[courseId] ?? []);
      extra = { title: e.title, undealt: true, ...(r.notes.length ? { notes: r.notes } : {}) };
      break;
    }
    case "hold": {
      // What's held back (lib/held.ts): kept apart from the course until it's dealt.
      const put = (Array.isArray(body.put) ? body.put : []) as Held[], drop = new Set((Array.isArray(body.drop) ? body.drop : []).map(String));
      const key = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 80;
      if (put.length > 200 || JSON.stringify(put).length > 4_000_000) return fail("That’s too much to hold");
      const clean: Held[] = [];
      for (const h of put) {
        if (!h || !key(h.id) || !h.cards || typeof h.cards !== "object") return fail("Nothing to hold");
        const cards: Held["cards"] = {};
        for (const [id, c] of Object.entries(h.cards)) {
          if (!key(id) || !c || !key(c.lesson) || (c.now !== null && (typeof c.now !== "object" || c.now.id !== id))) return fail("Nothing to hold");
          cards[id] = { lesson: c.lesson, after: key(c.after) ? c.after : null, now: c.now ? cleanCard(c.now) : null };
        }
        // Whose they are: who started them (a co-teacher adding to them doesn't make them theirs).
        const was = d.held[courseId]?.find((x) => x.id === h.id);
        // Each card's time on Hold: kept while it's unchanged. A card someone else (another tab, a co-teacher, Olive)
        // put in this unit after this page last saw it isn't lost because this page didn't know of it.
        const now = Date.now();
        for (const [id, c] of Object.entries(cards)) { const o = was?.cards[id]; c.at = o && same(o.now, c.now) && o.lesson === c.lesson ? o.at ?? was!.at : now; }
        if (was && typeof h.at === "number") for (const [id, o] of Object.entries(was.cards)) if (!cards[id] && (o.at ?? was.at) > h.at) cards[id] = o;
        const by = was?.by ?? teacherOf(session)?.email;
        // (Undealt stays Undealt, whatever the page sends: only the server puts cards back from the trash.)
        if (Object.keys(cards).length) clean.push({ id: h.id, at: Date.now(), ...(h.kept === true ? { kept: true } : {}), ...(by ? { by } : {}), ...(was?.back ? { back: was.back } : {}), ...(was?.olive ? { olive: was.olive } : {}), cards });
      }
      const goneBack = (d.held[courseId] ?? []).filter((h) => h.back && drop.has(h.id));
      // An Undealt unit joined into another: that one is Undealt too, with what dealt its cards.
      for (const h of clean) for (const g of goneBack) if (g.id !== h.id && Object.keys(g.cards).some((id) => h.cards[id])) {
        const inbound = [...(h.back?.inbound ?? []), ...g.back!.inbound.filter((w) => h.cards[w.to])];
        h.back = { title: h.back?.title ?? g.back!.title, inbound };
      }
      // A card is in one unit only: put in one here, it leaves any other it was in (an empty one goes).
      const nowIn = new Set(clean.flatMap((h) => Object.keys(h.cards)));
      const others = (d.held[courseId] ?? []).filter((h) => !drop.has(h.id) && !clean.some((c) => c.id === h.id)).map((h) => (Object.keys(h.cards).some((id) => nowIn.has(id)) ? { ...h, cards: Object.fromEntries(Object.entries(h.cards).filter(([id]) => !nowIn.has(id))) } : h)).filter((h) => Object.keys(h.cards).length);
      const ids = new Set(clean.map((h) => h.id)), list = [...others.filter((h) => !ids.has(h.id)), ...clean.filter((h) => !drop.has(h.id))];
      if (list.length) d.held[courseId] = list; else delete d.held[courseId];
      // Undealt cards let go of: dealt, what dealt them deals them again; discarded, back to the trash (not ones still
      // on Hold in another unit, as when two are joined).
      const stillHeld = new Set(list.flatMap((h) => Object.keys(h.cards)));
      for (const h of goneBack) { dealtBack(course, h); discardedBack(course, h, () => uid("t-"), stillHeld); }
      break;
    }
    case "trashDrop": {
      course.trash = (course.trash ?? []).filter((x) => x.id !== body.id);
      if (!course.trash.length) course.trash = undefined;
      break;
    }
    case "setCover": {
      // —— teacher —— The course's cover: a picture (one of the site's uploads, or a picture on the web, with its credit),
      // or a paper scene (a motif in a colour). Nothing: back to the automatic one.
      const v = body.cover;
      if (!v) { course.cover = undefined; break; }
      const image = typeof v.image === "string" && (v.image.startsWith("/api/upload/") || (/^https:\/\//.test(v.image) && safeUrl(v.image))) ? v.image.slice(0, 600) : undefined;
      if (v.image && !image) return fail("That picture can’t be a cover");
      course.cover = image
        ? { image, credit: typeof v.credit === "string" ? v.credit.slice(0, 160) || undefined : undefined }
        : { motif: isMotif(v.motif) ? v.motif : undefined, color: isCoverColor(v.color) ? v.color.toLowerCase() : undefined, seed: Number.isFinite(v.seed) ? Math.abs(Math.round(v.seed)) % 1000 : undefined };
      break;
    }
    case "suggestCovers": {
      // —— teacher —— Four paper covers (the teacher's AI picks them from what the course teaches, or its name does),
      // words to find photos with, and a scene to draw. Nothing changes until one is picked.
      const ideas = await suggestCovers(course, teacherOf(session), body.again === true);
      return Response.json({ ok: true, ...ideas });
    }
    case "drawCover": {
      // —— teacher —— A picture drawn by the teacher's Google key, kept as their upload. Not the cover until picked.
      const me = teacherOf(session);
      if (!me) return fail("Sign in first", 401);
      try {
        const drawn = await drawCover(course, me, String(body.scene ?? course.title).slice(0, 300));
        return Response.json({ ok: true, ...drawn });
      } catch (e) {
        return fail(e instanceof CoverError ? e.message : "Couldn’t draw a cover. Try again.");
      }
    }
    case "setCourseInfo": {
      if (String(body.title ?? "").trim()) course.title = String(body.title).trim().slice(0, 80);
      if (typeof body.subtitle === "string") course.subtitle = body.subtitle.trim().slice(0, 120) || undefined;
      break;
    }
    case "saveGrouping": {
      // —— teacher —— A grouping (a new one, or a change to one): its name, and its named groups of students.
      const g = body.grouping ?? {};
      const groups = (Array.isArray(g.groups) ? g.groups : []).slice(0, 40).map((x: { id?: string; name?: string; studentIds?: string[]; roles?: Record<string, unknown> }, i: number) => ({
        id: typeof x.id === "string" && x.id ? x.id.slice(0, 40) : uid("g-"),
        name: String(x.name ?? "").trim().slice(0, 40) || `Group ${i + 1}`,
        studentIds: [...new Set((Array.isArray(x.studentIds) ? x.studentIds : []).filter((id) => course.students.some((st) => st.id === id)))],
        roles: x.roles && typeof x.roles === "object" ? x.roles : undefined,
      }));
      // A student is in one group of a grouping; a role belongs to someone in the group.
      const seen = new Set<string>();
      for (const x of groups) {
        x.studentIds = x.studentIds.filter((id: string) => (seen.has(id) ? false : (seen.add(id), true)));
        const roles = Object.fromEntries(x.studentIds.map((id: string) => [id, String(x.roles?.[id] ?? "").trim().slice(0, 30)]).filter(([, r]: string[]) => r));
        if (Object.keys(roles).length) x.roles = roles; else delete x.roles;
      }
      if (!groups.length) return fail("Make at least one group");
      if (g.id === DEFAULT_GROUPING) {
        course.groups = groups;
        extra = { id: DEFAULT_GROUPING };
        break;
      }
      const name = String(g.name ?? "").trim().slice(0, 60) || "Groups";
      const list = (course.groupings ??= []);
      const at = list.findIndex((x) => x.id === g.id);
      if (at >= 0) list[at] = { id: list[at].id, name, groups };
      else {
        if (list.length >= 50) return fail("This course has 50 groupings; remove one first");
        list.push({ id: uid("gs-"), name, groups });
      }
      extra = { id: at >= 0 ? list[at].id : list[list.length - 1].id };
      break;
    }
    case "moveSignup": {
      // —— teacher —— Puts a student in one of a sign-up's groups, or (option null) in none: as if they'd picked it, so
      // their own card says the same. Locked groups don't stop the teacher, nor does a full one (it shows as over).
      const sf = findModule(course, body.moduleId), sm = sf?.mod, sq = sm?.questions?.[0];
      if (!sm || !sm.signup || !sm.poll || !sq) return fail("This card isn’t a sign-up");
      if (!isStudent(body.studentId)) return fail("No such student");
      const opt = body.option === null || body.option === undefined ? null : Number(body.option);
      if (opt !== null && !(Number.isInteger(opt) && opt >= 0 && opt < sq.options.length)) return fail("No such group");
      syncSignup(course, sm);
      const sg = course.groupings!.find((g) => g.id === signupGroupingId(sm.id))!;
      for (const g of sg.groups) g.studentIds = g.studentIds.filter((x) => x !== body.studentId);
      if (opt !== null) sg.groups[opt].studentIds.push(body.studentId);
      const sp = mine(body.studentId, sm.id);
      // (A sign-up's cards come by its groups, not wires: the cards for the group they're in now are theirs.)
      if (opt === null) {
        if (sp.answers) delete sp.answers[sq.id];
        if (sp.results) delete sp.results[sq.id];
        if (sp.status === "done") sp.status = "todo";
        sp.placed = undefined;
      } else {
        (sp.answers ??= {})[sq.id] = opt;
        (sp.results ??= {})[sq.id] = true;
        (sp.first ??= {})[sq.id] ??= true;
        sp.status = "done";
        // (Told in their inbox: "Your teacher put you in …".)
        sp.placed = { at: Date.now(), option: opt };
      }
      sp.updatedAt = Date.now();
      break;
    }
    case "pollSettings": {
      // —— teacher —— A poll's privacy and when students see its results: at once, not held for Deal (who can see a
      // vote mustn't wait for Update). Kept on the card and on any copy of it waiting on Hold.
      const pm = findModule(course, body.moduleId)?.mod;
      // (Any card with a vote question: a card of several questions can be anonymous too, set from its Answers tab.)
      if (!pm || !asked(pm).some((q) => isVote(pm, q))) return fail("This card has no vote");
      const patch: Partial<Module> = {};
      if ("anonymous" in body) patch.anonymous = body.anonymous ? true : undefined;
      if (patch.anonymous && pm.signup) return fail("This poll’s answers make groups, and the groups show who picked what");
      if (pm.anonymous && !patch.anonymous && "anonymous" in body && anonVoted.includes(pm.id)) return fail("Students voted on this poll anonymously, so it stays anonymous");
      if ("showResults" in body) patch.showResults = body.showResults === "due" || body.showResults === "never" ? body.showResults : undefined;
      if (patch.showResults === "due" && !pm.due) return fail("This card has no due date yet: set one in Access first");
      Object.assign(pm, patch);
      for (const h of d.held[courseId] ?? []) { const c = h.cards?.[pm.id]?.now; if (c) Object.assign(c, patch); }
      break;
    }
    case "lockSignup": {
      // —— teacher —— Locks a sign-up's groups (students can't change theirs), or unlocks them. Said at once, not held for Deal.
      const lm = findModule(course, body.moduleId)?.mod;
      if (!lm?.signup) return fail("This card isn’t a sign-up");
      lm.signup = { ...lm.signup, locked: body.locked ? true : undefined };
      for (const h of d.held[courseId] ?? []) { const c = h.cards?.[lm.id]?.now; if (c?.signup) c.signup = { ...c.signup, locked: lm.signup.locked }; }
      break;
    }
    case "deleteGrouping": {
      // —— teacher —— Cards that used it go back to the course's Discussion groups.
      const id = String(body.id ?? "");
      course.groupings = (course.groupings ?? []).filter((x) => x.id !== id);
      if (!course.groupings.length) course.groupings = undefined;
      for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) {
        if (m.grouping === id) m.grouping = undefined;
        // A sign-up poll's groups removed: it's a plain poll again (or saving it would make them anew, empty).
        if (m.signup && signupGroupingId(m.id) === id) m.signup = undefined;
      }
      break;
    }
    case "setGroups":
      course.groups = (body.groups ?? []).map((g: { id: string; name: string; studentIds: string[] }) => ({
        id: g.id, name: String(g.name).slice(0, 40), studentIds: g.studentIds.filter((id) => course.students.some((s) => s.id === id)),
      }));
      break;
    case "saveLesson":
    case "saveLessons": {
      // One lesson, or several at once (an edit that spans lessons, like deleting a card along with its follow-ups in
      // a later lesson, or undoing that). Several go together so the wiring between them is checked only once
      // they're all in place.
      const list = (body.op === "saveLessons" ? (Array.isArray(body.lessons) ? body.lessons : []) : [body.lesson]) as Lesson[];
      if (!list.length || list.length > 80 || list.some((l) => !l || !Array.isArray(l.modules))) return fail("Nothing to save");
      // Every card in a course has its own id (two cards with one id would show as one, and share students' work).
      {
        const saving = new Set(list.map((l) => l.id));
        const ids = [...course.weeks.flatMap((w) => w.lessons.filter((l) => !saving.has(l.id)).flatMap((l) => l.modules.map((m) => m.id))), ...list.flatMap((l) => l.modules.map((m) => m?.id))];
        if (ids.some((id) => typeof id !== "string" || !id)) return fail("A card has no id");
        if (new Set(ids).size !== ids.length) return fail("Two cards in this course have the same id");
      }
      const cardsBefore = cardsOf(course.weeks).map((c) => c.m);
      // A bundle taken apart (Unbundle, or a card taken out of a two-card bundle) while its score opens cards: those
      // cards would lose what deals them (and go to everyone, or be deleted). Asked to undo the score paths first.
      {
        const incoming = new Set(list.flatMap((l) => l.modules.map((m) => m.id)));
        const saved = new Set(list.map((l) => l.id));
        for (const l of course.weeks.flatMap((w) => w.lessons)) if (saved.has(l.id)) for (const g of l.modules) {
          if (g.type !== "group" || incoming.has(g.id) || !(g.members ?? []).some((id) => incoming.has(id))) continue;
          if ((g.bands ?? []).some((b) => b.next)) return fail(`“${g.title || "This bundle"}” opens cards by score. Take those score paths off first (its Grade tab, Score), then unbundle it.`);
        }
        const nowCards = cardsOf(course.weeks).map((c) => c.m);
        const targets = new Set(wiresOf(nowCards).map((w) => w.to));
        const wasIn = new Map(nowCards.filter((m) => m.type === "group").map((g) => [g.id, new Set(g.members ?? [])]));
        for (const l of list) for (const g of l.modules) {
          if (g.type !== "group") continue;
          // A bundle that opens cards by score, with no question that's marked right or wrong: it never has a score.
          const leaves = leavesOf(g, l.modules);
          const bandsWere = JSON.stringify(nowCards.find((x) => x.id === g.id)?.bands ?? null);
          // (Only when the score paths are being set now: a bundle like this from before doesn't stop the lesson saving.)
          if (bandsWere !== JSON.stringify(g.bands ?? null) && (g.bands ?? []).some((b) => b.next) && !leaves.some((c) => gradedOf(c).length)) return fail(`“${g.title || "This bundle"}” opens cards by score, but none of its cards has a question with a right answer, so it never has a score. Mark a right answer, or take the score paths off.`);
          // A card an answer opens can't go into a bundle (the bundle is what's opened, then): the path would be lost and
          // the bundle would go to everyone.
          const fresh = (g.members ?? []).filter((id) => !wasIn.get(g.id)?.has(id) && targets.has(id));
          if (fresh.length) return fail(`“${nowCards.find((m) => m.id === fresh[0])?.title || "That card"}” is opened by an answer: it can't go into a bundle. Take that path off first, or point it at the bundle instead.`);
        }
      }
      // A lesson deleted meanwhile (in another tab, by a co-teacher): saving into it would keep nothing, so it's said,
      // not answered as saved.
      const gone = list.filter((l) => !course.weeks.some((w) => w.lessons.some((x) => x.id === l.id)));
      if (gone.length) return Response.json({ ok: false, gone: gone.map((l) => l.id), error: `“${gone[0].title || "This lesson"}” was deleted (in another tab, or by a co-teacher), so this change wasn’t saved. Copy anything you need from it, then reload.` }, { status: 409 });
      // What the page started from: changes made meanwhile elsewhere (another tab, a co-teacher) are kept.
      const bases = (body.op === "saveLessons" ? body.bases : body.lesson ? { [body.lesson.id]: body.base } : {}) as Record<string, LessonBase | undefined> | undefined;
      for (let k = 0; k < list.length; k++) {
        const now = course.weeks.flatMap((w) => w.lessons).find((l) => l.id === list[k].id);
        if (now && bases && typeof bases === "object") list[k] = mergeLesson(now, list[k], bases[list[k].id]);
        // Options removed or reworded after students answered: their answers follow their options.
        if (now) moveAnswers(now.modules, list[k].modules, d.progress[courseId]);
      }
      const homeWas = new Map(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => [m.id, l.id] as const))));
      for (const next of list) {
        delete (next as { session?: unknown }).session;
        next.modules = quizzesToGroups(next.modules).map(cleanCard);
        // Once students have begun a page, who writes it stays.
        keepWriters(course, next.modules);
        if (next.date !== undefined && !(typeof next.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(next.date))) next.date = undefined;
        // A pack cover is one of the covers there are (lib/packcovers.js), or none.
        if (next.pack !== undefined && !isPackCover(next.pack)) delete next.pack;
        if (next.opening !== undefined && !isPackOpening(next.opening)) delete next.opening;
        for (const w of course.weeks) {
          const i = w.lessons.findIndex((l) => l.id === next.id);
          if (i < 0) continue;
          // "Lesson N" names belong to the server (they follow position); a stale copy can't put an old number back.
          if (!(Number.isInteger(next.n) && next.n! >= 0 && next.n! <= 999)) delete next.n;
          // Kept back or not is the server's to say.
          if (w.lessons[i].off) next.off = true; else delete next.off;
          if (w.lessons[i].copied) next.copied = w.lessons[i].copied; else delete next.copied;
          if (w.lessons[i].next) next.next = w.lessons[i].next; else delete next.next;
          // The Shelf is the server's to say too; a card dragged onto it remembers the lesson it came from.
          if (w.lessons[i].shelf) {
            next.shelf = true;
            for (const m of next.modules) if (!w.lessons[i].modules.some((x) => x.id === m.id)) m.shelfFrom ??= homeWas.get(m.id);
          } else { delete next.shelf; for (const m of next.modules) delete m.shelfFrom; }
          delete next.opened;
          if (AUTO_LESSON.test(next.title ?? "") && AUTO_LESSON.test(w.lessons[i].title)) next.title = w.lessons[i].title;
          w.lessons[i] = next;
        }
      }
      // A follow-up whose source cards were all deleted here would go to everyone: it goes with them (the website
      // sends those deletions itself; this covers anything that saves lessons another way).
      const orphans = orphansOf(cardsBefore, cardsOf(course.weeks).map((c) => c.m));
      if (orphans.size) for (const w of course.weeks) for (const l of w.lessons) l.modules = l.modules.filter((m) => !orphans.has(m.id));
      // Card trees can reach into later lessons, so the wiring is checked across the whole course.
      cleanCourseWiring(course.weeks, d.held[courseId] ?? []);
      keepBack(course.weeks, portsWere);
      renumberLessons(course);
      for (const l of list) for (const m of l.modules) syncSignup(course, m);
      if (orphans.size) extra = { removedFollowUps: [...orphans] };
      break;
    }
    case "addLesson": {
      const week = course.weeks.find((w) => w.id === body.weekId);
      const lesson: Lesson = { id: uid("l-"), title: typeof body.title === "string" && body.title.trim() && !AUTO_LESSON.test(body.title) ? body.title.trim().slice(0, 80) : "Lesson 0", modules: [], branches: {} };
      if (Number.isInteger(body.n)) lesson.n = body.n;
      // Made from an answer's menu: nobody gets it until that answer deals it.
      if (body.off === true) lesson.off = true;
      const after = week?.lessons.findIndex((l) => l.id === body.after) ?? -1;
      week?.lessons.splice(after < 0 ? week.lessons.length : after + 1, 0, lesson);
      extra = { lessonId: lesson.id };
      break;
    }
    case "addWeek": {
      // A new week comes with its first lesson (named by its place after renumbering), ready for cards.
      // Put after a week it takes the next number, and the numbered weeks after it move up one ("Week 2" makes a new
      // Week 3; the old Week 3 is Week 4). Versions of one week stay together.
      const prev = body.follow ? course.weeks.find((x) => x.id === body.follow) : undefined;
      if (body.follow && !prev) return fail("No such week");
      if (prev) {
        const own = numberIn(prev.title), word = own?.replace(/\d+$/, ""), at = own ? Number(/\d+$/.exec(own)![0]) : 0;
        const numOf = (x: Week) => { const n = numberIn(x.title); return word && n && n.replace(/\d+$/, "").toLowerCase() === word.toLowerCase() ? Number(/\d+$/.exec(n)![0]) : null; };
        const last = own ? [...course.weeks].reverse().find((x) => numOf(x) === at)! : prev;
        if (own) {
          if (course.weeks.some((x) => numOf(x) === at + 1)) for (const x of course.weeks) { const n = numOf(x); if (n !== null && n > at) x.title = (word + String(n + 1) + x.title.trim().slice(numberIn(x.title)!.length)).slice(0, 80); }
          body.title = `${word}${at + 1}`;
        } else body.title = `Week ${nextNumber(course.weeks.map((x) => x.title), "Week")}`;
        body.after = last.id;
      }
      const w: Week = { id: uid("w-"), title: String(body.title || `Week ${course.weeks.length}`).slice(0, 80), lessons: [{ id: uid("l-"), title: "Lesson 0", modules: [], branches: {} }] };
      if (body.off === true) w.off = true;
      const after = course.weeks.findIndex((x) => x.id === body.after);
      course.weeks.splice(after < 0 ? course.weeks.length : after + 1, 0, w);
      extra = { weekId: w.id, lessonId: w.lessons[0].id };
      break;
    }
    case "structure": {
      // —— teacher —— Undo and redo of a change to the weeks and lessons themselves: their order, names and paths as they
      // were. Only what that step added goes (`gone`) and only what it removed comes back (`add`): cards in the lessons
      // that stay, and what a co-teacher added meanwhile, are left as they are.
      const target = (Array.isArray(body.weeks) ? body.weeks : []) as Week[];
      if (!target.length || target.length > 200 || target.some((w) => !w || typeof w.id !== "string" || !Array.isArray(w.lessons) || w.lessons.some((l) => !l || typeof l.id !== "string" || !Array.isArray(l.modules)))) return fail("Nothing to go back to");
      const gone = new Set((Array.isArray(body.gone) ? body.gone : []).map(String)), add = new Set((Array.isArray(body.add) ? body.add : []).map(String));
      // A lesson or week with cards that this step takes away (a delete done again with Redo) waits in the trash too.
      for (const w of [...course.weeks]) {
        const units = gone.has(w.id) ? [{ kind: "week" as const, id: w.id, has: w.lessons.some((l) => l.modules.length) }] : w.lessons.filter((l) => gone.has(l.id)).map((l) => ({ kind: "lesson" as const, id: l.id, has: l.modules.length > 0 }));
        for (const u of units) {
          if (!u.has) continue;
          const t = unitEntry(course, d.held[courseId], u.kind, u.id, () => uid("t-"));
          if (!t) continue;
          putInTrash(course, t.entry);
          if (t.held.length) d.held[courseId] = t.held; else delete d.held[courseId];
        }
      }
      const now = new Map(course.weeks.flatMap((w) => w.lessons.map((l) => [l.id, l] as const))), weeksNow = new Map(course.weeks.map((w) => [w.id, w]));
      const cardIds = new Set([...now.values()].flatMap((l) => l.modules.map((m) => m.id)));
      const same = { off: (x: Week | Lesson, y: Week | Lesson) => { if (y.off === true) x.off = true; else delete x.off; if (y.next?.length) x.next = y.next.map(String); else delete x.next; } };
      const used = new Set<string>();
      const weeks = target.filter((w) => !gone.has(w.id) && (weeksNow.has(w.id) || add.has(w.id) || w.lessons.some((l) => now.has(l.id) || add.has(l.id)))).map((w) => {
        const lessons = w.lessons.flatMap((l): Lesson[] => {
          if (gone.has(l.id) || used.has(l.id) || (!now.has(l.id) && !add.has(l.id))) return [];
          used.add(l.id);
          const cur = now.get(l.id);
          const x: Lesson = cur ?? { ...l, modules: l.modules.filter((m) => m && typeof m.id === "string" && !cardIds.has(m.id)).map(cleanCard) };
          x.title = String(l.title ?? "").slice(0, 80) || x.title;
          if (Number.isInteger(l.n)) x.n = l.n; else delete x.n;
          same.off(x, l);
          return [x];
        });
        const x: Week = { ...(weeksNow.get(w.id) ?? { id: w.id.slice(0, 80), ...(/^\d{4}-\d{2}-\d{2}$/.test(String(w.date ?? "")) ? { date: w.date } : {}), ...(typeof w.copied?.from === "string" && typeof w.copied.look === "string" ? { copied: w.copied } : {}) }), title: String(w.title ?? "").slice(0, 80) || "Week", lessons };
        same.off(x, w);
        return x;
      });
      for (const w of course.weeks) {
        const extra = w.lessons.filter((l) => !used.has(l.id) && !gone.has(l.id));
        const at = weeks.find((x) => x.id === w.id);
        if (at) at.lessons.push(...extra);
        else if (!gone.has(w.id) || extra.length) weeks.splice(Math.min(course.weeks.indexOf(w), weeks.length), 0, { ...w, lessons: extra });
      }
      const kept = weeks.filter((w) => w.lessons.length);
      if (!kept.length) return fail("A course needs at least one lesson");
      course.weeks = kept;
      // Days that step changed go back too.
      for (const [id, v] of Object.entries((body.dates ?? {}) as Record<string, unknown>)) {
        const x = course.weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[]).find((u) => u.id === id);
        if (x) { if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) x.date = v; else delete x.date; }
      }
      dropHeld(gone);
      // Undone: a lesson or week that's back isn't in the trash any more.
      // (What dealt it deals it again.)
      if (add.size && course.trash?.some((e) => e.unit && add.has(e.unit.kind === "week" ? e.unit.week.id : e.unit.lesson.id))) {
        for (const e of course.trash) if (e.unit && add.has(e.unit.kind === "week" ? e.unit.week.id : e.unit.lesson.id)) rewireUnit(course, e);
        course.trash = course.trash.filter((e) => !e.unit || !add.has(e.unit.kind === "week" ? e.unit.week.id : e.unit.lesson.id));
        if (!course.trash.length) course.trash = undefined;
      }
      const there = course.weeks.flatMap((w) => w.lessons);
      const cur = [String(body.current ?? ""), course.currentLessonId].find((id) => there.some((l) => l.id === id));
      course.currentLessonId = cur ?? there[0].id;
      renumberLessons(course);
      cleanCourseWiring(course.weeks, d.held[courseId] ?? []);
      break;
    }
    case "linkUnits": {
      // —— teacher —— Finishing a lesson (or week) opens a later one; or not any more (it goes to everyone, unless
      // something else opens it).
      const units = unitsIn(course.weeks), from = units.get(String(body.from)), to = units.get(String(body.to));
      if (!from || !to) return fail("No such lesson or week");
      if (body.on !== false && !leadsTo(from, to)) return fail(`A ${from.kind} leads to a ${from.kind} after it`);
      const x = course.weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[]).find((u) => u.id === from.id)!;
      const rest = (x.next ?? []).filter((id) => id !== to.id);
      x.next = body.on === false ? rest : [...rest, to.id];
      // A copy that now leads on isn't just a copy any more.
      delete x.copied;
      cleanCourseWiring(course.weeks, d.held[courseId] ?? []);
      // Undone: one that was kept back before is again.
      if (body.on === false && body.keep === true && !portsInto(course.weeks).has(to.id)) course.weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[]).find((u) => u.id === to.id)!.off = true;
      break;
    }
    case "giveToEveryone": {
      // —— teacher —— A lesson or week no answer deals any more, kept back until now.
      const u = course.weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[]).find((x) => x.id === body.id);
      if (!u) return fail("No such lesson or week");
      delete u.off;
      break;
    }
    case "keepBackUnit": {
      // —— teacher —— A lesson or week nobody gets for now (hidden from the class) until it's given to everyone again.
      const u = course.weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[]).find((x) => x.id === body.id);
      if (!u) return fail("No such lesson or week");
      u.off = true;
      break;
    }

    // —— student ——
    case "peerNote": {
      // Feedback on a classmate's page (or an answer to feedback, on anyone's, your own too): on Pages whose classmates
      // give feedback, right away or once you've handed in yours.
      const found = findModule(course, body.moduleId);
      const m = found?.mod;
      const all = (d.progress[courseId] ??= {});
      const to = String(body.to ?? "");
      const text = String(body.text ?? "").trim().slice(0, 4000);
      const work = (Array.isArray(body.work) ? body.work : []).map(cleanAttachment).filter((a: Attachment | null): a is Attachment => !!a).slice(0, 4);
      if (!m || m.peers !== "comment" || m.writers === "class") return fail("Classmates can’t comment on this card");
      if (typeof body.helpful === "string") {
        // Whoever wrote the page marks feedback on it helpful (or takes that back), for everyone who wrote it.
        if (!sharers(m, body.studentId).includes(to)) return fail("Only the person who made the page can mark feedback helpful");
        const on = !all[to]?.[body.moduleId]?.peerNotes?.find((n) => n.id === body.helpful)?.helpful;
        for (const row of Object.values(all)) for (const n of row[body.moduleId]?.peerNotes ?? []) if (n.id === body.helpful) n.helpful = on || undefined;
        break;
      }
      if (!text && !work.length) return fail("Write a comment");
      // The teacher gives feedback here too (asTeacher), on any page.
      const asTeacher = body.asTeacher === true && canTeach(session, course);
      const own = !asTeacher && sharers(m, body.studentId).includes(to);
      const q = all[to]?.[body.moduleId];
      const replyTo = typeof body.replyTo === "string" && body.replyTo ? body.replyTo : undefined;
      if (own && !replyTo) return fail("Pick a classmate’s work");
      if (!asTeacher && !own && !seesPages(m, all[body.studentId]?.[body.moduleId]) && !reviewOnly(course, m, body.studentId)) return fail("Hand in your own first");
      if (q?.status !== "done" && !own) return fail("They haven’t handed in yet");
      if (!own && !asTeacher && !othersPages(course, m, body.studentId).some((x) => x.ids.includes(to))) return fail("Pick a classmate’s work");
      if (replyTo && !q?.peerNotes?.some((n) => n.id === replyTo)) return fail("That comment isn’t there any more");
      const note = { id: uid("pn-"), by: asTeacher ? "teacher" : (body.studentId as string), text, at: Date.now(), work: work.length ? work : undefined, replyTo, on: version(pageText(course, m, to, q)) };
      for (const sid of sharers(m, to)) {
        const x = mine(sid, body.moduleId);
        const list = (x.peerNotes ??= []);
        list.push({ ...note });
        if (list.length > 200) list.splice(0, list.length - 200);
        // Answered by someone else: they've seen it.
        if (!own && x.status === "done") x.seenAt ??= note.at;
      }
      break;
    }
    case "seePosts": {
      // Discussion posts someone else has had in front of them (a classmate, or the teacher): seen, so they stay as posted.
      const m = findModule(course, body.moduleId)?.mod;
      if (!m || faceOf(m) !== "discussion") break;
      const all = d.progress[courseId] ?? {};
      const asTeacher = body.asTeacher === true && canTeach(session, course);
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(String).slice(0, 500);
      const theirs = asTeacher ? new Set(ids) : seesPages(m, all[body.studentId]?.[body.moduleId]) ? new Set(othersPages(course, m, body.studentId).flatMap((x) => x.ids)) : new Set<string>();
      const now = Date.now();
      let changed = false;
      for (const sid of ids) {
        const x = all[sid]?.[body.moduleId];
        if (!theirs.has(sid) || sid === body.studentId && !asTeacher || x?.status !== "done" || x.seenAt) continue;
        x.seenAt = now;
        changed = true;
      }
      if (!changed) return Response.json({ ok: true });
      break;
    }
    case "editPeerNote": {
      // The teacher changes their own reply in a thread, any time (a reply that is their feedback changes with it).
      const q = d.progress[courseId]?.[String(body.to ?? "")]?.[body.moduleId];
      const n = q?.peerNotes?.find((x) => x.id === body.noteId);
      if (!q || !n) return fail("That reply isn’t there any more", 404);
      if (n.by !== "teacher" || !(body.asTeacher === true && canTeach(session, course))) return fail("Only the teacher can change their own replies", 403);
      const text = String(body.text ?? "").trim().slice(0, 4000);
      if (!text && !n.work?.length) return fail("Write your reply, or delete it");
      const now = Date.now();
      for (const row of Object.values(d.progress[courseId] ?? {})) {
        const x = row[body.moduleId];
        for (const y of x?.peerNotes ?? []) if (y.id === n.id) { y.text = text; y.editedAt = now; }
        if (x?.review?.thread === n.id) x.review = { ...x.review, text };
      }
      break;
    }
    case "removePeerNote": {
      // The comment's writer (or the teacher, acting as them) takes it back.
      const q = d.progress[courseId]?.[String(body.to ?? "")]?.[body.moduleId];
      const n = q?.peerNotes?.find((x) => x.id === body.noteId);
      if (!q || !n) return fail("That comment isn’t there any more", 404);
      if (n.by !== body.studentId && !(body.asTeacher === true && canTeach(session, course))) return fail("You can only delete your own comments", 403);
      // The answers under it go with it, on everyone's copy of the page.
      const gone = new Set([n.id]);
      for (let more = true; more;) { more = false; for (const x of q.peerNotes ?? []) if (x.replyTo && gone.has(x.replyTo) && !gone.has(x.id)) { gone.add(x.id); more = true; } }
      const pm = findModule(course, body.moduleId)?.mod;
      for (const row of Object.values(d.progress[courseId] ?? {})) { const x = row[body.moduleId]; if ((x === q || pm?.writers === "group") && x?.peerNotes) x.peerNotes = x.peerNotes.filter((y) => !gone.has(y.id)); }
      // Feedback posted as that reply (a discussion's) goes with it: the work waits for feedback again.
      for (const row of Object.values(d.progress[courseId] ?? {})) {
        const x = row[body.moduleId];
        if (!x?.review?.thread || !gone.has(x.review.thread)) continue;
        x.review = undefined;
        if (x.reopened && x.status !== "done") x.status = "done";
        x.reopened = undefined;
      }
      break;
    }
    case "setProgress": {
      if (body.status !== undefined && !["todo", "doing", "done"].includes(body.status)) return fail("Unknown status");
      const p = mine(body.studentId, body.moduleId);
      // Questions handed in are done by handing them in.
      // (Any card with questions, not only these: marking it done without answering would open what comes after it.
      // A bundle is done by its cards, never marked done itself.)
      { const m = findModule(course, body.moduleId)?.mod; if (body.status === "done" && m?.type === "group") return fail("A bundle is done when its cards are"); }
      // (Questions they can skip don't hold it back: a card of only those can be finished with none answered.)
      { const m = findModule(course, body.moduleId)?.mod; if (body.status === "done" && m && asked(m).some((q) => !q.optional && p.answers?.[q.id] === undefined)) return fail("Answer every question first"); }
      if (body.status === "done" && p.status !== "done") {
        logEvent(courseId, { kind: "done", studentId: body.studentId, moduleId: body.moduleId, text: `Finished “${findModule(course, body.moduleId)?.mod.title ?? ""}”` });
      }
      const mod = findModule(course, body.moduleId)?.mod;
      const steps = mod?.checklist?.filter((x) => x.trim()) ?? [];
      if (Array.isArray(body.checks)) {
        const n = steps.length;
        p.checks = [...new Set(body.checks.map(Number).filter((i: number) => Number.isInteger(i) && i >= 0 && i < n))] as number[];
      }
      if (Array.isArray(body.highlights)) {
        const len = mod?.body.length ?? 0;
        p.highlights = body.highlights
          .map((h: { start: unknown; end: unknown; note?: unknown }) => ({ start: Math.round(Number(h.start)), end: Math.round(Number(h.end)), note: h.note ? String(h.note).slice(0, 500) : undefined }))
          .filter((h: { start: number; end: number }) => h.start >= 0 && h.end > h.start && h.end <= len)
          .slice(0, 50);
      }
      if (Array.isArray(body.watched)) {
        const ids = new Set((mod?.playlist ?? []).map((x) => x.id));
        p.watched = [...new Set(body.watched.map(String).filter((x: string) => ids.has(x)))] as string[];
      }
      const mustWatch = (mod?.playlist ?? []).filter((x) => !x.optional);
      if (body.status === "done" && mustWatch.some((x) => !(p.watched ?? []).includes(x.id))) return fail("Watch the required videos first");
      // Writing past the limit is turned away, never cut (what the student sees handed in is what the teacher gets).
      if (typeof body.output === "string" && body.output.length > OUTPUT_MAX) return fail(`That’s ${(body.output.length - OUTPUT_MAX).toLocaleString("en-US")} characters too long. Shorten it to hand it in.`);
      if (Array.isArray(body.responses) && body.responses.some((x: unknown) => String(x ?? "").length > RESPONSE_MAX)) return fail(`An answer is over ${RESPONSE_MAX.toLocaleString("en-US")} characters. Shorten it to hand it in.`);
      // The same card open on two devices (or tabs): writing from one that started from older writing than what the other
      // has saved since isn't saved over it. Said instead, with the newer writing, for the page to show (and to offer to
      // keep its own).
      if (typeof body.output === "string" && typeof body.was === "string" && typeof body.tab === "string" && p.output !== undefined
        && p.savedTab && p.savedTab !== body.tab.slice(0, 20) && p.output !== body.was && p.output !== body.output)
        return Response.json({ ok: false, conflict: true, output: p.output, responses: p.responses, error: "This was changed on another device or tab." });
      // A save of their writing that arrives after a later one from the same page (the network can reorder them): its
      // writing is older than what's kept, so it's left out (anything else it says still counts).
      if ((typeof body.output === "string" || Array.isArray(body.responses)) && typeof body.tab === "string" && Number.isFinite(body.seq)) {
        const tab = body.tab.slice(0, 20), seq = Number(body.seq), last = p.savedSeq?.[tab];
        if (last !== undefined && seq <= last) { delete body.output; delete body.responses; }
        else p.savedSeq = Object.fromEntries([...Object.entries(p.savedSeq ?? {}).filter(([k]) => k !== tab).slice(-4), [tab, seq]]);
      }
      // A discussion post someone has seen stays as it was posted (until the teacher asks for a revision).
      if (postSeen(p, mod) && ((typeof body.output === "string" && body.output.trim() !== (p.output ?? "").trim()) || (body.status && body.status !== "done") || Array.isArray(body.responses))) return fail(SEEN_POST);
      if (Array.isArray(body.responses)) p.responses = body.responses.slice(0, 12).map((x: unknown) => String(x ?? ""));
      if (body.status === "done" && steps.length && (p.checks?.length ?? 0) < steps.length) return fail("Tick every step on the checklist first");
      // A Page handed in as it was given says nothing (unless something is added to it).
      if (body.status === "done" && p.status !== "done" && mod && writesOwn(mod) && !p.work?.length && String(body.output ?? p.output ?? mod.start ?? "").trim() === (mod.start ?? "").trim()) return fail("Write something first");
      // When it was handed in (each time, revisions too), so work handed in after its due date shows as late.
      // Changed after it was posted or handed in (what's sent as it was isn't a change).
      // A card that keeps versions: what was handed in before versions were kept is its first; what's written after a
      // Submit is the student's own until they submit again (so it isn't "changed after it was handed in").
      const versions = !!mod && keepsVersions(mod);
      // Submitted already and no retries left (Access → Due): only a revision the teacher asked for goes in again.
      if (versions && mod && body.status === "done" && (p.status === "done" || p.submissions?.length)) {
        const last = p.submissions?.at(-1), out = typeof body.output === "string" ? body.output : p.output;
        const same = !!last && (last.output ?? "").trim() === (out ?? "").trim() && JSON.stringify(last.responses ?? []) === JSON.stringify(p.responses ?? []) && (last.work ?? []).map((w) => w.id).join() === (p.work ?? []).map((w) => w.id).join();
        const used = p.submissions?.length || 1;
        // (A revision asked for after the last hand-in opens one more.)
        const revising = p.review?.verdict === "revise" && (!last || p.review.at > last.at);
        if (!same && !revising && used >= triesFor(mod)) return fail(triesFor(mod) > 1 ? "You’ve used all your tries" : "You’ve handed this in. Your teacher can ask for a revision.");
      }
      if (versions && body.status === "done" && !p.submissions?.length && p.status === "done" && p.handedAt)
        p.submissions = [{ id: uid("v-"), at: p.handedAt, output: p.output, responses: p.responses, work: p.work ? structuredClone(p.work) : undefined }];
      if (!versions && typeof body.output === "string" && p.handedAt && (p.status === "done" || body.status === "done") && body.output.trim() !== (p.output ?? "").trim()) p.editedAt = Date.now();
      if (body.status) { if (body.status === "done" && p.status !== "done") p.handedAt = Date.now(); p.status = body.status; if (body.status === "done") p.reopened = undefined; }
      if (typeof body.output === "string") { p.output = body.output; if (typeof body.tab === "string") p.savedTab = body.tab.slice(0, 20); }
      // Submitted: kept as it is now, as a version of its own (the same work sent again isn't a new one).
      if (versions && body.status === "done") {
        const last = p.submissions?.at(-1);
        const same = !!last && (last.output ?? "").trim() === (p.output ?? "").trim() && JSON.stringify(last.responses ?? []) === JSON.stringify(p.responses ?? []) && (last.work ?? []).map((w) => w.id).join() === (p.work ?? []).map((w) => w.id).join();
        if (!same) {
          const all = [...(p.submissions ?? []), { id: uid("v-"), at: Date.now(), output: p.output, responses: p.responses, work: p.work ? structuredClone(p.work) : undefined }];
          // At most 30 kept, but never one the teacher has seen: past 30, the oldest unseen one goes (not the first,
          // nor this one). Only if all of them have been seen, past 60, the oldest seen one does.
          while (all.length > 30) { const i = all.findIndex((v, k) => k > 0 && k < all.length - 1 && !v.seenAt); if (i < 0) break; all.splice(i, 1); }
          while (all.length > 60) all.splice(1, 1);
          p.submissions = all;
          // Handed in again (after feedback, say): it waits for the teacher again.
          p.handedAt = Date.now();
        }
      }
      // A run of the code in their answer (in their browser): kept so AI feedback knows what the code did.
      if (body.run && typeof body.run === "object" && typeof body.run.key === "string") {
        p.run = { key: String(body.run.key).slice(0, 20), output: String(body.run.output ?? "").slice(0, 4000), error: body.run.error ? String(body.run.error).slice(0, 2000) : undefined, at: Date.now() };
      }
      // Handed in on a card with AI feedback on: the AI starts looking at it.
      if (body.status === "done" && mod && familyOf(kindOf(mod)) === "question") startAiFeedback(course, mod, body.studentId, p);
      if (p.status === "todo") p.status = "doing";
      p.updatedAt = Date.now();
      break;
    }
    case "fillForm": {
      // A student answers the form on one of their cards. Sending again replaces their answers.
      const found = findModule(course, body.moduleId);
      const form = found?.mod.form;
      if (!found || form?.by !== "student") return fail("This card has no form for you to fill in");
      const chosen = d.choices[courseId]?.[body.studentId] ?? {};
      const theirs = visibleModules(found.lesson, body.studentId, chosen, treeOf(course, body.studentId), course).some((x) => x.id === found.mod.id);
      if (!theirs) return fail("This card isn’t on your board");
      const a = (body.answers ?? {}) as Record<string, unknown>;
      const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
      const answers: Record<string, string> = {};
      for (const q of (form.questions ?? []).filter((x) => x.text.trim())) {
        const v = str(a[q.id], 4000);
        const opts = (q.options ?? []).map((o) => o.trim()).filter(Boolean);
        if (v && (!opts.length || opts.includes(v))) answers[q.id] = v;
      }
      const ratings: Record<string, number> = {};
      if (form.parts.includes("levels")) for (const sk of course.skills ?? []) {
        const v = Number((body.levels as Record<string, unknown> | undefined)?.[sk.id]);
        if (v >= 1 && v <= 4) ratings[sk.id] = v;
      }
      const links = form.parts.includes("links") ? str(body.links, 4000).split(/\s+/).filter((u) => safeUrl(u) && /^https:\/\//i.test(u)).slice(0, 8) : [];
      if (!Object.keys(answers).length && !Object.keys(ratings).length && !links.length) return fail("Answer at least one question first");
      const p = mine(body.studentId, found.mod.id);
      p.form = { answers, at: Date.now() };
      if (form.parts.includes("levels")) p.ratings = Object.keys(ratings).length ? ratings : undefined;
      const have = new Set((p.work ?? []).map((w) => w.url));
      const added = links.filter((u) => !have.has(u)).map((url): Attachment => ({ id: uid("w-"), kind: "link", name: new URL(url).hostname.replace(/^www\./, ""), url: url.slice(0, 1000) }));
      if (added.length) p.work = [...(p.work ?? []), ...added].slice(-12);
      if (form.finish && p.status !== "done") {
        p.status = "done"; p.handedAt = Date.now(); p.reopened = undefined;
        logEvent(courseId, { kind: "done", studentId: body.studentId, moduleId: found.mod.id, text: `Finished “${found.mod.title}”` });
      } else if (p.status === "todo") p.status = "doing";
      p.updatedAt = Date.now();
      break;
    }
    case "chooseBranch": {
      const lesson = findLesson(course, body.lessonId);
      if (!lesson?.choiceSlots?.includes(body.slot)) return fail("That isn’t a path you can choose");
      const exists = lesson.modules.some((m) => m.audience?.kind === "branch" && m.audience.slot === body.slot && m.audience.variant === body.variant);
      if (!exists) return fail("No such path");
      ((d.choices[courseId] ??= {})[body.studentId] ??= {})[body.slot] = body.variant;
      break;
    }
    case "addWork": {
      const a = cleanAttachment(body.attachment);
      if (!a) return fail("That file or link can’t be added");
      const p = mine(body.studentId, body.moduleId);
      if (postSeen(p, findModule(course, body.moduleId)?.mod)) return fail(SEEN_POST);
      // Up to 12: one more is refused and said (it never pushes out the first, unseen).
      if ((p.work?.length ?? 0) >= 12) return fail("You can add up to 12 files and links here. Remove one to add another.");
      p.work = [...(p.work ?? []), a];
      if (p.handedAt) p.editedAt = Date.now();
      if (p.status === "todo") p.status = "doing";
      p.updatedAt = Date.now();
      extra = { work: a };
      break;
    }
    case "renameWork": {
      const p = mine(body.studentId, body.moduleId);
      p.work = (p.work ?? []).map((w) => (w.id === body.workId ? { ...w, name: String(body.name).slice(0, 120) } : w));
      break;
    }
    case "removeSubmission": {
      // A version the student submitted, taken back before a teacher opened it. With none left, it's not handed in.
      const p = mine(body.studentId, body.moduleId);
      // ("last": the one just handed in, taken back with Undo.)
      const v = body.submissionId === "last" ? p.submissions?.at(-1) : p.submissions?.find((x) => x.id === body.submissionId);
      if (!v) return fail("That version is gone already");
      if (body.submissionId === "last" && typeof body.versions === "number" && p.submissions!.length !== body.versions) return fail("You’ve handed it in again since, so that one stays");
      if (v.seenAt) return fail("Your teacher has seen this one, so it stays");
      p.submissions = p.submissions!.filter((x) => x.id !== v.id);
      if (!p.submissions.length) {
        p.submissions = undefined; p.handedAt = undefined; if (p.status === "done") p.status = "doing";
        // (Its "Finished" line goes from the class's activity too: nothing is handed in now.)
        const ev = d.events[courseId], at = ev ? ev.findLastIndex((e) => e.kind === "done" && e.studentId === body.studentId && e.moduleId === body.moduleId && e.at >= v.at - 60_000) : -1;
        if (at >= 0) ev!.splice(at, 1);
      }
      else p.handedAt = p.submissions.at(-1)!.at;
      // A revision taken back: it's theirs to revise again, as before they handed it in.
      if (p.review?.verdict === "revise" && p.review.at > (p.handedAt ?? 0) && p.status === "done") p.status = "doing";
      p.updatedAt = Date.now();
      break;
    }
    case "seeSubmissions": {
      // A teacher opened this student's work: every version so far is seen (and can't be deleted by the student now).
      const p = mine(body.studentId, body.moduleId);
      const now = Date.now();
      for (const v of p.submissions ?? []) v.seenAt ??= now;
      break;
    }
    case "removeWork": {
      const p = mine(body.studentId, body.moduleId);
      if (postSeen(p, findModule(course, body.moduleId)?.mod)) return fail(SEEN_POST);
      p.work = (p.work ?? []).filter((w) => w.id !== body.workId);
      if (p.handedAt) p.editedAt = Date.now();
      break;
    }
    case "rate": {
      const p = mine(body.studentId, body.moduleId);
      const ratings: Record<string, number> = {};
      for (const sk of course.skills ?? []) {
        const v = Number(body.ratings?.[sk.id]);
        if (v >= 1 && v <= 4) ratings[sk.id] = v;
      }
      p.ratings = ratings;
      if (p.status === "todo") p.status = "doing";
      p.updatedAt = Date.now();
      break;
    }
    case "star": {
      const p = mine(body.studentId, body.moduleId);
      if (body.starred) {
        // (Only works still in the course count: a star on a deleted card can't be taken off.)
        const here = new Set(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))));
        const count = Object.entries(prog[body.studentId] ?? {}).filter(([id, x]) => x.starred && here.has(id)).length;
        if (!p.starred && count >= 3) return fail("You can keep three selected works. Unstar one first.");
      }
      p.starred = !!body.starred;
      break;
    }
    case "draftAnswer": {
      // An answer begun, kept as it's written: an open one, or any on a card handed in all at once.
      const found = findModule(course, body.moduleId), q = found?.mod.questions?.find((x) => x.id === body.qid);
      if (!found || !q || !asked(found.mod).some((x) => x.id === q.id)) return fail("This question was changed or removed by your teacher. Close the card and open it again.");
      const p = mine(body.studentId, body.moduleId);
      if (p.answers?.[q.id] !== undefined) return fail("That’s handed in");
      // An older change to this answer arriving after a newer one from the same page (the network can reorder them, e.g.
      // a pick and then taking it back): it's left out, so what was taken back doesn't come back.
      if (typeof body.tab === "string" && Number.isFinite(body.seq)) {
        const key = `${body.tab.slice(0, 20)}:${q.id}`, seq = Number(body.seq), last = p.draftSeq?.[key];
        if (last !== undefined && seq <= last) break;
        p.draftSeq = Object.fromEntries([...Object.entries(p.draftSeq ?? {}).filter(([k]) => k !== key).slice(-29), [key, seq]]);
      }
      const v = body.value;
      // Taken back (a question they can skip): nothing kept.
      if (v === null) { if (p.drafts) delete p.drafts[q.id]; p.updatedAt = Date.now(); break; }
      const kept = isOpen(q) ? String(v ?? "").slice(0, 5000) : Array.isArray(v) ? v.slice(0, 40).map((x: unknown) => (typeof x === "number" ? x : String(x).slice(0, 1000))) as AnswerValue : typeof v === "number" ? v : String(v ?? "").slice(0, 200);
      (p.drafts ??= {})[q.id] = kept;
      if (p.status === "todo") p.status = "doing";
      p.updatedAt = Date.now();
      break;
    }
    case "answer":
    case "handInAnswers": {
      /**
       * Scores the card's group (and the groups it's in) once all of it is answered. An optional question answered
       * after the score was kept (`late`) counts too: the score follows, and so do the cards it deals.
       */
      /** The cards (and lessons, weeks) a score deals. */
      const scoreDealt = () => {
        const all = cardsOf(course.weeks).map((c) => c.m), units = unitsIn(course.weeks);
        return new Set(wiresOf(all).filter((w) => w.q === SCORE).flatMap((w) => { const t = all.find((m) => m.id === w.to); return [w.to, ...(units.get(w.to)?.cards ?? []), ...(units.get(w.to)?.lessons ?? []), ...(t?.type === "group" ? leavesOf(t, all).map((c) => c.id) : [])]; }));
      };
      const scoreGroups = (found: NonNullable<ReturnType<typeof findModule>>, sid: string, late = false) => {
        for (const gid of [...(scored(found.mod) ? [found.mod.id] : []), ...groupsAbove(found.mod.id, parentOf(found.lesson.modules))]) {
          const group = found.lesson.modules.find((g) => g.id === gid);
          if (!group) continue;
          const gp = mine(sid, group.id);
          const sc = groupScore(group, found.lesson.modules, d.progress[courseId]?.[sid] ?? {});
          if (!sc.done) continue;
          const kept = gp.dealt?.[SCORE];
          if (kept === undefined) {
            (gp.dealt ??= {})[SCORE] = sc.pct!;
            if (gp.attempt && gp.attempt > 1) logEvent(courseId, { kind: "done", studentId: sid, moduleId: group.id, text: `Try ${gp.attempt} of “${group.title}”: ${sc.pct}%` });
          } else if (late && typeof kept === "number" && kept !== sc.pct) gp.dealt![SCORE] = sc.pct!;
          else continue;
          if (group !== found.mod) { gp.score = sc.right; gp.status = "done"; }
          gp.updatedAt = Date.now();
        }
      };
      const one = (body: Record<string, any>, together: boolean): Response | null => { // eslint-disable-line @typescript-eslint/no-explicit-any
      const found = findModule(course, body.moduleId);
      const q = found?.mod.questions?.find((x) => x.id === body.qid);
      // A card or question that's gone (deleted while the student had it open): said, not taken as saved.
      if (!found || !q) return fail("This question was changed or removed by your teacher. Close the card and open it again.");
      const p = mine(body.studentId, body.moduleId);
      const set = asked(found.mod);
      if (!set.some((x) => x.id === q.id)) return fail("That question isn’t in your set");
      // In a card group with tries, each question is answered once a try.
      const tried = triedGroup(found.mod.id, found.lesson.modules), atEnd = found.mod.showAt === "end" && !found.mod.signup;
      if (atEnd && !together) return fail("These are handed in all together");
      if ((atEnd || isOpen(q)) && p.answers?.[q.id] !== undefined) return fail("That’s handed in");
      if (isOpen(q) && !String(body.text ?? "").trim()) return fail("Write your answer first");
      const vote = isVote(found.mod, q), free = isFree(found.mod, q), loose = vote || free;
      if (tried && !loose && p.first?.[q.id] !== undefined) return fail("You’ve answered this one for this try");
      let given: AnswerValue =
        isOpen(q) ? String(body.text).trim().slice(0, 5000)
        : q.kind === "short" ? String(body.text ?? "").slice(0, 200)
        : q.kind === "multi" ? [...new Set((Array.isArray(body.multi) ? body.multi : []).map(Number).filter((i: number) => Number.isInteger(i) && i >= 0 && i < q.options.length))] as number[]
        : q.kind === "order" ? (Array.isArray(body.order) ? body.order : []).map(String).filter((x: string) => q.options.includes(x)).slice(0, q.options.length)
        : Number(body.choice);
      // A poll has no right answer: every vote counts.
      // A vote is final once it's in; on a sign-up poll, it can change until the teacher locks the groups.
      const signup = found.mod.poll && found.mod.signup ? found.mod.signup : null;
      if (vote && !signup && p.answers?.[q.id] !== undefined) return fail("Your vote is already in");
      if (free && p.answers?.[q.id] !== undefined) return fail("Your answer is already in");
      if (free && !isOpen(q) && !(Array.isArray(given) ? given.length : Number.isInteger(given) && (given as number) >= 0 && (given as number) < q.options.length)) return fail("Pick an answer first");
      if (isOpen(q) && q.input === "number" && !Number.isFinite(Number(String(given).replace(/,/g, "")))) return fail("Write a number");
      if (isOpen(q) && q.input === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(String(given))) return fail("Pick a date");
      if (isOpen(q) && q.input === "time" && !/^\d{2}:\d{2}$/.test(String(given))) return fail("Pick a time");
      // One option picked: it has to be one of them (not nothing, which would count as a wrong answer).
      if (!isOpen(q) && (!q.kind || q.kind === "choice") && !(Number.isInteger(given) && (given as number) >= 0 && (given as number) < q.options.length)) return fail("Pick an answer first");
      if (signup) {
        if (signup.locked) return fail("The groups are set. Ask your teacher to move you.");
        const choice = Number(body.choice);
        if (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return fail("Pick a group");
        syncSignup(course, found.mod);
        const gs = course.groupings!.find((g) => g.id === signupGroupingId(found.mod.id))!;
        const target = gs.groups[choice];
        if (signup.max && !target.studentIds.includes(body.studentId) && target.studentIds.length >= signup.max) return fail(`${target.name} is full. Pick another group.`);
        for (const g of gs.groups) g.studentIds = g.studentIds.filter((x) => x !== body.studentId);
        target.studentIds.push(body.studentId);
      }
      let right = loose ? true : isCorrect(q, given);
      // A short answer a spelling slip away (answered one at a time, first answer not in yet): the first time it doesn't
      // count ("very close"); the second, the accepted spelling is offered ("Is this your word?"), and yes is right, with
      // nothing taken off. Any other wrong answer counts.
      if (q.kind === "short" && !right && !together && !tried && p.first?.[q.id] === undefined) {
        const was = p.near?.[q.id];
        if (body.mine === true && was?.word) { given = was.word; right = true; }
        else {
          const word = nearWord(q, given);
          if (word && (was?.n ?? 0) < 2) {
            (p.near ??= {})[q.id] = { n: (was?.n ?? 0) + 1, ...(was ? { word } : {}) };
            if (p.status === "todo") p.status = "doing";
            p.updatedAt = Date.now();
            extra = { near: was ? word : true };
            return null;
          }
        }
      }
      // What this student had before this answer (taken before it's kept: a kept answer can deal cards by itself).
      const dealtBefore = treeOf(course, body.studentId).dealt;
      (p.answers ??= {})[q.id] = given;
      if (p.drafts) delete p.drafts[q.id];
      // Card tree: the first answer decides which follow-up cards this student gets; later answers don't change it.
      let dealtNow: string[] = [];
      // Cards a card group's score dealt when this answer finished the group (said as the group's, not this answer's).
      let groupDealt: string[] = [];
      const answeredNow = isOpen(q) ? false : q.kind === "multi" ? (given as number[]).length > 0 : q.kind === "short" || q.kind === "order" ? true : Number.isInteger(given);
      const firstTime = answeredNow && (p.first ??= {})[q.id] === undefined;
      if (answeredNow && (firstTime || (deals(q) && p.dealt?.[q.id] === undefined))) {
        const before = dealtBefore;
        if (firstTime) { p.first![q.id] = right; if (q.kind === "short") (p.firstSaid ??= {})[q.id] = String(given); }
        // Kept even if nothing is wired to it yet: cards the teacher adds to this answer later reach this student too.
        if ((deals(q) || canBranch(q)) && (p.dealt ??= {})[q.id] === undefined) p.dealt[q.id] = given;
        // A card group scores once every Multiple choice card in it has a first answer; so does a group it's in.
        // (Handed in all at once: scored once every answer of the hand-in is kept, not after the first of them.)
        if (!together) scoreGroups(found, body.studentId, q.optional && firstTime);
        // New cards, said as the group's when a group's score dealt them (the score is worked out as things are, so it
        // can deal as soon as the last answer is in), else as this answer's.
        // (Handed in all at once: said once, for the whole hand-in.)
        if (!together) {
          const byScore = scoreDealt();
          const fresh = [...treeOf(course, body.studentId).dealt].filter((id) => !before.has(id));
          groupDealt = fresh.filter((id) => byScore.has(id));
          dealtNow = fresh.filter((id) => !byScore.has(id));
        }
      }
      // (An open answer is right, or not, when the teacher says.)
      if (!isOpen(q) && !free) (p.results ??= {})[q.id] = right;
      if (p.status === "todo") p.status = "doing";
      p.updatedAt = Date.now();
      // (Optional questions don't hold the card back.)
      const need = set.filter((x) => !x.optional);
      const total = need.length;
      const answered = need.filter((x) => p.answers![x.id] !== undefined).length;
      if (!right && !loose && !isOpen(q)) {
        logEvent(courseId, {
          kind: "wrong", studentId: body.studentId, moduleId: body.moduleId,
          text: q.kind === "short"
            ? `Q${found.mod.questions!.indexOf(q) + 1}: wrote “${given}”; accepted: “${q.accept?.[0] ?? ""}”`
            : q.kind === "multi" || q.kind === "order" ? `Q${found.mod.questions!.indexOf(q) + 1}: not quite (${q.kind === "multi" ? "choose all that apply" : "order"})`
            : `Q${found.mod.questions!.indexOf(q) + 1}: chose “${q.options[given as number]}”; answer is “${q.options[q.answer ?? 0]}”`,
        });
      }
      if (answered === total && p.status !== "done") {
        logEvent(courseId, { kind: "done", studentId: body.studentId, moduleId: body.moduleId, text: `Finished “${found.mod.title}”` });
      }
      p.score = found.mod.poll ? set.filter((x) => p.results?.[x.id]).length : rightOf(found.mod, p);
      if (answered === total) { p.status = "done"; if (hasOpen(found.mod)) { p.handedAt = Date.now(); p.reopened = undefined; p.checkedAt = undefined; } }
      if (answered === total && gradedOf(found.mod).length) startAiFeedback(course, found.mod, body.studentId, p);
      const before = extra as { dealt?: unknown[]; groupDealt?: unknown[] };
      extra = { correct: isOpen(q) || free ? undefined : right, explain: right && !free && !isOpen(q) ? q.explain : undefined, dealt: [...(before.dealt ?? []), ...titles(course, dealtNow, body.studentId)], groupDealt: [...(before.groupDealt ?? []), ...titles(course, groupDealt, body.studentId)] };
      return null;
      };
      if (body.op === "answer") {
        const bad = one(body, false);
        if (bad) return bad;
        break;
      }
      // Everything on the card at once.
      const card = findModule(course, body.moduleId)?.mod;
      if (!card || card.showAt !== "end") return fail("This card was changed by your teacher. Close it and open it again.");
      const given = (body.answers && typeof body.answers === "object" ? body.answers : {}) as Record<string, unknown>, has = mine(body.studentId, card.id);
      const left = asked(card).filter((q) => has.answers?.[q.id] === undefined);
      const blank = (q: Question, v: unknown) => isOpen(q) || q.kind === "short" ? !String(v ?? "").trim() : q.kind === "multi" || q.kind === "order" ? !Array.isArray(v) || !v.length : !Number.isInteger(v) || (v as number) < 0 || (v as number) >= q.options.length;
      if (!left.length || (has.status === "done" && !left.some((q) => !q.optional))) return fail("That’s handed in");
      const empty = left.filter((q) => !q.optional && blank(q, given[q.id]));
      if (empty.length) return fail(`${empty.length === 1 ? "One question isn’t" : `${empty.length} questions aren’t`} answered yet`);
      const treeBefore = treeOf(course, body.studentId).dealt;
      // All or nothing: an answer turned away puts back everything this hand-in had kept (answers, sign-up groups, the log).
      const keptBefore = structuredClone(d.progress[courseId]?.[body.studentId] ?? {}), groupsBefore = structuredClone(course.groupings), logBefore = d.events[courseId]?.length ?? 0;
      for (const q of left) {
        const v = given[q.id];
        if (q.optional && blank(q, v)) continue;
        const bad = one({ ...body, qid: q.id, text: v, choice: v, multi: v, order: v }, true);
        if (bad) {
          (d.progress[courseId] ??= {})[body.studentId] = keptBefore;
          course.groupings = groupsBefore;
          d.events[courseId]?.splice(logBefore);
          return bad;
        }
      }
      // Now that every answer is in, the card's score (and its groups'), and the cards that score deals.
      const here = findModule(course, card.id)!;
      scoreGroups(here, body.studentId);
      const byScore = scoreDealt(), fresh = [...treeOf(course, body.studentId).dealt].filter((id) => !treeBefore.has(id));
      extra = { ...extra, dealt: titles(course, fresh.filter((id) => !byScore.has(id)), body.studentId), groupDealt: titles(course, fresh.filter((id) => byScore.has(id)), body.studentId) };
      // Every question skipped (they can all be): handed in all the same.
      const sp = mine(body.studentId, card.id);
      if (!left.some((q) => !(q.optional && blank(q, given[q.id])))) {
        if (sp.status !== "done") logEvent(courseId, { kind: "done", studentId: body.studentId, moduleId: card.id, text: `Finished “${card.title}”` });
        sp.status = "done";
        sp.updatedAt = Date.now();
        if (hasOpen(card)) { sp.handedAt = Date.now(); sp.reopened = undefined; sp.checkedAt = undefined; }
      }
      break;
    }
    case "checkAnswer": {
      // —— teacher —— Whether an open answer is right (null: not said yet). Scores wait for it, and what they deal.
      const found = findModule(course, body.moduleId), q = found?.mod.questions?.find((x) => x.id === body.qid);
      if (!found || !q || !(isOpen(q) || q.kind === "short") || !course.students.some((st) => st.id === body.studentId)) return fail("No such answer");
      const p = mine(body.studentId, found.mod.id);
      if (p.answers?.[q.id] === undefined) return fail("They haven’t handed that in");
      // A short answer counted as right by the teacher (a spelling the card didn't accept), or that taken back: what it
      // was marked before comes back. The student is told when it's counted.
      if (q.kind === "short") {
        // (What's counted is the answer the score goes by, the first: the one the teacher sees. The answer now is right
        // too only when it's the same words.)
        const firstWords = p.firstSaid?.[q.id] ?? String(p.answers[q.id]);
        if (body.right === true && p.first?.[q.id] !== true) {
          (p.counted ??= {})[q.id] = { at: Date.now(), was: { result: p.results?.[q.id], first: p.first?.[q.id] } };
          (p.first ??= {})[q.id] = true;
          if (norm(String(p.answers[q.id])) === norm(firstWords)) (p.results ??= {})[q.id] = true;
        } else if (body.right !== true && p.counted?.[q.id]) {
          const was = p.counted[q.id].was ?? {};
          if (was.result === undefined) delete p.results?.[q.id]; else (p.results ??= {})[q.id] = was.result;
          if (was.first === undefined) delete p.first?.[q.id]; else (p.first ??= {})[q.id] = was.first;
          delete p.counted[q.id];
        }
        rescore(found, body.studentId);
        break;
      }
      // Marked as it was read: changed since (handed in again just now), it isn't marked unseen.
      if (typeof body.seen === "string" && body.seen !== JSON.stringify(p.answers[q.id])) return fail("They’ve just changed this answer. Look at it again.");
      if (typeof body.right === "boolean") { (p.results ??= {})[q.id] = body.right; (p.first ??= {})[q.id] = body.right; }
      else { delete p.results?.[q.id]; delete p.first?.[q.id]; }
      rescore(found, body.studentId);
      p.checkedAt = p.status === "done" && !unchecked(found.mod, p).length ? Date.now() : undefined;
      break;
    }
    case "acceptAnswer": {
      // —— teacher —— A short answer counted as right for everyone: it joins the accepted answers, and every student who
      // wrote it (as it reads, case and punctuation aside) is marked right, and told.
      const found = findModule(course, body.moduleId), q = found?.mod.questions?.find((x) => x.id === body.qid);
      if (!found || !q || q.kind !== "short") return fail("No such question");
      const text = String(body.text ?? "").trim().slice(0, 200);
      if (!text) return fail("No answer to accept");
      if (!(q.accept ?? []).some((a) => norm(a) === norm(text))) q.accept = [...(q.accept ?? []), text];
      // (And on a copy waiting on Hold, so a Deal doesn't take it back.)
      for (const h of d.held[courseId] ?? []) {
        const hq = h.cards?.[found.mod.id]?.now?.questions?.find((x) => x.id === q.id);
        if (hq && !(hq.accept ?? []).some((a) => norm(a) === norm(text))) hq.accept = [...(hq.accept ?? []), text];
      }
      let n = 0;
      for (const st of course.students) {
        const p = d.progress[courseId]?.[st.id]?.[found.mod.id];
        const a = p?.answers?.[q.id], first = p?.firstSaid?.[q.id] ?? a;
        // (Those who wrote it first: their score counts it. Who wrote it later is right now, as anyone writing it next is.)
        if (!p || typeof a !== "string") continue;
        if (norm(a) === norm(text) && p.results?.[q.id] !== true && norm(String(first)) !== norm(text)) { (p.results ??= {})[q.id] = true; continue; }
        if (typeof first !== "string" || norm(first) !== norm(text) || p.first?.[q.id] === true) continue;
        (p.counted ??= {})[q.id] = { at: Date.now(), was: { result: p.results?.[q.id], first: p.first?.[q.id] } };
        (p.first ??= {})[q.id] = true;
        if (norm(a) === norm(text)) (p.results ??= {})[q.id] = true;
        rescore(found, st.id); n++;
      }
      extra = { marked: n };
      break;
    }
    case "retakeGroup": {
      // Another try at a card group with tries: its questions are answered again, and the best try's score counts.
      // A card an earlier try dealt stays if it's been begun (else the score that counts decides); written work, votes and discussions in the group are kept as they are.
      const found = findModule(course, body.moduleId);
      const g = found?.mod;
      if (!found || !g || !retriable(g, found.lesson.modules) || keepsVersions(g) || triesFor(g) < 2) return fail("This can’t be tried again");
      const gp = mine(body.studentId, g.id);
      // (Without a score because every question was skipped, there's nothing to wait for: it can be tried again.)
      const waiting = scored(g) && typeof gp.dealt?.[SCORE] !== "number" && groupScore(g, found.lesson.modules, d.progress[courseId]?.[body.studentId] ?? {}).total > 0;
      if (gp.status !== "done") return fail("Answer everything first");
      if ((gp.attempt ?? 1) >= triesFor(g)) return fail("You’ve used all your tries");
      // Tried again while an open answer still waits for the teacher: this try's score is what's been checked so far,
      // and an answer not checked yet isn't right (it goes with the retry, so it never will be). The best try counts.
      if (waiting) {
        const all = d.progress[courseId]?.[body.studentId] ?? {};
        let right = 0, total = 0;
        for (const c of g.type === "group" ? leavesOf(g, found.lesson.modules) : [g]) for (const q of c.type === "practice" ? gradedOf(c) : []) {
          const f = all[c.id]?.first?.[q.id];
          if (f === undefined && all[c.id]?.answers?.[q.id] === undefined) continue;
          total++; if (f) right++;
        }
        if (total) gp.dealt = { ...(gp.dealt ?? {}), [SCORE]: Math.round((right * 100) / total) };
      }
      const attempt = (gp.attempt ?? 1) + 1;
      const groups = [g, ...found.lesson.modules.filter((x) => x.type === "group" && groupsAbove(x.id, parentOf(found.lesson.modules)).includes(g.id))];
      for (const x of groups) {
        const xp = mine(body.studentId, x.id);
        const cur = xp.dealt?.[SCORE];
        if (typeof cur === "number") { xp.tries = [...(xp.tries ?? []), cur]; delete xp.dealt![SCORE]; }
        xp.attempt = attempt;
        xp.status = "doing";
        xp.score = undefined;
        xp.updatedAt = Date.now();
      }
      for (const c of g.type === "group" ? leavesOf(g, found.lesson.modules) : [g]) {
        if (c.poll || c.type !== "practice" || !asked(c).length) continue;
        const cp = d.progress[courseId]?.[body.studentId]?.[c.id];
        if (!cp) continue;
        // Answers go; the answers that dealt cards (cp.dealt) stay, so those cards stay too.
        // Votes stay as they were cast.
        // (A card without a score is all answered again: its answers are what the retry is for.)
        const voted = new Set(asked(c).filter((q) => isVote(c, q) || (scored(g) && isFree(c, q))).map((q) => q.id));
        const keep = <T,>(o: Record<string, T> | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([id]) => voted.has(id)));
        cp.answers = keep(cp.answers); cp.results = keep(cp.results); cp.first = keep(cp.first); cp.firstSaid = undefined; cp.drafts = undefined; cp.checkedAt = undefined; cp.score = undefined; cp.status = voted.size || c === g ? "doing" : "todo"; cp.updatedAt = Date.now();
      }
      logEvent(courseId, { kind: "done", studentId: body.studentId, moduleId: g.id, text: `Started try ${attempt} of “${g.title}”` });
      extra = { attempt, first: g.type === "group" ? leavesOf(g, found.lesson.modules)[0]?.id : g.id };
      break;
    }
    case "rehearse": {
      const sec = Math.round(Number(body.seconds));
      if (!(sec >= 1 && sec <= 3600)) return fail("That rehearsal time doesn’t look right");
      const p = mine(body.studentId, body.moduleId);
      p.rehearsals = [...(p.rehearsals ?? []), sec].slice(-20);
      if (p.status === "todo") p.status = "doing";
      p.updatedAt = Date.now();
      break;
    }
    case "uptake": {
      const key = String(body.key ?? "").slice(0, 80);
      if (!key) return fail("Which feedback?");
      const mineUp = ((d.uptake[courseId] ??= {})[body.studentId] ??= {});
      if (body.on) mineUp[key] = Date.now();
      else delete mineUp[key];
      break;
    }
    case "feel": {
      const p = mine(body.studentId, body.moduleId);
      const n = (p.rehearsals ?? []).length;
      const v = Number(body.v);
      if (!n || !(v >= 1 && v <= 4)) return fail("Nothing to rate");
      const feel = [...(p.feel ?? [])];
      feel[n - 1] = v;
      p.feel = feel;
      break;
    }
    case "nudge": {
      // —— teacher ——
      const ids: string[] = (Array.isArray(body.studentIds) ? body.studentIds : [body.studentId]).filter((x: unknown) => course.students.some((st) => st.id === x));
      const text = String(body.text ?? "").trim().slice(0, 300);
      if (!ids.length || !text) return fail("Choose who to remind and write a message");
      const list = (d.nudges[courseId] ??= []);
      for (const sid of ids) list.push({ id: uid("n-"), studentId: sid, text, moduleId: body.moduleId ? String(body.moduleId) : undefined, at: Date.now() });
      trimTalk(list);
      extra = { sent: ids.length };
      break;
    }
    case "message":
    case "messageTeacher": {
      // A message in the conversation between the teacher and one student ("message": the teacher writes;
      // "messageTeacher": the student does).
      const text = String(body.text ?? "").trim().slice(0, 2000);
      if (!text || !isStudent(body.studentId)) return fail("Write a message");
      const list = (d.nudges[courseId] ??= []);
      const msg = { id: uid("n-"), studentId: body.studentId, text, at: Date.now(), ...(body.op === "messageTeacher" ? { from: "student" as const } : {}) };
      list.push(msg);
      trimTalk(list);
      extra = { message: msg };
      break;
    }
    case "setPeerMessages":
      // —— teacher —— Students may message each other (the default) or only the teacher.
      course.peerMessages = body.on === false ? false : undefined;
      break;
    case "setCertificate": {
      // —— teacher —— Turn the certificate of completion on (with the share of cards that earns it) or off.
      if (body.percent === null || body.on === false) { course.certificate = undefined; break; }
      const percent = Math.max(1, Math.min(100, Math.round(Number(body.percent) || 80)));
      course.certificate = { percent, given: course.certificate?.given, earned: course.certificate?.earned };
      break;
    }
    case "setGrade": {
      // —— teacher —— A student's overall grade, over the one worked out from graded cards (empty: back to that one).
      const gs = course.students.find((st) => st.id === body.studentId);
      if (!gs) return fail("No such student");
      const g = String(body.grade ?? "").trim().slice(0, 16);
      gs.grade = g || undefined;
      break;
    }
    case "giveCertificate": {
      // —— teacher —— Give a student the certificate whatever their cards, or take that back.
      if (!course.certificate) return fail("Turn on the certificate in Settings first");
      if (!course.students.some((st) => st.id === body.studentId)) return fail("No such student");
      const given = (course.certificate.given ??= {});
      if (body.on === false) delete given[body.studentId]; else given[body.studentId] = Date.now();
      break;
    }
    case "schedule": {
      // —— teacher —— The Schedule tab: days for weeks, lessons and cards' due dates, all at once (null takes one away).
      // Answers with what they were, for Undo.
      const ok = (v: unknown) => v === null || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));
      const of = (x: unknown) => Object.entries(x && typeof x === "object" ? (x as Record<string, unknown>) : {});
      if ([body.weeks, body.lessons, body.cards].some((x) => of(x).length > 5000 || of(x).some(([, v]) => !ok(v)))) return fail("That isn’t a date");
      const prev = { weeks: {} as Record<string, string | null>, lessons: {} as Record<string, string | null>, cards: {} as Record<string, string | null> };
      // `was` (Undo, Redo): what the days are expected to be. One that's been changed since is left alone.
      let skipped = 0;
      const was = (body.was && typeof body.was === "object" ? body.was : {}) as Record<string, Record<string, string | null> | undefined>;
      const theirs = (of: string, id: string, now?: string) => { const w = was[of]; if (!w || typeof w !== "object" || !Object.hasOwn(w, id) || (w[id] ?? null) === (now ?? null)) return false; skipped++; return true; };
      const put = (x: { date?: string }, v: unknown) => { if (v) x.date = v as string; else delete x.date; };
      for (const [id, v] of of(body.weeks)) { const w = course.weeks.find((x) => x.id === id); if (w && !theirs("weeks", id, w.date)) { prev.weeks[id] = w.date ?? null; put(w, v); } }
      for (const [id, v] of of(body.lessons)) { const l = findLesson(course, id); if (l && !theirs("lessons", id, l.date)) { prev.lessons[id] = l.date ?? null; put(l, v); } }
      for (const [id, v] of of(body.cards)) {
        // (A card with changes on Hold: the date is the card's both as students have it and as it's held.)
        const all = [findModule(course, id)?.mod, ...(d.held[courseId] ?? []).map((h) => h.cards[id]?.now)].filter((m) => !!m) as Module[];
        if (all.length && theirs("cards", id, all[0].due)) continue;
        for (const m of all) { prev.cards[id] = m.due ?? null; if (v) m.due = v as string; else delete m.due; }
      }
      extra = { prev, skipped };
      break;
    }
    case "setOpenPaths":
      // —— teacher —— Students see every path (its title and what deals it), not card backs.
      course.openPaths = body.on === true || undefined;
      // (It was each lesson's own setting before.)
      for (const w of course.weeks) for (const l of w.lessons) delete l.openPaths;
      break;
    case "setMapLive":
      // —— teacher —— The course map shows students' paths (the default), or only the cards.
      course.mapLive = body.on === false ? false : undefined;
      break;
    case "readMessages":
    case "readMyMessages": {
      // The teacher has read a student's messages ("readMessages"), or the student has read the teacher's.
      const fromStudent = body.op === "readMessages";
      for (const n of d.nudges[courseId] ?? []) if (n.studentId === body.studentId && !!n.from === fromStudent) n.read = true;
      break;
    }
    case "resetPin": {
      // Resetting a student's sign-in unlinks the account that was them, turns off their links (a link that went to
      // the wrong person) and clears an old PIN. A new invitation then links whoever opens it.
      if (d.pins[courseId]) delete d.pins[courseId][body.studentId];
      const st = course.students.find((s) => s.id === body.studentId);
      if (st) { revokeInvites(st); if (st.userId) st.unlinked = [...new Set([...(st.unlinked ?? []), st.userId])]; st.userId = undefined; }
      // And whoever is signed in as them now is signed out, so the wrong person doesn't stay in.
      for (const [k, v] of Object.entries(d.sessions)) if (v.kind === "student" && v.courseId === courseId && v.studentId === body.studentId) delete d.sessions[k];
      break;
    }
    case "addMark": {
      const from = body.studentId ? String(body.studentId) : "teacher";
      const marks = (d.marks[courseId] ??= []);
      if (body.studentId && !visibleWork(course, from).has(body.attachmentId)) return fail("You can’t comment on that recording");
      const sec = Number(body.sec);
      const text = String(body.text ?? "").trim().slice(0, 500);
      if (!(sec >= 0 && sec < 36000) || !text) return fail("Write a note first");
      const mark = { id: uid("mk-"), attachmentId: String(body.attachmentId), from, sec: Math.round(sec * 10) / 10, text, at: Date.now() };
      marks.push(mark);
      if (marks.length > 5000) marks.splice(0, marks.length - 5000);
      extra = { mark };
      break;
    }
    case "removeMark": {
      const from = body.studentId ? String(body.studentId) : "teacher";
      const marks = d.marks[courseId] ?? [];
      const i = marks.findIndex((mk) => mk.id === body.id && (mk.from === from || from === "teacher"));
      if (i < 0) return fail("That note is already gone");
      marks.splice(i, 1);
      break;
    }
    case "review": {
      // —— teacher ——
      const rf = findModule(course, body.moduleId);
      if (!rf) return fail("No such card");
      if (!course.students.some((st) => st.id === body.studentId)) return fail("No such student");
      const p = mine(body.studentId, body.moduleId);
      // A group's worksheet is one piece of work: the review goes to everyone who wrote it. For work each student did on
      // their own, "toGroup" sends the same feedback to everyone in the student's group (on this card) who handed it in.
      let ids = sharers(rf.mod, body.studentId);
      if (body.toGroup && ids.length === 1) {
        const g = groupFor(course, rf.mod, body.studentId);
        if (g && g.id !== "all") ids = g.studentIds.filter((sid) => course.students.some((st) => st.id === sid) && (sid === body.studentId || d.progress[courseId]?.[sid]?.[body.moduleId]?.status === "done"));
      }
      const reviewed = ids.map((sid) => mine(sid, body.moduleId));
      extra = { reviewed: ids.length };
      // Feedback (or a grade) given on it, from wherever: the teacher has seen what was handed in, so it stays.
      if (!body.clear) for (const x of reviewed) for (const v of x.submissions ?? []) v.seenAt ??= Date.now();
      if (body.clear) {
        // Feedback posted in a discussion's thread goes from the thread too (with the answers under it).
        const tid = p.review?.thread;
        if (tid) {
          const gone = new Set([tid]);
          const all = Object.values(d.progress[courseId] ?? {}).map((row) => row[body.moduleId]).filter((x) => x?.peerNotes);
          for (let more = true; more;) { more = false; for (const x of all) for (const n of x!.peerNotes!) if (n.replyTo && gone.has(n.replyTo) && !gone.has(n.id)) { gone.add(n.id); more = true; } }
          for (const x of all) x!.peerNotes = x!.peerNotes!.filter((n) => !gone.has(n.id));
        }
        for (const x of reviewed) {
          x.review = undefined;
          // Taking back a request to revise: the work was handed in, so it's finished again.
          if (x.reopened && x.status !== "done") { x.status = "done"; if (hasOpen(rf.mod)) reopen(rf, body.studentId, true); }
          x.reopened = undefined;
        }
        break;
      }
      // Feedback is for work handed in (an open answer, a worksheet); a card that's only read, a quiz or a discussion has none.
      if (!reviewableCard(rf.mod)) return fail("There’s nothing handed in on this card to give feedback on");
      const verdict = body.verdict === "revise" ? "revise" : "good";
      const levels: Record<string, number> = {};
      for (const sk of course.skills ?? []) {
        const v = Number(body.levels?.[sk.id]);
        if (v >= 1 && v <= 4) levels[sk.id] = v;
      }
      const attachments = (Array.isArray(body.attachments) ? body.attachments : []).map(cleanAttachment).filter((a: Attachment | null): a is Attachment => !!a).slice(0, 3);
      if (verdict === "revise" && !String(body.text ?? "").trim() && !attachments.length) return fail("Say what to revise first");
      // Changing feedback already sent (Edit): the same feedback, so it keeps its time and the version it was about.
      const editing = typeof body.edit === "number" ? body.edit : undefined;
      if (editing !== undefined && p.review?.at !== editing) return fail("That feedback has changed since you opened it");
      // A graded card: the grade given, in its terms (points or a percentage); one out of range isn't kept.
      // (Grading turned on in a change still on Hold counts already: the grade is kept, and shows once it's dealt.)
      const gradeBy = rf.mod.grade ?? (d.held[courseId] ?? []).map((h) => h.cards[rf.mod.id]?.now?.grade).find((x) => x);
      const grade = gradeBy ? readGrade(gradeBy, body.grade) : undefined;
      if (gradeBy && body.grade !== undefined && body.grade !== "" && body.grade !== null && grade === undefined) return fail(gradeBy.by === "points" ? `A grade is from 0 to ${gradeBy.out}` : "A grade is from 0 to 100%");
      const review: NonNullable<Progress["review"]> = { verdict, text: String(body.text ?? "").slice(0, 5000), at: Date.now(), levels: Object.keys(levels).length ? levels : undefined, attachments: attachments.length ? attachments : undefined, grade, ...(grade !== undefined && rf.mod.grade ? { gradeOut: gradeMax(rf.mod.grade) } : {}) };
      // On a discussion the feedback is the teacher's reply in the thread, for the class to see, unless it's for them only.
      // Changed later (Edit), the reply changes with it.
      const words = review.text.trim();
      if (editing !== undefined && p.review?.thread) {
        if (!words && !attachments.length) return fail("Write your reply, or delete it");
        review.thread = p.review.thread;
        for (const row of Object.values(d.progress[courseId] ?? {})) for (const n of row[body.moduleId]?.peerNotes ?? []) if (n.id === review.thread && (n.text !== words || JSON.stringify(n.work ?? []) !== JSON.stringify(attachments))) { n.text = words; n.work = attachments.length ? attachments : undefined; n.editedAt = Date.now(); }
      } else if (editing === undefined && body.thread === true && faceOf(rf.mod) === "discussion" && rf.mod.peers === "comment" && p.status === "done" && (words || attachments.length)) {
        const note = { id: uid("pn-"), by: "teacher", text: words, at: review.at, work: attachments.length ? attachments : undefined, on: version(pageText(course, rf.mod, body.studentId, p)) };
        for (const sid of sharers(rf.mod, body.studentId)) {
          const list = (mine(sid, body.moduleId).peerNotes ??= []);
          list.push({ ...note });
          if (list.length > 200) list.splice(0, list.length - 200);
        }
        review.thread = note.id;
        for (const sid of sharers(rf.mod, body.studentId)) mine(sid, body.moduleId).seenAt ??= review.at;
      }
      // The reply is on the page these students share (a group writing one page: all of them; otherwise just this one):
      // their feedback is that reply. Others sent the same feedback (toGroup) have it as their own.
      const page = new Set(sharers(rf.mod, body.studentId));
      const onPage = (x: Progress) => page.has(ids[reviewed.indexOf(x)]);
      for (const x of reviewed) {
        const was = x.review;
        if (editing !== undefined && was && was.verdict === verdict) {
          if (was.at === editing) x.review = { ...review, at: was.at, on: was.on, thread: onPage(x) ? review.thread : undefined };
          continue;
        }
        const on = typeof x.output === "string" && x.output ? x.output.slice(0, 20000) : undefined;
        // A new round (the work changed since the last feedback) keeps the last one; changing feedback on the same
        // version (a typo, a second thought) just replaces it.
        if (was && editing === undefined && (was.on ?? "") !== (on ?? "")) x.earlier = [was, ...(x.earlier ?? [])].slice(0, 10);
        x.review = { ...review, on, thread: onPage(x) ? review.thread : undefined };
        // The teacher's own feedback where the AI gave some first: something for the assistant to learn from.
        if (rf.mod.aiFeedback && x.ai?.state === "done" && x.ai.text && review.text.trim() && course.ownerId) {
          const owner = db().users[course.ownerId];
          if (owner) void import("@/lib/assistantmind").then((mind) => mind.noteCorrection(owner, rf.mod.aiAssistant, course.id, rf.mod.title, x.ai!.text!, review.text));
        }
        // Asking for a revision puts the card back in the student's hand; approving it (or taking the request back)
        // without another hand-in finishes it again.
        if (verdict === "revise" && x.status === "done") { x.status = "doing"; x.reopened = true; x.seenAt = undefined; if (hasOpen(rf.mod)) reopen(rf, ids[reviewed.indexOf(x)]); }
        else if (verdict === "good" && (x.reopened || was?.verdict === "revise")) { if (x.status !== "done") { x.status = "done"; if (hasOpen(rf.mod)) reopen(rf, ids[reviewed.indexOf(x)], true); } x.reopened = undefined; }
      }
      break;
    }
    case "editEarlier": {
      // —— teacher —— Change or delete feedback from an earlier round (on a group's worksheet, for all who wrote it).
      const ef = findModule(course, body.moduleId);
      if (!ef || !course.students.some((st) => st.id === body.studentId)) return fail("No such card");
      const at = Number(body.at), words = String(body.text ?? "").trim().slice(0, 5000);
      if (!body.remove && !words && !mine(body.studentId, body.moduleId).earlier?.find((r) => r.at === at)?.attachments?.length) return fail("Write something, or delete it");
      const had = sharers(ef.mod, body.studentId).map((sid) => mine(sid, body.moduleId)).filter((x) => x.earlier?.some((r) => r.at === at));
      if (!had.length) return fail("That feedback is gone");
      for (const x of had) {
        x.earlier = body.remove ? x.earlier!.filter((r) => r.at !== at) : x.earlier!.map((r) => (r.at === at ? { ...r, text: words } : r));
        if (!x.earlier.length) x.earlier = undefined;
      }
      break;
    }
    case "docNote":
    case "docReply": {
      // A comment on a student's own copy of a Text card: the teacher's on a passage ("docNote", with `quote`), or a
      // reply to one, from the teacher ("docNote" with `replyTo`) or the student ("docReply").
      if (!findModule(course, body.moduleId)) return fail("No such card");
      const p = mine(body.studentId, body.moduleId);
      const text = String(body.text ?? "").trim().slice(0, 2000);
      if (!text) return fail("Write a comment");
      const notes = (p.notes ??= []);
      const replyTo = body.replyTo ? String(body.replyTo) : undefined;
      if (replyTo && !notes.some((n) => n.id === replyTo)) return fail("That comment is gone");
      if (body.op === "docReply" && !replyTo) return fail("Reply to one of your teacher’s comments");
      const quote = body.op === "docNote" && !replyTo && body.quote ? String(body.quote).slice(0, 400) : undefined;
      // (A comment on a passage is pinned to the version handed in that the teacher was reading: lib/docnotes.)
      const pin = body.op === "docNote" && !replyTo ? pinOf(findModule(course, body.moduleId)!.mod, p, typeof body.on === "string" ? body.on : undefined) : {};
      const note = { id: uid("dn-"), by: body.op === "docNote" ? "teacher" as const : "student" as const, text, at: Date.now(), quote, replyTo, ...pin, ...(body.op === "docReply" ? { from: body.studentId } : {}) };
      // On a group's worksheet, comments and replies are on the group's copy: everyone in the group sees them.
      const found = findModule(course, body.moduleId)!;
      for (const sid of sharers(found.mod, body.studentId)) {
        const list = (mine(sid, body.moduleId).notes ??= []);
        if (sid !== body.studentId && list.some((n) => n.id === note.id)) continue;
        list.push(sid === body.studentId ? note : { ...note });
        if (list.length > 300) list.splice(0, list.length - 300);
      }
      void notes;
      extra = { note };
      break;
    }
    case "handInShared": {
      // A shared Text card is handed in: a group's copy for everyone in the group (each gets the same text), the
      // class's copy for the student who pressed it. The text is also kept as a version.
      const found = findModule(course, body.moduleId);
      const key = found && docKey(course, found.mod, body.studentId);
      if (!found || !key) return fail("This card isn’t shared");
      const md = entryOf(courseId, key)?.md ?? "";
      if (!md.trim() || md.trim() === (found.mod.start ?? "").trim()) return fail("Write something first");
      setText(courseId, key, md, true);
      const who = found.mod.writers === "group" ? [...new Set([body.studentId as string, ...writersHaving(course, key)])] : [body.studentId];
      // Handed in (or in again after a revision): one note for the teacher, from whoever pressed it, as other work.
      if (who.some((sid) => mine(sid, body.moduleId).status !== "done"))
        logEvent(courseId, { kind: "done", studentId: body.studentId, moduleId: body.moduleId, text: `Finished “${found.mod.title}”` });
      for (const sid of who) {
        const p = mine(sid, body.moduleId);
        if (p.handedAt && (p.output ?? "").trim() !== md.trim()) p.editedAt = Date.now();
        p.output = md;
        if (p.status !== "done") p.handedAt = Date.now();
        p.status = "done"; p.reopened = undefined;
        if (found.mod.writers === "group") p.handedBy = body.studentId;
        p.updatedAt = Date.now();
      }
      extra = { handedIn: who.length };
      break;
    }
    case "docNoteDelete": {
      // —— teacher —— Remove a comment (and the replies to it).
      const id = String(body.noteId ?? "");
      const dm = findModule(course, body.moduleId);
      for (const sid of dm ? sharers(dm.mod, body.studentId) : [body.studentId]) {
        const p = mine(sid, body.moduleId);
        p.notes = (p.notes ?? []).filter((n) => n.id !== id && n.replyTo !== id);
        if (!p.notes.length) p.notes = undefined;
      }
      break;
    }
    case "addPost": {
      const found = findModule(course, body.moduleId);
      if (!found || found.mod.type !== "wall") return fail("No such wall");
      const w = wallOf(found.mod);
      const teacher = body.studentId === "teacher";
      if (!teacher && w.posting === "teacher") return fail("Only your teacher can post on this wall");
      // A post is written like a card (formatting, tables, math) and can carry media.
      const text = String(body.text ?? "").trim();
      if (text.length > OUTPUT_MAX) return fail(`That’s ${(text.length - OUTPUT_MAX).toLocaleString("en-US")} characters too long. Shorten it to post it.`);
      const work = (Array.isArray(body.work) ? body.work : []).map(cleanAttachment).filter((a: Attachment | null): a is Attachment => !!a).slice(0, 6);
      if (!text && !work.length) return fail("Write something or attach something first");
      // A discussion by groups: a student's post goes to their group's feed; a teacher's to the group they chose, or to all.
      const groupId = w.byGroup ? (teacher ? (typeof body.groupId === "string" && body.groupId ? body.groupId : undefined) : groupFor(course, found.mod, body.studentId)?.id) : undefined;
      // A group discussion and a student in no group yet: their post would show in every group, like the teacher's.
      if (w.byGroup && !teacher && !groupId) return fail("You’re not in a group for this discussion yet. Ask your teacher to put you in one.");
      const sections = w.sections?.filter((x) => x.trim()) ?? [];
      const section = sections.includes(body.section) ? String(body.section) : sections[0];
      const post: Post = {
        id: uid("p-"), moduleId: body.moduleId, studentId: teacher ? "teacher" : body.studentId, text, work, createdAt: Date.now(), section,
        anonymous: !teacher && w.anonymous ? true : undefined,
        approved: !teacher && w.approval ? false : undefined,
        groupId,
      };
      (d.posts[courseId] ??= []).push(post);
      if (!teacher) {
        const said = plainText(text).replace(/\s+/g, " ").trim().slice(0, 80);
        const toYou = mentionsIn(text).includes("teacher") ? "Mentioned you: " : "";
        logEvent(courseId, { kind: "post", studentId: body.studentId, moduleId: body.moduleId, text: w.approval ? `Waiting for approval: ${said}` : said ? `${toYou}${said}` : "Posted an attachment" });
        const p = mine(body.studentId, body.moduleId);
        // With peer replies required, posting starts the card; replying to enough classmates finishes it.
        p.status = wallProgress(d.posts[courseId], body.moduleId, body.studentId, needed(course, found.mod, body.studentId)).done ? "done" : "doing";
        p.updatedAt = Date.now();
        // Someone who posted when there was no one to reply to was done; with a post to reply to now, they owe a reply
        // (as their card says), so it isn't finished for them any more.
        if (found.mod.wall?.replies) for (const [sid, byCard] of Object.entries(d.progress[courseId] ?? {})) {
          const q = byCard?.[body.moduleId];
          if (sid === body.studentId || q?.status !== "done") continue;
          if (!wallProgress(d.posts[courseId], body.moduleId, sid, needed(course, found.mod, sid)).done) { q.status = "doing"; q.updatedAt = Date.now(); }
        }
        startAiFeedback(course, found.mod, body.studentId, p);
      }
      extra = { post: { ...post, mine: true } };
      break;
    }
    case "react": {
      const kind = body.kind === "vote" ? "votes" : "likes";
      const who = String(body.who ?? "");
      if (!who) return fail("Who is reacting?");
      const post = (d.posts[courseId] ?? []).find((p) => p.id === body.id);
      if (!post) return fail("That post is gone");
      const w = wallOf(findModule(course, post.moduleId)?.mod ?? {});
      const allowed = w.reactions === "both" || (w.reactions === "votes" && kind === "votes") || (w.reactions === "likes" && kind === "likes");
      if (!allowed) return fail("Reactions are off on this wall");
      const list = post[kind] ?? [];
      post[kind] = list.includes(who) ? list.filter((x) => x !== who) : [...list, who];
      break;
    }
    case "comment": {
      const post = (d.posts[courseId] ?? []).find((p) => p.id === body.postId);
      if (!post) return fail("That post is gone");
      const w = wallOf(findModule(course, post.moduleId)?.mod ?? {});
      const who = String(body.who ?? "");
      if (typeof body.remove === "string") {
        // Take a reply back: its writer can, and the teacher can remove anyone's.
        const c = (post.comments ?? []).find((x) => x.id === body.remove);
        if (!c) return fail("That reply is gone");
        if (c.from !== who && who !== "teacher") return fail("You can only delete your own replies");
        // The replies under it go with it.
        const gone = new Set([c.id]);
        for (let more = true; more;) { more = false; for (const x of post.comments ?? []) if (x.replyTo && gone.has(x.replyTo) && !gone.has(x.id)) { gone.add(x.id); more = true; } }
        post.comments = (post.comments ?? []).filter((x) => !gone.has(x.id));
        // Without that reply, a peer-review card may not be finished any more.
        if (c.from !== "teacher" && (w.replies ?? 0) > 0 && course.students.some((st) => st.id === c.from)) {
          const p = mine(c.from, post.moduleId);
          if (p.status === "done" && !wallProgress(d.posts[courseId], post.moduleId, c.from, needed(course, findModule(course, post.moduleId)!.mod, c.from)).done) { p.status = "doing"; p.updatedAt = Date.now(); }
        }
        break;
      }
      if (typeof body.helpful === "string") {
        // Structured feedback: the post's author marks a reply to their post helpful (or takes it back).
        const c = (post.comments ?? []).find((x) => x.id === body.helpful);
        if (!c) return fail("That reply is gone");
        if (post.studentId !== who) return fail("Only the person who posted can mark feedback helpful");
        c.helpful = !c.helpful || undefined;
        break;
      }
      if (!w.comments && who !== "teacher") return fail("Comments are off on this wall");
      // In a discussion by groups, students reply only within their group (and to the teacher's posts).
      if (who !== "teacher" && post.groupId && post.studentId !== who && groupFor(course, findModule(course, post.moduleId)?.mod, who)?.id !== post.groupId) return fail("You can only reply in your own group");
      const text = String(body.text ?? "").trim().slice(0, 4000);
      const work = (Array.isArray(body.work) ? body.work : []).map(cleanAttachment).filter((a: Attachment | null): a is Attachment => !!a).slice(0, 4);
      if (!text && !work.length) return fail("Write a reply or record one first");
      // A reply to a reply makes a thread.
      const replyTo = typeof body.replyTo === "string" && body.replyTo ? body.replyTo : undefined;
      if (replyTo && !(post.comments ?? []).some((x) => x.id === replyTo)) return fail("That reply is gone");
      (post.comments ??= []).push({ id: uid("c-"), from: who, text, at: Date.now(), work: work.length ? work : undefined, replyTo });
      // A student @mentioning the teacher in a reply: the teacher hears about it.
      if (who !== "teacher" && mentionsIn(text).includes("teacher")) logEvent(courseId, { kind: "post", studentId: who, moduleId: post.moduleId, text: `Mentioned you: ${plainText(text).replace(/\s+/g, " ").trim().slice(0, 80)}` });
      // A reply can be what finishes a peer-review card.
      if (who !== "teacher" && (w.replies ?? 0) > 0 && course.students.some((st) => st.id === who)) {
        const prog = wallProgress(d.posts[courseId], post.moduleId, who, needed(course, findModule(course, post.moduleId)!.mod, who));
        const p = mine(who, post.moduleId);
        if (prog.done && p.status !== "done") { p.status = "done"; p.updatedAt = Date.now(); }
      }
      break;
    }
    case "moderatePost": {
      const list = d.posts[courseId] ?? [];
      const post = list.find((p) => p.id === body.postId);
      if (!post) return fail("That post is gone");
      if (body.remove) d.posts[courseId] = list.filter((p) => p.id !== body.postId);
      if (typeof body.approved === "boolean") post.approved = body.approved ? undefined : false;
      if (typeof body.pinned === "boolean") post.pinned = body.pinned || undefined;
      if (typeof body.section === "string") post.section = body.section;
      break;
    }
    case "editPost": {
      const list = d.posts[courseId] ?? [];
      const post = list.find((p) => p.id === body.postId);
      if (!post) return fail("That post is gone");
      if (post.studentId !== body.studentId) return fail("You can only change your own posts");
      if (body.remove) {
        d.posts[courseId] = list.filter((p) => p.id !== post.id);
        // Their only post gone: the card isn't done any more, for them. (Not for classmates who replied to it: what they
        // did stays done, whatever someone else deletes.)
        const wm = findModule(course, post.moduleId)?.mod;
        const q = wm && course.students.some((st) => st.id === post.studentId) ? d.progress[courseId]?.[post.studentId]?.[post.moduleId] : undefined;
        if (wm && q?.status === "done" && !wallProgress(d.posts[courseId], post.moduleId, post.studentId, needed(course, wm, post.studentId)).done) { q.status = "doing"; q.updatedAt = Date.now(); }
        break;
      }
      const text = String(body.text ?? "").trim();
      if (text.length > OUTPUT_MAX) return fail(`That’s ${(text.length - OUTPUT_MAX).toLocaleString("en-US")} characters too long. Shorten it to post it.`);
      if (!text && !post.work?.length) return fail("A post can’t be empty");
      post.text = text;
      post.editedAt = Date.now();
      // On a wall that needs approval, a changed post goes back to the teacher.
      const wm = findModule(course, post.moduleId)?.mod;
      if (wm && wallOf(wm).approval && post.studentId !== "teacher") {
        post.approved = false;
        logEvent(courseId, { kind: "post", studentId: post.studentId, moduleId: post.moduleId, text: `Waiting for approval (changed): ${plainText(text).replace(/\s+/g, " ").trim().slice(0, 80)}` });
      }
      break;
    }
    case "setAccess": {
      const a = body.access ?? {};
      course.access = {
        joinOpen: a.joinOpen !== false,
        passcode: a.passcode ? String(a.passcode).slice(0, 40) : undefined,
        guestToken: a.guestToken === true ? randomCode(16).toLowerCase() : a.guestToken === null ? undefined : course.access?.guestToken,
        selfJoin: a.selfJoin === "open" || a.selfJoin === "approve" ? a.selfJoin : undefined,
      };
      if (body.newCode) {
        const codes = new Set(Object.values(d.courses).map((c) => c.joinCode));
        do course.joinCode = randomCode(6); while (codes.has(course.joinCode));
      }
      break;
    }
    case "deleteLesson": {
      // —— teacher —— A lesson and its cards, gone (students' work on them stays saved). A week left empty goes too.
      const w = course.weeks.find((x) => x.lessons.some((l) => l.id === body.lessonId));
      if (!w) return fail("No such lesson");
      if (w.shelf) return fail("The Shelf goes by itself once its last card is gone");
      if (course.weeks.filter((x) => !x.shelf).reduce((n, x) => n + x.lessons.length, 0) <= 1) return fail("A course needs at least one lesson");
      // Into the trash first (with what was on Hold in it), for 30 days. A week's last lesson takes its week along,
      // so restoring brings the week back too, where it was.
      const last = w.lessons.length === 1;
      const cardsWere = cardsOf(course.weeks).map((c) => c.m);
      const t = unitEntry(course, d.held[courseId], last ? "week" : "lesson", last ? w.id : String(body.lessonId), () => uid("t-"), byOf(body.by))!;
      putInTrash(course, t.entry);
      w.lessons = w.lessons.filter((l) => l.id !== body.lessonId);
      if (t.held.length) d.held[courseId] = t.held; else delete d.held[courseId];
      extra = { trashId: t.entry.id };
      if (!w.lessons.length) course.weeks = course.weeks.filter((x) => x !== w);
      if (course.currentLessonId === body.lessonId) course.currentLessonId = course.weeks[0].lessons[0].id;
      { const gone = followUpsGo(course, d, courseId, cardsWere, byOf(body.by)); if (gone.length) extra = { ...extra, removedFollowUps: gone }; }
      break;
    }
    case "deleteWeek": {
      // —— teacher —— A week with all its lessons.
      if (!course.weeks.some((x) => x.id === body.weekId)) return fail("No such week");
      if (course.weeks.find((x) => x.id === body.weekId)?.shelf) return fail("The Shelf goes by itself once its last card is gone");
      if (course.weeks.filter((x) => !x.shelf).length <= 1) return fail("A course needs at least one week");
      const gone = new Set(course.weeks.find((x) => x.id === body.weekId)!.lessons.map((l) => l.id));
      const cardsWere = cardsOf(course.weeks).map((c) => c.m);
      const t = unitEntry(course, d.held[courseId], "week", String(body.weekId), () => uid("t-"), byOf(body.by))!;
      putInTrash(course, t.entry);
      course.weeks = course.weeks.filter((x) => x.id !== body.weekId);
      if (t.held.length) d.held[courseId] = t.held; else delete d.held[courseId];
      extra = { trashId: t.entry.id };
      if (gone.has(course.currentLessonId)) course.currentLessonId = course.weeks[0].lessons[0].id;
      { const lost = followUpsGo(course, d, courseId, cardsWere, byOf(body.by)); if (lost.length) extra = { ...extra, removedFollowUps: lost }; }
      break;
    }
    case "duplicateWeek": {
      const i = course.weeks.findIndex((w) => w.id === body.weekId);
      if (i < 0) return fail("No such week");
      // A copy of "Week 2" takes the next unused week number ("Week 9"), not "Week 2 (copy)" again and again. Other
      // weeks keep their names: a teacher's "Week 36" or "Orientation" is theirs.
      // (Kept on Hold: as the map shows it, what's on Hold there too. A copy students get at once has what they have.)
      const src = body.hold === true ? { ...course.weeks[i], lessons: overlay(course.weeks[i].lessons, heldIn(course.weeks[i].lessons)) } : course.weeks[i];
      const was = course.weeks[i].title, num = numberIn(was);
      const tops = num ? Math.max(...course.weeks.map((w) => { const x = numberIn(w.title); return x && x.replace(/\d+$/, "") === num.replace(/\d+$/, "") ? Number(/\d+$/.exec(x)![0]) : 0; })) : 0;
      const copy = cloneWeek(src, num ? (num.replace(/\d+$/, String(tops + 1)) + was.trim().slice(num.length)).slice(0, 80) : undefined);
      // A copy of a week only some students get isn't for everyone.
      if (portsWere.has(course.weeks[i].id) || course.weeks[i].off) copy.off = true;
      copy.lessons.forEach((l, k) => { delete l.n; delete l.date; if (portsWere.has(course.weeks[i].lessons[k].id) || course.weeks[i].lessons[k].off) l.off = true; });
      course.weeks.splice(i + 1, 0, copy);
      if (body.hold === true) toHold = copy.lessons;
      copyOf = { id: copy.id, from: unitsIn(course.weeks).get(String(body.weekId))!.title };
      const waiting = body.hold === true ? 0 : holdUnwiredCopies(course, d, courseId, course.weeks[i].lessons, copy.lessons, teacherOf(session)?.email);
      extra = { weekId: copy.id, ...(waiting ? { heldCopies: waiting } : {}) };
      break;
    }
    case "moveWeek": {
      // —— teacher —— A week to a new place: before another week, or at the end.
      {
        const trial = structuredClone(course.weeks), k = trial.findIndex((w) => w.id === body.weekId);
        if (k >= 0) { const [tw] = trial.splice(k, 1); const t = body.beforeWeekId ? trial.findIndex((x) => x.id === body.beforeWeekId) : trial.length; if (t >= 0) trial.splice(t, 0, tw); }
        const lost = wiresLostBy(course.weeks, trial, d.held[courseId] ?? []);
        if (lost) return fail(lost);
      }
      const i = course.weeks.findIndex((w) => w.id === body.weekId);
      if (i < 0) return fail("No such week");
      const [w] = course.weeks.splice(i, 1);
      const at = body.beforeWeekId ? course.weeks.findIndex((x) => x.id === body.beforeWeekId) : course.weeks.length;
      if (at < 0) { course.weeks.splice(i, 0, w); return fail("No such week to put it before"); }
      course.weeks.splice(at, 0, w);
      break;
    }
    case "toShelf":
    case "offShelf": {
      // —— teacher —— A card onto the Shelf (made for it if there's none yet), or off it into a lesson: the one it came
      // from, unless another is named. A bundle goes with its cards; a card in a bundle goes with its bundle.
      const found = findModule(course, String(body.moduleId));
      if (!found) return fail("No such card");
      const onShelf = !!found.lesson.shelf;
      if ((body.op === "toShelf") === onShelf) return fail(onShelf ? "It’s on the Shelf already" : "It isn’t on the Shelf");
      const holder = found.lesson.modules.find((g) => g.type === "group" && (g.members ?? []).includes(found.mod.id));
      if (holder) return fail(`It’s in “${holder.title || "a bundle"}”: ${body.op === "toShelf" ? "put" : "take"} the whole bundle ${body.op === "toShelf" ? "on" : "off"} the Shelf`);
      const ids = new Set([found.mod.id, ...(found.mod.type === "group" ? [...(found.mod.members ?? []), ...leavesOf(found.mod, found.lesson.modules).map((c) => c.id)] : [])]);
      const lessons = course.weeks.filter((w) => !w.shelf).flatMap((w) => w.lessons);
      const target = body.op === "offShelf" ? lessons.find((l) => l.id === body.lessonId) ?? lessons.find((l) => l.id === found.mod.shelfFrom) ?? lessons.find((l) => l.id === course.currentLessonId) ?? lessons[lessons.length - 1] : undefined;
      if (body.op === "offShelf" && !target) return fail("No lesson to put it in");
      const move = (weeks: Week[]) => {
        if (body.op === "toShelf" && !weeks.some((w) => w.shelf)) weeks.push(newShelf(uid));
        const from = weeks.flatMap((w) => w.lessons).find((l) => l.id === found.lesson.id)!;
        const to = body.op === "toShelf" ? shelfOf(weeks)! : weeks.flatMap((w) => w.lessons).find((l) => l.id === target!.id)!;
        const block = from.modules.filter((m) => ids.has(m.id));
        from.modules = from.modules.filter((m) => !ids.has(m.id));
        for (const m of block) if (body.op === "toShelf") m.shelfFrom = from.id; else delete m.shelfFrom;
        to.modules.push(...block);
      };
      const trial = structuredClone(course.weeks);
      move(trial);
      const lost = wiresLostBy(course.weeks, trial, d.held[courseId] ?? []);
      if (lost) return fail(body.op === "toShelf" ? "Its paths would run backwards from the Shelf (it’s last). Take off the paths from this card to later cards first." : lost);
      move(course.weeks);
      extra = { lessonId: body.op === "toShelf" ? shelfOf(course.weeks)!.id : target!.id };
      break;
    }
    case "moveLesson": {
      // —— teacher —— A lesson to another week (or another place in its week): before a lesson there, or at its end.
      const from = course.weeks.find((w) => w.lessons.some((l) => l.id === body.lessonId));
      const to = course.weeks.find((w) => w.id === body.weekId);
      if (!from || !to) return fail("No such lesson or week");
      if (from !== to && from.lessons.length <= 1) return fail("That's the only lesson in its week: move the week instead");
      {
        const trial = structuredClone(course.weeks), tf = trial.find((w) => w.id === from.id)!, tt = trial.find((w) => w.id === to.id)!;
        const tl = tf.lessons.find((x) => x.id === body.lessonId)!;
        tf.lessons = tf.lessons.filter((x) => x !== tl);
        const t = body.beforeLessonId ? tt.lessons.findIndex((x) => x.id === body.beforeLessonId) : tt.lessons.length;
        tt.lessons.splice(t < 0 ? tt.lessons.length : t, 0, tl);
        const lost = wiresLostBy(course.weeks, trial, d.held[courseId] ?? []);
        if (lost) return fail(lost);
      }
      const l = from.lessons.find((x) => x.id === body.lessonId)!;
      from.lessons = from.lessons.filter((x) => x !== l);
      const at = body.beforeLessonId ? to.lessons.findIndex((x) => x.id === body.beforeLessonId) : to.lessons.length;
      to.lessons.splice(at < 0 ? to.lessons.length : at, 0, l);
      // It takes its place's day: in its own week or another, the days stay in order.
      const a = startsWere.get(from.id)?.date, b = startsWere.get(to.id)?.date, was = datesWere.get(l.id)?.date;
      const days = new Map(to.lessons.flatMap((x) => { const d = x !== l ? datesWere.get(x.id)?.date : was && (from === to ? was : a && b ? addDays(b, daysBetween(a, was)) : undefined); return d ? [[x.id, d] as const] : []; }));
      const sorted = [...days.values()].sort();
      [...days.keys()].forEach((id, i) => datesWere.set(id, { date: sorted[i], own: true }));
      break;
    }
    case "duplicateLesson": {
      for (const w of course.weeks) {
        const i = w.lessons.findIndex((l) => l.id === body.lessonId);
        if (i < 0) continue;
        const copy = cloneLesson(body.hold === true ? overlay([w.lessons[i]], heldIn([w.lessons[i]]))[0] : w.lessons[i]);
        delete copy.n;
        delete copy.date;
        if (portsWere.has(w.lessons[i].id) || w.lessons[i].off) copy.off = true;
        w.lessons.splice(i + 1, 0, copy);
        if (body.hold === true) toHold = [copy];
        copyOf = { id: copy.id, from: unitsIn(course.weeks).get(String(body.lessonId))!.title };
        const waiting = body.hold === true ? 0 : holdUnwiredCopies(course, d, courseId, [w.lessons[i]], [copy], teacherOf(session)?.email);
        extra = { lessonId: copy.id, ...(waiting ? { heldCopies: waiting } : {}) };
        break;
      }
      break;
    }
    case "insertWeek": {
      // A week built from a template or an imported file; every id is replaced.
      const src = body.week as Week;
      if (!src?.lessons?.length) return fail("That week has no lessons");
      const copy = cloneWeek(src, String(src.title ?? `Week ${course.weeks.length}`).slice(0, 80));
      foldWeeks([copy]);
      quizWeeks([copy]);
      kindWeeks([copy]);
      copy.lessons.forEach((l) => { l.modules = l.modules.map(cleanCard); });
      // Into a course that's still one empty lesson: it takes that place. Else it goes on from the weeks there are ("Week 1" again would be Week 4).
      const bare = course.weeks.length === 1 && course.weeks[0].lessons.length <= 1 && !course.weeks[0].lessons.some((l) => l.modules.length) && !d.held[courseId]?.length;
      if (bare && body.index === undefined) {
        course.weeks = [copy];
        course.currentLessonId = copy.lessons[0].id;
      } else {
        copy.lessons.forEach((l) => delete l.n);
        const nums = course.weeks.map((w) => Number(/^Week (\d+)/.exec(w.title)?.[1] ?? NaN)).filter((n) => !Number.isNaN(n)), n = /^Week (\d+)\b/.exec(copy.title)?.[1];
        if (n && body.index === undefined && nums.includes(Number(n))) copy.title = copy.title.replace(/^Week \d+/, `Week ${Math.max(...nums) + 1}`);
        course.weeks.splice(typeof body.index === "number" ? body.index : course.weeks.length, 0, copy);
      }
      if (body.hold === true) toHold = copy.lessons;
      extra = { weekId: copy.id };
      break;
    }
    case "insertWeeks": {
      // Weeks from a course file, all at once: what joins them to each other comes along. They start on Hold.
      const f = readCourseFile(body.file);
      if (!f.ok) return fail(f.error);
      foldWeeks(f.weeks);
      kindWeeks(f.weeks);
      const bare = course.weeks.length === 1 && course.weeks[0].lessons.length <= 1 && !course.weeks[0].lessons.some((l) => l.modules.length) && !d.held[courseId]?.length;
      if (bare) {
        course.weeks = f.weeks;
        course.currentLessonId = f.weeks[0].lessons[0].id;
      } else {
        // They go on from the weeks there are, keeping the numbers they share ("Week 2" twice is still one number).
        const num = (t: string) => { const n = /^Week (\d+)\b/.exec(t)?.[1]; return n === undefined ? null : Number(n); };
        const have = course.weeks.flatMap((w) => num(w.title) ?? []), come = f.weeks.flatMap((w) => num(w.title) ?? []);
        const by = come.some((n) => have.includes(n)) ? Math.max(...have) + 1 - Math.min(...come) : 0;
        for (const w of f.weeks) {
          w.title = w.title.replace(/^Week (\d+)\b/, (_, n) => `Week ${Number(n) + by}`);
          w.lessons.forEach((l) => delete l.n);
        }
        course.weeks.push(...f.weeks);
      }
      toHold = f.weeks.flatMap((w) => w.lessons);
      extra = { weeks: f.weeks.length, cards: f.cards, notes: f.notes };
      break;
    }
    case "insertLesson": {
      const w = course.weeks.find((x) => x.id === body.weekId);
      if (!w || !body.lesson) return fail("No such week");
      const copy = cloneLesson(body.lesson as Lesson);
      foldWeeks([{ lessons: [copy] }]);
      quizWeeks([{ lessons: [copy] }]);
      kindWeeks([{ lessons: [copy] }]);
      copy.modules = copy.modules.map(cleanCard);
      delete copy.n;
      delete copy.off;
      delete copy.next;
      w.lessons.push(copy);
      extra = { lessonId: copy.id };
      break;
    }
    default:
      return fail("Unknown operation");
  }
    // The Shelf: one at most, the last week, gone once it's empty (lib/shelf.ts). Nothing changes in a course without one.
    if (!STUDENT_OPS.has(body.op)) tidyShelf(course);
    // Every group is "… Group": named that way whatever made it (the teacher, a sign-up poll, Make groups).
    nameGroups(course);
    // A bundle's access (who gets it, when it's due) is its cards': written onto them.
    if (!STUDENT_OPS.has(body.op)) syncBundles(course.weeks);
    // Groups changed, whatever changed them: nobody loses a card or a page they'd begun.
    groupsChanged(course, groupsWere);
    for (const id of anonVoted) { const m = findModule(course, id)?.mod; if (m && !m.anonymous) m.anonymous = true; }
    // What's given anonymously is marked on the students' own progress, to stay hidden whatever the card becomes.
    markAnon(course, prog);
    // A copy that's been changed isn't one any more: its Copy tag goes for good (lib/copymark.ts), on the map and on Hold.
    if (!STUDENT_OPS.has(body.op)) {
      for (const w of course.weeks) for (const l of w.lessons) l.modules = l.modules.map(settleCopy);
      for (const h of d.held[courseId] ?? []) for (const c of Object.values(h.cards ?? {})) if (c?.now) c.now = settleCopy(c.now);
    }
    // After anything that adds or moves lessons, placeholder names follow position: Lesson 1, 2, 3 across the course.
    if (STRUCTURAL.has(body.op)) {
      // A week put in or taken out doesn't move the days of the weeks after it: the first that would have moved keeps its own.
      if (["addWeek", "duplicateWeek", "insertWeek", "deleteWeek", "deleteLesson", "moveLesson", "trashRestore"].includes(body.op)) for (const w of course.weeks) {
        const was = startsWere.get(w.id)?.date;
        if (was && !w.date && weekStarts(course).get(w.id)?.date !== was) w.date = was;
      }
      // Nor the days of the other lessons (a lesson's place in its week is what its day follows).
      if (["duplicateWeek", "duplicateLesson", "insertWeek", "deleteWeek", "deleteLesson", "moveLesson", "trashRestore"].includes(body.op)) for (const w of course.weeks) for (const l of w.lessons) {
        const was = datesWere.get(l.id)?.date;
        if (was && lessonDates(course).get(l.id)?.date !== was) l.date = was;
      }
      renumberLessons(course);
      // Card trees span lessons: after lessons are added or copied, check every wire still points forward.
      cleanCourseWiring(course.weeks, d.held[courseId] ?? []);
      keepBack(course.weeks, portsWere, body.op === "moveLesson" || body.op === "moveWeek");
      // Brought in on Hold: the cards wait for Deal, apart from the course. A lesson or week one of their answers deals
      // waits for that answer.
      if (toHold?.length) {
        const wires = portsInto(course.weeks);
        const units = holdCards(toHold, () => uid("h-"), teacherOf(session)?.email);
        toHold.forEach((l) => { l.modules = []; });
        const live = portsInto(course.weeks);
        for (const w of course.weeks) for (const x of [w, ...w.lessons]) if (wires.has(x.id) && !live.has(x.id)) x.off = true;
        if (units.length) d.held[courseId] = [...(d.held[courseId] ?? []), ...units];
      }
      // A copied sign-up poll gets its own groups now, so cards that use them (or go to one of them) find them.
      for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) syncSignup(course, m);
      if (copyOf) {
        const { id, from } = copyOf, find = (c: Course) => c.weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[]).find((x) => x.id === id);
        const made = find(course), seen = find(withHeld(course, d.held[courseId]));
        if (made && seen) markCopied(made, seen, from);
      }
    }
  } catch (e) {
    // Malformed input (a null where an object belongs, and so on) is the sender's mistake, not a server crash.
    console.error("op failed", body.op, e instanceof Error ? e.message : e);
    return fail("Something in that request wasn’t right");
  }
  // What students finished with this opens what comes after it. (A teacher's change can be what finishes it.)
  // The change itself is done: a problem here must not keep it from being saved.
  try {
    if (actor && actor !== "teacher") {
      const opened = markFinished(course, actor), said = opened.length ? titles(course, opened, actor) : [];
      // An answer says what it opened and what finishing with it opened together.
      if (said.length && Array.isArray(extra.dealt)) extra.dealt = [...extra.dealt, ...said];
      else if (said.length) extra.opened = said;
    } else if (body.op !== "hold" || body.drop?.length) for (const st of course.students) markFinished(course, st.id);
  } catch (e) { console.error("markFinished failed", e instanceof Error ? e.message : e); }
  save(courseId);
  return Response.json({ ok: true, ...extra });
}

