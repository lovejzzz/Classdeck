// Who has a card, and what that lets them do: shared pages, discussions, hand-ins and groups.
//   node tests/access.test.mjs [baseUrl]     (needs a running server; makes @example.test accounts)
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
for (const n of ["Ana", "Ben", "Chloe"]) S[n] = { c: await up(n.toLowerCase(), n, "student") };
const cid = (await api(T, "/api/courses")).courses.find((c) => /Questhand 101/.test(c.title)).id, C = `/api/course/${cid}`;
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "open" } });
const code = (await api(T, C)).course.joinCode;
for (const n in S) S[n].id = (await api(S[n].c, "/api/auth", { action: "joinCode", code })).studentId;
const { Ana, Ben, Chloe } = S;
const full = async () => await api(T, C);
const grouping = async (id, ...groups) => api(T, C, { op: "saveGrouping", grouping: { id, name: "Lab", groups } });
await grouping(undefined, { name: "Red", studentIds: [Ana.id, Ben.id] }, { name: "Blue", studentIds: [Chloe.id] });
const lab = (await full()).course.groupings.find((x) => x.name === "Lab"), [red, blue] = lab.groups;
const only = (...ids) => ({ kind: "student", studentId: ids[0], studentIds: ids }), forRed = () => ({ kind: "student", studentId: "", studentIds: [], groups: [`${lab.id}~${red.id}`] });
const mk = (id, t, x) => ({ id, title: id, body: "Start:", audience: { kind: "all" }, tools: [], attachments: [], ...t, ...x });
const doc = (id, writers, x) => mk(id, { type: "read", kind: "worksheet", writers }, x);
const disc = (id, wall, x) => mk(id, { type: "wall", kind: "discussion", wall: { posting: "students", comments: true, reactions: "likes", anonymous: false, approval: false, ...wall } }, x);
const poll = mk("xs", { type: "practice", kind: "choice", poll: true, signup: { names: true }, questions: [{ id: "q", text: "Pick", options: ["East", "West"] }] });
const l0 = (await full()).course.weeks[0].lessons[0];
const cards = [doc("xa", "class", { audience: only(Ana.id) }), doc("xb", "group", { grouping: lab.id, audience: only(Ana.id) }), disc("xc", { replies: 2 }, { audience: only(Ana.id, Ben.id) }), disc("xd", { byGroup: true, replies: 1 }, { grouping: lab.id, audience: only(Ana.id) }), disc("xe", {}, { audience: only(Ana.id) }),
  doc("xf", "group", { grouping: lab.id, audience: forRed() }), doc("xg", "group", { grouping: lab.id }), doc("xh", "class"), disc("xi", { byGroup: true }, { grouping: lab.id }), mk("xj", { type: "read", kind: "content" }, { audience: forRed() }), poll];
ok("cards saved", (await api(T, C, { op: "saveLesson", lesson: { ...l0, modules: [...l0.modules, ...cards] } })).ok);
const see = async (n) => { const j = await api(S[n].c, `${C}?as=${S[n].id}`); return { j, ms: j.course.weeks.flatMap((w) => w.lessons).flatMap((x) => x.modules) }; };
const has = async (n, id) => (await see(n)).ms.some((m) => m.id === id);
const open = async (n, key) => { const ac = new AbortController(); const r = await fetch(`${B}/api/collab/${cid}?doc=${encodeURIComponent(key)}&listener=1`, { headers: { cookie: `cd_s=${S[n]?.c ?? T}` }, signal: ac.signal }); ac.abort(); return r.status; };
const write = async (n, key, md) => (await api(S[n]?.c ?? T, `/api/collab/${cid}`, { doc: key, md })).s;
const redKey = (id) => `${id}:g:${lab.id}~${red.id}`, blueKey = (id) => `${id}:g:${lab.id}~${blue.id}`;
const act = (n, b) => api(S[n].c, C, { studentId: S[n].id, ...b });

