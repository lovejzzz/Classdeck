import { cloneLesson } from "./clone";
import { uid } from "./profile";
import { fromPreset } from "./profile";
import { db, idTaken } from "./store";
import { randomCode } from "./uploads";
import { DEFAULT_LEVELS } from "./skillsets";
import { kindWeeks } from "./kinds";
import { quizWeeks } from "./quizgroups";
import { syncSignup } from "./shared";
import type { Course, Module, Week } from "./types";
import starter from "./questhand101.json";

/**
 * Make a course for a teacher from its weeks, with a fresh id and class code, and put it in the store (the caller
 * saves). Shared by New course and by the starter course every new teacher gets.
 */
export function makeCourse(ownerId: string, title: string, weeks: Week[], extra: Partial<Course> = {}): Course {
  const d = db();
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24).replace(/-+$/, "") || "course";
  let id = slug;
  // (Not any id already in use: a title can be anything, even a teacher's account id.)
  while (idTaken(id)) id = `${slug}-${randomCode(4).toLowerCase()}`;
  const codes = new Set(Object.values(d.courses).map((c) => c.joinCode));
  let code = "";
  do code = randomCode(6); while (codes.has(code));
  quizWeeks(weeks);
  kindWeeks(weeks);
  const course: Course = {
    id,
    ownerId,
    title,
    createdAt: Date.now(),
    joinCode: code,
    // A new class list is empty, so students who scan the code add themselves and the teacher lets them in.
    access: { joinOpen: true, selfJoin: "approve" },
    profile: { ...fromPreset("secondary"), preset: "custom", horizon: "term" },
    students: [],
    skills: [],
    levels: DEFAULT_LEVELS,
    // No groups to start: groups are made on the cards that need them.
    groups: [],
    currentLessonId: weeks[0].lessons[0].id,
    enabledConnectors: ["wikipedia", "dictionary", "ai"],
    weeks,
    ...extra,
  };
  d.courses[id] = course;
  d.progress[id] = {};
  d.posts[id] = [];
  d.toolLog[id] = [];
  d.events[id] = [];
  d.choices[id] = {};
  return course;
}

type StarterLesson = { title: string; goal?: string; pack?: string; opening?: string; modules: Module[]; };
type Starter = { title: string; subtitle?: string; weeks: { title: string; lessons: StarterLesson[] }[] };

/**
 * Questhand 101, the short course on Questhand made in Questhand, as a new course for a teacher: every new teacher
 * account starts with one, to take as a student (Student View) and to look at as an example. Fresh ids throughout.
 */
export function giveStarterCourse(ownerId: string): Course {
  const s = starter as unknown as Starter;
  // One id map for the whole course, so an answer in Week 1 that deals a card in Week 2 deals the copy of it.
  const ids = new Map<string, string>();
  for (const w of s.weeks) for (const l of w.lessons) for (const m of l.modules) ids.set(m.id, uid("m-"));
  const weeks = s.weeks.map((w): Week => ({
    id: uid("w-"),
    title: w.title,
    lessons: w.lessons.map((l) => cloneLesson({ id: "", title: l.title, ...(l.goal ? { goal: l.goal } : {}), ...(l.pack ? { pack: l.pack } : {}), ...(l.opening ? { opening: l.opening } : {}), modules: l.modules, branches: {} }, undefined, ids)),
  }));
  const course = makeCourse(ownerId, s.title, weeks, { subtitle: s.subtitle });
  // A sign-up poll's groups exist from the start, so cards that use them (or go to one of them) find them.
  for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) syncSignup(course, m);
  return course;
}
