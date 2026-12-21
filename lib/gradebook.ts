// The grades: per student over the whole course (used by the Students tab's student view, and its CSV export).
import { marked } from "./numbers";
import { download, toCsv } from "./download";
import { isFinished, isLate, rightOf, scoredOf, setDueZone, unchecked } from "./grading";
import { gradeNow, fmtGrade, gradeShare } from "./gradeview";
import { visibleModules } from "./profile";
import type { CourseState, Module } from "./types";
import { averaged, countedOf, groupScore, leavesOf, parentOf, scored as isScored, treeView, triesFor } from "./branching";
import { waitsOn } from "./kinds";

/** Per student over the whole course: cards done, late, card-group scores, reviews given, work waiting, skill levels. */
export function gradeRows(state: CourseState, now: number) {
  // Late or not, by this course's own time zone (not whatever course was asked about last).
  setDueZone(state.course.timeZone);
  const { course, progress } = state;
  const all = marked(course.weeks).flatMap((w) => w.lessons.map((l) => ({ w, l })));
  return course.students.map((st) => {
    const mine = progress[st.id] ?? {};
    const tree = treeView(course.weeks, mine);
    const cards: { m: Module; week: string; lessonId: string }[] = [];
    for (const { w, l } of all) {
      const seen = new Set<string>();
      for (const m of visibleModules(l, st.id, state.choices[st.id], tree, course)) {
        if (m.choice) {
          if (seen.has(m.choice.slot)) continue;
          seen.add(m.choice.slot);
        }
        cards.push({ m, week: w.title, lessonId: l.id });
      }
    }
    // Optional cards don't count toward finishing (or the certificate).
    const counted = cards.filter(({ m }) => !m.optional);
    // The cards of a bundle finished once stay finished while the student tries it again (only the score changes).
    const tried = new Set(all.flatMap(({ l }) => l.modules.filter((g) => g.type === "group" && mine[g.id]?.tries?.length).flatMap((g) => leavesOf(g, l.modules).map((c) => c.id))));
    const finished = (m: Module) => isFinished(m, mine[m.id]) || tried.has(m.id);
    const done = counted.filter(({ m }) => finished(m)).length;
    const late = counted.filter(({ m }) => !tried.has(m.id) && isLate(m, mine[m.id], now, st.joinedAt)).length;
    // A card group of questions counts once all its questions are answered, by its best try (a group with tries
    // counts while the student is on another try too).
    const shown = new Set(cards.map(({ m }) => m.id));
    // A group inside a group is listed under it, but only the outer group counts in the average: its score already holds those answers.
    const onBoard = all.flatMap(({ w, l }) => {
      const up = parentOf(l.modules);
      return l.modules.filter((g) => (g.type === "group" ? leavesOf(g, l.modules).some((c) => shown.has(c.id)) : isScored(g) && shown.has(g.id))).map((g) => ({ g, week: w.title, lessonId: l.id, s: groupScore(g, l.modules, mine), inside: l.modules.find((x) => x.id === up.get(g.id))?.title }));
    });
    const groups = onBoard.filter((x) => x.s.done || !!mine[x.g.id]?.tries?.length);
    // Quizzes handed in whose open answers the teacher hasn't checked yet: their score waits, so the average leaves them
    // out until then (said beside it: "1 waiting for you").
    const quizWaiting = onBoard.filter((x) => !x.s.done && !mine[x.g.id]?.tries?.length && (x.g.type === "group"
      ? leavesOf(x.g, all.find(({ l }) => l.id === x.lessonId)!.l.modules).some((c) => unchecked(c, mine[c.id]).length > 0)
      : unchecked(x.g, mine[x.g.id]).length > 0)).length;
    // Each score, to list under the student: the card group, its week, right of total (its best try), and tries used.
    const scored = groups.map(({ g, week, s: x, inside }) => {
      const c = countedOf(mine[g.id], g);
      const best = averaged(g) ? c ?? x.pct ?? 0 : Math.max(x.pct ?? 0, c ?? 0);
      return { id: g.id, title: g.title, week, right: Math.round((best * x.total) / 100), total: Math.max(1, x.total), tries: triesFor(g) > 1 ? Math.min(mine[g.id]?.attempt ?? 1, triesFor(g)) : undefined, inside };
    });
    const scores = scored.filter((x) => !("inside" in x && x.inside)).map((x) => x.right / x.total);
    const quizPct = scores.length ? scores.reduce((t, x) => t + x, 0) / scores.length : undefined;
    const reviews = cards.filter(({ m }) => mine[m.id]?.review).map(({ m, week }) => ({ m, week, r: mine[m.id].review! })).sort((a, b) => b.r.at - a.r.at);
    const toReview = cards.filter(({ m }) => waitsOn(m, mine[m.id]));
    const waiting = toReview.length;
    // Latest teacher level per skill, and the student's latest self-rating.
    // Teacher levels come from reviews and from forms (the teacher's card forms), latest wins.
    const teacher: Record<string, number> = {};
    const given = cards.flatMap(({ m }) => [
      ...(mine[m.id]?.review?.levels ? [{ at: mine[m.id].review!.at, levels: mine[m.id].review!.levels! }] : []),
      ...(mine[m.id]?.updates ?? []).filter((u) => u.levels).map((u) => ({ at: u.at, levels: u.levels! })),
    ]).sort((a, b) => a.at - b.at);
    for (const g of given) Object.assign(teacher, g.levels);
    const self: Record<string, number> = {};
    // Self-ratings from any card (a rating poll, a form), latest wins: the same picture the student's own suggestions use.
    const rated = cards.filter(({ m }) => mine[m.id]?.ratings).sort((a, b) => mine[a.m.id].updatedAt - mine[b.m.id].updatedAt);
    for (const { m } of rated) Object.assign(self, mine[m.id].ratings);
    // Graded cards: the grade you gave with your feedback, or (a card that marks itself) their share of right answers.
    const grades = cards.filter(({ m }) => m.grade).flatMap(({ m, week, lessonId }) => {
      const p = mine[m.id], g = m.grade!;
      // (Over the questions it has now, a skipped optional one left out; each question's first answer counts.)
      const n = scoredOf(m, p).length;
      const right = p?.results || p?.first ? rightOf(m, p) : Math.min(p?.score ?? 0, n);
      const v = p?.review?.grade !== undefined ? gradeNow(g, p.review)! : n && p?.status === "done" && typeof p?.score === "number" ? (right / n) * (g.by === "points" ? g.out : 100) : undefined;
      return v === undefined ? [] : [{ m, week, lessonId, value: v, label: fmtGrade(g, v), share: gradeShare(g, v) }];
    });
    // A graded card group (a quiz of several cards): its score, once all its questions are answered.
    const gradedGroups = onBoard.filter((x) => x.g.type === "group" && x.g.grade && !x.inside);
    for (const x of gradedGroups) {
      const sc = scored.find((y) => y.id === x.g.id);
      if (!x.s.done || !sc) continue;
      const g = x.g.grade!, share = sc.right / sc.total, v = g.by === "points" ? share * g.out : share * 100;
      grades.push({ m: x.g, week: x.week, lessonId: x.lessonId, value: v, label: fmtGrade(g, v), share: gradeShare(g, v) });
    }
    // All in points: points earned out of points possible (a 10-point task counts five times a 2-point quiz). With
    // any card in percentages, each card counts the same.
    const pts = grades.every((x) => x.m.grade!.by === "points");
    // With weights (a card that counts for some % of the course grade), the grade is those cards' weighted average,
    // over what's been graded so far; cards without a weight don't count then. How much of it is in: weightIn.
    const weightOf = (m: Module) => m.grade?.weight ?? 0;
    const weightTotal = cards.reduce((t, { m }) => t + (m.grade ? weightOf(m) : 0), 0) + gradedGroups.reduce((t, x) => t + weightOf(x.g), 0);
    const weighted = grades.filter((x) => weightOf(x.m) > 0);
    const weightIn = weighted.reduce((t, x) => t + weightOf(x.m), 0);
    const gradePct = weightTotal > 0 ? (weightIn ? weighted.reduce((t, x) => t + weightOf(x.m) * x.share, 0) / weightIn : undefined)
      : !grades.length ? undefined
      : pts ? grades.reduce((t, x) => t + x.value, 0) / grades.reduce((t, x) => t + (x.m.grade as { out: number }).out, 0)
      : grades.reduce((t, x) => t + x.share, 0) / grades.length;
    return { st, has: new Set(cards.map(({ m }) => m.id)), total: counted.length, done, late, quizPct, quizWaiting, scored, reviews, waiting, toReview, teacher, self, grades, gradePct, weightIn, weightTotal };
  });
}
export type GradeRow = ReturnType<typeof gradeRows>[number];

