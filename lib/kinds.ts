// What a card is, as teachers and students see it: two kinds of card (plus card groups, made by merging cards).
//   Content cards (something to take in): words, a picture, a video or audio link, or a recording. Its face follows its media.
//   Question cards (something to do): Choices (a right answer, or a poll with none), or a Page students make.
// A Page is one thing with two permissions, both set on Access: who writes it (each student, each group, or everyone
// together) and who gives feedback (teachers, or classmates too). An assignment, a discussion and a live document are
// the same Page with different permissions, so its face follows them.
// Each kind runs on one of the stored types underneath (read, submit, practice, wall, group), which the rest of
// the site already knows how to show and grade. Question cards are where card trees branch: each choice of a Choice
// card (quiz question or poll), and each score range of a card group, can deal a card.
// Older kinds: a "worksheet" is turned into a Page when it's loaded or saved (its text becomes the page students start
// from); a "discussion" (a wall of posts) stays as it is, but new ones are Pages.
import type { Attachment, Module, ModuleType, OldModuleType, Progress, Question } from "./types";
import { hasOpen, isAsked, unchecked } from "./grading";
import { hasTable } from "./markdown";
import { meetingOf, googleEmbed, GOOGLE_NAME, shownFiles } from "./media";

export type Family = "content" | "question";
/**
 * What a teacher picks: a Content card or a Question card. A Question card asks something; how students answer is its
 * form (CardKind): with choices (a quiz question or a poll), an open answer, or a discussion everyone takes part in.
 * A card group is made by merging cards.
 */
export type CardKind = "content" | "answer" | "choice" | "worksheet" | "discussion" | "group";
/** How a card looks: its picture and name. A Content card looks like its media; a Question card like how it's answered. */
export type Face =
  | "text" | "table" | "image" | "video" | "link" | "meeting" | "recording" | "file" | "doc"
  | "answer" | "choice" | "checkboxes" | "order" | "short" | "open" | "quiz" | "poll" | "signup" | "discussion" | "group";

/** The two kinds of card a teacher puts down, and what each starts as. */
export const FAMILIES: { id: Family; name: string; hint: string; start: CardKind }[] = [
  { id: "content", name: "Content", hint: "Words, a picture, a video, a link or a recording", start: "content" },
  { id: "question", name: "Question", hint: "Students answer: with choices, or on a page they make", start: "choice" },
];
export const familyMeta = (f: Family) => FAMILIES.find((x) => x.id === f)!;

export const KINDS: { id: CardKind; family: Family; name: string; hint: string; icon: string; done: string }[] = [
  { id: "content", family: "content", name: "Content", hint: "Words, a picture, a video, a link or a recording", icon: "read", done: "Done" },
  { id: "choice", family: "question", name: "Choices", hint: "Pick an answer: a quiz question, or a poll with no right answer", icon: "quiz", done: "Submit" },
  { id: "answer", family: "question", name: "Page", hint: "Students make something: write, draw, record or add a file", icon: "page", done: "Hand in" },
  { id: "worksheet", family: "question", name: "Worksheet", hint: "Students fill in a copy of your text: each their own, or one per group or for the class", icon: "practice", done: "Hand in" },
  { id: "discussion", family: "question", name: "Discussion", hint: "Everyone posts and replies", icon: "discuss", done: "Done" },
  // Not a kind you pick: made by selecting cards and merging them. Listed so its name and icon are known.
  { id: "group", family: "question", name: "Bundle", hint: "Cards that go together", icon: "layers", done: "Done" },
];
/** The forms a card can take (a card group is made from cards, not picked). */
export const PICKABLE = KINDS.filter((k) => k.id === "content" || k.id === "choice" || k.id === "answer");
/** How a Question card can be answered. */
export const ANSWER_FORMS = PICKABLE.filter((k) => k.family === "question");
export const kindMeta = (k: CardKind) => KINDS.find((x) => x.id === k)!;
export const familyOf = (k: CardKind): Family => kindMeta(k).family;

