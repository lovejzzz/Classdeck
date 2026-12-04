#!/usr/bin/env node
// Reads a Kiln program (the 3D modeling language in public/kiln) on stdin, builds it, and prints what the engine says
// as one line of JSON: { ok, report, warnings, params, parts, tris }. lib/kiln.ts runs this as a process of its own,
// so a program that is too heavy can be stopped without holding the site up.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "public", "kiln");
const at = (f) => pathToFileURL(path.join(dir, f)).href;
// If a program ever eats the machine's memory before its time is up, this process is the one to go, not the site.
try { fs.writeFileSync("/proc/self/oom_score_adj", "1000"); } catch { /* not Linux: nothing to say */ }
let src = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) src += chunk;
const out = (o) => { process.stdout.write(JSON.stringify(o)); process.exit(0); };
try {
  const Module = (await import(at("manifold.js"))).default;
  const { createKiln } = await import(at("kiln.js"));
  const K = createKiln(await Module());
  let doc;
  try { doc = K.parse(src); } catch (e) { out({ ok: false, report: `ERROR ${e.message ?? e}`, warnings: 0, params: [], parts: [], tris: 0 }); }
  const r = K.evaluate(doc);
  const parts = (r.parts ?? []).map((p) => ({ name: p.name, tris: p.tris, volume: p.volume, size: p.size, pieces: p.pieces }));
  const params = (doc.params ?? []).map((p) => ({ name: p.name, value: p.value, min: p.min, max: p.max, step: p.step }));
  let report = K.report(r);
  if (!r.error && !parts.length) report += "\n(no parts are shown: every part is used by another part, or the program is empty)";
  out({ ok: !r.error && parts.length > 0, report, warnings: (r.warnings ?? []).length, params, parts, tris: parts.reduce((n, p) => n + (p.tris || 0), 0) });
} catch (e) {
  out({ ok: false, report: `ERROR ${e?.message ?? e}`, warnings: 0, params: [], parts: [], tris: 0 });
}
