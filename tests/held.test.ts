// Held cards (lib/held.ts): what waits for Deal, and that none of it is ever in what's saved for students.
//   npx tsx tests/held.test.ts
import { overlay, split, without, type Held } from "../lib/held";
import type { Lesson, Module } from "../lib/types";
let passed = 0, failed = 0;
const ok = (n: string, c: boolean, d?: unknown) => { if (c) { passed++; console.log(`  ✓ ${n}`); } else { failed++; console.log(`  ✗ ${n}`, JSON.stringify(d)?.slice(0, 500)); } };
const c = (id: string, x: object = {}) => ({ id, type: "read", title: id, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...x }) as unknown as Module;
const l = (id: string, ...m: Module[]) => ({ id, title: id, modules: m, branches: {} }) as unknown as Lesson;
const q = (next: unknown) => ({ questions: [{ id: "q", text: "?", options: ["a", "b"], next }] });
const ids = (x?: Lesson) => x?.modules.map((m) => m.id).join();
const live = [l("A", c("1"), c("2"), c("3")), l("B", c("4"))];
const one = (a: Lesson[], id: string) => a.find((x) => x.id === id)!;
{ // new
  const r = split([l("A", c("1"), c("n"), c("2"), c("3"))], live, [], "u");
  ok("a new card is held; what's saved has none of it", ids(r.lessons[0]) === "1,2,3" && !!r.held[0].cards.n && !JSON.stringify(r.lessons).includes('"n"'), r);
  ok("the map shows it in its place", ids(overlay(live, r.held)[0]) === "1,n,2,3");
  ok("lessons without any are the same objects", overlay(live, r.held)[1] === live[1]);
  ok("folded: as before", ids(without(overlay(live, r.held)[0], r.held[0], live)) === "1,2,3");
  const e = split(overlay(live, r.held).map((x) => ({ ...x, modules: x.modules.map((m) => (m.id === "n" ? { ...m, title: "T" } : m.id === "2" ? { ...m, title: "live edit" } : m)) })), live, r.held, null);
  ok("on the map: the held one stays held, the other is saved", one(e.lessons, "A").modules[1].title === "live edit" && e.held[0].cards.n.now!.title === "T" && Object.keys(e.held[0].cards).length === 1, e);
  const m = split([l("A", c("1"), c("2"), c("3"), c("n"))], live, r.held, null);
  ok("dragged elsewhere: still held, new place", ids(overlay(live, m.held)[0]) === "1,2,3,n" && ids(m.lessons[0]) === "1,2,3");
  const b = split([l("A", c("1"), c("2"), c("3")), l("B", c("n"), c("4"))], live, r.held, null);
  ok("…to another lesson", ids(overlay(live, b.held)[0]) === "1,2,3" && ids(overlay(live, b.held)[1]) === "n,4" && ids(one(b.lessons, "B")) === "4");
  const d = split([l("A", c("1"), c("2"), c("3"))], live, r.held, null);
  ok("deleted from the map: gone", !d.held.length && ids(d.lessons[0]) === "1,2,3");
  const w = split([l("A", c("1", q(["n", null])), c("n"), c("2"), c("3"))], live, r.held, null);
  ok("an answer drawn to it waits with it", !!w.held[0].cards["1"] && !one(w.lessons, "A").modules[0].questions, w);
  const dealt = split(overlay(live, w.held), live, [], null);
  ok("dealt: both are saved", ids(one(dealt.lessons, "A")) === "1,n,2,3" && JSON.stringify(one(dealt.lessons, "A").modules[0]).includes('"n"') && !dealt.held.length);
}
{ // changed
  const r = split([l("A", c("1"), c("2", { title: "new" }), c("3"))], live, [], "u");
  ok("a change is held; students keep theirs", r.lessons[0].modules[1].title === "2" && overlay(live, r.held)[0].modules[1].title === "new");
  const back = split([l("A", c("1"), c("2"), c("3"))], live, r.held, "u");
  ok("changed back: nothing held", !back.held.length);
  const mv = split([l("A", c("1"), c("3")), l("B", c("4"), c("2", { title: "new" }))], live, r.held, null);
  ok("moved while held: students' stays where it was", ids(one(mv.lessons, "A")) === "1,2,3" && ids(one(mv.lessons, "B")) === "4" && one(mv.lessons, "A").modules[1].title === "2" && ids(overlay(live, mv.held)[1]) === "4,2", mv);
  const del = split([l("A", c("1"), c("3"))], live, r.held, null);
  ok("deleted from the map: it goes for students too", ids(del.lessons[0]) === "1,3" && !del.held.length, del);
  const dw = split([l("A", c("1"), c("3"))], live, [], "u");
  ok("deleted in a window: waits for Deal", ids(dw.lessons[0]) === "1,2,3" && ids(overlay(live, dw.held)[0]) === "1,3");
  ok("…folded: back in its place", ids(without(overlay(live, dw.held)[0], dw.held[0], live)) === "1,2,3");
  ok("field order and undefined aren't a change", !split([l("A", c("1"), Object.assign({ body: "" }, c("2"), { look: undefined }) as Module, c("3"))], live, [], "u").held.length);
}
{ // units
  const a = split([l("A", c("1"), c("2"), c("3"), c("n1"))], live, [], "u1").held;
  const b = split([l("A", c("1"), c("2"), c("3"), c("n1"), c("n2"))], live, a, "u2").held;
  ok("two windows, two units", b.length === 2 && !!b[0].cards.n1 && !!b[1].cards.n2);
  const only = split(overlay(live, b), live, b.filter((x) => x.id !== "u1"), null);
  ok("dealing one leaves the other held", ids(one(only.lessons, "A")) === "1,2,3,n1" && only.held.length === 1 && !!only.held[0].cards.n2, only);
  const j = split([l("A", c("1"), c("2"), c("3"), c("n1", q(["n2", null])), c("n2"))], live, b, "u1");
  ok("an answer from one to the other joins them", j.held.length === 1 && j.held[0].id === "u1" && Object.keys(j.held[0].cards).sort().join() === "n1,n2" && j.merged.u2 === "u1", j);
  const g = split([l("A", c("g", { type: "group", members: ["1", "n1"] }), c("1"), c("n1"), c("2"), c("3"))], live, a, null);
  ok("a group with a held card in it waits too", !!g.held[0].cards.g && ids(one(g.lessons, "A")) === "1,2,3", g);
  const u = split([l("A", c("1"), c("n9"), c("2"), c("3"))], live, [], null, { n9: "back" });
  ok("undo can't deal a card that was held", !!u.held[0]?.cards.n9 && ids(u.lessons[0]) === "1,2,3");
  ok("a new card on the map outside a window is live", ids(split([l("A", c("1"), c("x"), c("2"), c("3"))], live, [], null).lessons[0]) === "1,x,2,3");
  const gone: Held[] = [{ id: "u", at: 0, cards: { z: { lesson: "gone", after: "zz", now: c("z") } } }];
  ok("its lesson was deleted: it's at the end, not lost", ids(overlay(live, gone)[1]) === "4,z");
  const ch: Held[] = [{ id: "u", at: 0, cards: { y: { lesson: "A", after: "x", now: c("y") }, x: { lesson: "A", after: "1", now: c("x") } } }];
  ok("each after the one before it, whatever their order", ids(overlay(live, ch)[0]) === "1,x,y,2,3");
  ok("saving twice gives the same", JSON.stringify(split(overlay(live, ch), live, ch, null).lessons) === JSON.stringify(live));
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
