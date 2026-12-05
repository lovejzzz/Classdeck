// Olive v0.1 (B0): what Olive is told about the site must still be true of the site. Run before every release; a
// change to the site that leaves her behind fails here, not in front of a teacher.
//   npx tsx --tsconfig tsconfig.json tests/olive-drift.test.ts      (from the repo: it reads the code, writes nothing)
import fs from "node:fs";
import path from "node:path";
import { SPOTS } from "../lib/spots";
import { manual, searchManual, whatsNew } from "../lib/manual";
import { CHANGELOG } from "../lib/version";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 600)}`); };

const root = process.cwd();
const tsx = (dir: string, out: string[] = []): string[] => { for (const d of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, d.name); if (d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules") tsx(p, out); else if (/\.tsx$/.test(d.name)) out.push(p); } return out; };
const source = [...tsx(path.join(root, "components")), ...tsx(path.join(root, "app"))].map((f) => fs.readFileSync(f, "utf8")).join("\n");

// —— Every place she can show is still on the site: its words are in the code ——
const missing = SPOTS.filter((s) => {
  // The literal words at the start of each of its name's alternatives ("^Try the course as…" → "Try the course as";
  // a last one-letter word is a letter the page fills in: "Deal a card for answer A").
  const alts = s.name.source.replace(/^\^/, "").replace(/^\(/, "").replace(/\)$/, "").split("|");
  const lits = alts.map((x) => x.replace(/^\^/, "").split(/[\\()[\]?*+.$]/)[0].trim().replace(/\s\S$/, "")).filter((x) => x.length >= 3);
  return lits.length > 0 && !lits.some((l) => source.includes(l));
}).map((s) => `${s.id} (${s.name.source})`);
check("every spot's words are still on the site", !missing.length, missing);

// —— The notes on the site's buttons: read into her manual, each saying what it is and what it does ——
const notes = manual().filter((e) => e.kind === "note");
check("the manual reads the notes written on the pages", notes.length >= 6, notes.map((n) => n.title));
const bad = notes.filter((n) => n.text.length > 240 || !/:/.test(n.text));
check("each note says “Name: what it does”, briefly", !bad.length, bad);
check("the manual has every spot", manual().filter((e) => e.kind === "spot").length === SPOTS.length);
check("the manual has the pages", manual().some((e) => e.kind === "page" && e.title === "/settings"));
check("the manual has what's new, newest first", manual().find((e) => e.kind === "new")?.title.includes(CHANGELOG[0].version) === true);

// —— Searching it finds the right thing ——
check("“what does Hold do” finds Hold's note", /Hold: keeps this new card/.test(searchManual("what does Hold do")), searchManual("what does Hold do"));
check("“how do I see what students see” finds Student View", /Student View/.test(searchManual("how do I see what my students see")), searchManual("how do I see what my students see"));
check("what's new starts with the latest version", whatsNew(2).startsWith(`Version ${CHANGELOG[0].version}`));

// —— Things she's told she may press (lib/assistants' show.press list) are all real spots ——
const prompt = fs.readFileSync(path.join(root, "lib/assistants.ts"), "utf8");
const pressList = prompt.match(/"press": true to press it for them \(([^)]*)\)/)?.[1] ?? "";
const ids = new Set(SPOTS.map((s) => s.id));
const notSpots = pressList.split(/,\s*/).map((x) => x.replace(/\(.*$/, "").replace(/:.*$/, "").trim()).filter((x) => x && !ids.has(x) && !/^(tabs|the map's zoom|never anything else)$/.test(x));
check("every place she may press for them is a real spot", !notSpots.length, notSpots);

console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n${failures.map((f) => `  ✗ ${f}`).join("\n")}` : ""}`);
process.exit(failures.length ? 1 : 0);
