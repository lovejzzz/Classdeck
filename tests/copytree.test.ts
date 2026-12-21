// Duplicating a card with the cards it leads to (lib/copytree.ts), checked without a server: npx tsx tests/copytree.test.ts
import { addGroup, bundleItems, copyLinks, copyOne, copyTree, dealersOf, groupsOf, zoneCut, zoneWire, duplicateItem, liveItems, placeIn, removeItem, reorderItem, restoreItem, rewired, treeOf, whyNotBundle } from "../lib/copytree";
import { idsIn, wiresOf } from "../lib/branching";
import { freshCopy } from "../lib/copymark";
import type { Lesson, Module } from "../lib/types";

const card = (id: string, extra: Partial<Module> = {}): Module => ({ id, type: "read", title: id, body: "", audience: { kind: "all" }, tools: [], attachments: [], ...extra });
const ask = (id: string, next: (string | string[] | null)[]) => ({ id, text: id, options: next.map((_, i) => `o${i}`), answer: 0, next });
const lesson = (id: string, modules: Module[]): Lesson => ({ id, title: id, modules, branches: {} });

const rows: [string, boolean][] = [];
const check = (name: string, ok: boolean) => rows.push([name, ok]);

// Lesson 1: src deals x (here), bundle g (Lesson 2) and y (Lesson 2); y deals z; a card in the bundle deals w; other is
// dealt by nobody; src's answer 4 deals the whole Lesson 3.
const L1 = lesson("l1", [card("a"), card("src", { type: "practice", questions: [ask("q", ["x", "g", "y", "l3"])] }), card("x")]);
const L2 = lesson("l2", [card("g", { type: "group", members: ["g1", "g2"] }), card("g1", { type: "practice", questions: [ask("qg", ["w", null])] }), card("g2"), card("y", { type: "practice", questions: [ask("qy", ["z", null])] }), card("z"), card("w"), card("other")]);
const L3 = lesson("l3", [card("s")]);
const course = [L1, L2, L3];

const tree = treeOf(course, "src");
check("the tree: the card, what it deals, and theirs (a bundle as one, with its cards)", tree.map((x) => `${x.id}@${x.depth}`).join() === "src@0,x@1,g@1,y@1,w@2,z@2");
check("a bundle brings its cards", tree.find((x) => x.id === "g")!.members.join() === "g1,g2");
check("a lesson a wire deals isn't copied", !tree.some((x) => x.id === "l3" || x.id === "s"));
check("a card in a bundle starts its bundle's tree", treeOf(course, "g1")[0].id === "g");
check("a card that deals nothing is a tree of one", treeOf(course, "other").length === 1);

const t = copyTree(course, "src")!;
const orig = new Set(course.flatMap((l) => l.modules.map((m) => m.id)));
check("every copy has a new id", t.cards.length === 8 && t.cards.every((c) => !orig.has(c.id)));
check("copies keep their names, each marked a copy (the Copy tag)", t.cards.every((c) => !c.title.includes("(copy)") && freshCopy(c)));
check("…a changed copy isn't one any more", !freshCopy({ ...t.cards[0], body: "changed" }) && freshCopy({ ...t.cards[0], audience: { kind: "student", studentId: "", studentIds: [], groups: ["x"] } }));
const src = t.cards.find((c) => c.id === t.root)!;
const next = src.questions![0].next!;
const byTitle = (title: string) => t.cards.find((c) => c.title === title.replace(" (copy)", ""))!.id;
check("wires between copies point at the copies", idsIn(next[0])[0] === byTitle("x") && idsIn(next[1])[0] === byTitle("g") && idsIn(next[2])[0] === byTitle("y"));
check("a wire to a lesson still points at that lesson", idsIn(next[3])[0] === "l3");
check("a copied bundle holds the copies of its cards", t.cards.find((c) => c.id === byTitle("g"))!.members!.join() === [byTitle("g1"), byTitle("g2")].join());
const links = copyLinks(t).filter((l) => !l.out && !l.pending).map(({ a, b }) => `${t.cards.find((c) => c.id === a)!.title.replace(" (copy)", "")}>${t.cards.find((c) => c.id === b)!.title}`).sort().join();
check("lines in the holding area: card to card, a bundle's from the bundle", links === "g>w,src>g,src>x,src>y,y>z");

