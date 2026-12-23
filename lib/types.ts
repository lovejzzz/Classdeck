// 数据模型：课程 → 周 → 课 → 模块。模块是最小单位。

export type Density = "spacious" | "comfortable" | "compact";
export type Horizon = "lesson" | "week" | "term";
export type Entry = "code" | "account";
export type PresetId = "primary" | "secondary" | "higher";

export interface Profile {
  preset: PresetId | "custom";
  density: Density;
  horizon: Horizon;
  entry: Entry;
}

export type ModuleType =
  | "read"
  | "practice"
  | "wall"
  | "submit"
  | "group";
/** Card types from before cards were simplified. Only old saved data or a document import can still hold them; they're
 * turned into today's types when a card is saved or the data is loaded (lib/kinds.ts withKind). */
export type OldModuleType = "explore" | "reflect" | "selfcheck" | "builder" | "studio" | "quiz";

/** 挂在模块上的一个工具：指向某个连接器的某个动作。 */
export interface ToolRef {
  connector: string;
  action: string;
  label?: string;
  defaults?: Record<string, string>;
}

export type AttachmentKind = "image" | "video" | "audio" | "file" | "link";

/** 卡牌上的素材：图片、视频、录音、文件或链接。 */
export interface Attachment {
  id: string;
  kind: AttachmentKind;
  url: string;
  name?: string;
  size?: number;
  /** For video and video links: the segment to watch, in seconds. */
  start?: number;
  end?: number;
  /** Credit line for images found through search. */
  credit?: string;
  /** What was said in a recording, captured by the browser while recording. */
  transcript?: string;
  /** Length of a recording in seconds, when known. */
  duration?: number;
  /** A video the student asked AI to look at closely (gestures): frames per second it samples (1 when unset). */
  fps?: number;
  /** A Google sheet or document on a card: each student makes their own copy to fill in, rather than all typing in this one. */
  each?: boolean;
  /** A Google file, as it was when added (or checked again): anyone with the link can edit it, only view it, or only
   *  people signed in with access can open it. Unset: not known. */
  access?: "edit" | "view" | "signin";
}

/** How a wall card behaves: who posts, how people respond, and moderation. */
export interface WallSettings {
  posting: "students" | "teacher";
  comments: boolean;
  reactions: "likes" | "votes" | "both" | "none";
  anonymous: boolean;
  approval: boolean;
  /** Optional columns, e.g. ["What worked", "Questions", "Ideas"]. Empty: one stream. */
  sections?: string[];
  /** Peer review: how many classmates' posts each student replies to before the card counts as done (0 or unset: posting is enough). */
  replies?: number;
  /** Each group has its own feed (the card's grouping): students see their group's posts, and the teacher's. */
  byGroup?: boolean;
  /**
   * Structured feedback: a classmate's reply to a post comes in three parts (what I noticed, the effect it had, one
   * thing to try next), and the post's author can mark a reply helpful. What Collab Studio did, in a discussion.
   */
  structured?: boolean;
}

export interface Comment {
  id: string;
  /** A student id, or "teacher". */
  from: string;
  text: string;
  at: number;
  /** A reply can be a small content card: a video or audio recording, a picture, a file or a link, with or without words. */
  work?: Attachment[];
  /** The reply it answers (a thread); unset: it answers the post. */
  replyTo?: string;
  /** Feedback on a Page that has changed since. */
  stale?: boolean;
  /** Changed after it was posted: when. */
  edited?: number;
  /** Marked helpful by the post's author (structured feedback). */
  helpful?: boolean;
}

export interface Question {
  id: string;
  /** "choice" (default): pick one. "multi": pick all that apply. "order": put the options in order. "short": type an answer (older). "open": write one, and the teacher says whether it's right. */
  kind?: "choice" | "multi" | "short" | "order" | "open";
  text: string;
  options: string[];
  /** "order" questions sent to students: the server already mixed the options (so the right order never leaves it). */
  mixed?: boolean;
  /** 正确选项的下标。发给学生前会被服务器去掉。 */
  answer?: number;
  /** "multi": every correct option index. Stripped before sending to students. */
  answerSet?: number[];
  /** Short answers: accepted answers (case and punctuation ignored). Stripped before sending to students. */
  accept?: string[];
  /** Sent to students (who don't get the answer): whether it has no right answer, so isn't graded. Never kept. */
  free?: boolean;
  /** A vote: no right answer (in a card with other questions; a card that's only one vote has `poll` instead). */
  poll?: boolean;
  /** Why the answer is right. Shown once the student has answered correctly, or after a quiz is submitted. */
  explain?: string;
  /** Card tree: next[i] is the id of the card (in the same lesson) dealt to a student who picks option i. Teacher only. */
  next?: (string | string[] | null)[];
  // —— From a Google Form (made only by turning one into a card; nothing in the editor offers them) ——
  /** A scale: its options are the numbers ("1"…"5"), with words at its two ends. */
  scale?: { low?: string; high?: string };
  /** A row of a grid: the questions next to each other with the same `grid` show as one table (this is its title), one row each. */
  grid?: string;
  /** An open question's answer: a date, a time, a number, or a file they add. */
  input?: "date" | "time" | "number" | "file";
  /** An open question that only collects an answer: nothing's right or wrong, so the teacher has nothing to check. */
  collect?: boolean;
  /** It may be left unanswered: the card is done without it (every other question must be answered). */
  optional?: boolean;
}

