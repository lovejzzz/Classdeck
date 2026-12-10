// /api/google-check against real Google files: whether a student could use each in a card, and its title.
//   node tests/google-check.test.mjs [baseUrl]     (needs a running server and the internet; makes an @example.test teacher)
// The files are test files in the owner's Google Drive (Questhand test - …), shared as each case needs.
import { randomBytes } from "node:crypto";
const B = process.argv[2] ?? "http://localhost:3000";
let passed = 0; const failed = [];
const ok = (n, c, d) => { if (c) passed++; else failed.push(`${n}${d !== undefined ? ` — ${JSON.stringify(d).slice(0, 300)}` : ""}`); };
const r = await fetch(B + "/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "signup", email: `t-gcheck-${randomBytes(3).toString("hex")}@example.test`, firstName: "Gia", lastName: "X", as: "teacher", password: randomBytes(10).toString("hex") }) });
if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
const cookie = r.headers.getSetCookie().find((x) => x.startsWith("cd_s=")).split(";")[0];
const check = async (url, signedIn = true) => { const x = await fetch(`${B}/api/google-check?url=${encodeURIComponent(url)}`, { headers: signedIn ? { cookie } : {} }); return { s: x.status, ...(await x.json().catch(() => ({}))) }; };

const SHEET_EDIT = "https://docs.google.com/spreadsheets/d/1H6zOSUcLozvzyWA_BzGqT72pWhAbHngILtosRRukyTg/edit?gid=0#gid=0";
const SHEET_VIEW = "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"; // Google's own example, view only
const SHEET_PRIVATE = "https://docs.google.com/spreadsheets/d/15mbkkG1T1GNgbb1gnI43AowCgAkr2QAU7leq9CZmDK0/edit";
const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSduBnP218wAY46r7u-5dnRprFkRnYQjEhdvzo0oFbyap_YcBw/viewform?usp=publish-editor";
const DOC = "https://docs.google.com/document/d/1gxRLDOEOXWa3uPYwMlUzFq8Mg5qMy3-VsYbaY-ssObE/edit?tab=t.0";
const SLIDES = "https://docs.google.com/presentation/d/1tXAiJQledk2SNVlc-agxpXXYYHhyz2ncj8OGTqSz7wg/edit?slide=id.p#slide=id.p";

ok("signed out: refused", (await check(SHEET_EDIT, false)).s === 401);
ok("not Google: refused", (await check("https://example.com/x")).s === 400);
ok("a Google page that isn't a file: refused", (await check("https://docs.google.com/")).s === 400);
let x = await check(SHEET_EDIT);
ok("a sheet anyone can edit: edit, with its title", x.ok && x.kind === "sheet" && x.access === "edit" && x.title === "Questhand test - class survey", x);
x = await check(SHEET_VIEW);
ok("a sheet anyone can only view: view", x.ok && x.access === "view" && x.title === "Example Spreadsheet", x);
x = await check(SHEET_PRIVATE);
ok("a sheet only some people can open: signin, no title", x.ok && x.access === "signin" && x.title === "", x);
x = await check(FORM);
ok("a published form: open, with its title", x.ok && x.kind === "form" && x.access === "open" && x.title === "Questhand test - exit ticket", x);
x = await check(DOC);
ok("a document anyone can view: open", x.ok && x.kind === "doc" && x.access === "open" && x.title === "Questhand test - the water cycle", x);
x = await check(SLIDES);
ok("slides anyone can view: open", x.ok && x.kind === "slides" && x.access === "open" && x.title === "Questhand test - persuasive writing", x);
x = await check("https://docs.google.com/spreadsheets/d/1ThisFileDoesNotExist000000000000000000000/edit");
ok("a sheet that isn't there: not edit (signin or unknown)", x.ok && x.access !== "edit" && x.access !== "open", x);
{ const SHORT = process.env.FORMS_GLE ?? "https://forms.gle/zzr7fsDVbJ8YvmrK6";
  x = await check(SHORT);
  ok("a forms.gle short link leads to the form itself", x.ok && x.kind === "form" && /docs\.google\.com\/forms\/d\//.test(x.url), x);
}

console.log(failed.length ? failed.map((f) => `  ✗ ${f}`).join("\n") : "");
console.log(`${passed} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