// Placed: only the copies that are placed are dealt; the rest stay as they are, edits included.
const isCopy = (id: string) => t.cards.some((c) => c.id === id);
const only = new Set([t.root, byTitle("y")]);
const edited = { ...src, title: "Renamed", questions: src.questions!.map((q) => ({ ...q, next: [null, null, null, "l3"] })) };
const w1 = rewired(edited, src, isCopy, (id) => only.has(id));
check("rewired: deals the placed copy, not the waiting ones", JSON.stringify(w1.questions![0].next) === JSON.stringify([null, null, byTitle("y"), "l3"]));
check("rewired: keeps the edits made since", w1.title === "Renamed");
const w2 = rewired(w1, src, isCopy, (id) => id !== byTitle("y"));
check("called back: the wire to it goes", idsIn(w2.questions![0].next![2]).length === 0 && idsIn(w2.questions![0].next![0])[0] === byTitle("x"));
check("rewired: nothing to change, the same card", rewired(w2, src, isCopy, (id) => id !== byTitle("y")) === w2);
check("the copies' wires, all placed, are the original's shape", wiresOf(t.cards).length === wiresOf(course.flatMap((l) => l.modules)).filter((w) => !["other"].includes(w.from)).length);

// In the holding area: reorder, delete, bundle, duplicate, and undo.
const kids = t.items.filter((x) => x.depth === 1).map((x) => x.id);
const r1 = reorderItem(t, kids[2], kids[0]);
check("reorder: a copy moves along its row", r1.items.filter((x) => x.depth === 1).map((x) => x.id).join() === [kids[2], kids[0], kids[1]].join());
check("reorder to the end of its row", reorderItem(t, kids[0], null).items.filter((x) => x.depth === 1).map((x) => x.id).join() === [kids[1], kids[2], kids[0]].join());
const rm = removeItem(t, byTitle("x"));
check("delete: it leaves its place, marked", rm.items.find((x) => x.id === byTitle("x"))!.gone?.why === "removed" && liveItems(rm).length === t.items.length - 1);
check("brought back", !restoreItem(rm, byTitle("x")).items.find((x) => x.id === byTitle("x"))!.gone);
const group = { id: "g-new", type: "group", title: "Bundle", body: "", audience: { kind: "all" }, tools: [], attachments: [] } as unknown as Module;
const X = byTitle("x"), Y = byTitle("y");
check("a bundle can't go in a bundle here", !!whyNotBundle(t, X, byTitle("g")) && !whyNotBundle(t, X, Y));
const b1 = bundleItems(t, X, Y, group);
const srcB = b1.cards.find((c) => c.id === t.root)!.questions![0].next!;
check("bundle: a new bundle takes the first card's place, with both", b1.items.find((x) => x.id === "g-new")!.members.join() === [X, Y].join() && b1.items.find((x) => x.id === Y)!.gone?.why === "bundled");
check("bundle: what dealt either card deals the bundle", idsIn(srcB[0]).join() === "g-new" && idsIn(srcB[2]).join() === "g-new");
check("bundle: y's own follow-up comes from the bundle now", copyLinks(b1).some((l) => l.a === "g-new" && l.b === byTitle("z")));
const u1 = restoreItem(b1, Y);
check("take it out: the bundle goes, the cards and wires as they were", JSON.stringify(u1.cards) === JSON.stringify(t.cards) && JSON.stringify(u1.items) === JSON.stringify(t.items));
const placedB = placeIn([L1, L2, L3], b1, "g-new", "l2", null).find((l) => l.id === "l2")!.modules.map((m) => m.id);
check("a bundle made here is placed with its cards", placedB.includes("g-new") && placedB.includes(X) && placedB.includes(Y));
const d1 = duplicateItem(t, byTitle("g"));
const dup = d1.items[d1.items.length - 1];
check("duplicate: a row of its own under the tree, a bundle with copies of its cards", dup.loose === true && dup.depth === 3 && dup.members.length === 2 && dup.members.every((m) => !t.cards.some((c) => c.id === m)));
check("duplicate: its name, marked a copy", d1.cards.find((c) => c.id === dup.id)!.title === "g" && freshCopy(d1.cards.find((c) => c.id === dup.id)!));
check("a second duplicate joins that row", duplicateItem(d1, X).items.slice(-1)[0].depth === 3);

