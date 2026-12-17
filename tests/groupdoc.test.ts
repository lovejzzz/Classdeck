// A group page's shared copy and who may write in it (lib/shared.ts docKey / writersOf) agree: with no groups for the
// card (none made, or only a sign-up's groups elsewhere in the course), the whole class writes in one copy.
//   npx tsx tests/groupdoc.test.ts
import { docKey, writersOf } from "../lib/shared";
import type { Course, Module } from "../lib/types";

let bad = 0;
const check = (name: string, ok: boolean) => { if (!ok) { bad++; console.log(`  ✗ ${name}`); } else console.log(`  ✓ ${name}`); };
const page = { id: "m-page", type: "submit", title: "Our plan", body: "", writers: "group", audience: { kind: "all" }, tools: [] } as unknown as Module;
const course = (groupings: unknown[]) => ({
  id: "c", title: "C", weeks: [{ id: "w", title: "W", lessons: [{ id: "l", title: "L", modules: [page] }] }],
  students: [{ id: "s1", name: "Ann" }, { id: "s2", name: "Ben" }], groupings,
}) as unknown as Course;

const none = course([]);
check("no groups at all: the class's copy", docKey(none, page, "s1") === "m-page:g:all");
check("…and everyone writes in it", writersOf(none, "m-page:g:all").join() === "s1,s2");

// Only a sign-up's groups (not this card's): still the class's copy, and still everyone may write.
const signup = course([{ id: "gs-m-sign", name: "Pick your role", groups: [{ id: "m-sign-o0", name: "Writer", studentIds: ["s1"] }] }]);
check("a sign-up's groups elsewhere: still the class's copy", docKey(signup, page, "s1") === "m-page:g:all");
check("…and still everyone writes in it", writersOf(signup, "m-page:g:all").join() === "s1,s2");

// The card goes by groups: each group its own copy, and no one writes in a class copy.
const grouped = course([{ id: "default", name: "Groups", groups: [{ id: "g1", name: "A", studentIds: ["s1"] }, { id: "g2", name: "B", studentIds: ["s2"] }] }]);
const k = docKey(grouped, page, "s1");
check("with the card's groups: the group's copy", !!k && k !== "m-page:g:all");
check("…written by that group", writersOf(grouped, k!).join() === "s1");
check("…and a class copy has no writers", writersOf(grouped, "m-page:g:all").length === 0);

if (bad) { console.log(`\n${bad} failed`); process.exit(1); }
console.log("\nall passed");
