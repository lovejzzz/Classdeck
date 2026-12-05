// Olive v0.1 (B5, the plan's acceptance, on real models): "draft feedback for 24 students" by her assistants side by
// side on the lowest-cost model (her job, read together on the teacher's model) against one model, the teacher's,
// writing them one after another. Both sets are scored blind by the teacher's model (is it true to the work, is the
// next step clear and useful: 1–5). Passes when hers is more than 5× faster at the same quality (no more than 0.3
// lower on average) and costs less: by the services' prices, or (without them) no more written and no more read and
// written in all on the teacher's model (her assistants' lowest-cost model on top of that is shown). Nothing is sent: drafts only, in a throwaway folder.
//   d=$(mktemp -d) && (cd "$d" && EVAL_KEY_FROM=<db> EVAL_SECRET_FILE=<ai-secret> npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-b5-real.mts gpt-6.2-sol)
import { createRequire } from "node:module";
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf } from "../lib/assistants";
import { startFeedback } from "../lib/laptop";
import * as pool from "../lib/pool";
import type { Module, Progress } from "../lib/types";
const require = createRequire(import.meta.url);

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
const model = process.argv[2] ?? "gpt-6.2-sol";

function keyFrom(): { provider: "openai"; key: string; gemini?: string } {
  const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
  const crypto = require("node:crypto") as typeof import("node:crypto"), fsr = require("node:fs") as typeof import("node:fs");
  const users = Object.values(JSON.parse((new DatabaseSync(process.env.EVAL_KEY_FROM!, { readOnly: true }).prepare("SELECT v FROM kv WHERE k = 'users'").get() as { v: string }).v)) as { ai?: { provider: "openai"; model: string; key: string; saved?: Record<string, { key?: string }> }; labs?: string[] }[];
  // (The account with the trial on: its own model's key, and the Gemini key it has saved.)
  const u = users.find((x) => x.ai?.key && (x.labs ?? []).includes("olive01"))!;
  const secret = Buffer.from(fsr.readFileSync(process.env.EVAL_SECRET_FILE!, "utf8").trim(), "hex");
  const open = (sealed: string) => { const [iv, tag, enc] = sealed.split(".").map((x) => Buffer.from(x, "base64")); const dc = crypto.createDecipheriv("aes-256-gcm", secret, iv); dc.setAuthTag(tag); return Buffer.concat([dc.update(enc), dc.final()]).toString("utf8"); };
  const g = u.ai!.saved?.gemini?.key;
  return { provider: u.ai!.provider, key: open(u.ai!.key), ...(g ? { gemini: open(g) } : {}) };
}

// 24 pieces of work, as a class hands them in: complete, missing reasons, one rule, off the task, very short.
const WORK = [
  "1. Keep a bucket of water near, because a fire can spread in seconds. 2. Build it small, because a small fire is easier to control. 3. Never leave it alone, because wind can carry sparks.",
  "1. Water nearby. 2. Small fire. 3. Never alone.",
  "Only one rule: keep water near, because fire spreads fast.",
  "My favourite part of camp is the marshmallows and the songs.",
  "Rules: clear the ground of leaves (so it can't spread), keep it small, and put it out with water until it's cold.",
  "1. Keep water close. 2. Don't build it near tents because they can catch fire. 3. Adults only light it.",
  "dont play with fire",
  "1) Pick a spot away from trees, because branches catch. 2) Keep sand or water ready to put it out. 3) Stay with it until it's out, because embers stay hot for hours.",
];
const W = Array.from({ length: 24 }, (_, i) => WORK[i % WORK.length]);
const SYS = "You draft a teacher's feedback on a student's handed-in work, as the teacher. Warm and specific. Two to four sentences: one thing that works, then one or two concrete next steps. Never rewrite the work for them. Reply with JSON only: {\"verdict\": \"good\" or \"revise\" (revise only if the work isn't done or misses the task), \"text\": \"…\"}";
const TASK = "The card: “Three fire rules”\nWrite three rules for a safe campfire, and say why each one matters.\nDone when: three rules, each with a reason.";

