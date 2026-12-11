import { canTeach, getSession, teacherOf, throttled } from "@/lib/auth";
import { uid } from "@/lib/profile";
import { db, save, type Letter, type SavedCard, type User } from "@/lib/store";
import { verified } from "@/lib/verify";
import { info, MAX_TEMPLATES } from "@/lib/mytemplates";
import { deliverPending } from "@/lib/pending";
import { sendShareInvite, takeAllowance } from "@/lib/mail";
import { publicOrigin } from "@/lib/origin";
import { size } from "@/lib/templatesize";
import { coverOf } from "@/lib/coverlib";
import type { Course, DirectMessage, Nudge } from "@/lib/types";

// The inbox: the account's conversations, one per person. A conversation with someone you share a course with also
// holds what you wrote each other in that course (each message says which course); anything written from the inbox
// is a message between the two accounts. People without an account yet (students added by name) stay a course
// conversation, as before.
//   GET  /api/inbox                         → { threads, contacts, unread }
//   GET  /api/inbox?person=<userId>         → { messages } with that person (course ones tagged)
//   GET  /api/inbox?find=<email>            → { person } a confirmed account by its exact address (you confirmed too)
//   GET  /api/inbox?course=&me=&with=       → { messages } of one course conversation (pages inside a course)
//   POST { action: "send", person, text, share? }  ·  { action: "read", person }  ·  { action: "addTemplate", letter }
//   POST { action: "send" | "read", course, me, with, text }   (inside a course)
//   GET  /api/inbox?packs=1                 → { packs } cards sent to you sealed in a pack, not opened yet
//   GET  /api/inbox?boxes=1                 → { boxes } templates sent to you, not added or read yet (they arrive in a box)
//   POST { action: "pack", person, card, text }  ·  { action: "keepPack", letter }   (a saved card, sent in a pack)

type Msg = { id: string; text: string; at: number; mine: boolean; read: boolean; course?: { id: string; title: string }; share?: unknown; added?: string | null; letter?: string };
type Thread = {
  key: string; kind: "person" | "course"; name: string; context: string; courses: { id: string; title: string }[]; last?: Msg; unread: number; /** Of those, in each course (a letter between courses in none). */ unreadIn?: Record<string, number>;
  person?: string; email?: string; course?: string; me?: string; with?: string;
};
type Contact = Omit<Thread, "last" | "unread">;

const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });
const peersOk = (c: Course) => c.peerMessages !== false;
const teacherName = (c: Course) => (c.ownerId ? db().users[c.ownerId]?.name : undefined) ?? "Your teacher";
const pairKey = (a: string, b: string) => [a, b].sort().join("~");
/** As many saved cards as an account keeps (the Library's own limit). */
const MAX_CARDS = 60;

/** Who the account is in a course: "teacher", its student id, or both. */
function seatOf(session: ReturnType<typeof getSession>, c: Course): string[] {
  const out: string[] = [];
  if (c.id !== "demo" && canTeach(session, c)) out.push("teacher");
  const u = teacherOf(session);
  const st = u ? c.students.find((s) => s.userId === u.id) : session?.kind === "student" && session.courseId === c.id ? c.students.find((s) => s.id === session.studentId) : undefined;
  if (st) out.push(st.id);
  return out;
}

/** One course conversation's messages, from `me`'s side. */
function courseMessages(c: Course, me: string, other: string): Msg[] {
  const d = db();
  if (me === "teacher" || other === "teacher") {
    const sid = me === "teacher" ? other : me;
    return (d.nudges[c.id] ?? []).filter((n: Nudge) => n.studentId === sid).map((n) => {
      const byStudent = n.from === "student";
      return { id: n.id, text: n.text, at: n.at, mine: me === "teacher" ? !byStudent : byStudent, read: !!n.read };
    });
  }
  return (d.dms[c.id] ?? []).filter((m) => (m.from === me && m.to === other) || (m.from === other && m.to === me))
    .map((m) => ({ id: m.id, text: m.text, at: m.at, mine: m.from === me, read: !!m.read }));
}

