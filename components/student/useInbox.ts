"use client";

import { dueAt, isFinished, isMeeting, scoredOf } from "@/lib/grading";
import { useEffect, useState } from "react";
import type { Note } from "../NotificationCenter";
import type { Course, Nudge, Post, Progress, CourseState } from "@/lib/types";
import { mentionsIn, plainText } from "@/lib/markdown";

// 学生端的通知：老师给你加了新卡片、换了今天的课。
// 在浏览器里记住上次看到的模块，和这次对比。这只是给这台设备的便利，丢了也不影响学习。

interface Saved {
  known: string[];
  lesson: string;
  notes: Note[];
  seenAt: number;
}

export function useInbox(course: Course | undefined, studentId: string, progress?: Record<string, Progress>, nudges: Nudge[] = [], posts: Post[] = [], peerWork: CourseState["peerWork"] = {}) {
  const key = course ? `inbox:v2:${course.id}:${studentId}` : "";
  const [saved, setSaved] = useState<Saved | null>(null);
  // (When the page opened: due reminders are worked out from it.)
  const [now] = useState(() => Date.now());

  useEffect(() => {
    if (!course) return;
    let prev: Saved | null = null;
    try {
      prev = JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {}
    const lessons = course.weeks.flatMap((w) => w.lessons);
    const all = lessons.flatMap((l) => l.modules.map((m) => ({ m, l })));
    const now = Date.now();
    let next: Saved;
    // If most of what we remembered no longer exists, the course was reset or replaced:
    // start over quietly instead of announcing every card as new.
    const ids = new Set(all.map((x) => x.m.id));
    const stillThere = prev ? prev.known.filter((id) => ids.has(id)).length : 0;
    if (prev && prev.known.length > 0 && stillThere < prev.known.length / 2) prev = null;
    if (!prev) {
      // First visit on this device: teacher feedback and reminders from the past week still count as new.
      next = { known: all.map((x) => x.m.id), lesson: course.currentLessonId, notes: [], seenAt: now - 7 * 86400000 };
    } else {
      const known = new Set(prev.known);
      // A whole lesson or week that just opened is one note, not one for each of its cards.
      const whole = (l: (typeof lessons)[number]) => !!l.opened && !all.some((x) => x.l.opened?.id === l.opened!.id && known.has(x.m.id));
      const fresh: Note[] = all
        .filter((x) => !known.has(x.m.id) && !whole(x.l))
        .map((x) => ({
          id: `m:${x.m.id}`, card: x.m.id, at: now, group: x.l.id, groupLabel: x.l.title, source: x.l.title,
          icon: x.m.type, title: x.m.dealtFor === "vote" ? "Your vote opened a new card" : x.m.dealtFor ? "Your answer opened a new card" : "Your teacher added a card", text: x.m.title,
        }));
      for (const l of lessons) if (whole(l) && l.modules.length && !fresh.some((f) => f.group === l.opened!.id))
        fresh.push({ id: `m:${l.modules[0].id}`, at: now, group: l.opened!.id, groupLabel: l.opened!.title, source: l.opened!.title, icon: "layers", title: `${l.opened!.title.split(" · ")[0]} is open`, text: l.opened!.title.split(" · ").slice(1).join(" · ") || (() => { const n = lessons.filter((x) => x.opened?.id === l.opened!.id).reduce((k, x) => k + x.modules.length, 0); return `${n} card${n === 1 ? "" : "s"}`; })() });
      if (prev.lesson !== course.currentLessonId) {
        const l = lessons.find((x) => x.id === course.currentLessonId);
        fresh.push({ id: `l:${course.currentLessonId}:${now}`, at: now, group: "lesson", groupLabel: "Course", source: "Course", icon: "layers", title: "Today’s lesson changed", text: l?.title ?? "" });
      }
      // A card a note was about that's gone now (the teacher removed it): the note stops counting as unread, for good
      // (if the card comes back from the Trash, the note is normal again but isn't new news).
      let hushed = false;
      const kept = prev.notes.map((n) => {
        const c = cardOfNote(n);
        if (!c || ids.has(c) || n.quiet) return n;
        hushed = true;
        return { ...n, quiet: true };
      });
      if (fresh.length === 0 && !hushed) return;
      const notes = [...fresh, ...kept].slice(0, 30);
      // (A removed card a note is about stays known: back from the Trash, it isn't announced as new.)
      const knownNow = new Set([...all.map((x) => x.m.id), ...notes.map(cardOfNote).filter((c): c is string => !!c)]);
      next = { known: [...knownNow], lesson: course.currentLessonId, notes, seenAt: prev.seenAt };
    }
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 与浏览器存储同步
    setSaved(next);
  }, [course, key]);

  useEffect(() => {
    if (!key) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 首次读取浏览器存储
      setSaved(JSON.parse(localStorage.getItem(key) ?? "null"));
    } catch {}
  }, [key]);

  // Teacher feedback comes straight from the server, so it shows on every device.
  const reviews: Note[] = [];
  if (course && progress) {
    for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) {
      const done = progress[m.id]?.checkedAt;
      if (done) reviews.push({ id: `c:${m.id}:${done}`, at: done, group: l.id, groupLabel: l.title, source: l.title, icon: "check", title: "Your teacher checked your answers", text: `${m.title}: ${progress[m.id]?.score ?? 0} of ${scoredOf(m, progress[m.id]).length} right` });
      // An answer the teacher counted as right (a spelling the card didn't accept).
      for (const [qid, c] of Object.entries(progress[m.id]?.counted ?? {})) {
        const said = progress[m.id]?.firstSaid?.[qid] ?? progress[m.id]?.answers?.[qid];
        reviews.push({ id: `k:${m.id}:${qid}:${c.at}`, at: c.at, group: l.id, groupLabel: l.title, source: l.title, icon: "check", title: "Your teacher counted your answer as right", text: `${m.title}: “${String(said ?? "")}”` });
      }
      // A group the teacher put them in (a sign-up).
      const pl = progress[m.id]?.placed;
      if (pl && m.signup) reviews.push({ id: `g:${m.id}:${pl.at}`, at: pl.at, group: l.id, groupLabel: l.title, source: l.title, icon: "groups", title: `Your teacher put you in ${m.questions?.[0]?.options[pl.option] ?? "a group"}`, text: m.title });
      // AI feedback on their work, once it's ready (it comes a little after they hand in, when they've often moved on).
      const ai = progress[m.id]?.ai;
      if (ai?.state === "done" && ai.at) reviews.push({ id: `a:${m.id}:${ai.at}`, at: ai.at, group: l.id, groupLabel: l.title, source: l.title, icon: "sparkles", title: ai.by?.name ? `Feedback from ${ai.by.name}` : "AI feedback is ready", text: m.title });
      const r = progress[m.id]?.review;
      if (!r) continue;
      reviews.push({
        id: `r:${m.id}:${r.at}`, at: r.at, group: l.id, groupLabel: l.title, source: l.title, icon: r.verdict === "revise" ? "reset" : "check",
        title: r.verdict === "revise" ? "Your teacher asked for a revision" : "Feedback from your teacher", text: r.text ? `${m.title}: ${r.text}` : m.title,
      });
    }
  }
  // Reminders, said by themselves (each once): a card not done yet is due tomorrow (from the start of the day before),
  // or is overdue (from just after its due date). A meeting's date isn't a deadline; an optional card isn't nagged about.
  // (Overdue only for a week after, and not for what was due before they joined: no pile of old ones at once.)
  if (course && progress) {
    const joined = course.students.find((s) => s.id === studentId)?.joinedAt ?? 0;
    for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) {
      if (!m.due || m.optional || m.type === "group" || isMeeting(m) || isFinished(m, progress[m.id])) continue;
      const end = dueAt(m.due);
      if (end < joined || now - end > 7 * 86400000) continue;
      // (The due day starts at midnight before its deadline; the day before starts a day earlier. Each is said once.)
      const day = new Date(end - 1).setHours(0, 0, 0, 0), eve = new Date(day - 43200000).setHours(0, 0, 0, 0);
      if (now >= end) reviews.push({ id: `d:${m.id}:late`, at: end + 1000, group: l.id, groupLabel: l.title, source: "Reminder", icon: "clock", title: "Overdue", text: `“${m.title}” was due ${new Date(end).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}` });
      else if (now >= day) reviews.push({ id: `d:${m.id}:today`, at: day, group: l.id, groupLabel: l.title, source: "Reminder", icon: "clock", title: "Due today", text: `“${m.title}” is due today` });
      else if (now >= eve) reviews.push({ id: `d:${m.id}:soon`, at: eve, group: l.id, groupLabel: l.title, source: "Reminder", icon: "clock", title: "Due tomorrow", text: `“${m.title}” is due tomorrow` });
    }
  }
  // The teacher's reminders and messages (not the student's own messages to them).
  for (const n of nudges) if (!n.from) reviews.push({ id: `n:${n.id}`, at: n.at, group: "teacher", groupLabel: "Your teacher", source: n.moduleId ? "Reminder" : "Message", icon: "message", title: "From your teacher", text: n.text });
  // Replies in discussions: to your posts, and to your replies.
  const nameOf = (id: string) => (id === "teacher" ? "Your teacher" : course?.students.find((s) => s.id === id)?.name ?? "A classmate");
  const cardTitle = (id: string) => course?.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).find((m) => m.id === id)?.title ?? "A discussion";
  const gist = (t: string) => { const words = plainText(t).replace(/\s+/g, " ").trim(); return words ? (words.length > 140 ? `${words.slice(0, 140)}…` : words) : "A recording or a file"; };
  for (const p of posts) {
    const mine = p.mine || p.studentId === studentId;
    // Someone @mentioned you, in a post or a reply.
    if (!mine && mentionsIn(p.text).includes(studentId)) reviews.push({ id: `m:${p.moduleId}#${p.id}`, at: p.createdAt, group: p.moduleId, groupLabel: cardTitle(p.moduleId), source: cardTitle(p.moduleId), icon: "message", title: `${p.studentId ? nameOf(p.studentId) : "A classmate"} mentioned you`, text: gist(p.text) });
    for (const c of p.comments ?? []) {
      if (c.from === studentId || !mentionsIn(c.text).includes(studentId)) continue;
      reviews.push({ id: `m:${p.moduleId}#${c.id}`, at: c.at, group: p.moduleId, groupLabel: cardTitle(p.moduleId), source: cardTitle(p.moduleId), icon: "message", title: `${nameOf(c.from)} mentioned you`, text: gist(c.text) });
    }
    for (const c of p.comments ?? []) {
      if (c.from === studentId || mentionsIn(c.text).includes(studentId)) continue;
      const toMyReply = c.replyTo && p.comments?.find((x) => x.id === c.replyTo)?.from === studentId;
      if (!(toMyReply || (mine && !c.replyTo))) continue;
      const words = plainText(c.text).replace(/\s+/g, " ").trim();
      reviews.push({ id: `m:${p.moduleId}#${c.id}`, at: c.at, group: p.moduleId, groupLabel: cardTitle(p.moduleId), source: cardTitle(p.moduleId), icon: "message",
        title: `${nameOf(c.from)} replied to your ${toMyReply ? "reply" : "post"}`, text: words ? (words.length > 140 ? `${words.slice(0, 140)}…` : words) : "A recording or a file" });
    }
  }
  // Feedback on your page, and answers to feedback you gave (on anyone's page).
  const pages = [
    ...Object.entries(progress ?? {}).map(([id, p]) => ({ id, notes: p.peerNotes ?? [], mine: true })),
    ...Object.entries(peerWork).flatMap(([id, list]) => list.map((w) => ({ id, notes: w.notes, mine: false }))),
  ];
  for (const pg of pages) for (const n of pg.notes) {
    if (n.by === studentId) continue;
    // (The teacher's reply that is their feedback is already there, as feedback from the teacher: not twice.)
    if (pg.mine && n.by === "teacher" && progress?.[pg.id]?.review?.thread === n.id) continue;
    const toMine = !!n.replyTo && pg.notes.find((x) => x.id === n.replyTo)?.by === studentId;
    if (!toMine && !pg.mine) continue;
    reviews.push({ id: `m:${pg.id}#${n.id}`, at: n.at, group: pg.id, groupLabel: cardTitle(pg.id), source: cardTitle(pg.id), icon: "message",
      title: `${n.name ?? "A classmate"} ${toMine ? "answered your feedback" : n.replyTo ? "answered on your page" : "gave feedback on your page"}`, text: gist(n.text) });
  }
  // A note about a card that's been removed since: shown grayed, saying so (and that their work is kept, if they had any).
  const cardIds = new Set(course?.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))) ?? []);
  const asNow = (n: Note): Note => {
    const c = cardOfNote(n);
    if (!c || !course || cardIds.has(c)) return n;
    const p = progress?.[c];
    // (Only opening it isn't work.)
    const worked = !!p && (p.status === "done" || !!p.handedAt || !!p.output?.trim() || !!p.work?.length || !!Object.keys(p.answers ?? {}).length);
    return { ...n, gone: `Removed by your teacher${worked ? " · your work on it is kept" : ""}` };
  };
  const unread = [...(saved?.notes ?? []).map(asNow), ...reviews].filter((n) => n.at > (saved?.seenAt ?? 0)).sort((a, b) => b.at - a.at);
  function clear() {
    if (!saved) return;
    const next = { ...saved, seenAt: Date.now() };
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
    setSaved(next);
  }
  // Cards that appeared since the last visit (added by the teacher, or dealt): marked New on the board until opened.
  const newCards = new Set(unread.filter((n) => n.id.startsWith("m:") && !n.id.includes("#") && !n.gone && !n.quiet).map((n) => n.id.slice(2)));
  return { notes: unread, clear, newCards };
}

/** The card a note is about, if it's about one card (notes kept from before say it in their id). A lesson or week that
 *  opened isn't about its first card, though its id names it. */
function cardOfNote(n: Note): string | undefined {
  if (n.card) return n.card;
  return n.id.startsWith("m:") && !n.id.includes("#") && n.icon !== "layers" ? n.id.slice(2) : undefined;
}