/** What a Google file added to a card when it was made into one (lib/gconvert): its link, and the parts it put in. */
export interface MadeFrom {
  /** The attachment (the Google link) it came from: it stays on the card, out of sight, until turned back. */
  att: string;
  at: number;
  /** The words it added to the card's text, as added (taken out again only if still there as they were). */
  body?: string;
  /** The questions it added, by id. */
  questions?: string[];
  /** The files (pictures, videos) it added, by attachment id. */
  files?: string[];
  /** The page students start from, when it set one. */
  start?: string;
  /** Speaker notes it added. */
  notes?: string;
  /** The card's kind before (a Content card made a Choices card or a Page). */
  kindWas?: string;
  /** Cards it made next to this one (Slides, a Form's sections), by id. */
  cards?: string[];
  /** What didn't come across, said once under the link. */
  lost?: string[];
}

/** A comment pinned to a moment in a recording: “0:12 — you paused here”. */
export interface Mark {
  id: string;
  attachmentId: string;
  /** A student id, or "teacher". */
  from: string;
  sec: number;
  text: string;
  at: number;
}

/** The teacher's response to a student's work on one card. */
/** A card's grading: points out of `out`, or a percentage. */
/** How a card is graded, and (optional) how much of the course grade it counts for, as a percentage. */
export type CardGrade = ({ by: "points"; out: number } | { by: "percent" }) & { weight?: number };

export interface Review {
  verdict: "good" | "revise";
  text: string;
  at: number;
  /** Rubric: skill id → level 1–4 (the course's levels). */
  levels?: Record<string, number>;
  /** A recording or file sent with the feedback, such as the teacher playing it the way they mean. */
  attachments?: Attachment[];
  /** The work as it was when this feedback was given, so the next round can show what changed since. */
  on?: string;
  /** On a graded card: the grade the teacher gave, in the card's terms (points out of its total, or a percentage). */
  grade?: number;
  /** What the grade was out of when it was given (lib/gradeview gradeNow): it keeps its share if the card's total changes. */
  gradeOut?: number;
  /** On a discussion: the feedback was posted as the teacher's reply in the thread (that reply's id), for the class to see. */
  thread?: string;
}

/** The parts of a talk, as the speech builder lays them out. */
export interface SpeechFields {
  audience: string;
  purpose: string;
  hook: string;
  core: string;
  points: { point: string; example: string }[];
  close: string;
  /** Structure template id (lib/structures.ts). */
  structure?: string;
  hookType?: string;
  closeType?: string;
}

/** A learner's plan: why they're here, what they want, how they'll know, and how they feel. Always revisable. */
export interface Plan {
  purposes: string[];
  purposeNote?: string;
  goal?: string;
  objectives: { id: string; lo: string; lm: string; status?: "notyet" | "getting" | "achieved" }[];
  confidence: Record<string, number>;
  /** The first set of confidence answers, kept so growth is visible. */
  confidenceStart?: Record<string, number>;
  prca?: { answers: number[]; score: number; at: number }[];
  focus?: { subskills: string[]; at: number };
  /** Days (YYYY-MM-DD) a practice drill was done, with how it felt (1–4). */
  drills?: { day: string; id: string; feel?: number }[];
  updatedAt: number;
}

/** A reminder the teacher sent to a student. */
/**
 * A message between the teacher and one student: a reminder or a note from the teacher, or a student's message to
 * the teacher (`from: "student"`). Together they're the conversation with that student.
 */
export interface Nudge {
  id: string;
  studentId: string;
  text: string;
  moduleId?: string;
  at: number;
  /** Written by the student. Unset: by the teacher. */
  from?: "student";
  /** The other side has opened it. */
  read?: boolean;
}

/** A message from one student to another in the same course (when the teacher allows it). */
export interface DirectMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  at: number;
  read?: boolean;
}

/** A comment on a student's writing: the teacher's on a passage, or a reply (from either side) to one. */
export interface DocNote {
  id: string;
  by: "teacher" | "student";
  text: string;
  at: number;
  /** The words it's about. */
  quote?: string;
  /** The comment this replies to. */
  replyTo?: string;
  /** On a group's worksheet: which student wrote a reply (everyone in the group sees the comments). */
  from?: string;
  /** A teacher's comment on a passage stays on the handed-in version it was made on (lib/docnotes): that version's
   *  short code (lib/shared `version`) and when it was handed in. Unset on comments from before. */
  on?: string;
  onAt?: number;
}

export type AnswerValue = number | string | number[] | string[];

/** Card tree, card groups: students with a score (any try) at least `min` percent (and below the next band) get `next`. */
export interface ScoreBand { min: number; next: string | null }

export type Audience =
  | { kind: "all" }
  | { kind: "branch"; slot: string; variant: string }
  // Only some students: `studentIds` (any number); `studentId` is the first of them (cards from before kept one). And/or
  // whole groups, `groups`, as "groupingId~groupId": whoever is in the group gets the card, as the group changes.
  | { kind: "student"; studentId: string; studentIds?: string[]; groups?: string[] };

/** One Submit of a Page or Worksheet: its words, its files, when, and when a teacher first opened it. */
export interface Submission {
  id: string;
  at: number;
  output?: string;
  responses?: string[];
  work?: Attachment[];
  seenAt?: number;
}

/** Olive v0.2 (S5): a statement on a card and where it comes from (for the teacher only; never sent to students). */
export type CardSource = { claim: string; outcome: "sourced" | "looks_wrong" | "unsourced"; title?: string; link?: string; quote?: string; instead?: string };