function markCourseRead(c: Course, me: string, other: string) {
  const d = db();
  if (me === "teacher" || other === "teacher") {
    const sid = me === "teacher" ? other : me;
    for (const n of d.nudges[c.id] ?? []) if (n.studentId === sid && (me === "teacher" ? n.from === "student" : !n.from)) n.read = true;
  } else for (const m of d.dms[c.id] ?? []) if (m.from === other && m.to === me) m.read = true;
}

/** A message in a course conversation: to or from the teacher's side (nudges), or between classmates (dms). */
function writeCourse(c: Course, seat: string, other: string, text: string) {
  const d = db();
  if (seat === "teacher" || other === "teacher") {
    const list = (d.nudges[c.id] ??= []);
    list.push({ id: uid("n-"), studentId: seat === "teacher" ? other : seat, text, at: Date.now(), ...(seat === "teacher" ? {} : { from: "student" as const }) });
    if (list.length > 3000) list.splice(0, list.length - 3000);
  } else {
    const list = (d.dms[c.id] ??= []);
    list.push({ id: uid("dm-"), from: seat, to: other, text, at: Date.now() } satisfies DirectMessage);
    if (list.length > 5000) list.splice(0, list.length - 5000);
  }
}

function allowed(c: Course, me: string, other: string): string | null {
  if (me === other) return "That's you";
  if (other !== "teacher" && !c.students.some((s) => s.id === other)) return "No such student";
  if (me !== "teacher" && other !== "teacher" && !peersOk(c)) return "Your teacher has turned off messages between students in this class";
  return null;
}

/**
 * Every course conversation the account has, with who's on the other side: their account (if they have one), their
 * name, and how you know them ("Student", "Teacher", "Classmate" in that course).
 */
function coursePairs(session: ReturnType<typeof getSession>) {
  const d = db();
  const out: { c: Course; me: string; other: string; account?: string; name: string; role: "Student" | "Teacher" | "Classmate"; canWrite: boolean }[] = [];
  for (const c of Object.values(d.courses)) {
    if (c.sample || c.sandbox) continue;
    for (const me of seatOf(session, c)) {
      const others = me === "teacher" ? c.students.map((s) => s.id) : ["teacher", ...c.students.filter((s) => s.id !== me).map((s) => s.id)];
      for (const other of others) {
        const st = other === "teacher" ? undefined : c.students.find((s) => s.id === other);
        out.push({
          c, me, other,
          account: other === "teacher" ? c.ownerId : st?.userId,
          name: other === "teacher" ? teacherName(c) : st?.name ?? "Student",
          role: other === "teacher" ? "Teacher" : me === "teacher" ? "Student" : "Classmate",
          canWrite: !allowed(c, me, other),
        });
      }
    }
  }
  return out;
}

/** The template a message carries, for the reader: drawn small, and whether they've added it. */
function shareView(l: Letter, light: boolean) {
  const s = l.share ? db().shares[l.share] : undefined;
  if (!s) return null;
  // The list only needs its name; a conversation draws it. Which course it came from stays with the sender.
  if (light) return { name: s.template.name };
  const { from: _from, ...rest } = info(s.template); // eslint-disable-line @typescript-eslint/no-unused-vars
  return rest;
}

/** A card sent in a pack reads, in the conversation, as what it is (the pack itself is opened over the page). */
const packText = (l: Letter, me: string) => `${l.from === me ? "You sent" : "Sent you"} a card: “${l.pack!.card.name}”${l.text ? `\n${l.text}` : ""}`;

function letterMsgs(me: string, other: string, light = false): Msg[] {
  return (db().letters[pairKey(me, other)] ?? []).map((l) => ({ id: l.id, letter: l.id, text: l.pack ? packText(l, me) : l.text, at: l.at, mine: l.from === me, read: !!l.read, ...(l.share ? { share: shareView(l, light), added: l.from === me ? null : l.added ?? null } : {}) }));
}

