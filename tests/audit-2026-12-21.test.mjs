// The fixes for the 2026-12-21 audit (.data/questhand-audit-2026-12-21.md), each checked through the API as a user
// would meet it. Run against a local server:
//   node tests/audit-2026-12-21.test.mjs [baseUrl]
// Uses throwaway @example.test users; remove them afterwards with the server stopped: node tests/cleanup.mjs
import { randomBytes } from "node:crypto";

const BASE = process.argv[2] ?? "http://localhost:3000";
const run = randomBytes(3).toString("hex");
const rows = [];
const check = (name, ok, detail) => { rows.push([name, !!ok]); console.log(ok ? "  ✓" : "  ✗", name, ok || detail === undefined ? "" : JSON.stringify(detail).slice(0, 400)); };

function client() {
  let cookie = "";
  async function call(method, path, body) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) { payload = JSON.stringify(body); headers["content-type"] = "application/json"; }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
    for (const c of res.headers.getSetCookie?.() ?? []) { const [pair] = c.split(";"); const [k, v] = pair.split("="); if (k === "cd_s") cookie = v ? `cd_s=${v}` : ""; }
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = { _text: text.slice(0, 200) }; }
    return { status: res.status, ...json };
  }
  return { get: (p) => call("GET", p), post: (p, b) => call("POST", p, b), op: (cid, b) => call("POST", `/api/course/${cid}`, b), state: (cid) => call("GET", `/api/course/${cid}`), get cookie() { return cookie; } };
}
let n = 0;
async function account(kind, name) {
  const c = client();
  c.email = `a-${kind}${++n}-${run}@example.test`;
  const r = await c.post("/api/auth", { action: "signup", email: c.email, name, password: randomBytes(12).toString("hex"), ...(kind === "s" ? { as: "student" } : {}) });
  if (!r.ok) throw new Error(`signup failed: ${JSON.stringify(r)}`);
  return c;
}
const courseOf = (s) => s.course ?? s;

const T = await account("t", "Ms Audit");
const { id: cid } = await T.post("/api/courses", { title: `Audit ${run}`, start: "blank" });
/** A student in the class: signed up, joined with the code, let in. */
async function joined(name) {
  const S = await account("s", name);
  const code = courseOf(await T.state(cid)).joinCode;
  const j = await S.post("/api/auth", { action: "joinCode", code });
  await T.op(cid, { op: "letIn", studentIds: [j.studentId], allow: true });
  if (!j.studentId) throw new Error(`couldn't join: ${JSON.stringify(j)}`);
  S.sid = j.studentId;
  return S;
}

// —— 2. Students taken out of the class: their emails and grades reach no one else ——
{
  const A = await joined("Ann Stay"), B = await joined("Bo Gone");
  await T.op(cid, { op: "setStudentGrade", studentId: B.sid, grade: "B+" }).catch(() => {});
  await T.op(cid, { op: "removeStudent", studentId: B.sid });
  const teacherSees = courseOf(await T.state(cid));
  check("2: set up: the teacher still has the removed student, with their email", (teacherSees.removed ?? []).some((x) => x.id === B.sid), teacherSees.removed);
  const board = await A.state(`${cid}?as=${A.sid}`);
  const text = JSON.stringify(board);
  check("2: a classmate's data has no removed students, nor their email", board.status === 200 && !courseOf(board).removed && !text.includes(B.email), { removed: courseOf(board).removed });
  check("2: …nor the class code", !courseOf(board).joinCode);
  const on = await T.op(cid, { op: "setAccess", access: { ...courseOf(await T.state(cid)).access, guestToken: true } });
  const token = courseOf(await T.state(cid)).access?.guestToken;
  const guest = await client().get(`/api/course/${cid}?guest=${token}`);
  check("2: a guest link's data has no removed students either", on.ok !== false && guest.status === 200 && !courseOf(guest).removed && !JSON.stringify(guest).includes(B.email), { status: guest.status, removed: courseOf(guest).removed });
}

