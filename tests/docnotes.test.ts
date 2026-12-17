// A teacher's comments on a student's page stay on the handed-in version they were made on (lib/docnotes.ts): the
// student editing their draft, or handing in again, doesn't move them onto other words.
//   npx tsx tests/docnotes.test.ts
import { elsewhere, marksIn, pinOf } from "../lib/docnotes";
import { version } from "../lib/shared";
import type { DocNote, Module, Progress } from "../lib/types";

let bad = 0;
const check = (name: string, ok: boolean) => { if (!ok) { bad++; console.log(`  ✗ ${name}`); } else console.log(`  ✓ ${name}`); };
// A Page each student writes on their own (keeps versions).
const m = { id: "m1", type: "submit", title: "Essay", body: "", audience: { kind: "all" }, tools: [] } as unknown as Module;
const v1 = "The cat sat. The dog ran.", v2 = "A new start. The cat sat. The dog ran fast.";
const p: Progress = { status: "done", handedAt: 100, output: v1, submissions: [{ id: "a", at: 100, output: v1 }], updatedAt: 100 } as Progress;

// Made on version 1 (what the teacher had open).
const pin1 = pinOf(m, p, version(v1));
check("pinned to version 1 with its date", pin1.on === version(v1) && pin1.onAt === 100);
const n1: DocNote = { id: "n1", by: "teacher", text: "Nice", at: 150, quote: "The dog ran", ...pin1 };

// The student edits the draft (not handed in): the teacher still reads version 1, the comment stays on it.
const drafting = { ...p, output: "Edited draft. The dog ran." } as Progress;
check("draft edits don't change the version shown", pinOf(m, drafting).on === version(v1));
check("still marked on version 1", marksIn([n1], v1).join() === "The dog ran");

// Handed in again: version 2 is shown. The old comment isn't marked on it, though the words are there.
const p2 = { ...p, output: v2, handedAt: 100, submissions: [...p.submissions!, { id: "b", at: 200, output: v2 }] } as Progress;
check("not marked on version 2", marksIn([n1], v2).length === 0 && elsewhere(n1, v2));
check("a new comment goes on version 2 by default", pinOf(m, p2).on === version(v2) && pinOf(m, p2).onAt === 200);
check("…or on version 1 if that's what the teacher had open", pinOf(m, p2, version(v1)).onAt === 100);
check("an unknown version falls back to the last", pinOf(m, p2, "nope").on === version(v2));

// Comments from before (no version) work as they did; replies aren't marks.
const old: DocNote = { id: "o", by: "teacher", text: "Hm", at: 90, quote: "cat sat" };
const reply: DocNote = { id: "r", by: "student", text: "ok", at: 95, replyTo: "o" };
check("old comments still marked wherever the words are", marksIn([old, reply], v2).join() === "cat sat" && !elsewhere(old, v2));
check("nothing handed in: no version", Object.keys(pinOf(m, { status: "doing", output: "x", updatedAt: 1 } as Progress)).length === 0);
// A page a group writes together (no versions kept): the copy handed in, and when.
const g = { ...m, writers: "group" } as Module;
check("a group's page: the copy handed in", pinOf(g, { status: "done", output: v1, handedAt: 300, updatedAt: 300 } as Progress).onAt === 300);

if (bad) { console.log(`\n${bad} failed`); process.exit(1); }
console.log("\nall passed");
