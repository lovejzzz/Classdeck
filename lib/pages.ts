// A Page and the classmates who give feedback on it, for the server: whose pages there are on a card, what each of them
// may see, and whose feedback is whose. A page a group writes is one page (its feedback is kept with each member).
import { entryOf } from "./collab";
import { findModule, onBoard, writersHaving } from "./board";
import { docKey, givesFeedback, groupFor, version } from "./shared";
import { sharedDoc, submittedOf, writesOwn } from "./kinds";
import { db } from "./store";
import type { Course, Module, PeerNote, PeerWork, Progress, ProgressMap } from "./types";

/** The students whose one piece of work this is: the group that writes it, or just them. */
export function sharers(course: Course, m: Module, sid: string): string[] {
  const key = m.writers === "group" && sharedDoc(m) ? docKey(course, m, sid) : null;
  const who = key ? writersHaving(course, key) : [];
  return who.includes(sid) ? who : [sid];
}

/** What's on a student's page now: a group's is its live text, anyone else's what they wrote. */
export function pageText(course: Course, m: Module, sid: string, p?: Progress): string {
  const key = sharedDoc(m) ? docKey(course, m, sid) : null;
  return (key ? entryOf(course.id, key)?.md : undefined) ?? submittedOf(m, p).output ?? "";
}

/** Classmates' pages a student may see on a card, one per page (a group's once), those handed in first first. */
export function othersPages(course: Course, m: Module, me: string): { sid: string; ids: string[] }[] {
  if (!givesFeedback(m, me) || m.writers === "class") return [];
  const all = db().progress[course.id] ?? {};
  const mine = new Set(sharers(course, m, me));
  const group = m.peersIn === "group" && m.writers !== "group" ? groupFor(course, m, me) : undefined;
  if (m.peersIn === "group" && m.writers !== "group" && !group) return [];
  const seen = new Set<string>(mine);
  const out: { sid: string; ids: string[]; at: number }[] = [];
  for (const st of course.students) {
    if (seen.has(st.id) || all[st.id]?.[m.id]?.status !== "done" || !onBoard(course, st.id, m.id)) continue;
    if (group && !group.studentIds.includes(st.id)) continue;
    const ids = sharers(course, m, st.id);
    ids.forEach((id) => seen.add(id));
    out.push({ sid: st.id, ids, at: all[st.id][m.id].handedAt ?? 0 });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * A card this student didn't get, on their board only to give feedback (the card's Access lets everyone in the class
 * give feedback): once someone who has it has handed in, and only in a lesson they have.
 */
export function reviewOnly(course: Course, m: Module, sid: string, lessonShown?: boolean): boolean {
  if (!m.peersAll || m.peers !== "comment" || m.writers === "class" || m.peersIn) return false;
  if (!course.students.some((s) => s.id === sid) || onBoard(course, sid, m.id)) return false;
  if (lessonShown === false) return false;
  if (lessonShown === undefined) {
    const found = findModule(course, m.id);
    if (!found || !found.lesson.modules.some((x) => x.id !== m.id && x.type !== "group" && onBoard(course, sid, x.id))) return false;
  }
  return othersPages(course, m, sid).length > 0;
}

/** May this student see classmates' pages on this card yet? */
export const seesPages = (m: Module, p?: Progress) => !!m.peers && (m.peersNow || p?.status === "done");

/** How many more pages a student still gives feedback on before the card counts as done (never more than there are). */
export function feedbackLeft(course: Course, m: Module, me: string): number {
  if (m.peers !== "comment" || !m.peerReplies) return 0;
  const all = db().progress[course.id] ?? {};
  if (all[me]?.[m.id]?.peerMet) return 0;
  const pages = othersPages(course, m, me);
  const given = pages.filter((x) => all[x.sid][m.id].peerNotes?.some((n) => n.by === me)).length;
  return Math.max(0, Math.min(m.peerReplies, pages.length) - given);
}

const nameOf = (course: Course, sid: string) => (sid === "teacher" ? "Your teacher" : undefined) ?? course.students.find((s) => s.id === sid)?.name ?? "A classmate";

/** Notes as a student receives them: with names, and whether the page has changed since. */
export function notesFor(course: Course, notes: PeerNote[] | undefined, text: string, me: string): PeerNote[] {
  const now = version(text);
  return (notes ?? []).map(({ on, ...n }) => ({ ...n, name: nameOf(course, n.by), mine: n.by === me, stale: !!on && on !== now ? true : undefined }));
}

/** When a page was last changed after it was handed in (or posted), if it was. A group's page: its live text has. */
export function editedAt(course: Course, m: Module, sid: string, p?: Progress): number | undefined {
  const key = sharedDoc(m) ? docKey(course, m, sid) : null, e = key ? entryOf(course.id, key) : undefined;
  if (e && p?.output !== undefined && e.md.trim() !== p.output.trim()) return Math.max(p.handedAt ?? 0, e.history.at(-1)?.at ?? 0) || undefined;
  return p?.editedAt;
}

/** Everything classmates made on a card that this student may see. */
export function peerWorkFor(course: Course, m: Module, me: string): PeerWork[] {
  const all = db().progress[course.id] ?? {};
  return othersPages(course, m, me).map(({ sid, ids }) => {
    const p = all[sid][m.id], text = pageText(course, m, sid, p);
    const group = m.writers === "group" && ids.length > 1 ? groupFor(course, m, sid)?.name : undefined;
    return { studentId: sid, name: group ?? nameOf(course, sid), rich: writesOwn(m) || sharedDoc(m) || undefined, output: text, work: submittedOf(m, p).work, at: p.handedAt, edited: editedAt(course, m, sid, p), notes: m.peers === "comment" ? notesFor(course, p.peerNotes, text, me) : [] };
  });
}

/**
 * Has a student begun on this card? (Who writes it can't change then: one page can't be split, or several made one.)
 * Opening it isn't beginning, and demo students (or students no longer in the class) don't count.
 */
export function begun(course: Course, m: Module): boolean {
  const all: ProgressMap = db().progress[course.id] ?? {};
  const start = (m.start ?? "").trim();
  const real = course.students.filter((s) => !s.demo);
  if (!real.length) return false;
  if (real.some((s) => { const p = all[s.id]?.[m.id]; return !!p && (p.status === "done" || !!p.work?.length || (!!p.output?.trim() && p.output.trim() !== start)); })) return true;
  // A shared page with words on it, that a student has opened.
  if (!real.some((s) => all[s.id]?.[m.id])) return false;
  return Object.entries((db().collab[course.id] ?? {}) as Record<string, { md: string }>).some(([key, e]) => key.startsWith(`${m.id}:`) && !!e.md.trim() && e.md.trim() !== start);
}

/** Who writes a card, as it was, put back on any card in these where students have begun and it was changed. */
export function keepWriters(course: Course, modules: Module[]): number {
  let n = 0;
  for (const m of modules) {
    const was = findModule(course, m.id)?.mod;
    if (!was || was.kind !== "answer" || m.kind !== "answer" || (was.writers ?? "") === (m.writers ?? "") || !begun(course, was)) continue;
    m.writers = was.writers;
    n++;
  }
  return n;
}