export interface Module {
  /** On the Shelf: the lesson it was put there from, where Take off the Shelf puts it back. Teacher only. */
  shelfFrom?: string;
  /** A new card Olive made in more than one way (lib/versions.ts): `at` is the version the card holds now, `picked`
   *  the one on the map, `others` the rest, each a card's own parts with its number. Teacher only. */
  versions?: { at: number; picked: number; others: (Partial<Module> & { n: number })[] };
  /** Olive v0.2 (S5): its statements and their sources, for the teacher only. */
  sources?: CardSource[];
  id: string;
  type: ModuleType;
  title: string;
  body: string;
  /** How the card looks, set from the ⋮ on its picture: a colour of its own (a CARD_COLORS id) and a picture for its art. */
  /** The card's own look: a colour, a picture, and where the picture sits in the art window (percent across and down;
   *  unset is the middle), for a tall picture in the wide window. */
  look?: { color?: string; image?: string; pos?: { x: number; y: number }; /** The word on the card above its title, in place of its kind (“Discussion”). */ label?: string; /** Its tile’s picture, in place of its kind’s (lib/cards CARD_ICONS). */ icon?: string; /** Its title and the word above it in their own type (lib/cardtype). */ type?: import("./cardtype").CardTypes };
  /** The card in the teacher's My cards it was collected as, or put down from: changing it asks to update that one too. */
  collected?: string;
  /** Something to try on the card, live (sent by an assistant): a ready picture or a page of its own, drawn in a frame
   *  of its own; or a 3D model to turn. Nothing a student does in it is saved. */
  piece?: import("./pieces").Piece;
  model?: import("./kiln").Model;
  audience: Audience;
  tools: ToolRef[];
  attachments?: Attachment[];
  questions?: Question[];
  wall?: WallSettings;
  /**
   * Who writes a Page. Unset: each student, their own. "group": each group writes one together, live; "class": everyone
   * writes one together. ("each" is from before, when a card students filled in was a worksheet.)
   */
  writers?: "each" | "group" | "class";
  /** The page students start from (a Page): what's on it when they first open it. Unset: a blank box to write in. */
  start?: string;
  /** Which grouping "Each group" (writing together, or a discussion in groups) uses. Unset: the course's Discussion groups. */
  grouping?: string;
  /** For a student: pages they wrote on this card with a group they've since left, to read. */
  earlier?: string[];
  /**
   * A poll whose answers make groups: each option is a group, and a student's vote puts them in it (they can change
   * it until the groups are locked). The groups are a grouping of the course (signupGrouping), for other cards to use.
   */
  signup?: { max?: number; names?: boolean; locked?: boolean };
  /** What a student sees of a sign-up poll: how many are in each option's group, who (if shown), and theirs. */
  signupView?: { counts: number[]; names?: string[][]; max?: number; mine?: number; /** Your own name as it shows in the names. */ me?: string; locked?: boolean };
  /** 只在发给学生时设置：这张卡片不是全班共有的（分支或个人模块）。 */
  personal?: boolean;
  /** The suit the teacher put the card down as. Unset: worked out from its type. */
  suit?: "content" | "question" | "learn" | "do" | "share";
  /** What the card is (lib/kinds.ts): Text, Image, Link, Recording, Q&A, Multiple choice, Poll or Discussion. */
  kind?: import("./kinds").CardKind;
  /** A Poll card: one question with no right answer; students see how the class voted. */
  poll?: boolean;
  /** A poll answered anonymously: no one, the teacher included, sees who voted what (only the counts). */
  /** A duplicate not changed since it was made: the fingerprint of what it said then (lib/copymark.ts). It shows a
   *  Copy tag; any change drops it. */
  copied?: string;
  anonymous?: boolean;
  /** A poll's results for students: unset, once they've voted; "due", after the card's due date; "never", not at all. */
  showResults?: "due" | "never";
  /** A card group: the cards in it (same lesson, in order). Its score counts the Multiple choice cards in it. */
  members?: string[];
  /** Set only for students, on a Poll: how many classmates picked each choice (shown once they've voted). */
  tallies?: Record<string, number[]>;
  /** For the student: the score of a card with several questions (once they're all answered), and its tries. */
  /** A Choices card: students see what's right once they hand it all in, instead of after each question. */
  showAt?: "end";
  scoreView?: { score?: number; attempts: number; attempt: number; counted?: number; average?: boolean };
  /** On a student's board, a discussion that asks for replies: how many classmates they reply to (fewer in a small group). */
  repliesNeeded?: number;
  /** Suggested time in minutes, shown on the card like a cost. */
  minutes?: number;
  /** Where students hand in work from this card. */
  submitTo?: "personal" | "studio";
  /** What "done" means for this card. */
  criteria?: string;
  /** Skill ids this card practices (from course.skills). */
  skills?: string[];
  /** Set only for students: this card is one of several paths they can pick from. */
  choice?: { slot: string; variant: string; recommended: boolean; count: number };
  /** Set only for students: the version they picked in a choice slot. */
  picked?: boolean;
  /** Due date, YYYY-MM-DD. */
  due?: string;
  /** A card in a bundle: who gets it, or when it's due, came from that bundle (its Bundle access), by the bundle's id
   *  (lib/branching syncBundles). Taken off again when the bundle no longer says it. */
  fromBundle?: { audience?: string; due?: string };
  /** A meeting card (a Zoom/Meet/Teams link on it): the meeting's time on its due date, "HH:MM". */
  dueTime?: string;
  /** Question cards: AI (the teacher's own, set up in Settings → AI) gives students feedback once they hand in. */
  /** Who gives feedback on a Page besides the teachers. "comment": classmates who have the card, on each other's.
   *  "see": they see each other's but don't comment (from before). Unset: only the teachers (and the AI, if on). */
  peers?: "see" | "comment";
  /** Classmates see each other's pages right away (a discussion); unset: once they've handed in their own. */
  peersNow?: boolean;
  /** Which classmates: those in the student's group (the card's grouping), or only some students (peersBy), who see
   *  everyone's pages and give feedback on them. Unset: everyone who has the card. */
  peersIn?: "group" | "some";
  /** With peersIn "some": the students who give feedback. */
  peersBy?: string[];
  /** A Page only some get (dealt by an answer, or for some students): everyone in the class gives feedback, not only
   *  those who got it. The others find it on their board as a card to give feedback on, once someone has handed in. */
  peersAll?: boolean;
  /** On a student's board: a card they didn't get, there only to give feedback on classmates' pages (peersAll). */
  reviewOnly?: boolean;
  /** A classmate's feedback comes in three parts: what I noticed, the effect it had, one thing to try next. */
  peerPrompts?: boolean;
  /** Guided feedback's parts, as the teacher named them (lib/peerparts); unset: the three it starts with. */
  peerParts?: { label: string; hint?: string }[];
  /** The AI's own parts for its feedback on this card; unset, it writes in classmates' guided parts, or its usual ones. */
  aiParts?: { label: string; hint?: string }[];
  /** Which of the course's teachers give feedback on this card's work (their emails). Unset: all of them. Their red dot
   *  and the "Handed in" notes are theirs; anyone teaching the course can still answer. */
  reviewers?: string[];
  /** false: no teacher gives feedback on this card's work (only the AI or classmates, or no one). Nothing waits for a
   *  teacher: no red dot, no Handed in note; handing it in finishes it. Unset: the teachers do. */
  teacherFeedback?: false;
  /** How this card is graded: out of some points, or as a percentage. Unset: not graded (the default). */
  grade?: CardGrade;
  /** With "comment": how many classmates' work each student comments on before the card counts as done (0 or unset: none). */
  peerReplies?: number;
  aiFeedback?: boolean;
  /** Which of the teacher's AI assistants gives the feedback (lib/assistants); unset: their first. */
  aiAssistant?: string;
  /** What the assistant is told for this card only. */
  aiNote?: string;
  /** A slide's speaker notes, from Google Slides turned into cards: only teachers see them (and when presenting). */
  speakerNotes?: string;
  /** The Google file this card was made from (Make it a card), and what it added, so turning it back takes just that. */
  madeFrom?: MadeFrom[];
  /** Optional: there for students who want it, but it doesn't count toward finishing (lesson progress, catching up,
   *  the certificate). */
  optional?: boolean;
  /** Sent to students only: the card's AI watches videos (the teacher has Gemini or ChatGPT), so a closer look can be asked for. */
  aiWatches?: boolean;
  /** A curated sequence of videos (e.g. LinkedIn Learning clips), with optional extras. */
  playlist?: { id: string; title: string; url: string; section?: string; optional?: boolean }[];
  /** Steps students tick off; all must be ticked before the card is done. */
  checklist?: string[];
  /** Guided prompts: each gets its own answer box. */
  prompts?: string[];
  /** Self-check: run the full onboarding questionnaire (purpose, goals, confidence, anxiety check). */
  onboarding?: boolean;
  /** Speech builder: walk the learner through the guided first-speech flow instead of the free builder. */
  flow?: boolean;
  /** Speech builder: the structure template to start from (lib/structures.ts). */
  structure?: string;
  /** Rehearsal timer target, in seconds (practice cards). */
  timer?: number;
  /** Studio: let students review anyone instead of assigning each two peers. */
  freeReview?: boolean;
  /** A form the teacher fills in for each student after the activity (e.g. a workshop). Answers reach the student's card. */
  form?: ActivityForm;
  /** Card group: how many tries a student gets at its questions (default 1). With more than one, each question is
   *  answered once per try, the answers to missed ones show after the last try, and the best try's score counts
   *  (or, with scoring "average", the average of the tries taken). */
  attempts?: number;
  /** Card group with tries: which score counts in Grades. Unset: the best try. */
  scoring?: "average";
  /** Card tree (card groups): deal a card by score band. Teacher only. */
  bands?: ScoreBand[];
  /** Set only for students: this card was dealt to them by one of their answers or scores. */
  dealtFor?: boolean | "vote";
  /**
   * Set only for students: the branches out of this card. A dealt one points at its card and says why; one not dealt
   * is a card back (its title and the answer that deals it show only when the teacher opened the lesson's paths).
   */
  paths?: { to?: string; title?: string; type?: ModuleType; why?: string }[];
}