/** The grades as a CSV file (demo students left out). */
export function exportGrades(state: CourseState, rows: GradeRow[]) {
  const { course } = state;
  const skills = course.skills ?? [];
  const head = ["Student", "Group", "Overall grade", "Grade %", "Cards done", "Cards total", "Late", "Quiz average %", ...skills.flatMap((s) => [`${s.name} (teacher)`, `${s.name} (self)`]), "Feedback from teachers"];
  const group = (id: string) => course.groups?.find((g) => g.studentIds.includes(id))?.name ?? "";
  // The demo students are the teacher's own tests: not in the exported grades.
  // (A class of demo students alone, like a sample course, keeps them: otherwise the file would be empty.)
  const real = rows.filter((r) => !r.st.demo);
  const body = (real.length ? real : rows).map((r) => [
    r.st.name, group(r.st.id), r.st.grade ?? "", r.gradePct === undefined ? "" : Math.round(r.gradePct * 100), r.done, r.total, r.late, r.quizPct === undefined ? "" : Math.round(r.quizPct * 100),
    ...skills.flatMap((s) => [r.teacher[s.id] ?? "", r.self[s.id] ?? ""]), r.reviews.length,
  ]);
  download(`${course.title} - gradebook.csv`, toCsv([head, ...body]), "text/csv");
}