// A card copied while the holding area is open: a group of its own under the others.
const one = copyOne(course, "other")!;
check("just a card: one copy, its name, marked, new id", one.items.length === 1 && one.cards.length === 1 && one.cards[0].title === "other" && freshCopy(one.cards[0]) && !orig.has(one.root) && one.from === "other");
const oneG = copyOne(course, "g")!;
// (Just this card: its lines to the cards the original deals aren't copied, nor to a lesson; inside a bundle copied
// with it, they're kept, on the copies.)
const oneSrc = copyOne(course, "src")!;
check("just this card: no lines to the cards the original deals (nor a lesson)", !oneSrc.cards[0].questions![0].next);
const oneG1 = copyOne(course, "g")!, g1c = oneG1.cards.find((c) => c.title === "g1")!;
check("just a bundle: its cards' lines out of it aren't copied either", !g1c.questions![0].next);
check("just this card: the original keeps its lines", (course[0].modules.find((m) => m.id === "src")!.questions![0].next ?? []).length === 4);
const dX = duplicateItem(t, t.root), dXc = dX.cards[dX.cards.length - 1];
check("duplicated in The Zone: the duplicate has no lines (its tree stays with the card it came from)", dXc.title === "src" && !dXc.questions![0].next);
check("just a bundle: with copies of its cards", oneG.items[0].members.length === 2 && oneG.cards.length === 3 && oneG.cards[0].id === oneG.root);
const two = addGroup(addGroup({ ...t }, one), copyTree(course, "y")!);
check("added groups: numbered, after the others, their cards with them", groupsOf(two).map((g) => g.from).join() === "src,other,y" && two.items.filter((x) => x.group === 1).length === 1 && two.items.filter((x) => x.group === 2).length === 2 && two.cards.length === t.cards.length + 1 + 2);
check("the first group is still what it was", two.root === t.root && two.items.slice(0, t.items.length).every((x) => !x.group));
const y2 = two.items.filter((x) => x.group === 2);
check("a row is a row of its own group: reorder stays in it", reorderItem(two, y2[0].id, null).items.filter((x) => x.depth === 0).map((x) => x.id).join() === two.items.filter((x) => x.depth === 0).map((x) => x.id).join());
const d2 = duplicateItem(two, y2[1].id), dup2 = d2.items[d2.items.length - 1];
check("a duplicate in an added group: a row under that group", dup2.group === 2 && dup2.depth === 2 && dup2.loose === true);
check("wires inside an added group are drawn", copyLinks(two).some((l) => l.a === y2[0].id && l.b === y2[1].id));

// Lines drawn and cut in The Zone, and into it from the course.
{
  const z = copyTree(course, "y")!; // y (copy) deals z (copy)
  const Yc = z.root, Zc = z.items.find((x) => x.id !== Yc)!.id;
  const toMap = zoneWire(z, { from: Yc, q: "qy", option: 1 }, "other");
  check("zone → course: kept on the zone card", idsIn(toMap.cards.find((c) => c.id === Yc)!.questions![0].next![1]).join() === "other");
  check("zone → course: drawn as an out line", copyLinks(toMap).some((l) => l.out && l.a === Yc && l.b === "other"));
  const cutIn = zoneCut(toMap, { from: Yc, q: "qy", option: 0 }, Zc);
  check("cut in the zone: the line goes", !copyLinks(cutIn).some((l) => l.a === Yc && l.b === Zc));
  check("cut: what deals it is read from the lines now", dealersOf(cutIn, Zc).in.length === 0 && dealersOf(z, Zc).in.join() === Yc);
  const pend = zoneWire(z, { from: "a", q: "qa", option: 0 }, Zc);
  check("course → zone: pending, the course card untouched", pend.pending?.length === 1 && !pend.cards.some((c) => c.id === "a"));
  check("course → zone: drawn as a pending line, and it deals the card", copyLinks(pend).some((l) => l.pending && l.a === "a" && l.b === Zc) && dealersOf(pend, Zc).in.includes("a"));
  check("course → zone: the same line twice is one", zoneWire(pend, { from: "a", q: "qa", option: 0 }, Zc).pending!.length === 1);
  const A = card("a", { type: "practice", questions: [ask("qa", [null, null])] });
  const placedLs = placeIn([lesson("l1", [A, card("x")]), L2, L3], pend, Zc, "l2", null);
  const aNow = placedLs[0].modules.find((m) => m.id === "a")!;
  check("course → zone: written on the course card once its card is placed", idsIn(aNow.questions![0].next![0]).join() === Zc);
  check("…and the card it deals goes after it (a later lesson is fine)", placedLs[1].modules.some((m) => m.id === Zc));
  check("cut a pending line: gone", (zoneCut(pend, { from: "a", q: "qa", option: 0 }, Zc).pending ?? []).length === 0);
}

const bad = rows.filter(([, ok]) => !ok);
for (const [name, ok] of rows) console.log(ok ? "  ✓" : "  ✗", name);
console.log(`${rows.length - bad.length} passed, ${bad.length} failed`);
if (bad.length) process.exit(1);