export type FormPart = "feedback" | "next" | "levels" | "score" | "links" | "status";

/** A form on a card: the teacher fills it in for each student, or each student fills it in themselves. */
export interface ActivityForm {
  /** Shown to students with the answers, e.g. "Workshop 2 feedback". */
  title: string;
  /** Who fills it in. Unset: the teacher, per student. "student": each student, on their card. */
  by?: "student";
  /** Student forms: sending it finishes the card. */
  finish?: boolean;
  /** Teacher forms use every part; student forms use "levels" (rate yourself) and "links". */
  parts: FormPart[];
  /** Score out of this. */
  max?: number;
  /** Extra questions: short answer, or pick one when options are given. */
  questions?: { id: string; text: string; options?: string[] }[];
}

export interface Lesson {
  id: string;
  title: string;
  /** One-line goal shown under the lesson title. */
  goal?: string;
  /** Its day, YYYY-MM-DD. Unset: as far into its week as the lesson in the same place the week before. */
  date?: string;
  /** Its number, when the teacher set one (unset: it follows the lesson before it). Two lessons may share a number. */
  n?: number;
  /** What sent students here was deleted: nobody gets it until an answer deals it again, or the teacher gives it to everyone. */
  off?: boolean;
  /** The later lessons that open for a student once they've finished this one. */
  next?: string[];
  /** Sent to students only: the lesson or week an answer opened for them, when this is (in) one. */
  opened?: { id: string; title: string };
  modules: Module[];
  /** Version slots where students pick their own path. lesson.branches then holds the teacher's recommendation. */
  choiceSlots?: string[];
  /** A duplicate nobody has changed yet: what it was copied from, and what it looked like then (lib/copied.ts). */
  copied?: { from: string; look: string };
  /** Card trees: students see every path out of this lesson's cards (titles and the answers that deal them), not card backs. */
  openPaths?: boolean;
  /** Its pack's cover (lib/packcovers.js), picked on the course map. Unset: the plain paper pack. */
  pack?: string;
  /** How its pack opens (lib/openings/list.ts), picked under Preview. Unset: it tears. */
  opening?: string;
  /** The Shelf: cards students keep all term (a journal, a rubric). Only ever in the Shelf's week (lib/shelf.ts). */
  shelf?: boolean;
  /** Sent to students only: the card groups in this lesson, with their cards (shown framed together) and paths out. */
  decks?: (DeckView & { parts?: DeckView[] })[];
  /** 分支分配：slot → 学生 → 版本。没有记录的学生拿该 slot 的第一个版本。 */
  branches: Record<string, Record<string, string>>;
}

