// Olive keeps up with what's new: the Shelf (shelf_card), Make it a card on a Google link (make_it_a_card: a Doc, a
// Form with its new question kinds, Slides into a bundle, a private file says the teacher does it), and the question
// kinds a Form brings (scale, grid row, date/time/number/file answers, collect-only, optional) she can read and keep.
// Reads the public test files in Google (the same ones as tests/e2e-google-convert.mjs). In a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-new.test.ts)
import { db, save } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { cleanCard } from "../lib/cleancard";
import { runTool } from "../lib/assistanttools";
import type { Module } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else { failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 600)}`); console.log(`  ✗ ${name}`); } };
const link = (id: string, url: string, name: string) => ({ id, kind: "link", url, name });
const card = (id: string, title: string, extra: Partial<Module> = {}) => cleanCard({ id, type: "read", kind: "content", title, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra } as Module);
const DOC = "https://docs.google.com/document/d/1Unrj2-r0BZOnkb3-CRSoS-QXmZfrrGtFO6sI6pj4YLU/edit";
const FORM = "https://docs.google.com/forms/d/e/1FAIpQLSdnPi20ddyMfPpjyX0LIS6f-K7U-CFwntN7YV7OFgThqAa2qw/viewform";
const SLIDES = "https://docs.google.com/presentation/d/1KthSwdEM8OeeTiDIz8ErVSZD5aVfSfPlDMm7-fSkNgU/edit";
const PRIVATE = "https://docs.google.com/spreadsheets/d/15mbkkG1T1GNgbb1gnI43AowCgAkr2QAU7leq9CZmDK0/edit";

async function main() {
  const d = db();
  d.users["u-t"] = { id: "u-t", email: "t@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now() };
  const user = d.users["u-t"], origin = "http://x";
  const c = makeCourse("u-t", "New things", [
    { id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Lesson 1", branches: {}, modules: [
      card("m-doc", "Reading", { attachments: [link("a-doc", DOC, "The reading")] } as Partial<Module>),
      card("m-form", "Check-in", { type: "practice", kind: "quiz", attachments: [link("a-form", FORM, "Check-in form")] } as unknown as Partial<Module>),
      card("m-sl", "Slides", { attachments: [link("a-sl", SLIDES, "The slides")] } as Partial<Module>),
      card("m-priv", "Private", { attachments: [link("a-priv", PRIVATE, "Marks")] } as Partial<Module>),
      card("m-j", "My journal"),
    ] }] },
    { id: "w2", title: "Week 2", lessons: [{ id: "l2", title: "Lesson 2", branches: {}, modules: [card("m-2", "Week 2 card")] }] },
  ] as never);
  save();
  const course = () => db().courses[c.id]!;
  const find = (id: string) => course().weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => ({ l, m })))).find((x) => x.m.id === id);

  // —— The Shelf ——
  let r = await runTool(user, origin, "shelf_card", { course_id: c.id, card_id: "m-j", on: true });
  check("shelf_card puts it on the Shelf", /on the Shelf/.test(r) && !!find("m-j")?.l.shelf, r);
  check("the Shelf is last", course().weeks[course().weeks.length - 1].shelf === true);
  r = await runTool(user, origin, "shelf_card", { course_id: c.id, card_id: "m-j", on: false });
  check("shelf_card takes it off, back to its lesson", find("m-j")?.l.id === "l1" && !course().weeks.some((w) => w.shelf), r);

  // —— Question kinds a Form brings ——
  r = await runTool(user, origin, "add_cards", { course_id: c.id, lesson_id: "l2", cards: [{ kind: "quiz", title: "About you", questions: [
    { text: "How sure are you?", type: "vote", options: ["1", "2", "3", "4", "5"], scale: { low: "Not at all", high: "Very" } },
    { text: "Reading", type: "vote", options: ["Easy", "Hard"], grid: "Rate each" },
    { text: "Writing", type: "vote", options: ["Easy", "Hard"], grid: "Rate each", optional: true },
    { text: "Your birthday", type: "open", input: "date", collect: true },
    { text: "Upload your plan", type: "open", input: "file", collect: true, optional: true },
  ] }] });
  const made = course().weeks[1].lessons[0].modules.find((m) => m.title === "About you");
  const qs = made?.questions ?? [];
  check("a scale", qs[0]?.scale?.low === "Not at all" && qs[0]?.scale?.high === "Very", qs[0]);
  check("grid rows", qs[1]?.grid === "Rate each" && qs[2]?.grid === "Rate each");
  check("optional", qs[2]?.optional === true && !qs[1]?.optional);
  check("a date to collect", qs[3]?.kind === "open" && qs[3]?.input === "date" && qs[3]?.collect === true, qs[3]);
  check("a file, optional", qs[4]?.input === "file" && qs[4]?.optional === true);
  const got = await runTool(user, origin, "get_card", { course_id: c.id, card_id: made?.id });
  check("get_card shows them", /scale/.test(got) && /Rate each/.test(got) && /"input":\s*"date"|input.*date/.test(got) && /collect/.test(got) && /optional/.test(got), got.slice(0, 800));

  // —— Make it a card ——
  r = await runTool(user, origin, "make_it_a_card", { course_id: c.id, card_id: "m-doc" });
  const doc = find("m-doc")?.m;
  check("a Doc becomes the card's text", /^Made/.test(r) && (doc?.body ?? "").length > 40 && !!doc?.madeFrom?.length, r);
  r = await runTool(user, origin, "make_it_a_card", { course_id: c.id, card_id: "m-doc" });
  check("twice: it says so", /already/.test(r), r);
  r = await runTool(user, origin, "make_it_a_card", { course_id: c.id, card_id: "m-doc", on: false });
  check("and back to the link", /back into the Google link/.test(r) && !find("m-doc")?.m.madeFrom?.length, r);
  r = await runTool(user, origin, "make_it_a_card", { course_id: c.id, card_id: "m-form" });
  const fl = find("m-form")!.l, fb = fl.modules.find((g) => g.type === "group" && g.members?.includes("m-form"));
  const asked = (fb?.members ?? ["m-form"]).flatMap((id) => fl.modules.find((m) => m.id === id)?.questions ?? []);
  const own = fl.modules.find((m) => m.id === "m-form")?.questions?.length ?? 0;
  check("a Form's 12 questions come across (its sections beside it)", asked.length === 12, { r, own, n: asked.length });
  check("and Olive says where they went", own ? /on its Answers/.test(r) : /next to it/.test(r), r);
  r = await runTool(user, origin, "make_it_a_card", { course_id: c.id, card_id: "m-sl" });
  const sl = find("m-sl");
  const bundle = sl?.l.modules.find((g) => g.type === "group" && g.members?.includes("m-sl"));
  check("Slides: the cards it makes go in a bundle with it", !!bundle && (bundle.members?.length ?? 0) > 1, r);
  r = await runTool(user, origin, "make_it_a_card", { course_id: c.id, card_id: "m-priv" });
  check("a private file: the teacher does it", /Only people with access/.test(r) && !find("m-priv")?.m.madeFrom, r);
  r = await runTool(user, origin, "make_it_a_card", { course_id: c.id, card_id: "m-j" });
  check("no Google link: says so", /no Google/.test(r), r);

  console.log(`${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("✗", f);
  process.exit(failures.length ? 1 : 0);
}
void main();