async function main() {
  const { provider, key, gemini } = keyFrom();
  console.log(`price catalog: ${await (await import("../lib/catalog")).warmCatalog()} models`);
  const d = db();
  // EVAL_TEACHER=gemini: the teacher's model is a Gemini one (Gemini gives prices, so the cost is in dollars), and the
  // scoring is by two OpenAI models, neither of which wrote anything here.
  const onGemini = process.env.EVAL_TEACHER === "gemini" && !!gemini;
  d.users["u-r"] = { id: "u-r", email: "r@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"], ai: onGemini ? { provider: "gemini", key: sealKey(gemini!), model } : { provider, key: sealKey(key), model } } as never;
  const user = d.users["u-r"];
  const a = assistantsOf(user)[0];
  const c = makeCourse("u-r", "Camp", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Rules", branches: {}, modules: [cleanCard({ id: "m-r", type: "submit", kind: "answer", title: "Three fire rules", body: "Write three rules for a safe campfire, and say why each one matters.", criteria: "three rules, each with a reason", audience: { kind: "all" }, tools: [] } as unknown as Module)] }] }] as never);
  c.students = W.map((_, i) => ({ id: `s${i}`, name: `Student ${i + 1}` }) as never);
  const p = (d.progress[c.id] ??= {});
  W.forEach((w, i) => { (p[`s${i}`] ??= {})["m-r"] = { status: "done", output: w, handedAt: Date.now(), updatedAt: Date.now() } as Progress; });
  console.log(`bulk model: ${(await pool.useFor(user, "bulk"))?.model} · teacher's: ${model}`);

  // Hers: the laptop job (assistants side by side on the cheap model, read together on the teacher's).
  let t0 = Date.now();
  const f = await startFeedback(user, a.name, c.id);
  let tDrafts = 0;
  while (f.state === "running" && Date.now() - t0 < 600_000) { if (!tDrafts && f.drafts!.every((x) => x.text)) tDrafts = Date.now() - t0; await new Promise((r) => setTimeout(r, 100)); }
  const tHers = Date.now() - t0;
  console.log(`drafts done at ${(tDrafts / 1000).toFixed(1)} s, her read-through took ${((tHers - tDrafts) / 1000).toFixed(1)} s`);
  const hers = f.drafts!.map((x) => x.text);

  // One model, one after another.
  const sSerial = pool.spend();
  t0 = Date.now();
  const serial: string[] = [];
  for (const w of W) { const r = await pool.askAs(user, "judge", SYS, `${TASK}\n\nThe student's work:\n${w}`, sSerial).catch(() => ({ text: "" })); serial.push(pool.json<{ text?: string }>(r.text)?.text ?? ""); }
  const tSerial = Date.now() - t0;

  // Scored blind, the 48 shuffled, by three models: two that wrote neither set (they decide), and the teacher's own,
  // shown beside them (it wrote the one-model set, and a model scoring its own writing tends to favour it).
  const { ask } = await import("../lib/aifeedback");
  const SCORERS: { name: string; provider: "openai" | "gemini"; key: string; neutral: boolean }[] = onGemini ? [
    { name: "gpt-5.5", provider: "openai", key, neutral: true },
    { name: "gpt-6.2-sol", provider: "openai", key, neutral: true },
    { name: model, provider: "gemini", key: gemini!, neutral: false },
  ] : [
    { name: "gpt-5.5", provider: "openai", key, neutral: true },
    ...(gemini ? [{ name: process.env.EVAL_GEMINI ?? "gemini-4-neon", provider: "gemini" as const, key: gemini, neutral: true }] : []),
    { name: model, provider: "openai", key, neutral: false },
  ];
  console.log(`prices: ${JSON.stringify((await pool.offers(user)).filter((o) => o.price).slice(0, 6).map((o) => [o.id, o.price]))}`);
  const all = [...hers.map((t, i) => ({ who: "hers", i, t })), ...serial.map((t, i) => ({ who: "one", i, t }))].sort(() => Math.random() - 0.5);
  const byScorer: Record<string, { hers: number; one: number; n: number[]; neutral: boolean }> = {};
  await Promise.all(SCORERS.map(async (sc) => {
    const scores: Record<string, number[]> = { hers: [], one: [] };
    for (let k = 0; k < all.length; k += 12) {
      const part = all.slice(k, k + 12);
      const text = await ask(sc.provider, sc.key, sc.name, `You score a teacher's drafted feedback on student work, 1 to 5: 5 = says only what's true of this work and gives a clear, useful next step; 3 = fine but vague, or slightly off; 1 = wrong about the work or useless. Reply with JSON only: {"scores": [numbers, in order]}`, part.map((x, n) => `${n}. ${TASK}\nThe student's work: ${W[x.i]}\nThe feedback: ${x.t || "(none)"}`).join("\n\n"), undefined, undefined, [], true).catch(() => "");
      const got = pool.json<{ scores?: number[] }>(text)?.scores ?? [];
      part.forEach((x, n) => { if (typeof got[n] === "number") scores[x.who].push(got[n]); });
    }
    const a = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / Math.max(1, xs.length);
    byScorer[sc.name] = { hers: +a(scores.hers).toFixed(2), one: +a(scores.one).toFixed(2), n: [scores.hers.length, scores.one.length], neutral: sc.neutral };
  }));
  const scores = { hers: [] as number[], one: [] as number[] };
  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const teacherTokensHers = f.spent?.byModel[model] ?? 0, teacherTokensOne = sSerial.byModel[model] ?? 0;
  const res = {
    drafted: { hers: hers.filter(Boolean).length, one: serial.filter(Boolean).length },
    seconds: { hers: +(tHers / 1000).toFixed(1), one: +(tSerial / 1000).toFixed(1), faster: +(tSerial / tHers).toFixed(1) },
    quality: byScorer,
    tokens: { hersByModel: f.spent?.byModel, oneByModel: sSerial.byModel, teacherModel: { hers: teacherTokensHers, one: teacherTokensOne } },
    changedByHerCheck: f.events.find((e) => /Read them together/.test(e.text))?.text,
  };
  console.log(JSON.stringify(res, null, 1));
  // What it costs: the services' own prices where they give them (usd); otherwise the usual shape of a price list
  // (writing 4× reading; the lowest-cost model a fifth of the teacher's), from the tokens read and written by model.
  const cheap = Object.keys(f.spent?.io ?? {}).find((m) => m !== model);
  const units = (io?: Record<string, { in: number; out: number }>) => Object.entries(io ?? {}).reduce((t, [m, x]) => t + (x.in + 4 * x.out) * (m === model ? 1 : 0.2), 0);
  const cost = { hers: f.spent?.usd ?? 0, one: sSerial.usd, hersUnits: Math.round(units(f.spent?.io)), oneUnits: Math.round(units(sSerial.io)), io: { hers: f.spent?.io, one: sSerial.io }, cheap };
  console.log("cost", JSON.stringify(cost));
  // Without the services' prices: cheaper whatever they are, when she reads and writes less on the teacher's model
  // than one model writing all of them (her assistants' model, the lowest-cost one, comes on top: shown, not counted).
  const sol = { hers: f.spent?.io?.[model] ?? { in: 0, out: 0 }, one: sSerial.io?.[model] ?? { in: 0, out: 0 } };
  // (Writing never costs less than reading: with no more written, and no more read and written in all, it's no dearer at
  // any prices. Prices known: by them.)
  const cheaper = cost.hers && cost.one ? cost.hers < cost.one : sol.hers.out <= sol.one.out && sol.hers.in + sol.hers.out <= sol.one.in + sol.one.out;
  console.log("teacher's model read/written", JSON.stringify(sol));
  const neutral = Object.values(byScorer).filter((x) => x.neutral && x.n[0] >= 20 && x.n[1] >= 20);
  const same = neutral.length >= 1 && neutral.every((x) => x.hers >= x.one - 0.3);
  const ok = res.drafted.hers === 24 && res.seconds.faster > 5 && same && cheaper;
  console.log(ok ? "PASS: more than 5× faster, the same quality, and it costs less" : "FAIL");
  process.exit(ok ? 0 : 1);
}
main();