export interface Week {
  id: string;
  title: string;
  /** The day it starts, YYYY-MM-DD. Unset: seven days after the week before. */
  date?: string;
  /** A duplicate nobody has changed yet (see Lesson.copied). */
  copied?: { from: string; look: string };
  /** Sent to students, never kept: the days with no class before it. */
  breakBefore?: { from: string; to: string };
  lessons: Lesson[];
  /** The Shelf's week: always the last, holding only the Shelf, and gone once the Shelf is empty (lib/shelf.ts). Not a
   *  week of the timetable: no number, no days. */
  shelf?: boolean;
  /** See Lesson.off. */
  off?: boolean;
  /** The later weeks that open for a student once they've finished this one. */
  next?: string[];
}

export interface Student {
  id: string;
  name: string;
  /** One of the course's two demo students: added by the teacher to try the course as; what they do is kept. */
  demo?: boolean;
  /** The student's email (from an invitation or their account). */
  email?: string;
  /** An older single sign-in link, from before links could be reused. Only its SHA-256 is stored. */
  invite?: { hash: string; exp: number };
  /** The student's own sign-in links (emailed, copied, or from a form). Only their SHA-256 is stored. */
  invites?: { hash: string; exp: number }[];
  /** When they added themselves with the class code. */
  joinedAt?: number;
  /** The overall grade the teacher set (such as "A-" or "92%"), over the one worked out from graded cards. */
  grade?: string;
  /** When Questhand last emailed them an invitation. */
  invitedAt?: number;
  /** The Questhand account that is this student: linked by their invitation link, or by joining with the class code. */
  userId?: string;
  /** Accounts the teacher unlinked from this place (Reset sign-in): they don't get it back by its email, only by a new invitation link. */
  unlinked?: string[];
}

export interface Skill {
  id: string;
  name: string;
}

export interface Level {
  n: number;
  name: string;
  description: string;
  use: string;
}

export interface Group {
  id: string;
  name: string;
  studentIds: string[];
  /** Each member's role in the group (Speaker, Timekeeper…), by student id. Set by the teacher; shown beside names. */
  roles?: Record<string, string>;
}

/**
 * A way of splitting the class into named groups, made from a card ("Each group") and kept in the course, so other
 * cards can use it too. The course's own groups (course.groups) are the grouping called "Discussion groups".
 */
export interface Grouping {
  id: string;
  name: string;
  groups: Group[];
}

export interface CoTeacher {
  email: string;
  role: "editor" | "viewer";
  at: number;
}

/** Cards deleted together (a card with its follow-ups), kept so the teacher can put them back. Never sent to students. */
export interface TrashEntry {
  id: string;
  at: number;
  /** The card that was deleted (its follow-ups went with it). */
  title: string;
  /** Each lesson the cards came from, and where each card sat in it. */
  lessons: { lessonId: string; lessonTitle: string; cards: { m: Module; index: number }[] }[];
  /** Answers (or score ranges) on cards that stayed, which dealt these cards. */
  /** What dealt these cards: an answer (question `q`, option `option`, whose words were `text`), a score, a lesson. */
  inbound: { from: string; q: string; option: number; to: string; text?: string }[];
  /** It was deleted while held (students never had it): put back, it's held. */
  held?: boolean;
  /** A whole lesson or week (its cards are in `lessons` too, to show), and where it was. */
  unit?: { kind: "lesson"; weekId: string; index: number; lesson: Lesson } | { kind: "week"; index: number; week: Week };
  /** What was on Hold for these cards or lessons, put back with them. */
  heldParts?: import("./held").Held[];
  /** Who deleted it, when it wasn't the teacher by hand ("Claude", or an assistant's name). */
  by?: string;
}