/** The packs waiting for an account: sent to it, not opened yet, oldest first. */
function packsFor(me: User) {
  const d = db(), out: { letter: string; from: string; text: string; at: number; card: { name: string; module: unknown; count: number } }[] = [];
  for (const [k, list] of Object.entries(d.letters)) {
    if (!k.split("~").includes(me.id)) continue;
    for (const l of list) if (l.pack && !l.pack.kept && l.from !== me.id) out.push({ letter: l.id, from: nameOf(d.users[l.from]), text: l.text, at: l.at, card: { name: l.pack.card.name, module: l.pack.card.module, count: l.pack.card.set?.modules.length ?? 1 } });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Templates sent to an account that arrive over the page in a box: not added yet, and the letter not read yet
 *  (opened in the Inbox, it's there to add instead). Oldest first. */
function boxesFor(me: User) {
  const d = db(), out: { letter: string; from: string; text: string; at: number; template: ReturnType<typeof info> }[] = [];
  for (const [k, list] of Object.entries(d.letters)) {
    if (!k.split("~").includes(me.id)) continue;
    for (const l of list) {
      const s = l.share && !l.added && !l.read && l.from !== me.id ? d.shares[l.share] : undefined;
      if (s) out.push({ letter: l.id, from: nameOf(d.users[l.from]), text: l.text, at: l.at, template: { ...info(s.template), from: undefined } });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

const nameOf = (u?: User) => u?.name ?? "Someone";

/** The trash keeps a conversation for 30 days; after that it's as if it were deleted for good. */
const TRASH_DAYS = 30;
/**
 * What the account deleted from a conversation (only from its own inbox; the other side keeps theirs): messages up to
 * `trash` wait in the trash, messages up to `gone` are deleted for good. A new message brings the conversation back.
 */
function hiddenOf(u: User, key: string): { trash: number; gone: number } {
  const h = u.inboxHidden?.[key];
  if (!h) return { trash: 0, gone: 0 };
  const trash = h.trash ?? 0;
  const expired = trash && Date.now() - (h.binnedAt ?? trash) > TRASH_DAYS * 86400_000;
  return { trash: expired ? 0 : trash, gone: Math.max(h.gone ?? 0, expired ? trash : 0) };
}

export async function GET(request: Request) {
  const session = getSession(request);
  if (!session) return fail("Sign in first", 401);
  const d = db();
  d.letters ??= {}; d.shares ??= {}; d.pending ??= {};
  const me = teacherOf(session);
  // Templates sent to this address before it had a (confirmed) account arrive now.
  if (me) deliverPending(me);
  const q = new URL(request.url).searchParams;

  if (q.get("course")) {
    const c = d.courses[q.get("course")!];
    const seat = q.get("me") ?? "", other = q.get("with") ?? "";
    if (!c || !seatOf(session, c).includes(seat)) return fail("Not your conversation", 403);
    const why = allowed(c, seat, other);
    if (why) return fail(why, 403);
    return Response.json({ messages: courseMessages(c, seat, other).sort((a, b) => a.at - b.at) });
  }

  if (q.get("packs") !== null) return Response.json({ packs: me ? packsFor(me) : [] });
  if (q.get("boxes") !== null) return Response.json({ boxes: me ? boxesFor(me) : [] });

  if (q.get("find") !== null) {
    // A confirmed account by its exact address (both of you confirmed): a name search never lists strangers.
    if (!me) return fail("Sign in first", 401);
    if (!verified(me)) return fail("Confirm your email first (Settings), then you can write to anyone by theirs.", 403);
    if (throttled(`find:${me.id}`, 60, 10 * 60_000)) return fail("Too many look-ups. Try again in a few minutes.", 429);
    const email = String(q.get("find")).trim().toLowerCase();
    const u = Object.values(d.users).find((x) => x.email === email);
    if (!u || u.id === me.id || !verified(u)) return Response.json({ person: null });
    return Response.json({ person: { person: u.id, name: u.name, email: u.email } });
  }

  if (q.get("person")) {
    if (!me) return fail("Sign in first", 401);
    const other = q.get("person")!;
    const msgs: Msg[] = letterMsgs(me.id, other);
    for (const p of coursePairs(session)) if (p.account === other) msgs.push(...courseMessages(p.c, p.me, p.other).map((m) => ({ ...m, course: { id: p.c.id, title: p.c.title } })));
    const h = hiddenOf(me, `p:${other}`);
    return Response.json({ messages: msgs.filter((m) => m.at > h.gone).sort((a, b) => a.at - b.at), trashed: h.trash > h.gone && !msgs.some((m) => m.at > h.trash) });
  }

  // The list: one thread per person (course history and letters together), and who you can write to.
  const people = new Map<string, Thread>();
  const legacy: Thread[] = [];
  const contacts: Contact[] = [];
  const lastOf = (ms: Msg[]) => (ms.length ? ms.reduce((a, b) => (b.at > a.at ? b : a)) : undefined);
  // Every thread's messages, gathered first: what's in the inbox and what's in the trash depends on when it was deleted.
  const bag = new Map<string, Msg[]>();
  const add = (key: string, ms: Msg[]) => bag.set(key, [...(bag.get(key) ?? []), ...ms]);
  const person = (id: string): Thread | undefined => {
    if (!me || id === me.id || !d.users[id]) return undefined;
    let t = people.get(id);
    // Their email is shown only to someone who has it anyway (their teacher, their student, someone they've written to
    // by email), never to a classmate.
    if (!t) { t = { key: `p:${id}`, kind: "person", person: id, name: nameOf(d.users[id]), context: "", courses: [], unread: 0 }; people.set(id, t); }
    return t;
  };
  const showEmail = (t: Thread) => { if (t.person && d.users[t.person]) t.email = d.users[t.person].email; };
  const roleIn = new Map<string, string[]>();
  for (const p of coursePairs(session)) {
    const ms = courseMessages(p.c, p.me, p.other);
    const t = p.account ? person(p.account) : undefined;
    if (t) {
      if (p.role !== "Classmate") showEmail(t);
      if (!t.courses.some((x) => x.id === p.c.id)) t.courses.push({ id: p.c.id, title: p.c.title });
      // How you know them, in every course you share: "Teacher · Classmate · 2 courses" (not just the first course's).
      const rs = (roleIn.get(t.key) ?? roleIn.set(t.key, []).get(t.key)!);
      if (!rs.includes(p.role)) rs.push(p.role);
      t.context = t.courses.length === 1 ? `${p.role} · ${p.c.title}` : `${rs.join(" · ")} · ${t.courses.length} courses`;
      add(t.key, ms.map((m) => ({ ...m, course: { id: p.c.id, title: p.c.title } })));
      if (p.canWrite && !contacts.some((x) => x.person === t.person)) contacts.push({ key: t.key, kind: "person", person: t.person, name: t.name, context: "", courses: [] });
    } else {
      // No account on the other side yet (a student added by name): the course conversation, as before.
      const base = { key: `c:${p.c.id}:${p.me}:${p.other}`, kind: "course" as const, course: p.c.id, me: p.me, with: p.other, name: p.name, context: `${p.role} · ${p.c.title}`, courses: [{ id: p.c.id, title: p.c.title }] };
      if (p.canWrite) contacts.push(base);
      if (ms.length) { legacy.push({ ...base, unread: 0 }); add(base.key, ms); }
    }
  }
  if (me) {
    // Someone known only as a classmate keeps their email to themselves, even once a letter passes between them.
    const roles = new Map<string, Set<string>>();
    for (const p of coursePairs(session)) if (p.account) (roles.get(p.account) ?? roles.set(p.account, new Set()).get(p.account)!).add(p.role);
    const onlyClassmate = (id: string) => { const r = roles.get(id); return !!r && [...r].every((x) => x === "Classmate"); };
    for (const k of Object.keys(d.letters)) {
      const [a, b] = k.split("~");
      if (a !== me.id && b !== me.id) continue;
      const t = person(a === me.id ? b : a);
      if (!t) continue;
      if (!onlyClassmate(a === me.id ? b : a)) showEmail(t);
      add(t.key, letterMsgs(me.id, t.person!, true));
    }
  }
  // Contacts carry the same context line as their thread.
  for (const c of contacts) { const t = c.person ? people.get(c.person) : undefined; if (t) { c.context = t.context; c.courses = t.courses; if (t.email) c.email = t.email; } }
  // In the inbox: what came after it was deleted. In the trash: what was deleted (not for good), newest first.
  const threads: Thread[] = [], trash: Thread[] = [];
  for (const t of [...people.values(), ...legacy]) {
    const ms = bag.get(t.key) ?? [];
    const h = me ? hiddenOf(me, t.key) : { trash: 0, gone: 0 };
    const live = ms.filter((m) => m.at > Math.max(h.trash, h.gone));
    const binned = ms.filter((m) => m.at > h.gone && m.at <= h.trash);
    if (live.length) { const un = live.filter((m) => !m.mine && !m.read); const unreadIn: Record<string, number> = {}; for (const m of un) if (m.course) unreadIn[m.course.id] = (unreadIn[m.course.id] ?? 0) + 1; threads.push({ ...t, last: lastOf(live), unread: un.length, unreadIn }); }
    else if (binned.length) trash.push({ ...t, last: lastOf(binned), unread: 0 });
  }
  threads.sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));
  trash.sort((a, b) => (b.last?.at ?? 0) - (a.last?.at ?? 0));
  // Every course they're in, and as whom (a teacher may be a student in someone else's course): the Inbox lists them.
  const mine: { id: string; title: string; as: "teacher" | "student" }[] = [];
  for (const c of Object.values(d.courses)) {
    if (c.sample || c.sandbox) continue;
    const seats = seatOf(session, c);
    if (seats.length) mine.push({ id: c.id, title: c.title, as: seats.includes("teacher") ? "teacher" : "student" });
  }
  return Response.json({ threads, trash, contacts, courses: mine, unread: threads.reduce((n, t) => n + t.unread, 0), verified: me ? verified(me) : false });
}

export async function POST(request: Request) {
  const session = getSession(request);
  if (!session) return fail("Sign in first", 401);
  const body = await request.json().catch(() => ({}));
  const d = db();
  d.letters ??= {}; d.shares ??= {}; d.pending ??= {};
  const me = teacherOf(session);

  if (["trash", "restore", "forget", "emptyTrash"].includes(body.action)) {
    // Deleting is for this account's inbox only. "trash" moves a conversation (as it is now) to the trash; "restore"
    // brings it back; "forget" deletes it for good; "emptyTrash" does that to everything in the trash.
    if (!me) return fail("Sign in first", 401);
    const all = (me.inboxHidden ??= {});
    const now = Date.now();
    if (body.action === "emptyTrash") {
      for (const [k, h] of Object.entries(all)) if (h.trash && (h.trash > (h.gone ?? 0))) all[k] = { gone: h.trash };
    } else {
      const key = String(body.key ?? "");
      if (!/^(p:u-|c:)/.test(key)) return fail("Which conversation?");
      const h = all[key] ?? {};
      if (body.action === "trash") all[key] = { ...h, trash: now, binnedAt: now };
      else if (body.action === "restore") all[key] = { gone: h.gone };
      else all[key] = { gone: Math.max(h.gone ?? 0, h.trash ?? 0, body.everything ? now : 0) };
      if (!all[key].trash && !all[key].gone) delete all[key];
    }
    save();
    return Response.json({ ok: true });
  }

  if (body.action === "invite") {
    // A template to an address with no confirmed account: kept for it, and (once a day per sender at most) an email
    // inviting them to join. An address that is someone's confirmed account just gets the message.
    if (!me) return fail("Sign in first", 401);
    if (!verified(me)) return fail("Confirm your email first (Settings), then you can send to anyone by theirs.", 403);
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return fail("That isn’t an email address");
    if (email === me.email) return fail("That’s your own address");
    const shareId = String(body.share ?? "");
    const sh = d.shares[shareId];
    if (!sh || sh.by !== me.id) return fail("That template isn’t yours to send");
    if (throttled(`invite-share:${me.id}`, 60, 60 * 60_000)) return fail("Too many invitations. Try again later.", 429);
    const text = String(body.text ?? "").trim().slice(0, 2000);
    const them = Object.values(d.users).find((u) => u.email === email);
    if (them && verified(them)) {
      const key = pairKey(me.id, them.id);
      (d.letters[key] ??= []).push({ id: uid("lt-"), from: me.id, text, at: Date.now(), share: shareId });
      save(key);
      return Response.json({ ok: true, delivered: true });
    }
    const list = (d.pending[email] ??= []);
    if (list.length >= 50) return fail("That address has a lot of templates waiting already");
    const recent = list.some((x) => x.from === me.id && x.emailed && Date.now() - x.emailed < 24 * 60 * 60_000);
    const item = { from: me.id, share: shareId, text, at: Date.now() } as (typeof list)[number];
    let emailed = false;
    if (!recent && takeAllowance(me.id, 1)) {
      const o = info(sh.template).outline;
      emailed = await sendShareInvite(email, { from: me.name, name: sh.template.name, size: size(o), note: text, rows: o.rows, link: `${publicOrigin(request)}/?shared=1` });
      if (emailed) item.emailed = Date.now();
    }
    list.push(item);
    save(email);
    return Response.json({ ok: true, waiting: true, emailed: emailed || recent });
  }

  if (body.person !== undefined || body.action === "addTemplate" || body.action === "keepPack") {
    if (!me) return fail("Sign in first", 401);
    if (body.action === "keepPack") {
      // The pack is open: the card in it goes into the reader's Saved cards (once).
      const id = String(body.letter ?? "");
      const [k, l] = Object.entries(d.letters).flatMap(([k, list]) => (k.split("~").includes(me.id) ? list.filter((x) => x.id === id && x.from !== me.id).map((x) => [k, x] as const) : []))[0] ?? [];
      if (!k || !l?.pack) return fail("That card isn’t there any more", 404);
      const cards = (me.cards ??= []);
      if (l.pack.kept && cards.some((c) => c.id === l.pack!.kept)) return Response.json({ ok: true, card: l.pack.kept });
      if (cards.length >= MAX_CARDS) return fail(`You have ${MAX_CARDS} saved cards, the most there can be. Remove one in your Library first.`);
      const card: SavedCard = { ...structuredClone(l.pack.card), id: uid("my-"), at: Date.now() };
      cards.push(card);
      l.pack.kept = card.id;
      l.read = true;
      save(me.id); save(k);
      return Response.json({ ok: true, card: card.id });
    }
    if (body.action === "addTemplate") {
      // A template someone sent: a copy of it into the reader's own templates.
      const id = String(body.letter ?? "");
      const [k, l] = Object.entries(d.letters).flatMap(([k, list]) => (k.split("~").includes(me.id) ? list.filter((x) => x.id === id && x.from !== me.id).map((x) => [k, x] as const) : []))[0] ?? [];
      const s = l?.share ? d.shares[l.share] : undefined;
      if (!k || !l || !s) return fail("That template isn’t there any more", 404);
      if (l.added && (d.templates[me.id] ?? []).some((t) => t.id === l.added)) return Response.json({ ok: true, template: l.added });
      const list = ((d.templates ??= {})[me.id] ??= []);
      if (list.length >= MAX_TEMPLATES) return fail(`You have ${MAX_TEMPLATES} templates, the most there can be. Delete one in Settings → Templates first.`);
      // Its cover as the sender saw it (a cover nobody chose takes its colour from the id, and the copy gets a new one).
      const { motif, color, seed } = coverOf({ id: s.template.id, title: s.template.name, subtitle: s.template.subtitle, cover: s.template.cover });
      const t = { ...structuredClone(s.template), id: uid("tp-"), at: Date.now(), from: undefined, cover: { ...s.template.cover, motif, color, seed } };
      list.push(t);
      l.added = t.id;
      save(me.id); save(k);
      return Response.json({ ok: true, template: t.id, name: t.name });
    }
    const other = String(body.person);
    const them = d.users[other];
    if (!them || other === me.id) return fail("That person isn’t on Questhand");
    const pairs = coursePairs(session).filter((p) => p.account === other);
    if (body.action === "read") {
      for (const l of d.letters[pairKey(me.id, other)] ?? []) if (l.from === other) l.read = true;
      for (const p of pairs) markCourseRead(p.c, p.me, p.other);
      save();
      return Response.json({ ok: true });
    }
    if (body.action === "pack") {
      // One of your saved cards, sealed in a pack: the same people you can write to, the same limits as a message.
      const text = String(body.text ?? "").trim().slice(0, 500);
      const card = (me.cards ?? []).find((c) => c.id === String(body.card ?? ""));
      if (!card) return fail("That card isn’t in your Library any more");
      const known = pairs.some((p) => p.canWrite);
      if (!known && !(verified(me) && verified(them))) return fail(verified(me) ? "You can only send to people who have confirmed their email" : "Confirm your email first (Settings), then you can send to anyone by theirs.", 403);
      if (throttled(`letter:${me.id}`, 120, 10 * 60_000)) return fail("Too many messages. Try again in a few minutes.", 429);
      if (throttled(`letter-day:${me.id}`, 400, 24 * 60 * 60_000)) return fail("That’s a lot of messages for one day. Try again tomorrow.", 429);
      const key = pairKey(me.id, other);
      const list = (d.letters[key] ??= []);
      const l: Letter = { id: uid("lt-"), from: me.id, text, at: Date.now(), pack: { card: structuredClone({ name: card.name, module: card.module, ...(card.set ? { set: card.set } : {}) }) } };
      list.push(l);
      if (list.length > 3000) list.splice(0, list.length - 3000);
      save(key);
      return Response.json({ ok: true, id: l.id });
    }
    if (body.action === "send") {
      const text = String(body.text ?? "").trim().slice(0, 2000);
      const shareId = body.share ? String(body.share) : undefined;
      if (!text && !shareId) return fail("Write a message");
      // Someone you share a course with (by its rules), or anyone by their confirmed address once yours is confirmed.
      const known = pairs.some((p) => p.canWrite);
      if (!known && !(verified(me) && verified(them))) return fail(verified(me) ? "You can only write to people who have confirmed their email" : "Confirm your email first (Settings), then you can write to anyone by theirs.", 403);
      if (throttled(`letter:${me.id}`, 120, 10 * 60_000)) return fail("Too many messages. Try again in a few minutes.", 429);
      if (throttled(`letter-day:${me.id}`, 400, 24 * 60 * 60_000)) return fail("That’s a lot of messages for one day. Try again tomorrow.", 429);
      if (shareId && d.shares[shareId]?.by !== me.id) return fail("That template isn’t yours to send");
      // Someone you share a course with: it goes through that course (the course you last wrote in), so the course's
      // own views see it too (a teacher's class list, the course page, co-teachers on the teacher's side).
      const via = shareId ? undefined : pairs.filter((p) => p.canWrite).map((p) => ({ p, at: Math.max(0, ...courseMessages(p.c, p.me, p.other).map((m) => m.at)) })).sort((a, b) => b.at - a.at)[0]?.p;
      if (via) {
        writeCourse(via.c, via.me, via.other, text);
        save(via.c.id);
        return Response.json({ ok: true });
      }
      const key = pairKey(me.id, other);
      const list = (d.letters[key] ??= []);
      const l: Letter = { id: uid("lt-"), from: me.id, text, at: Date.now(), ...(shareId ? { share: shareId } : {}) };
      list.push(l);
      if (list.length > 3000) list.splice(0, list.length - 3000);
      save(key);
      return Response.json({ ok: true, id: l.id });
    }
    return fail("Unknown action");
  }

  // Inside a course: the course conversation, as before.
  const c = d.courses[String(body.course ?? "")];
  const seat = String(body.me ?? ""), other = String(body.with ?? "");
  if (!c || !seatOf(session, c).includes(seat)) return fail("Not your conversation", 403);
  const why = allowed(c, seat, other);
  if (why) return fail(why, 403);
  if (body.action === "send") {
    const text = String(body.text ?? "").trim().slice(0, 2000);
    if (!text) return fail("Write a message");
    if (throttled(`dm:${session.key}`, 120, 10 * 60_000)) return fail("Too many messages. Try again in a few minutes.", 429);
    writeCourse(c, seat, other, text);
    save(c.id);
    return Response.json({ ok: true });
  }
  if (body.action === "read") {
    markCourseRead(c, seat, other);
    save(c.id);
    return Response.json({ ok: true });
  }
  return fail("Unknown action");
}
