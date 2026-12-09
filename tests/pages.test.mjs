// Pages: who writes, who gives feedback, what each lets a student see and do, and what old cards become.
//   node tests/pages.test.mjs [baseUrl]     (needs a running server; makes @example.test accounts)
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n}${d !== undefined ? ` — ${JSON.stringify(d).slice(0, 300)}` : ""}`); };
async function up(t, first, as) {
  const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `${t}-live-${run}@example.test`, firstName: first, lastName: "X", as, password: randomBytes(10).toString("hex") }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  return r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
}
const api = async (c, p, b) => { const r = await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${c}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); return { s: r.status, ...(await r.json().catch(() => ({}))) }; };
const T = await up("t", "Tess", "teacher"), S = {};
for (const n of ["Ana", "Ben", "Chloe", "Dan"]) S[n] = { c: await up(n.toLowerCase(), n, "student") };
const { Ana, Ben, Chloe, Dan } = S;
const cid = (await api(T, "/api/courses")).courses.find((c) => /Questhand 101/.test(c.title)).id, C = `/api/course/${cid}`;
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
const code = (await api(T, C)).course.joinCode;
for (const n in S) S[n].id = (await api(S[n].c, "/api/auth", { action: "joinCode", code })).studentId;
const full = () => api(T, C);
await api(T, C, { op: "saveGrouping", grouping: { name: "Lab", groups: [{ name: "Red", studentIds: [Ana.id, Ben.id] }, { name: "Blue", studentIds: [Chloe.id, Dan.id] }] } });
const lab = (await full()).course.groupings.find((x) => x.name === "Lab"), [red, blue] = lab.groups;
const only = (...ids) => ({ kind: "student", studentId: ids[0], studentIds: ids });
const pg = (id, x) => ({ id, title: id, body: "Task", audience: { kind: "all" }, tools: [], attachments: [], type: "submit", kind: "answer", ...x });
const mates = (x) => ({ peers: "comment", peersNow: true, peerReplies: 1, ...x });
const old = (id, x) => ({ id, title: id, body: "## Fill in", audience: { kind: "all" }, tools: [], attachments: [], type: "read", kind: "worksheet", ...x });
const wall = { id: "old-wall", title: "old-wall", body: "Say hi", audience: { kind: "all" }, tools: [], attachments: [], type: "wall", kind: "discussion", wall: { posting: "students", comments: true, reactions: "likes", anonymous: true, approval: true, sections: ["A", "B"], replies: 2, structured: true } };
const cards = [pg("home"), pg("disc", mates()), pg("peer", { peers: "comment", peerReplies: 2 }), pg("start", { start: "What I saw:" }), pg("grp", { writers: "group", grouping: lab.id, start: "We tried:" }), pg("show", { writers: "group", grouping: lab.id, ...mates() }), pg("cls", { writers: "class", start: "| a |\n| --- |" }),
  pg("ingrp", mates({ peersIn: "group", grouping: lab.id })), pg("some", mates({ audience: only(Ana.id, Ben.id) })), old("w1", { writers: "each" }), old("w2", { writers: "group", grouping: lab.id }), old("w3", { writers: "class" }), old("w4", { kind: "content", writers: "each" }), wall];
const lessonNow = async () => (await full()).course.weeks[0].lessons[0];
const l0 = await lessonNow();
ok("saved", (await api(T, C, { op: "saveLesson", lesson: { ...l0, modules: [...l0.modules, ...cards] } })).ok);
const M = async (id) => (await lessonNow()).modules.find((m) => m.id === id);
const see = async (n) => { const j = await api(S[n].c, `${C}?as=${S[n].id}`); return { ...j, p: j.progress[S[n].id] ?? {}, m: (id) => j.course.weeks.flatMap((w) => w.lessons).flatMap((x) => x.modules).find((m) => m.id === id), peers: (id) => j.peerWork?.[id] }; };
const act = (n, b) => api(S[n].c, C, { studentId: S[n].id, ...b });
const hand = (n, id, output) => act(n, { op: "setProgress", moduleId: id, status: "done", output });
const note = (n, id, to, text, x) => act(n, { op: "peerNote", moduleId: id, to: S[to].id, text, ...x });
const write = (n, key, md) => api(S[n].c, `/api/collab/${cid}`, { doc: key, md });
const change0 = async (id, x) => { const l = await lessonNow(); await api(T, C, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === id ? { ...m, ...x } : m)) } }); return M(id); };
const key = (id, g) => `${id}:g:${lab.id}~${g.id}`;

// Old cards
const [w1, w2, w3, w4, ow] = await Promise.all(["w1", "w2", "w3", "w4", "old-wall"].map(M));
ok("a worksheet becomes a Page that starts from its text", w1.kind === "answer" && w1.type === "submit" && w1.start === "## Fill in" && w1.body === "" && !w1.writers, w1);
ok("…and stays who it was for", w2.writers === "group" && w2.grouping === lab.id && w3.writers === "class" && w4.kind === "answer" && w4.start === "## Fill in");
ok("an old discussion is kept as it was", ow.kind === "discussion" && ow.type === "wall" && JSON.stringify(ow.wall) === JSON.stringify(wall.wall), ow.wall);
await act("Ana", { op: "addPost", moduleId: "old-wall", text: "old post" });
{ const l = await lessonNow(); await api(T, C, { op: "saveLesson", lesson: { ...l, title: "Renamed" } }); }
ok("…after saving the lesson again too, posts and all", JSON.stringify((await M("old-wall")).wall) === JSON.stringify(wall.wall) && (await full()).posts.some((p) => p.text === "old post") && (await M("w1")).start === "## Fill in");
ok("an old worksheet's group page keeps its address", (await write("Ana", key("w2", red), "Red here")).s === 200);
// Homework
await hand("Ana", "home", "Mine");
let b = await see("Ben");
ok("homework: classmates see nothing of it", !b.peers("home") && !JSON.stringify(b).includes('"Mine"'));
ok("…and can't give feedback", (await note("Ben", "home", "Ana", "x")).s === 400);
ok("…and the teacher has it waiting", (await api(T, "/api/courses")).courses.find((c) => c.id === cid).toReview >= 1);
// Starting words
ok("a page handed in as given is refused", (await hand("Ana", "start", "What I saw: ")).s === 400);
ok("…with something written it isn't", (await hand("Ana", "start", "What I saw: water")).ok);
await act("Ben", { op: "addWork", moduleId: "start", attachment: { kind: "link", url: "https://example.com/a", name: "a" }, work: { kind: "link", url: "https://example.com/a", name: "a" } });
const bw = (await full()).progress[Ben.id]?.start?.work?.length;
ok("…nor with something added to it", bw === 1 && (await hand("Ben", "start", "What I saw:")).ok, bw);
// Homework opened up later becomes a discussion
{ const l = await lessonNow(); await api(T, C, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === "home" ? { ...m, ...mates() } : m)) } }); }
b = await see("Ben");
ok("opened to classmates: it's a discussion, nothing moved", b.peers("home")?.[0]?.output === "Mine");
// A discussion
const waiting = async () => (await api(T, "/api/courses")).courses.find((c) => c.id === cid).toReview, w0 = await waiting();
ok("nobody has posted: nothing to see", (await see("Ben")).peers("disc")?.length === 0);
await hand("Ana", "disc", "Ana says");
ok("a discussion doesn't wait for the teacher", (await waiting()) === w0, [w0, await waiting()]);
let a = await see("Ana");
ok("first to post is done (there's no one to answer yet)", a.p.disc.status === "done");
b = await see("Ben");
ok("seen right away, before posting", b.peers("disc")?.[0]?.output === "Ana says" && b.peers("disc")[0].name === "Ana X", b.peers("disc"));
ok("feedback right away, before posting", (await note("Ben", "disc", "Ana", "Nice")).ok);
ok("…with no page of one's own it isn't done", (await see("Ben")).p.disc?.status !== "done");
await hand("Ben", "disc", "Ben says");
ok("posted and given feedback: done", (await see("Ben")).p.disc.status === "done");
a = await see("Ana");
ok("now there's someone, Ana owes one", a.p.disc.status === "doing" && a.p.disc.handedIn && a.p.disc.peerLeft === 1);
ok("Ana sees Ben's feedback, with the name", a.p.disc.peerNotes[0].text === "Nice" && a.p.disc.peerNotes[0].name === "Ben X" && !a.p.disc.peerNotes[0].stale);
const n1 = a.p.disc.peerNotes[0].id;
ok("not on one's own page…", (await note("Ana", "disc", "Ana", "me")).s === 400);
ok("…but answers there", (await note("Ana", "disc", "Ana", "Thanks", { replyTo: n1 })).ok);
ok("anyone can answer it too", (await note("Chloe", "disc", "Ana", "Agree", { replyTo: n1 })).ok);
ok("an answer to something gone is refused", (await note("Chloe", "disc", "Ana", "?", { replyTo: "nope" })).s === 400);
ok("answering isn't feedback on one's own page", (await see("Ana")).p.disc.peerLeft === 1);
await note("Ana", "disc", "Ben", "", { work: [{ kind: "audio", url: "/api/upload/x.webm", name: "voice" }] });
const fb = (await see("Ben")).p.disc.peerNotes;
await note("Ana", "disc", "Ben", "And words");
ok("feedback in words finishes it", (await see("Ana")).p.disc.status === "done", fb);
// (0.6.44) Once someone else has seen a post, it stays as posted: the writer's change is refused.
const changed = await act("Ana", { op: "setProgress", moduleId: "disc", output: "Ana says more" });
a = await see("Ana");
ok("a post others have seen stays as posted", changed.s === 400 && a.p.disc.output === "Ana says" && a.p.disc.peerNotes.find((n) => n.id === n1).stale !== true, changed);
ok("the teacher takes part", (await api(T, C, { op: "peerNote", asTeacher: true, studentId: Ana.id, moduleId: "disc", to: Ana.id, text: "From me" })).ok && (await see("Ana")).p.disc.peerNotes.some((n) => n.by === "teacher" && n.name === "Your teacher"));
ok("a student can't speak as the teacher", (await (async () => { await act("Chloe", { op: "peerNote", asTeacher: true, moduleId: "disc", to: Ana.id, text: "fake" }); return (await see("Ana")).p.disc.peerNotes.find((n) => n.text === "fake")?.by; })()) !== "teacher");
ok("can't delete someone else's", (await act("Chloe", { op: "removePeerNote", moduleId: "disc", to: Ana.id, noteId: n1 })).s === 403 && (await act("Chloe", { op: "removePeerNote", asTeacher: true, moduleId: "disc", to: Ana.id, noteId: n1 })).s === 403);
ok("deleting one takes the answers under it", (await act("Ben", { op: "removePeerNote", moduleId: "disc", to: Ana.id, noteId: n1 })).ok && !(await see("Ana")).p.disc.peerNotes.some((n) => n.id === n1 || n.replyTo === n1));
// After handing in
await hand("Ana", "peer", "A"); await hand("Ben", "peer", "B");
ok("after handing in: hidden until then", !(await see("Chloe")).peers("peer") && (await note("Chloe", "peer", "Ana", "x")).s === 400);
await hand("Chloe", "peer", "C");
let c = await see("Chloe");
ok("…then shown, oldest first", c.peers("peer").map((x) => x.output).join() === "A,B" && c.p.peer.peerLeft === 2);
await note("Chloe", "peer", "Ana", "1"); await note("Chloe", "peer", "Ana", "2");
ok("two on the same page count once", (await see("Chloe")).p.peer.peerLeft === 1);
await note("Chloe", "peer", "Ben", "3");
ok("…done once there are enough", (await see("Chloe")).p.peer.status === "done");
ok("someone not handed in can't be given any", (await note("Chloe", "peer", "Dan", "x")).s === 400);
// Who has it
await hand("Ana", "some", "Just us");
ok("only some: others get nothing of it", !(await see("Chloe")).peers("some") && (await note("Chloe", "some", "Ana", "x")).s === 400 && !JSON.stringify(await see("Chloe")).includes("Just us"));
ok("…those who have it do", (await see("Ben")).peers("some")?.length === 1);
await hand("Ana", "ingrp", "Red talk"); await hand("Chloe", "ingrp", "Blue talk");
ok("feedback within the group: groupmates only", (await see("Ben")).peers("ingrp").map((x) => x.output).join() === "Red talk" && (await see("Dan")).peers("ingrp").map((x) => x.output).join() === "Blue talk" && (await note("Dan", "ingrp", "Ana", "x")).s === 400);
// Group pages
ok("a group's page handed in as given is refused", (await write("Ana", key("grp", red), "We tried:")).s === 200 && (await act("Ana", { op: "handInShared", moduleId: "grp" })).s === 400);
await write("Ana", key("grp", red), "We tried: salt");
ok("…written on, it's in for everyone in the group", (await act("Ben", { op: "handInShared", moduleId: "grp" })).handedIn === 2 && (await see("Ana")).p.grp.status === "done");
ok("groups only see their own without classmates' feedback", !(await see("Chloe")).peers("grp"));
await write("Ana", key("show", red), "Red page"); await act("Ana", { op: "handInShared", moduleId: "show" });
c = await see("Chloe");
ok("a group's page shows once, under the group's name", c.peers("show").length === 1 && c.peers("show")[0].name === "Red Group" && c.peers("show")[0].output === "Red page", c.peers("show"));
ok("…not to the group itself", (await see("Ben")).peers("show").length === 0);
await note("Chloe", "show", "Ana", "Good, Red");
const ra = (await see("Ana")).p.show.peerNotes, rb = (await see("Ben")).p.show.peerNotes;
ok("feedback reaches everyone in the group, once", ra?.length === 1 && rb?.length === 1 && ra[0].id === rb[0].id);
ok("…either may answer, seen by both and by the other group", (await note("Ben", "show", "Ben", "Thanks", { replyTo: ra[0].id })).ok && (await see("Ana")).p.show.peerNotes.length === 2 && (await see("Chloe")).peers("show")[0].notes.length === 2);
await write("Ana", key("show", red), "Red page, changed");
ok("the live page is what others see, and older feedback is marked", (await see("Chloe")).peers("show")[0].output === "Red page, changed" && (await see("Ana")).p.show.peerNotes[0].stale);
ok("deleting it removes it for the whole group", (await act("Chloe", { op: "removePeerNote", moduleId: "show", to: Ana.id, noteId: ra[0].id })).ok && !(await see("Ben")).p.show.peerNotes?.length);
await write("Chloe", key("show", blue), "Blue page"); await act("Chloe", { op: "handInShared", moduleId: "show" });
ok("a group owes feedback to other groups, not to its members", (await see("Dan")).p.show.peerLeft === 1);
ok("a class page has no classmates to give feedback", (await (async () => { await write("Ana", "cls:class", "| a |\n| --- |\n| 1 |"); await act("Ana", { op: "handInShared", moduleId: "cls" }); return (await see("Ben")).peers("cls"); })()) === undefined && (await note("Ben", "cls", "Ana", "x")).s === 400);
// Who writes can't change once begun
const change = async (id, x) => { const l = await lessonNow(); await api(T, C, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === id ? { ...m, ...x } : m)) } }); return M(id); };
ok("who writes stays once students have begun", !(await change("disc", { writers: "group" })).writers && (await change("grp", { writers: undefined })).writers === "group");
ok("…the rest can change", (await change("disc", { title: "New name", peers: undefined })).title === "New name" && !(await see("Ben")).peers("disc"));
ok("…and nothing given is lost when it's opened again", (await change("disc", { ...mates() })).peers === "comment" && (await see("Ana")).p.disc.peerNotes.some((n) => n.text === "From me"));
{ // Only some students give feedback: they alone see the others' pages; everyone reads and answers what's on their own.
  const l = await lessonNow();
  await api(T, C, { op: "saveLesson", lesson: { ...l, modules: [...l.modules, pg("by", { peers: "comment", peersNow: true, peerReplies: 1, peersIn: "some", peersBy: [Ana.id] }), pg("bynone", { peers: "comment", peersNow: true, peerReplies: 1, peersIn: "some" })] } });
  await hand("Ana", "by", "A here"); await hand("Ben", "by", "B here"); await hand("Chloe", "by", "C here");
  const a = await see("Ana"), b = await see("Ben");
  ok("some: who was picked sees everyone's", a.peers("by")?.map((x) => x.output).sort().join() === "B here,C here", a.peers("by"));
  ok("…and owes feedback", a.p.by.peerLeft === 1 && a.p.by.status === "doing");
  ok("…the others see none of it, and are done", b.peers("by") === undefined && b.p.by.status === "done" && !b.p.by.peerLeft && !JSON.stringify(b).includes("C here"));
  ok("…and aren't told who was picked", b.m("by").peersBy === undefined && a.m("by").peersBy === undefined);
  ok("…nor can they give any, past the page", (await note("Ben", "by", "Ana", "x")).s === 400);
  ok("the picked one gives feedback, and is done", (await note("Ana", "by", "Ben", "Nice")).ok && (await see("Ana")).p.by.status === "done");
  const n = (await see("Ben")).p.by.peerNotes;
  ok("it arrives, and can be answered and marked", n?.length === 1 && (await note("Ben", "by", "Ben", "Thanks", { replyTo: n[0].id })).ok && (await act("Ben", { op: "peerNote", moduleId: "by", to: Ben.id, helpful: n[0].id })).ok);
  ok("…by the writer only, not a third student", (await note("Chloe", "by", "Ben", "me too", { replyTo: n[0].id })).s === 400);
  await change0("by", { peersBy: [Chloe.id, Chloe.id, "nobody"] });
  ok("someone else picked: Ana no longer sees them, Chloe does", !(await see("Ana")).peers("by") && (await see("Chloe")).peers("by").length === 2 && (await see("Ana")).p.by.status === "done");
  await change0("by", { peersIn: undefined });
  ok("everyone again: the feedback is still there, the list goes", (await see("Dan")).peers("by")?.length === 3 && (await M("by")).peersBy === undefined && (await see("Ben")).p.by.peerNotes.length === 2);
  await hand("Ana", "bynone", "x"); await hand("Ben", "bynone", "y");
  ok("no one picked yet: no one sees or owes anything", !(await see("Ana")).peers("bynone") && (await see("Ana")).p.bynone.status === "done");
  const f = JSON.stringify(await (await fetch(`${B}${C}/file`, { headers: { cookie: `cd_s=${T}` } })).json().catch(() => ({})));
  ok("handing in late still waits: after they hand in", (await change0("by", { peersIn: "some", peersBy: [Dan.id], peersNow: undefined })) && !(await see("Dan")).peers("by") && f.length > 0);
}
{ // Posts say when, and that they were changed; feedback is asked for only when the card says so.
  const l = await lessonNow();
  await api(T, C, { op: "saveLesson", lesson: { ...l, modules: [...l.modules, pg("free", { peers: "comment", peersNow: true }), pg("gfree", { writers: "group", grouping: lab.id, peers: "comment", peersNow: true })] } });
  await hand("Ana", "free", "Hello"); await hand("Ben", "free", "Hi");
  let a = await see("Ana");
  ok("feedback allowed, not asked for: done once it's posted", a.p.free.status === "done" && a.p.free.peerLeft === undefined && a.peers("free").length === 1);
  ok("a post says when it was posted, and isn't edited", Math.abs(a.peers("free")[0].at - Date.now()) < 60000 && a.peers("free")[0].edited === undefined && a.p.free.editedAt === undefined);
  await act("Ben", { op: "setProgress", moduleId: "free", status: "done", output: "Hi" });
  ok("saved as it was: not edited", !(await see("Ana")).peers("free")[0].edited);
  // Changed before anyone has given it feedback: allowed, and marked.
  await act("Ben", { op: "setProgress", moduleId: "free", output: "Hi there" });
  a = await see("Ana");
  ok("changed: edited, for classmates and the writer, and the date it was posted stays", a.peers("free")[0].edited > 0 && a.peers("free")[0].at <= a.peers("free")[0].edited && (await see("Ben")).p.free.editedAt > 0);
  ok("…and the teacher", (await full()).progress[Ben.id].free.editedAt > 0);
  ok("…and they can give it", (await note("Ana", "free", "Ben", "Nice")).ok);
  ok("once given feedback, it stays as posted", (await act("Ben", { op: "setProgress", moduleId: "free", output: "Hi there, again" })).s === 400 && (await see("Ana")).peers("free")[0].output === "Hi there");
  ok("feedback has its time", (await see("Ben")).p.free.peerNotes[0].at > 0);
  await act("Ana", { op: "addWork", moduleId: "free", attachment: { kind: "link", url: "https://example.com", name: "x" } });
  ok("a file added later is a change too", (await see("Ben")).peers("free")[0].edited > 0);
  await write("Ana", key("gfree", red), "One"); await act("Ana", { op: "handInShared", moduleId: "gfree" });
  ok("a group's page handed in isn't edited", (await see("Chloe")).peers("gfree")[0].edited === undefined);
  await write("Ben", key("gfree", red), "One, two");
  ok("changed by anyone in the group: edited", (await see("Chloe")).peers("gfree")[0].edited > 0);
  await act("Ben", { op: "handInShared", moduleId: "gfree" });
  ok("handed in again: still edited", (await see("Chloe")).peers("gfree")[0].edited > 0);
}
{ // Cards held back: only for teachers who can edit, and never in what anyone else gets.
  const l = await lessonNow(), put = [{ id: "h-1", cards: { "m-secret": { lesson: l.id, after: null, now: pg("m-secret", { title: "TOPSECRET" }) } } }];
  ok("a student can't hold cards", (await api(S.Ana.c, C, { op: "hold", put, drop: [] })).s >= 400 && (await api(S.Ana.c, C, { op: "hold", put, drop: [], studentId: Ana.id })).s >= 400);
  const other = await up("th", "Thea", "teacher");
  ok("nor another teacher", (await api(other, C, { op: "hold", put, drop: [] })).s >= 400);
  ok("the teacher can", (await api(T, C, { op: "hold", put, drop: [] })).ok && (await full()).held.length === 1);
  const a = await see("Ana");
  ok("students get none of it", a.held === undefined && !JSON.stringify(a).includes("TOPSECRET") && !JSON.stringify((await full()).course).includes("TOPSECRET"));
  ok("not in Student View either", !JSON.stringify(await api(T, `${C}?as=${Ana.id}`)).includes("TOPSECRET"));
  ok("nor can they open, answer or hand it in", (await act("Ana", { op: "setProgress", moduleId: "m-secret", status: "done", output: "x" })).s >= 400 || !JSON.stringify((await see("Ana")).p["m-secret"] ?? {}).includes("x"));
  const f = await (await fetch(`${B}${C}/file`, { headers: { cookie: `cd_s=${T}` } })).text();
  ok("in the teacher’s own course file, and nobody else’s", f.includes("TOPSECRET") && !(await (await fetch(`${B}${C}/file`, { headers: { cookie: `cd_s=${S.Ana.c}` } })).text()).includes("TOPSECRET") && !(await (await fetch(`${B}${C}/file`)).text()).includes("TOPSECRET"));
  ok("bad holds are refused", (await api(T, C, { op: "hold", put: [{ id: "x", cards: { a: { lesson: l.id, after: null, now: { id: "other" } } } }] })).s >= 400 && (await full()).held.length === 1);
  ok("let go", (await api(T, C, { op: "hold", put: [], drop: ["h-1"] })).ok && !(await full()).held.length);
}
{ // Opening a page, or a demo student's work on it, fixes nothing; a student's does.
  const made = await api(T, "/api/courses", { title: "Begun", start: "blank" }), B2 = `/api/course/${made.id ?? made.d?.id}`;
  const st = () => api(T, B2);
  const put = async (x) => { const l = (await st()).course.weeks[0].lessons[0]; await api(T, B2, { op: "saveLesson", lesson: { ...l, modules: l.modules.length ? l.modules.map((m) => ({ ...m, ...x })) : [{ id: "m-tog", type: "submit", kind: "answer", title: "P", body: "", start: "", writers: "class", audience: { kind: "all" }, tools: [], attachments: [] }] } }); return (await st()).course.weeks[0].lessons[0].modules[0]; };
  await put({});
  await api(T, B2, { op: "addDemoStudent", name: "Demo D" });
  const demo = (await st()).course.students[0];
  ok("a demo student is there", !!demo?.demo, (await st()).course.students);
  await api(T, B2, { op: "setProgress", studentId: demo.id, moduleId: "m-tog", status: "doing" });
  ok("opened by a demo student: not begun", !(await st()).me.begun.includes("m-tog"));
  await api(T, `/api/collab/${made.id ?? made.d?.id}`, { doc: "m-tog:class", md: "demo wrote this", keep: true });
  ok("written by a demo student: it can still change", !(await st()).me.begun.includes("m-tog") && (await put({ writers: undefined })).writers === undefined && (await put({ writers: "class" })).writers === "class");
  await api(T, B2, { op: "addStudents", names: "Real R" });
  const real = (await st()).course.students.find((s) => !s.demo);
  ok("a student joins later: still not begun", !(await st()).me.begun.includes("m-tog"));
  await api(T, `/api/collab/${made.id ?? made.d?.id}`, { doc: "m-tog:class", md: "", keep: true });
  await put({ writers: undefined });
  await api(T, B2, { op: "setProgress", studentId: real.id, moduleId: "m-tog", status: "doing" });
  ok("a student only opened it: it can still change", (await put({ writers: "class" })).writers === "class");
  await put({ writers: undefined });
  await api(T, B2, { op: "setProgress", studentId: real.id, moduleId: "m-tog", status: "done", output: "mine" });
  ok("a student handed it in: it stays, and the editor knows", (await st()).me.begun.includes("m-tog"));
}
ok("before anyone begins, it can", (await change("w3", { writers: undefined })).writers === undefined);
const bad = await change("home", { peersNow: "yes", peersIn: "x", start: 5, writers: "nobody" });
ok("odd values are cleaned", bad.peersNow === undefined && bad.peersIn === undefined && bad.start === undefined && bad.writers === undefined, bad);
for (const f of failed) console.log("  ✗", f);
console.log(`${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