export interface Course {
  /** Olive v0.1: one of her hidden copies, for a job on her laptop (lib/laptop): never listed, joined, exported or counted,
   *  and cleared away when the job is over. */
  sandbox?: { of: string; job: string };
  /** Deleted cards, lessons and weeks, newest last, each kept 30 days (lib/trash.ts). Never sent to students. */
  trash?: TrashEntry[];
  id: string;
  /** The teacher account that owns this course. The demo course has none. */
  ownerId?: string;
  /** Other teachers invited by email. Editors change the course; viewers only look. Never sent to students. */
  people?: CoTeacher[];
  title: string;
  subtitle?: string;
  /** The course's cover on the courses page: a picture (uploaded, found, or drawn by AI, with its credit), or a paper
   *  scene (one of lib/coverlib's motifs, in a colour). Unset: a paper scene picked from the course's name. */
  cover?: { image?: string; credit?: string; motif?: string; color?: string; seed?: number };
  createdAt?: number;
  skills?: Skill[];
  levels?: Level[];
  groups?: Group[];
  joinCode: string;
  /** Groupings made from cards (see Grouping). */
  groupings?: Grouping[];
  /** Students may message each other (Students → "Students can message each other"). Unset: yes. */
  peerMessages?: boolean;
  /** The course map shows where students are (who's on which card, how many went down each answer). Unset: yes. */
  mapLive?: boolean;
  /** Students see every path out of the cards (titles and the answers that deal them), not card backs. */
  openPaths?: boolean;
  access?: { joinOpen: boolean; passcode?: string; guestToken?: string;
    /** Students not on the class list may add themselves: straight in, or after the teacher lets them in. Unset: they can't. */
    selfJoin?: "open" | "approve" };
  profile: Profile;
  students: Student[];
  /** Students who added themselves and are waiting for the teacher to let them in. Teacher only. */
  waiting?: Student[];
  /** Students the teacher removed (not demo ones), kept so that adding them back gives them their own place again,
   *  with their work: by their account, their email, or their name (lib/seats takeBackSeat). */
  removed?: (Student & { removedAt: number })[];
  weeks: Week[];
  currentLessonId: string;
  enabledConnectors: string[];
  /**
   * Certificate of completion: on when set. A student earns it by finishing `percent` of their cards, or when the
   * teacher gives it (`given`: student → when). Students receive only `mine`, their own standing.
   */
  /** The course's time zone (its teacher's, IANA, e.g. "America/New_York"): due dates end at midnight there. */
  timeZone?: string;
  certificate?: { percent: number; given?: Record<string, number>; /** Earned by work, when (kept: a certificate isn't taken back if cards are added later). */ earned?: Record<string, number>; mine?: { earned: boolean; done: number; total: number; at?: number } };
  /** Sent to a student only: their overall grade, the teacher's (`set`) or worked out from graded cards (`pct`, 0 to 1). */
  myGrade?: { set?: string; pct?: number };
  /** A visitor's copy of the public sample course: when it expires (ms). Nobody owns it; it is never listed or claimed. */
  sample?: number;
}

export type Status = "todo" | "doing" | "done";