// —— The same tables as text, for a file made on the server (an assistant's grades_file): nothing here downloads ——

/** The class's grades as rows: what exportGrades puts in its file, and each graded card's grade after it. */
export function gradeTable(state: CourseState, rows: GradeRow[]): (string | number)[][] {
  const { course } = state;
  const skills = course.skills ?? [];
  const graded = marked(course.weeks).flatMap((w) => w.lessons.flatMap((l) => l.modules.filter((m) => m.grade).map((m) => ({ m, w }))));
  const head = ["Student", "Group", "Overall grade", "Grade %", "Cards done", "Cards total", "Late", "Quiz average %", ...skills.flatMap((s) => [`${s.name} (teacher)`, `${s.name} (self)`]), "Feedback from teachers", ...graded.map(({ m, w }) => `${w.title.split(" · ")[0]} · ${m.title}${m.grade?.weight ? ` (${m.grade.weight}%)` : ""}`)];
  const group = (id: string) => course.groups?.find((g) => g.studentIds.includes(id))?.name ?? "";
  // (As the Students tab's file: demo students left out, unless they're all there is.)
  const real = rows.filter((r) => !r.st.demo);
  const body = (real.length ? real : rows).map((r) => [
    r.st.name, group(r.st.id), r.st.grade ?? "", r.gradePct === undefined ? "" : Math.round(r.gradePct * 100), r.done, r.total, r.late, r.quizPct === undefined ? "" : Math.round(r.quizPct * 100),
    ...skills.flatMap((s) => [r.teacher[s.id] ?? "", r.self[s.id] ?? ""]), r.reviews.length,
    ...graded.map(({ m }) => r.grades.find((g) => g.m.id === m.id)?.label ?? ""),
  ]);
  return [head, ...body];
}

/** Where each student is on each card of some lessons (all of them, or one), as rows: Done, In progress, Not started,
 *  with the score on cards that score; a card a student doesn't have is left blank. */
export function progressTable(state: CourseState, rows: GradeRow[], lessonIds?: Set<string>): (string | number)[][] {
  const { course, progress } = state;
  const all = marked(course.weeks).flatMap((w) => w.lessons.filter((l) => !lessonIds || lessonIds.has(l.id)).flatMap((l) => l.modules.map((m) => ({ w, m }))));
  const group = (id: string) => course.groups?.find((g) => g.studentIds.includes(id))?.name ?? "";
  const head = ["Student", "Group", ...all.map(({ w, m }) => `${w.title.split(" · ")[0]} · ${m.title}`)];
  const body = rows.map((r) => [r.st.name + (r.st.demo ? " (demo)" : ""), group(r.st.id), ...all.map(({ m }) => {
    if (!r.has.has(m.id)) return "";
    const p = progress[r.st.id]?.[m.id];
    const s = r.scored.find((x) => x.id === m.id);
    // (As the Students tab's own file says it: a card still at "todo" is Not started.)
    return `${p?.status === "done" ? "Done" : p?.status === "doing" ? "In progress" : "Not started"}${s ? ` (${s.right}/${s.total})` : ""}`;
  })]);
  return [head, ...body];
}

/** Everyone's answers to a card's student form, as rows (the form's table on the Students tab). */
export function formTable(state: CourseState, m: Module): (string | number)[][] {
  const { course, progress } = state;
  const qs = m.form?.questions ?? [];
  const head = ["Student", "Sent", ...qs.map((q) => q.text), ...(course.skills ?? []).map((sk) => `Self-rating: ${sk.name}`)];
  const body = course.students.filter((s) => progress[s.id]?.[m.id]?.form).map((s) => {
    const p = progress[s.id][m.id];
    return [s.name + (s.demo ? " (demo)" : ""), p.form ? new Date(p.form.at).toISOString() : "", ...qs.map((q) => p.form?.answers[q.id] ?? ""), ...(course.skills ?? []).map((sk) => String(p.ratings?.[sk.id] ?? ""))];
  });
  return [head, ...body];
}