// Shared pages
ok("has the card: opens and writes", (await open("Ana", "xa:class")) === 200 && (await write("Ana", "xa:class", "Ana")) === 200);
ok("class page, no card: can't open, write or read history", (await open("Ben", "xa:class")) === 403 && (await write("Ben", "xa:class", "x")) === 403 && (await api(Ben.c, `/api/collab/${cid}?doc=xa:class&history=1`)).s === 403);
ok("group page, groupmate without the card: shut out", (await open("Ben", redKey("xb"))) === 403 && (await write("Ben", redKey("xb"), "x")) === 403);
ok("teacher still opens both", (await open("T", "xa:class")) === 200 && (await open("T", redKey("xb"))) === 200);
await write("Ana", redKey("xb"), "Ana wrote");
const h = await act("Ana", { op: "handInShared", moduleId: "xb" });
let pr = (await full()).progress;
ok("hand-in counts only those with the card", h.handedIn === 1 && pr[Ana.id].xb.status === "done" && !pr[Ben.id]?.xb, h);
const rv = await api(T, C, { op: "review", studentId: Ana.id, moduleId: "xb", verdict: "good", text: "Nice" });
pr = (await full()).progress; ok("feedback too", rv.ok && pr[Ana.id].xb.review && !pr[Ben.id]?.xb, rv);
await write("Ben", redKey("xg"), "Both"); const h2 = await act("Ana", { op: "handInShared", moduleId: "xg" });
pr = (await full()).progress; ok("a page everyone has: the whole group is handed in", h2.handedIn === 2 && pr[Ben.id].xg.status === "done", h2);
ok("another group's page stays shut", (await open("Chloe", redKey("xg"))) === 403 && (await open("Chloe", blueKey("xg"))) === 200);
ok("everyone's class page open to all", (await open("Ben", "xh:class")) === 200 && (await write("Chloe", "xh:class", "hi")) === 200);
// Discussions
const need = async (n, id) => (await see(n)).ms.find((m) => m.id === id).repliesNeeded;
ok("replies asked: only as many as have it", (await need("Ana", "xc")) === 1, await need("Ana", "xc"));
ok("alone with it: none", !(await need("Ana", "xd")));
await act("Ana", { op: "addPost", moduleId: "xe", text: "SECRET-E" }); await act("Ana", { op: "addPost", moduleId: "xd", text: "RED-D" }); await act("Ana", { op: "addPost", moduleId: "xi", text: "RED-I" });
pr = (await full()).progress; ok("alone in a discussion: posting finishes it", pr[Ana.id].xd.status === "done");
for (const n of ["Ben", "Chloe"]) ok(`${n} doesn't receive posts of cards they don't have`, !/SECRET-E|RED-D/.test(JSON.stringify((await see(n)).j)));
ok("groupmate receives a group discussion's posts, others don't", /RED-I/.test(JSON.stringify((await see("Ben")).j)) && !/RED-I/.test(JSON.stringify((await see("Chloe")).j)));
ok("teacher receives all", /SECRET-E/.test(JSON.stringify((await full()).posts)));
const posts = (await full()).posts, pe = posts.find((p) => p.text === "SECRET-E"), pi = posts.find((p) => p.text === "RED-I");
ok("no card: can't post, reply or like", (await act("Ben", { op: "addPost", moduleId: "xe", text: "x" })).s === 400 && (await api(Ben.c, C, { op: "comment", who: Ben.id, postId: pe.id, text: "x" })).s === 400 && (await api(Ben.c, C, { op: "react", who: Ben.id, id: pe.id })).s === 400);
ok("another group: can't reply or like", (await api(Chloe.c, C, { op: "comment", who: Chloe.id, postId: pi.id, text: "x" })).s === 400 && (await api(Chloe.c, C, { op: "react", who: Chloe.id, id: pi.id })).s === 400);
ok("same group: can reply and like", (await api(Ben.c, C, { op: "comment", who: Ben.id, postId: pi.id, text: "yes" })).ok && (await api(Ben.c, C, { op: "react", who: Ben.id, id: pi.id })).ok);
ok("can't hand in a page without the card", (await act("Chloe", { op: "handInShared", moduleId: "xb" })).s === 400);
// A page left open when its card is taken away
{
  const r = await fetch(`${B}/api/collab/${cid}?doc=xh:class&listener=77`, { headers: { cookie: `cd_s=${Ben.c}` } }); const rd = r.body.getReader(), dec = new TextDecoder(); let got = "", ended = false;
  const reading = (async () => { for (;;) { const { done, value } = await rd.read().catch(() => ({ done: true })); if (done) { ended = true; return; } got += dec.decode(value); } })();
  await new Promise((x) => setTimeout(x, 400));
  const cr = (await full()).course, l = cr.weeks[0].lessons[0];
  await api(T, C, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === "xh" ? { ...m, audience: only(Chloe.id) } : m)) } });
  await api(Chloe.c, `/api/collab/${cid}`, { doc: "xh:class", listener: 5, cursor: { client: 1, update: "QUZURVI=" } });
  await Promise.race([reading, new Promise((x) => setTimeout(x, 1500))]);
  ok("an open page stops when the card is taken away", ended && !/QUZURVI=/.test(got), { ended }); rd.cancel().catch(() => {});
}
// Moving between groups, and groups removed
await write("Ana", redKey("xf"), "Red's own work");
await grouping(lab.id, { id: red.id, name: "Red", studentIds: [Ben.id] }, { id: blue.id, name: "Blue", studentIds: [Chloe.id, Ana.id] });
const a = await see("Ana"), xf = a.ms.find((m) => m.id === "xf");
ok("moved after writing: keeps the card", !!xf);
ok("…and reads the old page, without opening it", xf?.earlier?.[0] === "Red's own work" && (await open("Ana", redKey("xf"))) === 403, xf?.earlier);
ok("…and writes with the new group", (await write("Ana", blueKey("xf"), "Blue")) === 200);
ok("…and what was handed in stays", (await full()).progress[Ana.id].xg.output === "Both");
ok("a card for Red not started goes with the group", !(await has("Ana", "xj")) && (await has("Ben", "xj")));
ok("who never was in Red gets nothing of it", !(await has("Chloe", "xf")) && !(await see("Chloe")).ms.some((m) => m.earlier));
await grouping(lab.id, { id: red.id, name: "Red", studentIds: [Ben.id, Ana.id] }, { id: blue.id, name: "Blue", studentIds: [Chloe.id] });
ok("moved back: the page is theirs again, not an earlier one", (await open("Ana", redKey("xf"))) === 200 && (await see("Ana")).ms.find((m) => m.id === "xf").earlier?.[0] !== "Red's own work");
await api(T, C, { op: "deleteGrouping", id: lab.id });
const aud = (await full()).course.weeks[0].lessons[0].modules.find((m) => m.id === "xj").audience;
ok("groups removed: the card stays with who had it", (await has("Ana", "xj")) && (await has("Ben", "xj")) && !(await has("Chloe", "xj")) && !aud.groups, aud);
// Sign-up groups: a vote changed
const cr = (await full()).course, l = cr.weeks[0].lessons[0], ref = cr.groupings?.find((g) => g.id === "gs-xs");
ok("sign-up made its groups", !!ref);
if (ref) {
  await api(T, C, { op: "saveLesson", lesson: { ...l, modules: [...l.modules, doc("xk", "group", { grouping: ref.id, audience: { kind: "student", studentId: "", studentIds: [], groups: [`${ref.id}~${ref.groups[0].id}`] } })] } });
  const va = await act("Ana", { op: "answer", moduleId: "xs", qid: "q", choice: 0 }); ok("sign-up: the vote is taken", va.ok, va);
  ok("sign-up: gets the group's card", await has("Ana", "xk"));
  ok("sign-up: writes in its page", (await write("Ana", `xk:g:${ref.id}~${ref.groups[0].id}`, "East page")) === 200);
  await act("Ana", { op: "answer", moduleId: "xs", qid: "q", choice: 1 });
  ok("sign-up changed: keeps and reads what they began", (await see("Ana")).ms.find((m) => m.id === "xk")?.earlier?.[0] === "East page");
}
// Invited by email, then in with the class code: one place on the list, not two
const list = async () => (await full()).course.students;
const inv = async (t) => api(T, C, { op: "addStudentEmails", emails: [`${t}-live-${run}@example.test`] });
await inv("dee"); const seat = (await list()).find((x) => x.email?.startsWith("dee-")), dee = await up("dee", "Dee", "student");
await api(T, C, { op: "setAccess", access: { joinOpen: true, selfJoin: "approve" } });
const dj = await api(dee, "/api/auth", { action: "joinCode", code });
ok("invited, joins with the code: their own place, straight in", dj.studentId === seat?.id && !dj.waiting, dj);
const eli = await up("eli", "Eli", "student"), ej = await api(eli, "/api/auth", { action: "joinCode", code });
ok("not invited: waits", ej.waiting === true, ej);
await inv("eli"); await api(T, C, { op: "letIn", studentIds: [ej.studentId], allow: true });
const elis = (await list()).filter((x) => x.email?.startsWith("eli-"));
ok("invited while waiting, then let in: once on the list, joined", elis.length === 1 && !!elis[0].userId, elis);
for (const f of failed) console.log("  ✗", f);
console.log(`${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
