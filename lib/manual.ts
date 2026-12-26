// Olive v0.1 (B0): the site is her manual. What she knows about the pages is read from the site itself, the code that's
// running, not from a description someone has to keep in step: what a thing on a page is for (its data-olive note, on
// the element in the code), the places she can show (lib/spots), the pages there are, and what changed lately (the
// changelog). Read once per version and searched by words, so a change to the site reaches her the day it ships.
import fs from "fs";
import path from "path";
import { CHANGELOG, VERSION } from "./version";
import { SPOTS } from "./spots";

/** What a version brought, its greeting first when it has one. */
const news = (c: (typeof CHANGELOG)[number]) => [...(c.greeting ? [`Happy New Year! ${c.greeting}`] : []), ...c.changes];

export type ManualEntry = { kind: "note" | "spot" | "page" | "new"; title: string; text: string; where?: string };

const ROOT = () => path.join(/*turbopackIgnore: true*/ process.cwd());
let cache: { version: string; entries: ManualEntry[] } | null = null;

function files(dir: string, out: string[] = []): string[] {
  let list: fs.Dirent[] = [];
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const d of list) {
    if (d.name.startsWith(".") || d.name === "node_modules") continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) files(p, out);
    else if (/\.tsx$/.test(d.name)) out.push(p);
  }
  return out;
}

/** The words a person reads on the element a note sits on: its aria-label, or the text right after its tag. */
function labelNear(src: string, at: number): string {
  const tagStart = src.lastIndexOf("<", at), tagEnd = src.indexOf(">", at);
  const tag = src.slice(tagStart, tagEnd + 1);
  const aria = tag.match(/aria-label=["{`]+([^"`}]{2,80})/)?.[1];
  if (aria) return aria.replace(/\$\{[^}]*\}/g, "…").trim();
  const after = src.slice(tagEnd + 1, tagEnd + 160).replace(/\{[^}]*\}/g, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return after.split(/\s{2,}|\n/)[0].slice(0, 60);
}

/** Everything in the manual, built from the code that's running (once per version). */
export function manual(): ManualEntry[] {
  if (cache?.version === VERSION) return cache.entries;
  const root = ROOT(), entries: ManualEntry[] = [];
  // What things on the pages are for: the notes written on them in the code.
  for (const f of [...files(path.join(root, "components")), ...files(path.join(root, "app"))]) {
    let src = "";
    try { src = fs.readFileSync(f, "utf8"); } catch { continue; }
    for (const m of src.matchAll(/data-olive=(?:"([^"]{3,240})"|\{`([^`]{3,240})`\})/g)) {
      const text = (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, "…").trim();
      // (Each note starts with the thing's name, as the page shows it: "Hold: keeps…".)
      entries.push({ kind: "note", title: text.includes(":") ? text.split(":")[0].trim() : labelNear(src, m.index ?? 0), text, where: path.relative(root, f) });
    }
  }
  // The places she can show them.
  for (const s of SPOTS) entries.push({ kind: "spot", title: s.id, text: s.what, where: s.page });
  // The pages there are.
  for (const f of files(path.join(root, "app"))) {
    if (!/\/page\.tsx$/.test(f)) continue;
    const route = "/" + path.relative(path.join(root, "app"), path.dirname(f)).replace(/\\/g, "/").replace(/^\.$/, "");
    entries.push({ kind: "page", title: route.replace(/\/$/, "") || "/", text: `A page at ${route}` });
  }
  // What changed lately, newest first.
  for (const c of CHANGELOG.slice(0, 15)) entries.push({ kind: "new", title: `Version ${c.version} (${c.date})`, text: news(c).join(" ") });
  cache = { version: VERSION, entries };
  return entries;
}

const STOP = new Set(["the", "and", "how", "what", "where", "can", "does", "for", "with", "this", "that", "you", "your", "are", "about", "into", "from", "when", "why", "who", "which", "make", "use", "page"]);
/** The best few entries for a question, by its words. */
export function searchManual(question: string, n = 6): string {
  const words = question.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return "";
  const best = manual().map((e) => {
    const t = e.title.toLowerCase(), x = e.text.toLowerCase();
    // (A version's notes are long and say a little of everything: each word counts once there, so the page's own
    // notes come first and the newest version only breaks a tie.)
    return { e, n: words.reduce((s, w) => s + (t.includes(w) ? 3 : 0) + Math.min(e.kind === "new" ? 1 : 3, x.split(w).length - 1), 0) + (e.kind === "new" ? 0.5 : 0) };
  }).filter((x) => x.n >= 1).sort((a, b) => b.n - a.n).slice(0, n);
  return best.map(({ e }) => e.kind === "note" ? `- On the page, “${e.title}”: ${e.text}` : e.kind === "spot" ? `- A place you can show (${e.title}, on the ${e.where} page): ${e.text}` : e.kind === "new" ? `- New in ${e.title}: ${e.text.slice(0, 900)}` : `- ${e.text}`).join("\n");
}

/** What changed on the site lately, newest first (for "what's new?"). */
export function whatsNew(n = 4): string {
  return CHANGELOG.slice(0, Math.max(1, Math.min(10, n))).map((c) => `Version ${c.version} (${c.date}):\n${news(c).map((x) => `- ${x}`).join("\n")}`).join("\n\n");
}
