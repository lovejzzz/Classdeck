// A lesson's cover is drawn from the teacher's own words (its title, its week's name): never as markup, on every cover.
//   npx tsx tests/packcovers-escape.test.ts
import { coverLayers, PACK_COVERS } from "../lib/packcovers.js";

const rows: [string, boolean, unknown?][] = [];
const bad = `<img src=x onerror=alert(1)><script>alert(2)</script>"'&`;
const ids: string[] = (PACK_COVERS as { id: string }[]).map((c) => c.id);
rows.push(["there are covers to check", ids.length >= 40, ids.length]);
const leaks = ids.filter((id) => { const out = coverLayers(id, { title: bad, week: bad, count: 3 }); return /<img|<script/i.test(out); });
rows.push(["no cover lets a week's name or a title in as markup", leaks.length === 0, leaks]);
const out = coverLayers(ids[0], { title: "Fire", week: "Week <2>", count: 3 });
rows.push(["…its words still show, escaped", out.includes("WEEK &lt;2&gt;"), out.slice(0, 0)]);
let failed = 0;
for (const [name, ok, detail] of rows) { console.log(ok ? "  ✓" : "  ✗", name, ok ? "" : JSON.stringify(detail)); if (!ok) failed++; }
console.log(`${rows.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
