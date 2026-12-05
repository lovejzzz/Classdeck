// Before every build (npm run build): each file that measures the screen (getBoundingClientRect, a pointer's
// clientX/clientY, elementFromPoint…) either converts with lib/zoom.ts or says, in a `zoom-safe:` comment, why it
// doesn't need to. A bigger text size zooms the page (see lib/zoom.ts), and screen pixels mixed with the page's own
// make things jump, land in the wrong place or open off to the side, only for the people who need bigger text.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MEASURES = /\b(getBoundingClientRect|getClientRects|clientX|clientY|elementFromPoint|elementsFromPoint)\b/;
const OK = /from\s+["']@\/lib\/zoom["']|from\s+["'](\.\.?\/)+(lib\/)?zoom["']|zoom-safe:/;
const bad = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|\.next|\.data)$/.test(e.name)) walk(p); continue; }
    if (!/\.(tsx?|jsx?|mjs)$/.test(e.name) || p.endsWith(path.join("lib", "zoom.ts"))) continue;
    const s = fs.readFileSync(p, "utf8");
    if (MEASURES.test(s) && !OK.test(s)) bad.push(path.relative(root, p));
  }
}
for (const d of ["app", "components", "lib"]) walk(path.join(root, d));
if (bad.length) {
  console.error(`These files measure the screen but neither use lib/zoom.ts nor say why they're safe (a "zoom-safe:" comment):\n  ${bad.join("\n  ")}\nA bigger text size zooms the page: see lib/zoom.ts.`);
  process.exit(1);
}
console.log("check-zoom: ok");