// —— 5. An anonymous vote stays anonymous, whatever the card becomes ——
{
  const st = courseOf(await T.state(cid)), L = st.weeks[0].lessons[0];
  const card = (id, title, extra = {}) => ({ id, type: "practice", kind: "choice", suit: "do", title, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
  const poll = (id) => card(id, `Poll ${id}`, { poll: true, anonymous: true, questions: [{ id: "v", text: "Which?", options: ["Red", "Blue"] }] });
  await T.op(cid, { op: "saveLesson", lesson: { ...L, modules: [...L.modules, poll("p-del"), poll("p-plain")] } });
  const V = await joined("Vee Voter");
  for (const mid of ["p-del", "p-plain"]) { const r = await V.op(cid, { op: "answer", studentId: V.sid, moduleId: mid, qid: "v", choice: 1 }); if (r.ok === false) console.log("answer failed", r); }
  const seen = (s, mid) => s.progress?.[V.sid]?.[mid]?.answers?.v;
  const before = await T.state(cid);
  check("5: set up: the student voted on both", (await V.state(`${cid}?as=${V.sid}`)).progress?.[V.sid]?.["p-del"]?.answers?.v === 1);
  check("5: set up: anonymous, the teacher doesn't see how they voted", seen(before, "p-del") === undefined && seen(before, "p-plain") === undefined, before.progress?.[V.sid]);
  // The teacher deletes one poll, and makes the other a plain question (not a vote any more).
  const now = courseOf(await T.state(cid)).weeks[0].lessons[0];
  const plain = now.modules.find((m) => m.id === "p-plain");
  await T.op(cid, { op: "saveLesson", lesson: { ...now, modules: now.modules.filter((m) => m.id !== "p-del").map((m) => (m.id === "p-plain" ? { ...plain, poll: undefined, questions: [{ id: "v", text: "Which?", options: ["Red", "Blue"], answer: 0 }] } : m)) } });
  const after = await T.state(cid);
  check("5: poll deleted: its votes still aren't shown", seen(after, "p-del") === undefined, after.progress?.[V.sid]?.["p-del"]);
  check("5: made a plain question: the vote given anonymously still isn't shown", seen(after, "p-plain") === undefined, after.progress?.[V.sid]?.["p-plain"]);
  const mine = await V.state(`${cid}?as=${V.sid}`);
  check("5: …the student still sees their own answer", mine.progress?.[V.sid]?.["p-plain"]?.answers?.v === 1, mine.progress?.[V.sid]?.["p-plain"]);
}

// —— 9, 10, 12, 13: work and messages kept ——
{
  const st = courseOf(await T.state(cid)), L = st.weeks[0].lessons[0];
  const card = (id, title, extra = {}) => ({ id, type: "submit", kind: "page", suit: "do", title, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
  await T.op(cid, { op: "saveLesson", lesson: { ...L, modules: [...L.modules, card("w-page", "A page to write")] } });
  const W = await joined("Wren Writer");
  // 9. Twelve files, then a thirteenth: refused and said, the first kept.
  for (let i = 0; i < 12; i++) await W.op(cid, { op: "addWork", studentId: W.sid, moduleId: "w-page", attachment: { kind: "link", url: `https://example.com/${i}` } });
  const r13 = await W.op(cid, { op: "addWork", studentId: W.sid, moduleId: "w-page", attachment: { kind: "link", url: "https://example.com/13" } });
  const work = (await W.state(`${cid}?as=${W.sid}`)).progress?.[W.sid]?.["w-page"]?.work ?? [];
  check("9: a 13th file is refused, and says why", r13.ok === false && /up to 12/.test(r13.error ?? ""), r13);
  check("9: …and the first file is still there", work.length === 12 && work[0].url === "https://example.com/0", work.map((w) => w.url));
  // 10. The same page on two devices: the phone saves newer writing; the laptop, still on the old, types one letter.
  const save = (tab, seq, output, was) => W.op(cid, { op: "setProgress", studentId: W.sid, moduleId: "w-page", output, was, tab, seq });
  await save("laptop", 1, "Draft one", "");
  await save("phone", 1, "Draft one, and a whole new paragraph from the phone.", "Draft one");
  const stale = await save("laptop", 2, "Draft one!", "Draft one");
  const kept = (await W.state(`${cid}?as=${W.sid}`)).progress?.[W.sid]?.["w-page"]?.output;
  check("10: the laptop's older copy isn't saved over the phone's newer writing", kept === "Draft one, and a whole new paragraph from the phone.", kept);
  check("10: …it's told, with the newer writing to show", stale.ok === false && stale.conflict === true && stale.output === kept, stale);
  const mine = await save("laptop", 3, "Draft one!", kept);
  check("10: started from the newer writing, the laptop saves (Use mine)", mine.ok !== false && (await W.state(`${cid}?as=${W.sid}`)).progress?.[W.sid]?.["w-page"]?.output === "Draft one!");
  const again = await save("laptop", 4, "Draft one!!", "Draft one!");
  check("10: …and goes on saving as it types", again.ok !== false);
  // 12. A long conversation with one student, then a reminder to the class: the conversation stays whole.
  const M = await joined("Max Messages");
  for (let i = 0; i < 1100; i += 25) await Promise.all(Array.from({ length: 25 }, (_, k) => T.op(cid, { op: "message", studentId: M.sid, text: `Message ${i + k}` })));
  const talk = () => T.state(cid).then((s) => (s.nudges ?? []).filter((n) => n.studentId === M.sid));
  const before = (await talk()).length;
  await T.op(cid, { op: "nudge", studentIds: courseOf(await T.state(cid)).students.map((x) => x.id), text: "Reminder: hand in your page" });
  const after = await talk();
  check("12: a reminder to the class doesn't delete a long conversation", before >= 1100 && after.length === before + 1 && after.some((n) => n.text === "Message 0"), { before, after: after.length });
  // 13. A lesson deleted (in another tab), then a save into it: said, not answered as saved.
  const now = courseOf(await T.state(cid));
  const { lessonId } = await T.op(cid, { op: "addLesson", weekId: now.weeks[0].id });
  const fresh = courseOf(await T.state(cid)).weeks[0].lessons.find((l) => l.id === lessonId);
  await T.op(cid, { op: "deleteLesson", lessonId });
  const late = await T.op(cid, { op: "saveLesson", lesson: { ...fresh, modules: [card("late-1", "Written after it was deleted")] } });
  check("13: saving into a deleted lesson is refused, and says so", late.ok === false && late.status === 409 && /deleted/.test(late.error ?? ""), late);
  const ok = await T.op(cid, { op: "saveLesson", lesson: { ...now.weeks[0].lessons[0], modules: [...now.weeks[0].lessons[0].modules, card("still-1", "Into a lesson that's there")] } });
  check("13: …saving into a lesson that's there still works", ok.ok !== false && courseOf(await T.state(cid)).weeks[0].lessons[0].modules.some((m) => m.id === "still-1"), ok);
}

// —— Recheck B. An anonymous vote hides only the work it dealt: a card wired to a poll and unwired again stays seen ——
{
  const st = courseOf(await T.state(cid)), L = st.weeks[0].lessons[0];
  const card = (id, title, extra = {}) => ({ id, type: "submit", kind: "page", suit: "do", title, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
  const poll = (next) => ({ ...card("rb-poll", "Pick one"), type: "practice", kind: "choice", poll: true, anonymous: true, questions: [{ id: "v", text: "Which?", options: ["Red", "Blue"], ...(next ? { next } : {}) }] });
  await T.op(cid, { op: "saveLesson", lesson: { ...L, modules: [...L.modules, card("rb-work", "Ordinary work"), card("rb-red", "Red follow-up"), poll(["rb-red", null])] } });
  const Wk = await joined("Willa Work"), Vo = await joined("Vic Vote");
  // Willa hands in the ordinary card; Vic votes Red (dealt the red follow-up) and hands that in.
  await Wk.op(cid, { op: "setProgress", studentId: Wk.sid, moduleId: "rb-work", output: "My ordinary work", status: "done" });
  await Vo.op(cid, { op: "answer", studentId: Vo.sid, moduleId: "rb-poll", qid: "v", choice: 0 });
  await Vo.op(cid, { op: "setProgress", studentId: Vo.sid, moduleId: "rb-red", output: "Work the vote dealt me", status: "done" });
  const seenWork = async () => (await T.state(cid)).progress?.[Wk.sid]?.["rb-work"]?.output;
  check("B: set up: the teacher sees the ordinary work", (await seenWork()) === "My ordinary work");
  // The teacher wires Blue to the ordinary card (by mistake), then takes the line off again.
  const wire = async (next) => { const l = courseOf(await T.state(cid)).weeks[0].lessons[0]; await T.op(cid, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === "rb-poll" ? poll(next) : m)) } }); };
  await wire(["rb-red", "rb-work"]);
  await wire(["rb-red", null]);
  check("B: wired to an anonymous poll and unwired: the ordinary work is seen again", (await seenWork()) === "My ordinary work", await seenWork());
  await Wk.op(cid, { op: "setProgress", studentId: Wk.sid, moduleId: "rb-work", output: "My ordinary work, again" });
  check("B: …and what they write on it after, seen too", (await seenWork()) === "My ordinary work, again", await seenWork());
  // The work Vic's own vote dealt stays hidden, the poll unwired or not.
  await wire([null, null]);
  const vic = (await T.state(cid)).progress?.[Vo.sid]?.["rb-red"];
  check("B: the work a student's own anonymous vote dealt stays hidden, the line cut or not", !vic || vic.output === undefined, vic);
}

// —— Recheck B, again. Handed in, then voted, then the line cut; and a line drawn only after the vote ——
{
  const st = courseOf(await T.state(cid)), L = st.weeks[0].lessons[0];
  const card = (id, title, extra = {}) => ({ id, type: "submit", kind: "page", suit: "do", title, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
  const poll = (next) => ({ ...card("rc-poll", "Pick one"), type: "practice", kind: "choice", poll: true, anonymous: true, questions: [{ id: "v", text: "Which?", options: ["Red", "Blue"], ...(next ? { next } : {}) }] });
  await T.op(cid, { op: "saveLesson", lesson: { ...L, modules: [...L.modules, poll(), card("rc-one", "First work"), card("rc-two", "Second work"), card("rc-three", "Third work")] } });
  const V = await joined("Val Voter");
  const wire = async (next) => { const l = courseOf(await T.state(cid)).weeks[0].lessons[0]; const r = await T.op(cid, { op: "saveLesson", lesson: { ...l, modules: l.modules.map((m) => (m.id === "rc-poll" ? poll(next) : m)) } }); if (r.ok === false) console.log("wire failed", r); };
  const hand = (mid, output) => V.op(cid, { op: "setProgress", studentId: V.sid, moduleId: mid, output, status: "done" });
  const seen = async (mid) => (await T.state(cid)).progress?.[V.sid]?.[mid]?.output;
  await hand("rc-one", "Before the vote");
  await wire(["rc-one", null]);
  const voted = await V.op(cid, { op: "answer", studentId: V.sid, moduleId: "rc-poll", qid: "v", choice: 0 });
  check("B2: set up: voted, and while the vote deals the card, who has it isn't shown", voted.ok !== false && (await seen("rc-one")) === undefined, voted);
  const pollRow = (await T.state(cid)).progress?.[V.sid]?.["rc-poll"];
  check("B: what the teacher is sent of a vote doesn't name the cards it dealt", pollRow?.status === "done" && !JSON.stringify(pollRow).includes("rc-one"), pollRow);
  await wire([null, null]);
  check("B2: handed in, then voted, then the line cut: the teacher sees that work again", (await seen("rc-one")) === "Before the vote", await seen("rc-one"));
  await V.op(cid, { op: "setProgress", studentId: V.sid, moduleId: "rc-one", output: "Written after it was cut" });
  check("B2: …and what's written on it after", (await seen("rc-one")) === "Written after it was cut", await seen("rc-one"));
  // The line drawn after the vote: work done while only that vote gives the card would show how they voted.
  await wire(["rc-two", null]);
  await hand("rc-two", "Only Red could write this");
  await wire([null, null]);
  check("B4: a line drawn after the vote: the work it dealt stays hidden once it's cut", (await seen("rc-two")) === undefined, await seen("rc-two"));
  check("B4: …nor does the activity list say they did it", !(await T.state(cid)).events.some((e) => e.studentId === V.sid && e.moduleId === "rc-two"));
  check("B4: …the student still has their own work", (await V.state(`${cid}?as=${V.sid}`)).progress?.[V.sid]?.["rc-two"]?.output === "Only Red could write this");
  // Dealt, not touched, then cut: everyone has it now, so work on it says nothing about the vote.
  await wire(["rc-three", null]);
  await wire([null, null]);
  await hand("rc-three", "Everyone has this now");
  check("B2: a card not touched while the vote dealt it: work done once it's cut is seen", (await seen("rc-three")) === "Everyone has this now", await seen("rc-three"));
}

// —— Recheck D. Someone deleting their post doesn't undo a classmate's finished discussion card ——
{
  const st = courseOf(await T.state(cid)), L = st.weeks[0].lessons[0];
  const wall = { id: "rd-wall", type: "wall", kind: "discussion", title: "Talk", body: "Post, then reply to one classmate.", audience: { kind: "all" }, tools: [], attachments: [], wall: { posting: "students", comments: true, reactions: "likes", anonymous: false, approval: false, replies: 1 } };
  await T.op(cid, { op: "saveLesson", lesson: { ...L, modules: [...L.modules, wall] } });
  const Ann = await joined("Ann Poster"), Ben = await joined("Ben Replier");
  const pa = await Ann.op(cid, { op: "addPost", studentId: Ann.sid, moduleId: "rd-wall", text: "Ann's post" });
  await Ben.op(cid, { op: "addPost", studentId: Ben.sid, moduleId: "rd-wall", text: "Ben's post" });
  const posts = (await T.state(cid)).posts.filter((x) => x.moduleId === "rd-wall");
  const annPost = posts.find((x) => x.studentId === Ann.sid);
  await Ben.op(cid, { op: "comment", postId: annPost.id, who: Ben.sid, text: "Nice point, Ann." });
  const status = async (S) => (await T.state(cid)).progress?.[S.sid]?.["rd-wall"]?.status;
  check("D: set up: Ben posted and replied: done", (await status(Ben)) === "done", { pa, ben: await status(Ben) });
  await Ann.op(cid, { op: "editPost", studentId: Ann.sid, postId: annPost.id, remove: true });
  check("D: Ann deletes her post: Ben's card stays done", (await status(Ben)) === "done", await status(Ben));
  check("D: …Ann's own isn't done any more", (await status(Ann)) !== "done", await status(Ann));
}

const bad = rows.filter(([, ok]) => !ok).length;
console.log(`\n${rows.length - bad}/${rows.length} passed`);
process.exit(bad ? 1 : 0);