export interface Progress {
  /** Vote questions this student answered while the poll was anonymous: hidden from the teacher for good, whatever the
   *  card becomes later (deleted, made a plain question, made not anonymous). lib/anonpoll.ts */
  anonQ?: string[];
  /** A card this student's own anonymous vote dealt them (the poll's id): who has it, and their work on it, stays hidden
   *  for good. (`true`: marked before 0.6.99.97's recheck, looked at again.) */
  anonCard?: true | string;
  /** On an anonymous poll: the cards this student's vote deals as things are wired now, and since when (their work on
   *  one from then on is hidden: anonCard). (A plain list: kept for a few hours of 0.6.99.97, without the times.) */
  anonTo?: Record<string, number> | string[];
  /** Answers the teacher counted as right that weren't (a short answer's spelling): when, and what it was marked before,
   *  so it can be undone. The student is told. */
  counted?: Record<string, { at: number; was?: { result?: boolean; first?: boolean } }>;
  /** A sign-up the teacher put this student in (which group, when): said in their inbox. */
  placed?: { at: number; option: number };
  /** Short answers only a spelling slip away: how many times (not counted yet), and, the second time, the accepted
   *  spelling, offered to the student as "Is this your word?". */
  near?: Record<string, { n: number; word?: string }>;
  status: Status;
  output?: string;
  /** Option index (choice), indexes (multi), text (short), or option texts in order (order). */
  answers?: Record<string, AnswerValue>;
  results?: Record<string, boolean>;
  /** Card tree: the first answer to each question that deals cards. It decides which follow-ups this student gets. */
  dealt?: Record<string, AnswerValue>;
  /** Whether the first answer to each question was right (a card group's score counts these). */
  first?: Record<string, boolean>;
  /** A short answer's first words, the ones its score goes by (later answers change `answers`): what Count as right
   *  counts. Missing on answers from before (then `answers` is the first). */
  firstSaid?: Record<string, string>;
  score?: number;
  /** Recordings, files, and links the student added as their work. */
  work?: Attachment[];
  /** Self-assessment: skill id → level 1–4. */
  ratings?: Record<string, number>;
  /** Kept as one of the student's selected works. */
  starred?: boolean;
  /** Passages the student highlighted in the card text (character offsets), with an optional note. */
  highlights?: { start: number; end: number; note?: string }[];
  /** Playlist items watched, by id. */
  watched?: string[];
  /** Checklist items ticked, by index. */
  checks?: number[];
  /** Answers to the card's guided prompts, by index. */
  responses?: string[];
  /** Timed rehearsals, in seconds, newest last. */
  rehearsals?: number[];
  /** How each timed rehearsal felt, 1 (rough) to 4 (strong), aligned with rehearsals. */
  feel?: number[];
  /** Card group with tries: which try this is (1-based), and the scores (percent) of the tries before it. */
  attempt?: number;
  tries?: number[];
  /** Older quizzes: the best score so far (read when they're turned into card groups). */
  best?: number;
  /** The teacher's feedback on this work. */
  review?: Review;
  /** AI feedback on the latest hand-in (cards with AI feedback on): working on it, the feedback, or why it failed. */
  ai?: { state: "working" | "done" | "error"; at: number; model?: string; text?: string; error?: string; watched?: boolean; /** The video it watched, so the moments it names can show as stills. */ video?: string; /** The recording it listened to (GPT-6.3 Astra), so the moments it names can play from there. */ heard?: string; /** What it looked at (a fingerprint): the same work handed in again keeps its feedback. */ input?: string; /** A guided card's part names, as they were (the page shows them in bold). */ labels?: string[]; /** A ready picture with it (lib/viz), of the student's own work: kept apart from the words. */ viz?: import("./viz").Viz; /** The assistant who wrote it, as it looked then. */ by?: { name: string; face: { emoji?: string; svg?: string; color: string } }; /** Why it failed (lib/aitrouble), and on which service. */ why?: import("./aiwhy").AiWhy; provider?: string; /** Said to the student too (an error they can do something about, or that isn't a fault: Student View). */ forStudent?: boolean };
  /** Answers begun and not handed in yet, by question: an open answer, or every answer on a card handed in all at once. */
  drafts?: Record<string, AnswerValue>;
  /** The last save of their writing each open page sent (by page, in order): an older one arriving late is ignored. */
  savedSeq?: Record<string, number>;
  /** The page (a tab, on some device) that saved its writing last: a copy from another one, started from older
   *  writing, isn't saved over it. */
  savedTab?: string;
  /** The same, for answers kept as they're given (a page's tab and the question): an older change arriving late is left out. */
  draftSeq?: Record<string, number>;
  /** When the teacher had checked the last of its open answers. */
  checkedAt?: number;
  /** The student's last run of the Python in their answer (in their browser): which code (a key), what it printed. */
  run?: { key: string; output: string; error?: string; at: number };
  /** When the work was last handed in (a revision too). */
  handedAt?: number;
  /** A page a group wrote together: who pressed Hand in (a student id). */
  handedBy?: string;
  /** Each time it was submitted (cards that keep versions, lib/kinds keepsVersions), oldest first: what was sent, kept
   *  as it was. What's written after is the student's own until they Re-submit. A teacher opening a version marks it
   *  seen; until then the student can delete it. */
  submissions?: Submission[];
  /** What was handed in (or posted) was changed since: when. */
  editedAt?: number;
  /** A discussion post someone else (a classmate or the teacher) has seen: when. From then on it stays as it was posted,
   *  unless the teacher asks for a revision. */
  seenAt?: number;
  /** Classmates' comments on this work (cards whose classmates can comment), oldest first. To a student they come with
   *  names (`name`), and `mine` on their own. */
  peerNotes?: PeerNote[];
  /** Sent to the student only: handed in, but the card isn't done until they comment on `peerLeft` more classmates. */
  handedIn?: boolean;
  peerLeft?: number;
  /** They gave all the feedback on classmates' pages the card asked for, at the time: done, and it stays so as more
   *  classmates hand in (lib/pages feedbackLeft). */
  peerMet?: boolean;
  /** Feedback from earlier rounds (newest first): a revision asked, then the work looked at again. */
  earlier?: Review[];
  /** What they'd done before the teacher changed the card's kind or a question's form (lib/merge): kept to read, not
   *  lost. Oldest first. */
  asWas?: { at: number; text: string }[];
  /** The card was put back in the student's hand by "Ask to revise" (so taking that back, or approving, finishes it again). */
  reopened?: boolean;
  /** Comments on the student's own copy of a Text card: the teacher's (on a passage, `quote`) and replies to them. */
  notes?: DocNote[];
  /** Updates posted onto the card: a teacher's form, or notes from a class session. */
  updates?: ExternalUpdate[];
  /** The student's answers to the card's student form, by question id. */
  form?: { answers: Record<string, string>; at: number };
  /** Guided first-speech flow: chosen path, answers per step, and the arranged tiles. */
  flow?: { path?: "idea" | "story"; step?: number; answers: Record<string, string>; tiles?: { id: string; kind: string; text: string }[] };
  /** Speech builder: the current draft and saved versions. */
  speech?: { fields: SpeechFields; versions: { at: number; label?: string; fields: SpeechFields }[] };
  /** Sent to students only: answer keys and explanations they've earned the right to see. */
  reveal?: Record<string, { answer?: number; answerSet?: number[]; order?: string[]; accept?: string; explain?: string }>;
  updatedAt: number;
}

/** A piece of work a student posts to their group's Collab Studio. */
export interface StudioPost {
  id: string;
  moduleId: string;
  studentId: string;
  groupId: string;
  title: string;
  audience: string;
  purpose: string;
  skill: string;
  question: string;
  /** Sub-skills the poster asks peers to give feedback on: their own rubric. */
  rubric?: string[];
  text: string;
  work: Attachment[];
  likes?: string[];
  createdAt: number;
  updatedAt: number;
}

