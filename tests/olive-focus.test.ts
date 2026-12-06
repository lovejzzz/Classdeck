// Olive's glow stays where she's at while she reads round it: a card stays lit while she reads its lesson or the
// course; it moves for something she does elsewhere, or a read in another lesson. Runs anywhere:
//   npx tsx tests/olive-focus.test.ts
import { namedCards, steady, type LiveStep } from "../lib/olivefocus";

let bad = 0;
const check = (name: string, ok: boolean) => { if (!ok) { bad++; console.log(`  ✗ ${name}`); } else console.log(`  ✓ ${name}`); };
const card = { course: "c1", lesson: "l1", card: "m1" };
const read = (on: LiveStep["on"]): LiveStep => ({ text: "Reading", done: false, kind: "read", on });
const did = (on: LiveStep["on"]): LiveStep => ({ text: "Changing", done: false, kind: "did", on });
check("reading its lesson keeps the card", steady(card, read({ course: "c1", lesson: "l1" })).on === card);
check("reading the course keeps the card", steady(card, read({ course: "c1" })).on === card);
check("a card pointed at (no lesson known) stays while she reads its lesson", steady({ course: "c1", card: "m1" }, read({ course: "c1", lesson: "l1" })).on?.card === "m1");
check("reading another lesson keeps her where she is", steady(card, read({ course: "c1", lesson: "l2" })).on === card);
check("reading another course keeps her where she is", steady(card, read({ course: "c2" })).on === card);
check("with nothing lit, reading the course lights nothing", steady(undefined, read({ course: "c1" })).on === undefined);
check("with nothing lit, reading a lesson lights nothing", steady(undefined, read({ course: "c1", lesson: "l1" })).on === undefined);
check("bundled cards stay lit while she reads the lesson after", steady({ course: "c1", cards: ["b1", "m1", "m2"] }, read({ course: "c1", lesson: "l1" })).on?.cards?.length === 3);
check("changing the lesson moves her", steady(card, did({ course: "c1", lesson: "l1" })).on?.card === undefined);
check("another card moves her", steady(card, read({ course: "c1", lesson: "l1", card: "m2" })).on?.card === "m2");
check("several cards move her", steady(card, did({ course: "c1", cards: ["m2", "m3"] })).on?.cards?.length === 2);
check("from a lesson, a card narrows her", steady({ course: "c1", lesson: "l1" }, read({ course: "c1", lesson: "l1", card: "m1" })).on?.card === "m1");
check("a step that's nowhere keeps her where she is", steady(card, { text: "Thinking", done: false }).on === card);
check("with nothing lit, a step that's nowhere lights nothing", steady(undefined, { text: "Thinking", done: false }).on === undefined);
const cards = [{ id: "a", title: "If your clothes catch fire" }, { id: "b", title: "Drop, cover, and roll" }, { id: "c", title: "Tie a square knot" }, { id: "d", title: "Tie a square knot" }, { id: "e", title: "Quiz" }, { id: "f", title: "Check your square knot" }, { id: "g", title: "Square knot" }];
check("a card named by its title", namedCards("Swap options C and D on the If your clothes catch fire card.", cards).join() === "a");
check("punctuation and case don't matter", namedCards("make the text on the drop cover and roll card shorter", cards).join() === "b");
check("two cards named", namedCards("Put Drop, cover, and roll before If your clothes catch fire", cards).join() === "a,b");
check("a title two cards share isn't taken", namedCards("rename Tie a square knot", cards).length === 0);
check("short titles aren't taken", namedCards("make a quiz here", cards).length === 0);
check("a title inside a longer one named counts once", namedCards("fix Check your square knot", cards).join() === "f");
check("nothing named, nothing lit", namedCards("what's in this course?", cards).length === 0);
console.log(bad ? `${bad} wrong` : "all right");
process.exit(bad ? 1 : 0);
