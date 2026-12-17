// The Common Cartridge export (lib/cartridge.ts), end to end on a local server: a course with every kind of card and an
// uploaded picture is exported; the package unzips, every XML file in it parses, every reference in the manifest is
// there, each card became what it is in an LMS, and uploaded files are inside (nothing points back to Questhand).
// Then the background way (lib/cartridgejobs.ts): a job and its status, a slow one whose link comes to the Inbox, the
// link refused to another teacher, and the question over 2 GB (with a pretend size, a dev-only seam), videos linked.
//   node tests/e2e-cartridge.mjs [baseUrl]   (needs `unzip` and `xmllint`, as on a Mac)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000", run = randomBytes(3).toString("hex");
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n} ${JSON.stringify(d ?? "")}`); console.log(`${c ? "  ✓" : "  ✗"} ${n}`); };
const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `t-cc-${run}@example.test`, firstName: "Tess", lastName: "X", password: `pw-${run}-long`, role: "teacher" }) });
const T = r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0].slice(5);
const api = async (p, b) => (await fetch(B + p, { method: b ? "POST" : "GET", headers: { cookie: `cd_s=${T}`, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json();
const made = await api("/api/courses", { title: `Cartridge ${run}`, start: "blank" }), C = `/api/course/${made.id}`;
// A small PNG, uploaded as the teacher's.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const form = new FormData(); form.append("file", new Blob([png], { type: "image/png" }), "leaf.png");
const up = await (await fetch(B + "/api/upload", { method: "POST", headers: { cookie: `cd_s=${T}` }, body: form })).json();
ok("picture uploaded", up.ok && up.url, up);
const base = { audience: { kind: "all" }, tools: [], attachments: [] };
const mods = [
  { ...base, id: "c-text", title: "Read this", body: "## Light\n\nPlants **need** light.\n\n| Day | cm |\n|---|---|\n| 1 | 2 |", type: "read", kind: "content", attachments: [{ id: "a1", kind: "image", url: up.url, name: "Leaf" }] },
  { ...base, id: "c-link", title: "A video to watch", body: "", type: "read", kind: "content", attachments: [{ id: "a2", kind: "link", url: "https://example.com/video", name: "Video" }] },
  { ...base, id: "p-write", title: "Write & argue", body: "Argue <one> side.", type: "submit", kind: "answer", grade: { by: "points", out: 10 }, due: "2026-12-20", aiFeedback: true },
  { ...base, id: "p-group", title: "Group plan", body: "Plan together.", type: "submit", kind: "answer", writers: "group" },
  { ...base, id: "p-disc", title: "Discussion", body: "What surprised you?", type: "submit", kind: "answer", peers: "comment", peersNow: true },
  { ...base, id: "q-quiz", title: "Quiz", body: "Four kinds.", type: "practice", kind: "choice", showAt: "end", questions: [
    { id: "q1", text: "One?", options: ["A", "B"], answer: 1, explain: "Because B." },
    { id: "q2", text: "Several?", kind: "multi", options: ["A", "B", "C"], answerSet: [0, 2] },
    { id: "q3", text: "Type it", kind: "short", options: [], accept: ["chlorophyll", "chlorophyl"] },
    { id: "q4", text: "Why?", kind: "open", options: [] },
    { id: "q5", text: "Order", kind: "order", options: ["first", "second", "third"] } ] },
  { ...base, id: "q-poll", title: "Poll", body: "Vote.", type: "practice", kind: "choice", poll: true, questions: [{ id: "v1", text: "Which?", options: ["Red", "Green"] }] },
  { ...base, id: "b-bundle", title: "A bundle", body: "", type: "group", kind: "group", members: ["b-1", "b-2"] },
  { ...base, id: "b-1", title: "Bundle page", body: "Write.", type: "submit", kind: "answer" },
  { ...base, id: "b-2", title: "Bundle check", body: "", type: "practice", kind: "choice", questions: [{ id: "bq", text: "Which?", options: ["X", "Y"], answer: 0 }] },
];
const l = (await api(C)).course.weeks[0].lessons[0];
ok("lesson saved", (await api(C, { op: "saveLesson", lesson: { ...l, title: "Light & plants", modules: mods } })).ok !== false);
const res = await fetch(`${B}${C}/export`, { headers: { cookie: `cd_s=${T}` } });
ok("export answers", res.ok && /zip/.test(res.headers.get("content-type") ?? ""), res.status);
const report = JSON.parse(decodeURIComponent(res.headers.get("x-cartridge") ?? "%7B%7D"));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qh-cc-"));
fs.writeFileSync(path.join(dir, "c.imscc"), Buffer.from(await res.arrayBuffer()));
execFileSync("unzip", ["-q", "c.imscc", "-d", "x"], { cwd: dir });
const X = path.join(dir, "x"), read = (f) => fs.readFileSync(path.join(X, f), "utf8");
const xmls = execFileSync("find", [X, "-name", "*.xml"]).toString().trim().split("\n");
const bad = xmls.filter((f) => { try { execFileSync("xmllint", ["--noout", f], { stdio: "pipe" }); return false; } catch { return true; } });
ok(`every XML file parses (${xmls.length})`, !bad.length, bad.map((f) => path.relative(X, f)));
const man = read("imsmanifest.xml");
ok("Common Cartridge 1.3", /<schemaversion>1\.3\.0<\/schemaversion>/.test(man) && man.includes("imsccv1p3"));
const hrefs = [...man.matchAll(/<file href="([^"]+)"/g)].map((m) => m[1]);
ok("every file in the manifest is in the package", hrefs.every((h) => fs.existsSync(path.join(X, h))), hrefs.filter((h) => !fs.existsSync(path.join(X, h))));
const ids = new Set([...man.matchAll(/<resource identifier="([^"]+)"/g)].map((m) => m[1]));
const refs = [...man.matchAll(/identifierref="([^"]+)"/g)].map((m) => m[1]);
ok("every item points at a resource", refs.every((x) => ids.has(x)), refs.filter((x) => !ids.has(x)));
ok("cards: 2 pages (text + about), 1 link, 3 assignments, 1 discussion, 3 quizzes", (man.match(/type="webcontent" href="web_resources\/pages/g) ?? []).length === 2 && (man.match(/imswl_xmlv1p3/g) ?? []).length === 1 && (man.match(/assignment_xmlv1p0/g) ?? []).length === 3 && (man.match(/imsdt_xmlv1p3/g) ?? []).length === 1 && (man.match(/assessment"/g) ?? []).length === 3, report.cards);
ok("week → lesson → cards, the bundle's cards under its name", /<title>Week 1[^<]*<\/title><item identifier="l_[^"]+"><title>Light &amp; plants<\/title>/.test(man) && /<title>A bundle<\/title><item [^>]+><title>Bundle page<\/title>/.test(man), man.slice(man.indexOf("<organizations>"), man.indexOf("<organizations>") + 600));
const name = up.url.split("/").pop();
ok("the uploaded picture is in the package", fs.existsSync(path.join(X, "web_resources/files", name)) && report.files === 1, report);
const all = execFileSync("grep", ["-rl", "/api/upload/", X], { encoding: "utf8" }).trim().split("\n").filter(Boolean).filter((f) => !f.endsWith(".json") && !f.includes("/web_resources/files/"));
ok("nothing points back to Questhand's uploads (the course file aside)", !all.length, all.map((f) => path.relative(X, f)));
const page = xmls.length && fs.readdirSync(path.join(X, "web_resources/pages")).map((f) => read(`web_resources/pages/${f}`)).join("");
ok("a card's text is HTML: heading, bold, table, packed picture", /<h3>Light<\/h3>/.test(page) && /<strong>need<\/strong>/.test(page) && /<table/.test(page) && page.includes(`$IMS-CC-FILEBASE$/files/${name}`));
const asg = execFileSync("grep", ["-rl", "Write &amp; argue", X], { encoding: "utf8" }).trim().split("\n").find((f) => f.endsWith("assignment.xml"));
const a = asg ? fs.readFileSync(asg, "utf8") : "";
ok("the graded page is an assignment out of 10, its words escaped, its due date said", /points_possible="10">true/.test(a) && a.includes("&amp;lt;one&amp;gt;") && /Due:/.test(a), a.slice(0, 400));
const quiz = execFileSync("grep", ["-rl", "cc.exam.v0p1", X], { encoding: "utf8" }).trim().split("\n").map((f) => fs.readFileSync(f, "utf8")).find((x) => x.includes("Several?")) ?? "";
ok("the quiz: one answer, several, typed, essay, and order as an essay", ["cc.multiple_choice.v0p1", "cc.multiple_response.v0p1", "cc.fib.v0p1", "cc.essay.v0p1"].every((k) => quiz.includes(k)) && (quiz.match(/cc\.essay\.v0p1/g) ?? []).length === 2);
ok("its right answers: B, A+C, both spellings", quiz.includes('<varequal respident="r_q_1_q1">o1</varequal>') && /<and><varequal[^>]+>o0<\/varequal><not><varequal[^>]+>o1<\/varequal><\/not><varequal[^>]+>o2<\/varequal><\/and>/.test(quiz) && quiz.includes(">chlorophyl</varequal>"));
ok("its explanation is feedback", quiz.includes("Because B."));
const about = read("web_resources/pages/about.html");
ok("the about page says what works differently", /About this export/.test(about) && /Polls come as ungraded quizzes/.test(about) && /put in order/i.test(about) && /AI feedback/.test(about) && /Bundles/.test(about) && /group/i.test(about));
ok("the Questhand course file is in it", JSON.parse(read("web_resources/questhand-course.json")).format === "questhand-course");

// ── The background way ──
const post = async (b, cookie = T) => (await fetch(`${B}${C}/export`, { method: "POST", headers: { cookie: `cd_s=${cookie}`, "content-type": "application/json" }, body: JSON.stringify(b) })).json();
const status = async (id, cookie = T) => fetch(`${B}${C}/export/${id}`, { headers: { cookie: `cd_s=${cookie}` } });
const until = async (id, ms = 30_000) => { const t0 = Date.now(); for (;;) { const s = await (await status(id)).json(); if (s.state !== "packing" || Date.now() - t0 > ms) return s; await new Promise((ok) => setTimeout(ok, 300)); } };
const unzipList = (buf) => { const f = path.join(dir, `p-${Math.random().toString(36).slice(2)}.zip`); fs.writeFileSync(f, buf); execFileSync("unzip", ["-tq", f]); return execFileSync("unzip", ["-Z1", f], { encoding: "utf8" }).trim().split("\n"); };
const job = await post({});
ok("POST starts a job", job.ok && /^[a-z0-9]{20}$/.test(job.id ?? ""), job);
const st = await until(job.id);
ok("its status: ready, with a link to the file, not in the background", st.state === "ready" && st.file === `${C}/export/${job.id}/file` && !st.background, st);
const fileRes = await fetch(B + st.file, { headers: { cookie: `cd_s=${T}` } });
ok("the file: a zip, private and never cached", fileRes.ok && /zip/.test(fileRes.headers.get("content-type") ?? "") && /no-store/.test(fileRes.headers.get("cache-control") ?? "") && /private/.test(fileRes.headers.get("cache-control") ?? ""), [fileRes.status, fileRes.headers.get("cache-control")]);
const listed = unzipList(Buffer.from(await fileRes.arrayBuffer()));
ok("it unzips whole, the picture inside", listed.includes("imsmanifest.xml") && listed.includes(`web_resources/files/${name}`), listed);
// Another teacher: nothing there for them.
const r2 = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `t-cc2-${run}@example.test`, firstName: "Ola", lastName: "Y", password: `pw-${run}-long2`, role: "teacher" }) });
const T2 = r2.headers.getSetCookie().find((x) => x.startsWith("cd_s="))?.split(";")[0].slice(5);
ok("another teacher signs up", !!T2, r2.status);
const other = await fetch(B + st.file, { headers: { cookie: `cd_s=${T2}` } });
ok("the link is refused to another teacher", other.status === 404 && !/zip/.test(other.headers.get("content-type") ?? ""), other.status);
ok("so is its status", (await status(job.id, T2)).status === 404);
ok("the old link still downloads the demo course signed out", /zip/.test((await fetch(`${B}/api/course/demo/export`)).headers.get("content-type") ?? ""));
ok("and signed out, the link asks to sign in", (await fetch(B + st.file)).status === 401);
ok("another teacher can't start one", !(await post({}, T2)).id);
// A slow one: the browser stops waiting, and the link comes to the Inbox.
const slow = await post({ testSlow: 12_000 });
await new Promise((ok2) => setTimeout(ok2, 8600));
const mid = await (await status(slow.id)).json();
ok("a slow one says it's in the background", mid.state === "packing" && mid.background === true, mid);
const done = await until(slow.id);
ok("then it's ready", done.state === "ready", done);
const olive = (await api("/api/assistants")).assistants?.[0];
const note = (olive?.chat ?? []).findLast((l) => l.job === "Export");
const link = note?.text.match(/\((https?:\/\/[^)]+\/export\/([a-z0-9]{20})\/file)\)/);
ok("Olive puts its link in the Inbox (unread), for that job", !!link && link[2] === slow.id && olive.unread > 0 && /7 days/.test(note.text), note?.text);
ok("the quick one didn't go to the Inbox", !(olive?.chat ?? []).some((l) => l.text.includes(job.id)));
const viaLink = link ? await fetch(link[1], { headers: { cookie: `cd_s=${T}` } }) : null;
ok("the Inbox link downloads it", viaLink?.ok && /zip/.test(viaLink.headers.get("content-type") ?? ""), viaLink?.status);
ok("and is refused to another teacher", link && (await fetch(link[1], { headers: { cookie: `cd_s=${T2}` } })).status === 404);
// A link opened later (this server has forgotten the job, or restarted): read from what was kept on disk; gone once
// its week is up. (A copy of a finished one, under a new id, as if it were an old link.)
const EX = path.join(process.cwd(), ".data", "exports");
if (/localhost|127\.0\.0\.1/.test(B) && fs.existsSync(path.join(EX, `${slow.id}.json`))) {
  const kept = (id, keepUntil) => { fs.copyFileSync(path.join(EX, `${slow.id}.imscc`), path.join(EX, `${id}.imscc`)); fs.writeFileSync(path.join(EX, `${id}.json`), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(EX, `${slow.id}.json`), "utf8")), id, keepUntil })); return `${C}/export/${id}/file`; };
  const old = kept(`zz${run}aaaaaaaaaaaaaa`.slice(0, 20), Date.now() + 3600_000), gone = kept(`zy${run}bbbbbbbbbbbbbb`.slice(0, 20), Date.now() - 1000);
  const oldRes = await fetch(B + old, { headers: { cookie: `cd_s=${T}` } });
  ok("a kept package downloads from disk", oldRes.ok && /zip/.test(oldRes.headers.get("content-type") ?? "") && unzipList(Buffer.from(await oldRes.arrayBuffer())).includes("imsmanifest.xml"), oldRes.status);
  ok("not for another teacher", (await fetch(B + old, { headers: { cookie: `cd_s=${T2}` } })).status === 404);
  ok("an expired one is gone", (await fetch(B + gone, { headers: { cookie: `cd_s=${T}` } })).status === 404);
  for (const id of [old, gone].map((x) => x.split("/").at(-2))) for (const ext of ["imscc", "json"]) fs.rmSync(path.join(EX, `${id}.${ext}`), { force: true });
} else console.log("  (skipped: kept packages, which needs this computer's server)");
// Over 2 GB: asked first. Linking the videos leaves them out of the package.
const vform = new FormData(); vform.append("file", new Blob([Buffer.alloc(2048, 1)], { type: "video/mp4" }), "clip.mp4");
const vup = await (await fetch(B + "/api/upload", { method: "POST", headers: { cookie: `cd_s=${T}` }, body: vform })).json();
ok("a video uploaded", vup.ok && vup.url, vup);
const l2 = (await api(C)).course.weeks[0].lessons[0];
await api(C, { op: "saveLesson", lesson: { ...l2, modules: [...l2.modules, { ...base, id: "c-vid", title: "Watch", body: "Watch it.", type: "read", kind: "content", attachments: [{ id: "a3", kind: "video", url: vup.url, name: "Clip" }] }] } });
const asked = await post({ testBytes: 3.4 * 1024 ** 3 });
ok("over 2 GB it asks first: link the videos, or pack them in", !asked.id && asked.ask?.title === "This course has 3.4 GB of video" && /most platforms/.test(asked.ask.body) && /^Link to the videos \(\d+ (KB|MB)\)$/.test(asked.ask.link) && asked.ask.pack === "Pack them in (3.4 GB)", asked);
const linked = await post({ testBytes: 3.4 * 1024 ** 3, media: "link" });
const ls = await until(linked.id);
const lres = ls.file ? await fetch(B + ls.file, { headers: { cookie: `cd_s=${T}` } }) : null;
const lrep = JSON.parse(decodeURIComponent(lres?.headers.get("x-cartridge") ?? "%7B%7D"));
const lfiles = lres ? unzipList(Buffer.from(await lres.arrayBuffer())) : [];
const vname = vup.url.split("/").pop();
ok("“Link to the videos”: the video stays on Questhand, the picture is packed", lrep.linked === 1 && !lfiles.includes(`web_resources/files/${vname}`) && lfiles.includes(`web_resources/files/${name}`), [lrep, lfiles.filter((f) => f.includes("files/"))]);
const packedIn = await until((await post({ testBytes: 3.4 * 1024 ** 3, media: "pack" })).id);
ok("“Pack them in”: packs it", packedIn.state === "ready", packedIn);
await api(C, { op: "deleteCourse" }).catch(() => {});
fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${passed} passed${failed.length ? `, ${failed.length} failed:\n  ${failed.join("\n  ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
