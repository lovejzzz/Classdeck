// Card kinds and faces, checked without a server: npx tsx tests/kinds.test.ts
import { filledOptions, mixedOrder, optionOrder, wallProgress, withoutBlanks } from "../lib/grading";
import { ANSWER_FORMS, FAMILIES, addToGroup, asKind, faceMeta, faceOf, familyOf, isPoll, kindOf, newCard, reviewableCard, unfinished, withKind, waitsOn } from "../lib/kinds";
import type { Attachment, Lesson, Module } from "../lib/types";
import { studentsOf, visibleModules } from "../lib/profile";
import { quizzesToGroups } from "../lib/quizgroups";
import { bestOf, dealtTo, groupScore, SCORE } from "../lib/branching";
import type { Progress } from "../lib/types";

const card = (extra: Partial<Module> = {}): Module => ({ id: "m", type: "read", title: "t", body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
const att = (kind: Attachment["kind"], url: string): Attachment => ({ id: "a", kind, url });
const rows: [string, boolean][] = [];
const check = (name: string, ok: boolean) => rows.push([name, ok]);

// A Content card's face follows its first piece of media.
check("no media: Text", faceOf(card({ kind: "content" })) === "text");
check("a picture: Image", faceOf(card({ kind: "content", attachments: [att("image", "/a.png")] })) === "image");
check("a YouTube link: Video", faceOf(card({ kind: "content", attachments: [att("link", "https://www.youtube.com/watch?v=x")] })) === "video");
check("a page link: Link", faceOf(card({ kind: "content", attachments: [att("link", "https://en.wikipedia.org/wiki/Cadence")] })) === "link");
check("an uploaded video: Video", faceOf(card({ kind: "content", attachments: [att("video", "/api/upload/x.webm")] })) === "video");
check("an uploaded voice note: Recording", faceOf(card({ kind: "content", attachments: [att("audio", "/api/upload/x.m4a")] })) === "recording");
// A Content card left as it was added stays off students' boards; one with a title of its own, words or media doesn't.
check("a blank new Content card is unfinished", unfinished(card({ kind: "content", title: "New Content card", body: "" })));
check("a titled Content card is not", !unfinished(card({ kind: "content", title: "Take a break", body: "" })));
check("a Content card with words is not", !unfinished(card({ kind: "content", title: "New Content card", body: "Hi" })));
check("a Content card with media is not", !unfinished(card({ kind: "content", title: "New Content card", attachments: [att("image", "/a.png")] })));

// A poll is a Choice card with no right answer.
const oldPoll = withKind(card({ type: "practice", poll: true, questions: [{ id: "q", text: "?", options: ["a", "b"], answer: 1, next: ["x", null] }] }));
check("a poll card is a Choice card with no right answer", oldPoll.kind === "choice" && oldPoll.poll === true && oldPoll.questions?.[0].answer === undefined && oldPoll.questions?.[0].next?.[0] === "x");
check("a poll looks like a poll", faceOf(oldPoll) === "poll" && isPoll(oldPoll));
check("withKind leaves a current poll alone", withKind(oldPoll) === oldPoll);
check("a rating card becomes a poll", isPoll(withKind(card({ type: "selfcheck" as never }))));
check("an unknown kind falls back to its type", withKind(card({ kind: "text" as never })).kind === "content");

// The right-answer switch.
const quizQ = asKind(oldPoll, "choice", false);
check("switching a poll to one-is-right marks no answer by itself and keeps its wiring", !quizQ.poll && quizQ.questions?.[0].answer === undefined && quizQ.questions?.[0].next?.[0] === "x" && faceOf(quizQ) === "choice");
const back = asKind(quizQ, "choice", true);
check("and back to a poll drops the answer", back.poll === true && back.questions?.[0].answer === undefined);
check("turning a poll into Content drops poll and questions", (() => { const c = asKind(oldPoll, "content"); return !c.poll && !c.questions && c.type === "read"; })());
check("an older quiz card is a Choice card on its own", kindOf(card({ type: "quiz" as never })) === "choice" && asKind(card({ type: "quiz" as never, questions: [{ id: "q", text: "?", options: ["a", "b"], answer: 0 }] }), "choice").type === "practice");

// Adding a question to a card group.
const g = card({ id: "g", kind: "group", type: "group", members: ["a", "b"] });
const l = { modules: [card({ id: "x" }), g, card({ id: "a" }), card({ id: "b" }), card({ id: "y" })] };
const { lesson: l2, card: added } = addToGroup(l, "g");
check("the new question goes right after the group's last card", l2.modules.map((m) => m.id).join() === `x,g,a,b,${added.id},y`);
check("and joins the group", l2.modules.find((m) => m.id === "g")?.members?.join() === `a,b,${added.id}`);
check("it is a Choice card with no answer marked yet, named in order", added.kind === "choice" && !added.poll && added.title === "Question 3" && added.questions?.[0].answer === undefined);
check("a new poll card", isPoll(newCard("choice", undefined, true)) && newCard("choice", undefined, true).title === "New Poll card");

// Two kinds of card: Content and Question. A Question card is answered with choices, an open answer or a discussion.
check("two kinds of card: Content and Question", FAMILIES.map((f) => f.name).join() === "Content,Question");
check("a Question card starts with choices", FAMILIES[1].start === "choice" && newCard(FAMILIES[1].start).title === "New Question card");
check("two ways to answer a Question card", ANSWER_FORMS.map((k) => k.id).join() === "choice,answer" && ANSWER_FORMS.every((k) => familyOf(k.id) === "question"));
const swapped = asKind(asKind(card({ title: "Look", body: "words" }), "choice"), "content");
check("a card swapped to Question and back keeps its words, and has no question left", swapped.title === "Look" && swapped.body === "words" && kindOf(swapped) === "content" && !swapped.questions);

// "Add the next question": a card on its own becomes a card group with the new card; a grouped card's group grows.
const solo = { modules: [card({ id: "x", kind: "content" }), card({ id: "q1", kind: "choice", type: "practice", title: "Chords" })] };
{ // Options left blank
  const b = (x: object) => withoutBlanks(card({ kind: "choice", type: "practice", questions: [{ id: "q", text: "?", options: ["A", "", "C", " "], answer: 2, next: ["a", null, "c", null], ...x }] as Module["questions"] })).questions![0];
  check("blank options go; the right one and what each deals move with theirs", b({}).options.join() === "A,C" && b({}).answer === 1 && b({}).next!.join() === "a,c");
  check("several right answers too", b({ kind: "multi", answer: undefined, answerSet: [0, 1, 2] }).answerSet!.join() === "0,1");
  check("two stay, filled or not", b({ options: ["A", "", ""], answer: 0, next: undefined }).options.join() === "A,");
  check("a card just started keeps its blanks", withoutBlanks(card({ questions: [{ id: "q", text: "", options: ["", ""], answer: 0 }] })).questions![0].options.length === 2);
  check("students never see one", optionOrder({ id: "q", text: "?", options: ["A", "", "C"] }, "s", true).sort().join() === "0,2" && filledOptions({ options: ["", ""] }).length === 2);
}
{ // Several questions on a card, each right or a vote
  const two = card({ kind: "choice", type: "practice", questions: [{ id: "a", text: "A", options: ["x", "y"], answer: 0 }, { id: "b", text: "B", options: ["x", "y"], poll: true }] });
  check("a card with several questions keeps them, and stays a Choices card", withKind(two) === two && faceMeta(two).name === "Quiz");
  const all = withKind(card({ kind: "choice", type: "practice", poll: true, questions: [{ id: "a", text: "A", options: ["x", "y"] }, { id: "b", text: "B", options: ["x", "y"] }] }));
  check("a poll given a second question keeps both, each a vote", !all.poll && all.questions!.length === 2 && all.questions!.every((q) => q.poll) && faceMeta(all).name === "Poll");
  const one = withKind(card({ kind: "choice", type: "practice", questions: [{ id: "a", text: "A", options: ["x", "y"], poll: true }] }));
  check("left with only a vote, it's a poll", !!one.poll && !one.questions![0].poll && isPoll(one));
}
// Put-in-order questions reach students mixed up, never already solved.
const steps = ["Dm7", "G7", "Cmaj7"];
check("order options are never sent in the right order", Array.from({ length: 50 }, (_, i) => mixedOrder(steps, `q${i}`)).every((o) => o.join() !== steps.join() && [...o].sort().join() === [...steps].sort().join()));
check("an order card is labelled Put in order", faceMeta(card({ kind: "choice", type: "practice", questions: [{ id: "q", kind: "order", text: "", options: steps }] })).name === "Put in order");

// Peer review on a discussion: done once you've posted and replied to enough different classmates (not yourself, not the teacher).
const wall = [
  { id: "p1", moduleId: "w", studentId: "ada", comments: [{ from: "ben" }, { from: "ben" }] },
  { id: "p2", moduleId: "w", studentId: "ben", comments: [{ from: "ben" }] },
  { id: "p3", moduleId: "w", studentId: "teacher", comments: [{ from: "ben" }] },
  { id: "p4", moduleId: "w", studentId: "cy", comments: [] },
];
check("replies to one classmate count once, own post and teacher post don't count", wallProgress(wall, "w", "ben", 2).replied === 1 && !wallProgress(wall, "w", "ben", 2).done && wallProgress(wall, "w", "ben", 1).done);
check("no post yet: not done even with replies", !wallProgress(wall.filter((p) => p.studentId !== "ben"), "w", "ben", 1).done);

// Faces follow what's in the card, past the media: who writes in it, tables, files, and what a question asks for.
check("a PDF: File, named by its type", faceOf(card({ kind: "content", attachments: [{ id: "a", kind: "file", url: "/x/handout.pdf", name: "handout.pdf" }] })) === "file" && faceMeta(card({ kind: "content", attachments: [{ id: "a", kind: "file", url: "/x/handout.pdf", name: "handout.pdf" }] })).name === "PDF");
check("each student writes: Page", faceMeta(card({ kind: "answer", type: "submit" })).name === "Page");
check("classmates give feedback: Discussion", faceMeta(card({ kind: "answer", type: "submit", peers: "comment" })).name === "Discussion");
check("a Content card students write in is a Question card: a worksheet", kindOf(card({ kind: "content", writers: "each" })) === "worksheet" && familyOf(kindOf(card({ kind: "content", writers: "group" }))) === "question");
check("withKind stores it as a Page, and keeps who writes it", (() => { const w = withKind(card({ kind: "content", writers: "group", body: "Fill in" })); return w.kind === "answer" && w.type === "submit" && w.start === "Fill in" && w.body === "" && w.writers === "group" && w.suit === "question"; })());
check("a worksheet becomes a Page once: its text is moved, not moved again", (() => { const w = withKind(card({ kind: "worksheet", writers: "each", body: "T" })); const x = withKind({ ...w, body: "Task" }); return w.writers === undefined && w.start === "T" && x === withKind(x) && x.start === "T" && x.body === "Task"; })());
check("a Page turned into Content keeps the words it started from", asKind(card({ kind: "answer", type: "submit", body: "Task", start: "T" }), "content").body === "Task\n\nT");
check("an old discussion stays one, wall and all", (() => { const m = card({ kind: "discussion", type: "wall", wall: { posting: "students", comments: true, reactions: "likes", anonymous: true, approval: false } }); const w = withKind(m); return w === m && faceOf(w) === "discussion"; })());
check("switching a worksheet to Content: students only read it", asKind(card({ kind: "worksheet", writers: "class" }), "content").writers === undefined);
check("a group writes together: Group page", faceOf(card({ kind: "content", writers: "group" })) === "doc" && faceMeta(card({ kind: "content", writers: "group" })).name === "Group page");
check("the class writes together: Class page", faceMeta(card({ kind: "content", writers: "class" })).name === "Class page");
check("text with a table: Table", faceOf(card({ kind: "content", body: "Hi\n\n| a | b |\n| --- | --- |\n| 1 | 2 |" })) === "table");
check("a picture beats a table", faceOf(card({ kind: "content", body: "| a |\n| --- |\n| 1 |", attachments: [att("image", "/a.png")] })) === "image");
const ch = (qs: Module["questions"], extra: Partial<Module> = {}) => card({ kind: "choice", type: "practice", questions: qs, ...extra });
check("pick several: Checkboxes", faceOf(ch([{ id: "q", kind: "multi", text: "Which?", options: ["a", "b"], answerSet: [0, 1] }])) === "checkboxes");
check("a typed answer: Short answer", faceMeta(ch([{ id: "q", kind: "short", text: "Which?", options: [], accept: ["x"] }])).name === "Short answer");
check("two questions: Quiz", faceOf(ch([{ id: "q", text: "A?", options: ["a", "b"], answer: 0 }, { id: "r", text: "B?", options: ["a", "b"], answer: 1 }])) === "quiz");
check("a blank second question doesn't make a quiz", faceOf(ch([{ id: "q", text: "A?", options: ["a", "b"], answer: 0 }, { id: "r", text: "", options: ["", ""] }])) === "choice");
check("a poll that makes groups: Sign-up", faceOf(ch([{ id: "q", text: "Which?", options: ["a", "b"] }], { poll: true, signup: { names: true } })) === "signup");

// A card for some students: on their boards only. An older card for one student still works.
{
  const some = card({ id: "some", kind: "content", body: "x", title: "For two", audience: { kind: "student", studentId: "s1", studentIds: ["s1", "s3"] } });
  const one = card({ id: "one", kind: "content", body: "x", title: "For one", audience: { kind: "student", studentId: "s2" } });
  const lesson = { id: "l", title: "L", modules: [some, one], branches: {} } as unknown as Lesson;
  const sees = (sid: string) => visibleModules(lesson, sid).map((m) => m.id).join();
  check("a card for some students is on each of their boards", sees("s1") === "some" && sees("s3") === "some");
  check("…and not on anyone else's", sees("s4") === "");
  check("a card made for one student before still reaches them", sees("s2") === "one" && studentsOf(one.audience).join() === "s2");
  check("some students with no one picked yet: no one", studentsOf({ kind: "student", studentId: "", studentIds: [] }).length === 0);
}

// Feedback is for work handed in: an open answer or a worksheet, never a card that's only read.
check("an open answer can be reviewed", reviewableCard(card({ kind: "answer", type: "submit" })));
check("a Page each student fills in can be reviewed", reviewableCard(withKind(card({ kind: "worksheet", writers: "each" }))));
check("a discussion waits for the teacher only when a revision was asked", (() => { const m = card({ kind: "answer", type: "submit", peers: "comment", peersNow: true }); const p = { status: "done", updatedAt: 5, handedAt: 5 }; return !waitsOn(m, p) && waitsOn({ ...m, peersNow: undefined }, p) && waitsOn(m, { ...p, review: { verdict: "revise", at: 4 } }); })());
check("a Content card can't, not even an older Watch & listen one", !reviewableCard(card({ kind: "content" })) && !reviewableCard(card({ kind: "content", type: "explore" as never })));
check("a quiz question and a discussion can't", !reviewableCard(card({ kind: "choice", type: "practice", questions: [{ id: "q", text: "A?", options: ["a", "b"], answer: 0 }] })) && !reviewableCard(card({ kind: "discussion", type: "wall" })));

// Older quizzes become card groups (0.2.87), students' answers and scores with them.
{
  const qs = [1, 2, 3, 4].map((i) => ({ id: `z${i}`, text: `Z${i}?`, options: ["right", "wrong"], answer: 0, ...(i === 1 ? { next: ["help1", null] } : {}) }));
  const quiz = card({ id: "qz", type: "quiz" as never, kind: "choice", title: "Old quiz", body: "Four questions.", attempts: 2, due: "2026-12-01", questions: qs,
    bands: [{ min: 0, next: "low" }, { min: 75, next: "high" }], ...({ timeLimit: 10, shuffle: true } as object) });
  const mods = [card({ id: "before" }), quiz, card({ id: "low", title: "Low" }), card({ id: "high", title: "High" }), card({ id: "help1", title: "Help" })];
  const p = (x: object) => ({ updatedAt: 1, ...x }) as Progress;
  const progress: Record<string, Record<string, Progress>> = {
    // Handed in: 3 of 4 (75%).
    done: { qz: p({ status: "done", answers: { z1: 0, z2: 0, z3: 0, z4: 1 }, results: { z1: true, z2: true, z3: true, z4: false }, score: 3, best: 3, attempt: 1, dealt: { z1: 0, [SCORE]: [75] } }) },
    // Half-way through, not handed in.
    mid: { qz: p({ status: "doing", answers: { z1: 1 }, results: { z1: false }, startedAt: 5 }) },
    // Handed in twice: 25%, then 100%.
    again: { qz: p({ status: "done", answers: { z1: 0, z2: 0, z3: 0, z4: 0 }, results: { z1: true, z2: true, z3: true, z4: true }, score: 4, best: 4, attempt: 2, dealt: { z1: 1, [SCORE]: [25, 100] } }) },
  };
  const out = quizzesToGroups(mods, progress);
  const g = out.find((m) => m.id === "qz")!;
  check("a quiz becomes a card group with its id, ranges, tries and due date", g.type === "group" && g.attempts === 2 && g.bands?.length === 2 && g.due === "2026-12-01" && g.members?.length === 4);
  check("…its questions are Choice cards right after it, each keeping its wiring", out.map((m) => m.id).join() === "before,qz,qz-q1,qz-q2,qz-q3,qz-q4,low,high,help1"
    && out.filter((m) => g.members!.includes(m.id)).every((m) => m.type === "practice" && m.questions?.length === 1) && out.find((m) => m.id === "qz-q1")!.questions![0].next?.[0] === "help1");
  check("…and the timer and shuffle are gone", !("timeLimit" in g) && !("shuffle" in g));
  const sc = (sid: string) => groupScore(g, out, progress[sid]);
  check("a handed-in quiz is a finished group with the same score", sc("done").done && sc("done").pct === 75 && progress.done.qz.status === "done" && progress.done.qz.dealt?.[SCORE] === 75);
  check("…its cards are the same (score and answer)", [...dealtTo(out, progress.done)].sort().join() === "help1,high");
  check("a quiz half-way is a group half-way, answers kept", !sc("mid").done && progress.mid["qz-q1"]?.answers?.z1 === 1 && progress.mid.qz.status === "doing");
  check("a quiz taken twice keeps the earlier try", JSON.stringify(progress.again.qz.tries) === "[25]" && progress.again.qz.attempt === 2 && bestOf(progress.again.qz) === 100);
  check("…and the card its best score deals", [...dealtTo(out, progress.again)].sort().join() === "high");
  check("turning it again changes nothing", quizzesToGroups(out, progress) === out);
  // A one-question quiz is a Choice card; an old quiz inside a card group stays one card too.
  const one = quizzesToGroups([card({ id: "one", type: "quiz" as never, questions: [qs[0]] })]);
  check("a one-question quiz becomes a Choice card", one.length === 1 && one[0].type === "practice");
}

const failed = rows.filter(([, ok]) => !ok);
for (const [n] of failed) console.log("  ✗", n);
console.log(`${rows.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