export const FACES: Record<Face, { name: string; icon: string }> = {
  text: { name: "Text", icon: "read" },
  table: { name: "Table", icon: "table" },
  image: { name: "Image", icon: "image" },
  video: { name: "Video", icon: "video" },
  link: { name: "Link", icon: "link" },
  meeting: { name: "Meeting", icon: "calendar" },
  recording: { name: "Recording", icon: "mic" },
  file: { name: "File", icon: "file" },
  doc: { name: "Group page", icon: "users" },
  answer: { name: "Page", icon: "page" },
  choice: { name: "Multiple choice", icon: "quiz" },
  checkboxes: { name: "Checkboxes", icon: "checkbox" },
  order: { name: "Put in order", icon: "ordered" },
  short: { name: "Short answer", icon: "type" },
  open: { name: "Open answer", icon: "type" },
  quiz: { name: "Quiz", icon: "questions" },
  poll: { name: "Poll", icon: "chart" },
  signup: { name: "Sign-up", icon: "groups" },
  discussion: { name: "Discussion", icon: "discuss" },
  group: { name: "Bundle", icon: "layers" },
};

// (A Google file made into the card isn't its media any more.)
const firstMedia = (m: Pick<Module, "attachments"> & Partial<Pick<Module, "madeFrom">>) => shownFiles(m)[0];
const isRecording = (a?: { kind: string; url: string; name?: string }) => !!a && a.kind === "audio";
const VIDEO_LINK = /^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be|vimeo\.com)/;

type KindFields = Pick<Module, "kind" | "type" | "attachments" | "poll" | "questions"> & Partial<Pick<Module, "writers" | "signup" | "body" | "peers" | "peersNow" | "teacherFeedback" | "madeFrom">>;
export const isKind = (k: unknown): k is CardKind => KINDS.some((x) => x.id === k);

/** A card's kind: the one stored, or (for a card made without one, such as a template) the one its type points to. */
export function kindOf(m: KindFields): CardKind {
  // Students only ever read a Content card: one they write in (from before Worksheet was an answer type) is a worksheet.
  // Old saved cards (and document imports) may still have a type from before the simplification.
  const type = m.type as ModuleType | OldModuleType;
  if ((m.kind === "content" || (!isKind(m.kind) && (type === "read" || type === "explore"))) && m.writers) return "worksheet";
  if (isKind(m.kind)) return m.kind;
  switch (type) {
    case "group":
      return "group";
    case "read":
    case "explore":
      return m.questions?.some(isAsked) ? "choice" : "content";
    case "quiz":
    case "selfcheck":
      return "choice";
    case "practice":
      return m.poll || m.questions?.some(isAsked) ? "choice" : "answer";
    case "wall":
    case "studio":
      return "discussion";
    default:
      return "answer"; // submit, reflect, builder
  }
}

/** Whether a card is a poll: a Choice card with no right answer. */
export const isPoll = (m: KindFields) => kindOf(m) === "choice" && !!(m.poll || (m.type as string) === "selfcheck");

/**
 * How a card looks: it follows what's in the card. A Content card follows its first piece of media (a picture, a video, a recording, a link, a file),
 * or a table in its text. A Page follows who writes it and who gives feedback. A Choice card follows what its question asks for: one answer, several, an order, a typed
 * answer; several questions are a quiz, and a poll that makes groups is a sign-up.
 */
