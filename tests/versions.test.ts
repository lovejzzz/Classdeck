// A new card Olive made in more than one way (lib/versions.ts): looking through versions keeps each one's edits, the
// picked one goes back on the map, deleting moves on, the last one left is a plain card, cleaning keeps them apart.
//   npx tsx tests/versions.test.ts
import { backToPicked, dropShown, pickShown, pickVersion, showVersion, versionsOf, withVersions } from "../lib/versions";
import { cleanCard } from "../lib/cleancard";
import type { Module } from "../lib/types";

let bad = 0;
const check = (name: string, ok: boolean) => { if (!ok) { bad++; console.log(`  ✗ ${name}`); } else console.log(`  ✓ ${name}`); };
const base = { id: "m1", type: "content", title: "Bar chart", body: "one", audience: { kind: "all" }, tools: [], due: "2026-12-10" } as unknown as Module;
const m = withVersions(base, [{ title: "Emoji scale", body: "two" }, { title: "Rank them", body: "three" }]);
check("three versions, the card first and picked", versionsOf(m).map((x) => x.m.title).join() === "Bar chart,Emoji scale,Rank them" && m.versions!.picked === 1);
const two = showVersion(m, 2);
check("showing 2 puts it in the card, same id and due", two.title === "Emoji scale" && two.id === "m1" && two.due === "2026-12-10" && two.versions!.at === 2);
const edited = { ...two, body: "two, edited" };
const back = backToPicked(edited);
check("closing puts the picked one back", back.title === "Bar chart" && back.versions!.at === 1);
check("edits to version 2 are kept", versionsOf(back).find((x) => x.n === 2)!.m.body === "two, edited");
const picked = pickShown(showVersion(m, 3));
check("picking 3 keeps it after closing", backToPicked(picked).title === "Rank them");
check("pickVersion is the same in one step", pickVersion(m, 3).title === "Rank them" && pickVersion(m, 3).versions!.picked === 3);
const d1 = dropShown(m);
check("deleting the picked shown one: next is shown and picked", d1.title === "Emoji scale" && d1.versions!.picked === 2 && versionsOf(d1).length === 2);
const d2 = dropShown(d1);
check("the last one left is a plain card", d2.title === "Rank them" && !d2.versions);
const c = cleanCard(JSON.parse(JSON.stringify({ ...m, versions: { ...m.versions, others: [...m.versions!.others, { n: 2, title: "dup" }, { n: 1, title: "same as at" }] } })));
check("cleaning drops numbers used twice", versionsOf(c).length === 3 && versionsOf(c).every((x) => x.m.id === "m1"));
check("cleaning drops a lone versions object", !cleanCard({ ...base, versions: { at: 1, picked: 1, others: [] } } as Module).versions);
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
