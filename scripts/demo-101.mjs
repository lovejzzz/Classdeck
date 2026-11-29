// Plays Questhand 101 as its demo class and writes the open demo course (/teach/demo, lib/demo-seed.json), from the one
// source, lib/questhand101.json. Everything is done through the same routes the pages use.
//   node scripts/demo-101.mjs [baseUrl]      (a running local server; makes an @example.test teacher)
// Feedback AI gave on the students' plans is kept from the demo before (it isn't asked for again).
// Prints the local course's id and writes its sign-in cookie to $COOKIE_FILE, for scripts/record-101.mjs.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const B = process.argv[2] ?? "http://localhost:3000";
const at = (p) => new URL(`../${p}`, import.meta.url);
const source = JSON.parse(readFileSync(at("lib/questhand101.json")));
const before = JSON.parse(readFileSync(at("lib/demo-seed.json")));
const cards = source.weeks.flatMap((w) => w.lessons.flatMap((l, i) => l.modules.map((m) => ({ ...m, lesson: l.title, i }))));
const order = source.weeks.flatMap((w) => w.lessons).filter((l) => !l.elective).map((l) => l.title);

const r = await fetch(`${B}/api/auth`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `t-demo-${randomBytes(3).toString("hex")}@example.test`, firstName: "Demo", lastName: "Builder", as: "teacher", password: randomBytes(12).toString("hex") }) });
if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
const cookie = r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0];
if (process.env.COOKIE_FILE) writeFileSync(process.env.COOKIE_FILE, cookie, { mode: 0o600 });
const api = async (p, b) => { const x = await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); const j = await x.json(); if (b && j.ok === false) throw new Error(`${b.op ?? p}: ${j.error}`); return j; };
const cid = (await api("/api/courses")).courses.find((c) => c.title === "Questhand 101").id, C = `/api/course/${cid}`;
const op = (b) => api(C, b);
const course = async () => (await api(C)).course;

// The course's own ids, by the source's card (a new teacher's copy has its own).
let c = await course();
const made = c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules));
if (made.length !== cards.length) throw new Error(`The copy has ${made.length} cards, the source ${cards.length}: restart the dev server`);
const idOf = new Map(cards.map((m, i) => [m.id, made[i].id]));
const src = new Map(cards.map((m) => [idOf.get(m.id), m]));

await op({ op: "addStudents", names: "Maya Lin\nOmar Haddad\nAna Silva\nSam Okafor\nLena Fischer\nKai Tanaka" });
c = await course();
const S = Object.fromEntries(c.students.map((s) => [s.name.split(" ")[0].toLowerCase(), s.id]));
// Lessons every other day: the class is in the fifth.
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
let k = 0;
for (const l of c.weeks.flatMap((w) => w.lessons)) if (!l.elective) { const now = (await course()).weeks.flatMap((w) => w.lessons).find((x) => x.id === l.id); await op({ op: "saveLesson", lesson: { ...now, date: day((k++ - 4) * 2) } }); }