/** Text that's the point of the card: headings, or a good few lines of it. */
const mostlyWords = (body?: string) => !!body && (/^#{1,3} \S/m.test(body) || body.replace(/\s+/g, " ").trim().length >= 400);
export function faceOf(m: KindFields): Face {
  const k = kindOf(m);
  if (k === "choice") {
    if (isPoll(m)) return m.signup ? "signup" : "poll";
    const qs = (m.questions ?? []).filter(isAsked);
    if (qs.length > 1) return qs.every((q) => q.poll) ? "poll" : "quiz";
    const q = qs[0] ?? m.questions?.[0];
    return q?.kind === "multi" ? "checkboxes" : q?.kind === "order" ? "order" : q?.kind === "short" ? "short" : q?.kind === "open" ? "open" : "choice";
  }
  if (k === "answer" || k === "worksheet") return m.writers === "group" || m.writers === "class" ? "doc" : m.peers === "comment" ? "discussion" : "answer";
  if (k !== "content") return k;
  const a = firstMedia(m);
  if (!a) return m.body && hasTable(m.body) ? "table" : "text";
  // Mostly words (a heading, or a page of them) with a picture: it's a text, with its picture on top.
  if (a.kind === "image") return mostlyWords(m.body) ? (hasTable(m.body!) && !/^#{1,3} /m.test(m.body!) ? "table" : "text") : "image";
  if (isRecording(a)) return "recording";
  if (a.kind === "video" || (a.kind === "link" && VIDEO_LINK.test(a.url))) return "video";
  if (a.kind === "file") return "file";
  if (a.kind === "link" && meetingOf(a.url)) return "meeting";
  if (a.kind === "audio" || a.kind === "link") return "link";
  return "text";
}
export const faceMeta = (m: KindFields): { name: string; icon: string } => {
  const face = faceOf(m);
  const f = FACES[face];
  // A file says what it is (PDF, DOCX…); a shared doc says who shares it.
  if (face === "file") {
    const a = firstMedia(m)!;
    const ext = (a.name || a.url).match(/\.([a-z0-9]{2,5})(?:$|\?)/i)?.[1]?.toUpperCase();
    return { ...f, name: ext ?? f.name };
  }
  if (face === "doc") return { ...f, name: m.writers === "group" ? "Group page" : "Class page" };
  // A Google file says which (Google Sheets, Google Form…), not just "Link".
  if (face === "link") {
    const g = googleEmbed(firstMedia(m)!.url);
    if (g) return { ...f, name: GOOGLE_NAME[g.kind] };
  }
  return f;
};

/**
 * The stored type a kind runs on. A Multiple choice card answers right away (practice); several questions with one
 * score (and tries) are a card group of them. A discussion runs on the wall.
 */
export function typeOfKind(k: CardKind, _current?: ModuleType): ModuleType {
  if (k === "group") return "group";
  if (familyOf(k) === "content") return "read";
  if (k === "choice") return "practice"; // a poll answers right away too
  return k === "answer" || k === "worksheet" ? "submit" : "wall";
}

const qid = () => `q-${Math.random().toString(36).slice(2, 9)}`;

/**
 * A card turned into a kind: its title, instructions and media stay; what only the old kind used goes. A Choice card
 * keeps its questions (or gets one to fill in). Pass `poll` to say whether it has no right answer; otherwise a card that
 * was a poll (or a rating) stays one.
 */
export function asKind(m: Module, k: CardKind, poll?: boolean): Module {
  if (k === "group" || m.type === "group") return m.type === "group" ? { ...m, kind: "group", suit: "question" } : m;
  // A worksheet becomes a Page: the text students fill in is the page they start from (moved once).
  if (k === "worksheet") return asKind({ ...m, kind: "answer", start: m.start ?? m.body ?? "", body: m.start === undefined ? "" : m.body }, "answer");
  const wasPoll = isPoll(m);
  // An older group peer review (Collab Studio, or a hand-in shared to it) becomes a discussion in groups where each student
  // replies to two groupmates with structured feedback: what Collab Studio was.
  const studio = (m.type as string) === "studio" || m.submitTo === "studio";
  const asPoll = k === "choice" && (poll ?? wasPoll);
  const next: Module = { ...m, kind: k, type: typeOfKind(k, asPoll ? undefined : m.type), suit: familyOf(k) as Module["suit"] };
  // Tries and score ranges belong to card groups and to cards with several questions.
  if (k !== "choice" || asPoll) { next.attempts = undefined; next.scoring = undefined; next.bands = undefined; }
  for (const k of ["timeLimit", "shuffle", "pick"]) delete (next as unknown as Record<string, unknown>)[k];
  next.poll = asPoll ? true : undefined;
  if (k !== "discussion") next.wall = undefined;
  else if (studio) next.wall = { posting: "students", comments: true, reactions: "likes", anonymous: false, approval: false, ...m.wall, byGroup: true, replies: m.wall?.replies ?? 2, structured: true };
  if (asPoll) {
    const q = (m.questions ?? []).find((x) => !x.kind || x.kind === "choice" || x.kind === "multi");
    const fromRating = (m.type as string) === "selfcheck" && !q;
    const one: Question = q
      ? { id: q.id, text: q.text, options: q.options, next: q.next }
      : { id: qid(), text: fromRating ? "How confident do you feel about this?" : "", options: fromRating ? ["Not yet", "Getting there", "Confident", "Could teach it"] : ["", ""] };
    next.questions = [one];
  } else if (k === "choice") {
    const qs = (m.questions ?? []).filter((q) => q.text?.trim() || q.options.some((o) => o.trim()));
    next.questions = qs.length ? qs : [{ id: qid(), text: "", options: ["", ""] }];
  } else {
    next.questions = undefined;
  }
  next.writers = k === "answer" && (m.writers === "group" || m.writers === "class") ? m.writers : undefined;
  // A Page turned into something else keeps the words students started from, in its text.
  if (k !== "answer" && kindOf(m) === "answer" && m.start?.trim()) next.body = [m.body, m.start].filter((x) => x?.trim()).join("\n\n");
  if (k !== "answer") for (const f of ["start", "peersNow", "peersIn", "peersBy", "peersAll", "peerPrompts", "peerParts"] as const) delete next[f];
  if (k === "answer" || k === "discussion" || next.submitTo === "studio") next.submitTo = undefined;
  // A Content card asks nothing: nothing to grade, sign up for or give feedback on.
  if (k === "content") for (const f of ["grade", "aiFeedback", "peers", "signup", "anonymous", "showResults"] as const) delete next[f];
  return next;
}

/** A card's only question, a vote: the card is a poll. One of several: that question is the vote. (Both said one way only.) */
export function settleVotes(m: Module): Module {
  const qs = m.questions ?? [];
  if (m.poll && qs.length > 1) return { ...m, poll: undefined, signup: undefined, questions: qs.map((q) => ({ ...q, poll: true, answer: undefined, answerSet: undefined })) };
  if (!m.poll && kindOf(m) === "choice" && qs.length === 1 && qs[0].poll) return { ...m, poll: true, bands: undefined, attempts: undefined, scoring: undefined, questions: [{ ...qs[0], poll: undefined, kind: undefined }] };
  return m;
}

/** A card made without a kind (or with one its type doesn't fit), given one. Idempotent. */
export function withKind(raw: Module): Module {
  const m = settleVotes(raw);
  // A poll keeps no right answer, and only one question.
  const cleanPoll = !m.poll || (m.type === "practice" && (m.questions?.length ?? 0) <= 1 && !m.questions?.some((q) => q.answer !== undefined));
  if (isKind(m.kind) && m.kind !== "worksheet" && m.kind === kindOf(m) && cleanPoll && m.type === typeOfKind(m.kind, m.type) && m.submitTo !== "studio") return m;
  return asKind(m, kindOf(m));
}

/** Every card in these weeks given a kind. Returns how many changed. */
export function kindWeeks(weeks: { lessons: { modules: Module[] }[] }[]): number {
  let n = 0;
  for (const w of weeks) for (const l of w.lessons) l.modules = l.modules.map((m) => { const k = withKind(m); if (k !== m) n++; return k; });
  return n;
}

/** A new, empty card of a kind (a poll: a Choice card with `poll`). */
export function newCard(k: CardKind, title?: string, poll?: boolean): Module {
  const blank: Module = { id: `m-${Math.random().toString(36).slice(2, 9)}`, type: "read", title: title ?? `New ${poll ? "Poll" : familyMeta(familyOf(k)).name} card`, body: "", audience: { kind: "all" }, tools: [], attachments: [] };
  return asKind(blank, k, poll);
}

/**
 * Add a new Choice card to a card group: it goes into the lesson right after the group's last card, at the end of the
 * group. Returns the changed lesson and the new card. A quick way to build a card group of questions one at a time.
 */
export function addToGroup<L extends { modules: Module[] }>(lesson: L, groupId: string, given?: Module): { lesson: L; card: Module } {
  const g = lesson.modules.find((x) => x.id === groupId);
  const members = g?.members ?? [];
  const card = given ?? newCard("choice", `Question ${members.length + 1}`);
  const last = Math.max(-1, ...members.map((id) => lesson.modules.findIndex((x) => x.id === id)));
  const at = last >= 0 ? last + 1 : lesson.modules.length;
  const modules = lesson.modules.map((x) => (x.id === groupId ? { ...x, members: [...members, card.id] } : x));
  modules.splice(at, 0, card);
  return { lesson: { ...lesson, modules }, card };
}

/** A Page each student writes in their own, with or without words to start from: written (and shown) as formatted
 *  text, with a toolbar. (A Page of separate prompts, one box each, isn't one.) */
export const writesOwn = (m: KindFields & Pick<Module, "writers" | "start" | "prompts">) => kindOf(m) === "answer" && m.writers !== "group" && m.writers !== "class" && !m.prompts?.some((x) => x.trim());

/** A Page a group (or the whole class) writes together, live. */
export const sharedDoc = (m: KindFields & Pick<Module, "writers">) => kindOf(m) === "answer" && (m.writers === "group" || m.writers === "class");

/** A Page whose classmates give feedback from the start: a discussion. */
export const openPage = (m: KindFields & Pick<Module, "writers" | "peers" | "peersNow">) => kindOf(m) === "answer" && m.writers !== "class" && m.peers === "comment" && !!m.peersNow;

/** Work a student submits, and can submit again: their own Page or Worksheet (not one written together, nor a page
 *  posted for the class). Each Submit is kept as it was (Progress.submissions), so the teacher sees every version. */
export const keepsVersions = (m: KindFields & Pick<Module, "writers" | "peers" | "peersNow">) =>
  (kindOf(m) === "answer" || kindOf(m) === "worksheet") && m.writers !== "group" && m.writers !== "class" && !openPage(m);

/** What others read of a student's work (the teacher, classmates giving feedback): on a card that keeps versions, the
 *  last one submitted (what's written since is still the student's own); otherwise the work as it is. */
export function submittedOf(m: KindFields & Pick<Module, "writers" | "peers" | "peersNow">, p?: Progress): { output?: string; work?: Attachment[]; at?: number } {
  const last = keepsVersions(m) ? p?.submissions?.at(-1) : undefined;
  return last ? { output: last.output, work: last.work, at: last.at } : { output: p?.output, work: p?.work, at: p?.handedAt };
}

/**
 * Work a student hands in for the teacher to read and give feedback on: their own Page, or their group's.
 */
export const reviewableCard = (m: KindFields & Pick<Module, "writers" | "choice">) =>
  // A Content card is only read (an older "Watch & listen" card included): nothing to review. Nor is a page the whole
  // class writes: it's no one student's.
  (kindOf(m) !== "content" && m.writers !== "class" && ["explore", "practice", "submit", "reflect"].includes(m.type) && !m.questions?.length && !m.choice) || (kindOf(m) === "answer" && m.writers === "group")
  // Open answers on a Choices card: the teacher says whether they're right.
  || openAnswers(m);

/** A Choices card with a question students answer in their own words. */
export const openAnswers = (m: KindFields) => kindOf(m) === "choice" && hasOpen(m);

type Handed = { answers?: Progress["answers"]; results?: Progress["results"]; status: string; updatedAt: number; handedAt?: number; reopened?: boolean; review?: { verdict?: string; at: number; on?: string } };
/** Work waiting for the teacher: handed in (or in again), and nothing said about it since. */
export const awaitingFeedback = (p?: Handed) =>
  // Handed in, and nothing said about it since. (A note sent before they handed in doesn't count as feedback on it.)
  !!p && p.status === "done" && (!p.review || (p.handedAt !== undefined ? p.handedAt > p.review.at : p.review.verdict === "revise" && p.updatedAt > p.review.at));

/**
 * Does this work wait for the teacher? A discussion's doesn't (it's talked about there), unless a revision was asked or
 * the card is graded (a grade only the teacher gives).
 */
export const waitsOn = (m: KindFields & Pick<Module, "writers" | "choice" | "peers" | "peersNow" | "grade">, p?: Handed) =>
  openAnswers(m) ? p?.status === "done" && unchecked(m, p).length > 0 :
  // A card no teacher gives feedback on: nothing waits for one.
  m.teacherFeedback !== false && reviewableCard(m) && awaitingFeedback(p) && (!openPage(m) || !!m.grade || p!.review?.verdict === "revise");

/** Where a student's work on a card stands, for the teacher: in words, and how it looks. */
export type WorkState = { key: "needs" | "revising" | "done" | "none" | "started"; label: string };
export function workState(p?: Handed, m?: Parameters<typeof waitsOn>[0]): WorkState {
  // A discussion's post is just posted: nothing waits for the teacher.
  if (m && openPage(m) && p?.status === "done" && !waitsOn(m, p)) return { key: "done", label: p.review && !awaitingFeedback(p) ? "Feedback given" : "Posted" };
  if (m && openAnswers(m) && p?.status === "done") return unchecked(m, p).length ? { key: "needs", label: p.review?.verdict === "revise" ? "Handed in again" : "To check" } : { key: "done", label: "Checked" };
  if (m && m.teacherFeedback === false && !openAnswers(m) && p?.status === "done") return { key: "done", label: "Handed in" };
  if (awaitingFeedback(p)) return { key: "needs", label: p!.review && (p!.review.verdict === "revise" || p!.review.on !== undefined) ? "Handed in again" : "Needs feedback" };
  if (p?.status === "done") return { key: "done", label: "Feedback given" };
  if (p?.review?.verdict === "revise") return { key: "revising", label: "Revising" };
  return p && p.status === "doing" ? { key: "started", label: "Working on it" } : { key: "none", label: "Not started" };
}
/** Feedback that's only a note: sent when nothing was handed in (or before this hand-in). */
export const isNote = (p?: Handed) => !!p?.review && p.review.verdict !== "revise" && (p.status !== "done" || (p.handedAt ?? 0) > p.review.at);

/** A card with choices that has neither words nor options yet: students don't see it until the teacher writes them. */
export const unasked = (m: KindFields) => kindOf(m) === "choice" && !(m.questions ?? []).some(isAsked);
/** A Content card just added and left as it was (no words, no media, its title still "New … card"). */
export const blankContent = (m: KindFields & Pick<Module, "title" | "body">) =>
  kindOf(m) === "content" && !(m.body ?? "").trim() && !(m.attachments ?? []).length && (!m.title.trim() || /^New .* card$/.test(m.title.trim()));
/**
 * A Choices card whose question was never written (no words, no options) but that has something in it: the teacher's
 * own title, words or a file. What students do with it is make something, so it's dealt as a Page.
 */
export const pageInstead = (m: KindFields & Pick<Module, "title" | "body">) =>
  unasked(m) && !!((m.body ?? "").trim() || (m.attachments ?? []).length || (m.title.trim() && !/^New .* card$/.test(m.title.trim())));
/** A card as it's dealt: a Choices card with nothing asked but something in it goes out as a Page. */
export const asDealt = (m: Module): Module => (pageInstead(m) ? asKind(m, "answer") : m);
/** A card students don't see yet: a question not written, or a Content card left blank. */
export const unfinished = (m: KindFields & Pick<Module, "title" | "body">) => unasked(m) || blankContent(m);

/** The word on a card above its title: the teacher's own, or the card's kind (“Discussion”, “Poll”…). */
export const faceLabel = (m: Parameters<typeof faceMeta>[0] & { look?: { label?: string } }) => m.look?.label?.trim() || faceMeta(m).name;

/** The picture on a card's tile: the one the teacher picked, or its kind's own. */
export const cardIconOf = (m: Parameters<typeof faceMeta>[0] & { look?: { icon?: string } }) => (m.look?.icon?.startsWith("edu-") ? m.look.icon : faceMeta(m).icon);