/** Structured peer feedback on a studio post. */
export interface Feedback {
  id: string;
  postId: string;
  fromId: string;
  observed: string;
  effect: string;
  next: string;
  level?: number;
  /** Per-criterion feedback on the poster's rubric. */
  rubric?: Record<string, { level?: number; note?: string }>;
  /** Marked helpful by the person who received it. */
  helpful?: boolean;
  createdAt: number;
}

export interface Post {
  id: string;
  moduleId: string;
  /** Empty when the post is anonymous and you aren't its author or the teacher. */
  studentId: string;
  text: string;
  createdAt: number;
  work?: Attachment[];
  likes?: string[];
  votes?: string[];
  comments?: Comment[];
  anonymous?: boolean;
  /** False while waiting for the teacher's approval. */
  approved?: boolean;
  /** Set only for students: this is your own post. */
  mine?: boolean;
  /** Set by the teacher. */
  pinned?: boolean;
  /** Which topic it's under, when the discussion has topics. */
  section?: string;
  editedAt?: number;
  /** In a discussion by groups: the group it's in (a teacher's post without one is for everyone). */
  groupId?: string;
}

export interface ToolLogEntry {
  studentId: string;
  moduleId: string;
  connector: string;
  action: string;
  at: number;
}

/** 课堂动态：学生做了什么。老师端的通知中心读这个。 */
export interface ClassEvent {
  id: string;
  at: number;
  kind: "done" | "post" | "wrong" | "quiz" | "tool" | "studio" | "feedback";
  studentId: string;
  moduleId: string;
  text: string;
}

/** Live-class data (a quick poll, raised hands) from before Questhand dropped live classes: kept only so old saved data reads. */
export interface Live {
  poll?: { id: string; question: string; options: string[]; votes: Record<string, number>; open: boolean; at: number };
  hands: Record<string, { kind: "question" | "stuck"; note?: string; at: number }>;
}

export type ProgressMap = Record<string, Record<string, Progress>>; // 学生 → 模块 → 进度

/** A classmate's comment on a student's handed-in work. */
export interface PeerNote {
  id: string; by: string; text: string; at: number; name?: string; mine?: boolean;
  /** A recording, picture or file with it, or instead of words. */
  work?: Attachment[];
  /** The feedback it answers; unset: it's on the page. */
  replyTo?: string;
  /** Which version of the page it was about (a short code of its text). */
  on?: string;
  /** The page's writer marked this feedback helpful. */
  helpful?: boolean;
  /** Sent to students: the page has changed since. */
  stale?: boolean;
  /** Changed after it was posted (the teacher's own replies can be): when. */
  editedAt?: number;
}

/** Sent to a student who has handed in a card whose classmates see each other's work: what each classmate handed in. */
export interface PeerWork { studentId: string; name: string; /** Written as formatted text. */ rich?: boolean; output?: string; work?: Attachment[]; at?: number; /** Changed since it was posted: when. */ edited?: number; notes: PeerNote[] }

export interface CourseState {
  course: Course;
  progress: ProgressMap;
  posts: Post[];
  toolUse: Record<string, Record<string, number>>; // 学生 → 模块 → 次数
  events: ClassEvent[]; // 只有老师端拿到
  /** Paths students picked: student → slot → variant. */
  choices: Record<string, Record<string, string>>;
  /** For a student: classmates' handed-in work on cards that share it, by card (only once they've handed in their own). */
  peerWork?: Record<string, PeerWork[]>;
  /** For a student, on a discussion where they post first: how many classmates have posted, and the first few names. */
  peersWaiting?: Record<string, { n: number; names: string[] }>;
  /** Timestamped notes on recordings this viewer can see. */
  marks: Mark[];
  /** Feedback a student marked as tried: student → feedback key → when. */
  uptake: Record<string, Record<string, number>>;
  /** Reminders from the teacher (students get their own). */
  nudges: Nudge[];
  /** For students, votes are counts only (plus their own) and hands are their own. */
  /** For teachers: an anonymous poll's counts, by card and question (who voted what isn't sent). */
  pollTallies?: Record<string, Record<string, number[]>>;
  /** For teachers: cards an anonymous poll dealt (lib/anonpoll anonFollowUps), how many students have each and how
   *  many finished it (who isn't sent). */
  anonDealt?: Record<string, { has: number; done: number }>;
  /** For teachers who can edit: cards held back (lib/held.ts). */
  held?: import("./held").Held[];
  /** Teacher views only: this teacher's role, and who owns the course. */
  me?: { role: "owner" | "editor" | "viewer"; owner?: { name: string; email: string; picture?: string }; mail?: boolean; /** The viewer's own email. */ email?: string; /** Pages students have begun (lib/pages.ts): how those are written stays. */ begun?: string[] };
}

/** Feedback, scores, and links sent to a student's card from an outside tool. */
export interface ExternalUpdate {
  id: string;
  /** Where it came from, e.g. "Workshop 2 form". */
  source: string;
  text?: string;
  next?: string;
  /** skill id → level 1–4. Counts as evidence in the student's skill picture. */
  levels?: Record<string, number>;
  score?: { value: number; max?: number };
  links?: { title?: string; url: string }[];
  /** Answers to the teacher's own questions on a card form. */
  answers?: { q: string; a: string }[];
  at: number;
}

/** A card group as a student sees it: its cards in order, and its score once it's done. */
export type DeckView = { id: string; title: string; members: string[]; done?: boolean; score?: number; /** With tries: how many, which this is, the score that counts so far (the best, or the average), and which. */ attempts?: number; attempt?: number; counted?: number; average?: boolean; paths?: { to?: string; title?: string; type?: ModuleType; why?: string }[] };