// What each student says, where it matters; and how far they've come.
const PLAN = "m-1r438mo", FIRST = "m-vsr9sxx";
const OMAR = "Fractions, Year 5. First card: a photo of two pizzas, one cut in 4, one in 8. Then “Which has more left?”, and whoever isn't sure gets a card with the slices side by side.";
const said = (name, id) => name === "omar" ? { "m-1r438mo": OMAR, "m-3io6r4m": "Which is more, 2/4 or 3/8? “2/4” goes straight on. “3/8” or “not sure” deals the pizza photo again, then the question once more." }[id] : before.progress[`s-${name}`]?.[id]?.output;
const SAY = {
  maya: { "m-21h70bo": 1, "m-lh0ndx7": 1, "m-9zo401p": "Hi all, Maya. Data analyst turned part-time teacher: I run an evening course on spreadsheets for adults.", "m-0bi7gr8": 0 },
  omar: { "m-21h70bo": 2, "m-lh0ndx7": 0, "m-9zo401p": "Omar here, maths in Year 5 and 6. Fractions every spring: my wrong answer will deal a card of pizza slices.", "m-0bi7gr8": 0 },
  ana: { "m-21h70bo": 0, "m-lh0ndx7": 2, "m-9zo401p": "Ana, Year 8 science. I want to turn one practical into cards." },
  sam: { "m-21h70bo": 1, "m-lh0ndx7": 1, "m-9zo401p": "Sam, history, Year 10. I'm here for the photos-without-captions trick.", "m-0bi7gr8": 0 },
  lena: { "m-21h70bo": 0, "m-lh0ndx7": 0, "m-9zo401p": "Hola! I'm Lena, I teach Spanish to Year 9 in Hamburg. I want my listening lessons to branch: an easy clip for some, a fast one for others.", "m-0bi7gr8": 0, "m-q6bt9zi": "A café lesson: a 30-second voice note, one question, and a slower clip for anyone who missed the order." },
  kai: { "m-21h70bo": 0 },
};
const FAR = { maya: 5, omar: 7, ana: 3, sam: 4, lena: 9, kai: 1 };
const HALF = { kai: 4, ana: 5 }; // stops this many cards into their last lesson
const WRONG = { ana: new Set(["m-xhz32yb", "m-6uu5g7p", "m-lwyavnq", "m-cjs4yxf"]), sam: new Set(["m-lwyavnq"]), omar: new Set(["m-pq2"]) };
const STARTED = { "m-lnmh1zt": "## My first lesson\n\n**Topic:** Equal fractions\n\n**By the end, students can:** tell when two fractions are the same amount\n\n| Card | What students do |\n| --- | --- |\n| 1 | Watch a pizza being cut |\n| 2 | Answer: is 2/4 the same as 1/2? |\n| 3 | Draw their own pair |\n\n**The question that branches, and what each answer deals:** “Not sure” deals the pizza again, slower." };

const board = async (sid) => { const j = await api(`${C}?as=${sid}`); return { j, p: j.progress[sid] ?? {}, lessons: j.course.weeks.flatMap((w) => w.lessons) }; };
const view = await course();
const groupKey = (m, sid) => { const gs = view2.groupings.find((g) => g.id === m.grouping); const g = gs.groups.find((x) => x.studentIds.includes(sid)); return `${m.id}:g:${gs.id}~${g.id}`; };
let view2 = view;
async function play(name) {
  const sid = S[name];
  if (name === "lena") { const el = view.weeks.flatMap((w) => w.lessons).find((l) => l.elective); await op({ op: "chooseElective", studentId: sid, lessonId: el.id, on: true }); }
  for (let n = 0; n < FAR[name]; n++) {
    let count = 0;
    for (let pass = 0; pass < 60; pass++) {
      const b = await board(sid);
      const l = b.lessons.filter((x) => !x.elective)[n];
      const m = l.modules.find((x) => x.type !== "group" && b.p[x.id]?.status !== "done" && !b.p[x.id]?.handedIn);
      if (!m || (n === FAR[name] - 1 && HALF[name] && count >= HALF[name])) break;
      count++;
      const s = src.get(m.id), base = { studentId: sid, moduleId: m.id };
      const q = made.find((x) => x.id === m.id).questions?.[0];
      if (q) {
        const say = SAY[name][s.id], wrong = WRONG[name]?.has(s.id), full = (await course()).weeks.flatMap((w) => w.lessons.flatMap((x) => x.modules)).find((x) => x.id === m.id).questions[0];
        const ans = full.kind === "multi" ? { multi: wrong ? [0] : full.answerSet } : full.kind === "order" ? { order: wrong ? [...full.options].reverse() : full.options } : full.kind === "short" ? { text: wrong ? "Settings" : full.accept[0] } : { choice: s.poll ? say ?? 1 : wrong ? (full.answer + 1) % full.options.length : full.answer };
        await op({ op: "answer", ...base, qid: full.id, ...ans });
        if ((await board(sid)).p[m.id]?.status !== "done") { await op({ op: "answer", ...base, qid: full.id, ...(full.kind === "multi" ? { multi: full.answerSet } : full.kind === "order" ? { order: full.options } : full.kind === "short" ? { text: full.accept[0] } : { choice: full.answer ?? 0 }) }); }
        if ((await board(sid)).p[m.id]?.status !== "done") break;
      } else if (m.writers) {
        view2 = await course();
        const mm = view2.weeks.flatMap((w) => w.lessons.flatMap((x) => x.modules)).find((x) => x.id === m.id);
        const key = m.writers === "class" ? `${m.id}:class` : groupKey(mm, sid);
        const was = (await api(`/api/collab/${cid}?doc=${encodeURIComponent(key)}&history=1`)).md || mm.start;
        const md = m.writers === "class" ? `${was.trimEnd()}\n| ${name[0].toUpperCase()}${name.slice(1)} | ${{ omar: 55, maya: 40, lena: 70, sam: 25 }[name]} |` : was.includes("Café") ? was : was.replace("**Topic:**", "**Topic:** Café orders, and fractions of a pizza").replace(/(\| 1 +\| Content +\|) +\|/, "$1 Read a café menu, with prices |").replace(/(\| 2 +\| Question +\|) +\|/, "$1 Split a pizza four ways: how much each? |").replace(/\| 3 +\| +\| +\|/, "| 3 | Page | Order for the table, out loud |").replace(/(Who builds which card:\*\*) ?/, "$1 Omar 1, Maya 2, Lena 3");
        await api(`/api/collab/${cid}`, { doc: key, md, keep: true });
        await op({ op: "handInShared", ...base });
      } else if (made.find((x) => x.id === m.id).kind === "answer") {
        const text = SAY[name][s.id] ?? said(name, s.id) ?? STARTED[s.id] ?? "One question with two answers: “got it” goes on, “not yet” gets a worked example first.";
        await op({ op: "setProgress", ...base, status: "done", output: text });
      } else await op({ op: "setProgress", ...base, status: "done" });
    }
  }
  console.log(name, Object.values((await board(sid)).p).filter((x) => x.status === "done" || x.handedIn).length, "cards");
}
for (const name of ["omar", "maya", "lena", "sam", "ana", "kai"]) await play(name);
// The discussion: feedback, an answer, and the teacher joining in.
const hi = idOf.get("m-9zo401p"), note = (from, to, text, x) => op({ op: "peerNote", studentId: S[from], moduleId: hi, to: S[to], text, ...x });
await note("lena", "omar", "A card that deals pizza slices when they get it wrong? I'd take that class!");
const lead = (await board(S.omar)).p[hi].peerNotes[0].id;
await note("omar", "omar", "It's going in. The slices get smaller every time.", { replyTo: lead });
await op({ op: "peerNote", studentId: S.omar, moduleId: hi, to: S.omar, helpful: lead });
await note("maya", "lena", "Listening that branches is exactly what my evening class needs. How long are your clips?");
await note("omar", "maya", "Spreadsheets would make a great branch: “it says #REF!” deals the rescue card.");
await op({ op: "peerNote", asTeacher: true, studentId: S.lena, moduleId: hi, to: S.lena, text: "Keep them under thirty seconds and they'll listen twice." });
// Two plans answered: one fine, one sent back.
const plan = idOf.get(PLAN);
for (const n of ["maya", "ana"]) { const rv = before.progress[`s-${n}`]?.[PLAN]?.review; if (rv) await op({ op: "review", studentId: S[n], moduleId: plan, verdict: rv.verdict, text: rv.text }); }

if (process.env.ONLY_PLAY) { console.log(cid); process.exit(0); }
await new Promise((x) => setTimeout(x, 2500));
execFileSync("node", [new URL("export-demo.mjs", import.meta.url).pathname, cid], { stdio: "inherit" });
const seed = JSON.parse(readFileSync(at("lib/demo-seed.json")));
// The source's own ids, so links to the demo's cards stay good from one demo to the next.
let text = JSON.stringify(seed);
for (const [a, b] of idOf) text = text.split(b).join(a);
const out = JSON.parse(text);
out.courses.cover = before.courses.cover ?? out.courses.cover;
out.courses.subtitle = before.courses.subtitle;
out.courses.joinCode = before.courses.joinCode;
for (const n of Object.keys(S)) for (const id of [PLAN, FIRST]) { const a = before.progress[`s-${n}`]?.[id]?.ai, p = out.progress[`s-${n}`]?.[id]; if (a && p && p.output === before.progress[`s-${n}`][id].output) p.ai = { ...a, at: (p.handedAt ?? p.updatedAt) + 60_000 }; }
writeFileSync(at("lib/demo-seed.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`course ${cid}`);
