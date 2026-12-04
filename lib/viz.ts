// Ready visualizations: an assistant describes one in a few words of JSON ({"type": "fractions", "parts": 8,
// "shaded": 3}) and the site draws it (public/viz-kit.js, Q.viz), in the same closed frame as any live piece. Writing
// the description costs a few dozen tokens where a page of code costs thousands, and every one looks the same and works.
// Here it is checked (what's wrong is said to its writer, to put right) and made into a piece.
import type { Piece } from "./pieces";

export type Viz = { type: string; title?: string; caption?: string } & Record<string, unknown>;

/** What there is, as its writer is told: one line each (what it's for, then what it takes; * = must give). */
export const VIZ_PROMPT = `Ready visualizations ("viz"), each drawn from what you give it, nothing to write. Send "viz": {"type": "…", "title": "a few words", "caption": "optional line above it", …what it takes}:
- numberline (where a number sits; fractions and decimals on a line): from*, to*, step (1), fractions (true: ticks named 1/4, 2/4…), marks [{at, label}], drag {at, label} (a point the reader drags; its value shows)
- fractions (parts of a whole, equivalence, comparing): parts*, shaded*, shape "bar"|"circle", also [{parts, shaded}] (more to compare, below), sliders (false to hide the reader's sliders)
- graph (formulas, and how a letter changes them): fns* [{f: "a*x^2 + b", label}], x [min, max], y [min, max], sliders {"a": [min, max, step, start]} (one per letter besides x), points [{x, y, label}], xLabel*, yLabel*. Formulas: + - * / ^ ( ), sin cos tan sqrt abs ln log exp round min max, pi
- chart (numbers across categories or over time): kind* "bar"|"line"|"pie", labels*, series* [{name, values}], unit, xLabel, yLabel. Bars and lines start from zero.
- venn (what's shared and what isn't): sets* (2 or 3 names), items* [{text, in: [set names]}] (in: [] = in none)
- timeline (events in order): events* [{when, title, text}]
- steps (a process, one step at a time): steps* [{title, text}]
- sort (the reader sorts things into groups, then checks): groups*, items* [{text, group}]
- match (the reader pairs things up, then checks): pairs* [{left, right}]
- calc (a calculator or converter from formulas): inputs* [{name, label, value, unit, min, max, step}], outputs* [{label, f (a formula of the input names), unit, digits}]
- chance (probability by trying it many times): kind* "coin"|"dice"|"spinner", sides (dice), sectors [{label, weight}] (spinner)`;
/** Only in a conversation with a teacher. */
export const VIZ_TEACHER = `- chooser (your teacher picks what they want from you; their choice lands in their reply box): question, groups* [{label, options*, multi}], send (the button's words)
- class (a chart of a course's own students, drawn from Questhand, no numbers for you to fetch or copy): course* (its id), show* "progress" (cards done, each student) | "cards" (how many have finished each card) | "late" | "waiting" (work waiting for feedback, each student)`;

const TYPES = ["numberline", "fractions", "graph", "chart", "venn", "timeline", "steps", "sort", "match", "calc", "chance", "chooser", "class"];

// —— Formulas, read as the kit reads them, to say what's wrong before anyone sees it ——
const FNS = new Set(["sin", "cos", "tan", "asin", "acos", "atan", "sqrt", "abs", "ln", "log", "exp", "floor", "ceil", "round", "min", "max", "pow", "sign"]);
/** Why a formula can't be read (or uses a letter it has no value for); nothing when it's fine. */
export function formulaProblem(src: unknown, names: string[]): string | undefined {
  if (typeof src !== "string" || !src.trim()) return "a formula is missing";
  const s = src.replace(/\s+/g, "");
  if (s.length > 300) return `the formula “${src.slice(0, 40)}…” is too long`;
  let i = 0;
  const bad = (why: string) => { throw new Error(`the formula “${src}”: ${why}`); };
  const eat = (c: string) => (s[i] === c ? (i++, true) : false);
  const expr = (): void => { term(); while (eat("+") || eat("-")) term(); };
  const term = (): void => { unary(); for (;;) { if (eat("*") || eat("/")) unary(); else if (i > 0 && /[a-z(0-9.]/i.test(s[i] ?? "")) unary(); else return; } };
  const unary = (): void => { if (eat("-") || eat("+")) return unary(); power(); };
  const power = (): void => { atom(); if (eat("^")) unary(); };
  const atom = (): void => {
    if (eat("(")) { expr(); if (!eat(")")) bad("a ( without its )"); return; }
    const n = s.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i);
    if (n) { i += n[0].length; return; }
    const w = s.slice(i).match(/^[a-z_][a-z0-9_]*/i);
    if (w) {
      i += w[0].length;
      if (eat("(")) { if (!FNS.has(w[0].toLowerCase())) bad(`there's no function ${w[0]}`); expr(); while (eat(",")) expr(); if (!eat(")")) bad("a ( without its )"); return; }
      if (w[0] === "pi" || w[0] === "PI" || w[0] === "e" || names.includes(w[0])) return;
      bad(`it has no value for ${w[0]}${names.length ? ` (it knows ${names.join(", ")})` : ""}`);
    }
    bad(`it can't read “${s.slice(i, i + 8)}”`);
  };
  try { expr(); if (i < s.length) bad(`it can't read “${s.slice(i, i + 8)}”`); } catch (e) { return (e as Error).message; }
  return undefined;
}

// —— Reading what was sent: kept to what each takes, with sizes it can draw ——
const str = (v: unknown, n = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : typeof v === "number" ? String(v) : undefined);
const fin = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const list = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []);
const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const range = (v: unknown): [number, number] | undefined => { const a = list(v, 2).map(fin); return a.length === 2 && a[0] !== undefined && a[1] !== undefined && a[0] < a[1] ? [a[0], a[1]] : undefined; };

/**
 * What was sent as a visualization, read: the visualization (only what it takes, cut to what it can draw), or what's
 * wrong with it, said to its writer. `teacher`: in a conversation with a teacher (a chooser and class charts work only there).
 */
export function vizOf(v: unknown, teacher = true): { viz?: Viz; problem?: string } {
  if (v == null || v === false || v === "") return {};
  const o = obj(v);
  const type = str(o.type, 20)?.toLowerCase();
  if (!type || !TYPES.includes(type)) return { problem: `A viz needs a "type": one of ${TYPES.filter((t) => teacher || (t !== "chooser" && t !== "class")).join(", ")}.` };
  if (!teacher && (type === "chooser" || type === "class")) return { problem: `A ${type} is only for your teacher's conversation.` };
  const out: Viz = { type, ...(str(o.title, 80) ? { title: str(o.title, 80) } : {}), ...(str(o.caption, 200) ? { caption: str(o.caption, 200) } : {}) };
  const need = (what: string) => ({ problem: `A ${type} viz needs ${what}.` });
  switch (type) {
    case "numberline": {
      const from = fin(o.from), to = fin(o.to);
      if (from === undefined || to === undefined || from >= to) return need(`"from" and "to" (from smaller)`);
      const step = fin(o.step) ?? 1;
      if (step <= 0 || (to - from) / step > 200) return need(`a "step" that splits it into at most 200 ticks`);
      Object.assign(out, { from, to, step, ...(o.fractions === true ? { fractions: true } : {}) });
      const marks = list(o.marks, 12).map(obj).filter((m) => fin(m.at) !== undefined).map((m) => ({ at: fin(m.at), ...(str(m.label, 30) ? { label: str(m.label, 30) } : {}) }));
      if (marks.length) out.marks = marks;
      const d = obj(o.drag);
      if (o.drag) out.drag = { at: Math.min(to, Math.max(from, fin(d.at) ?? from)), ...(str(d.label, 30) ? { label: str(d.label, 30) } : {}) };
      return { viz: out };
    }
    case "fractions": {
      const parts = fin(o.parts), shaded = fin(o.shaded);
      if (!parts || parts < 1 || parts > 24 || shaded === undefined || shaded < 0) return need(`"parts" (1 to 24) and "shaded"`);
      Object.assign(out, { parts: Math.round(parts), shaded: Math.min(Math.round(shaded), Math.round(parts)), shape: o.shape === "circle" ? "circle" : "bar", ...(o.sliders === false ? { sliders: false } : {}) });
      const also = list(o.also, 4).map(obj).map((x) => ({ parts: Math.round(Math.min(24, Math.max(1, fin(x.parts) ?? 2))), shaded: Math.round(Math.max(0, fin(x.shaded) ?? 0)) })).map((x) => ({ ...x, shaded: Math.min(x.shaded, x.parts) }));
      if (also.length) out.also = also;
      return { viz: out };
    }
    case "graph": {
      const sliders: Record<string, number[]> = {};
      for (const [k, r] of Object.entries(obj(o.sliders)).slice(0, 4)) {
        const a = list(r, 4).map(fin);
        if (!/^[a-z]\w{0,11}$/i.test(k) || k === "x" || a.length < 2 || a[0] === undefined || a[1] === undefined || a[0] >= a[1]) return need(`each slider as "letter": [min, max, step, start] (“${k}” isn't)`);
        sliders[k] = [a[0], a[1], a[2] && a[2] > 0 ? a[2] : (a[1] - a[0]) / 20, Math.min(a[1], Math.max(a[0], a[3] ?? a[0]))];
      }
      const fns = list(o.fns, 4).map((f) => (typeof f === "string" ? { f } : obj(f))).map((f) => ({ f: str(f.f, 300), ...(str(f.label, 40) ? { label: str(f.label, 40) } : {}) }));
      if (!fns.length) return need(`"fns": [{"f": "a formula of x"}]`);
      for (const f of fns) { const p = formulaProblem(f.f, ["x", ...Object.keys(sliders)]); if (p) return { problem: `In the graph, ${p}. Give every letter besides x a slider.` }; }
      if (!str(o.xLabel) || !str(o.yLabel)) return need(`its axes named, "xLabel" and "yLabel" (with units when there are any)`);
      Object.assign(out, { fns, x: range(o.x) ?? [-5, 5], y: range(o.y) ?? [-5, 5], xLabel: str(o.xLabel, 40), yLabel: str(o.yLabel, 40) });
      if (Object.keys(sliders).length) out.sliders = sliders;
      const points = list(o.points, 12).map(obj).filter((p) => fin(p.x) !== undefined && fin(p.y) !== undefined).map((p) => ({ x: fin(p.x), y: fin(p.y), ...(str(p.label, 30) ? { label: str(p.label, 30) } : {}) }));
      if (points.length) out.points = points;
      return { viz: out };
    }
    case "chart": {
      const kind = o.kind === "line" || o.kind === "pie" ? o.kind : "bar";
      const labels = list(o.labels, 40).map((l) => str(l, 40) ?? "");
      const series = list(o.series, 6).map(obj).map((s) => ({ ...(str(s.name, 40) ? { name: str(s.name, 40) } : {}), values: list(s.values, 40).map((x) => fin(x) ?? 0) }));
      if (!labels.length || !series.length || series.some((s) => s.values.length !== labels.length)) return need(`"labels" and "series": [{"name", "values"}], one value for each label`);
      if (kind === "pie" && series[0].values.some((x) => x < 0)) return { problem: "A pie can't show a value below zero: use a bar chart." };
      Object.assign(out, { kind, labels, series: kind === "pie" ? series.slice(0, 1) : series, ...(str(o.unit, 12) ? { unit: str(o.unit, 12) } : {}), ...(str(o.xLabel, 40) ? { xLabel: str(o.xLabel, 40) } : {}), ...(str(o.yLabel, 40) ? { yLabel: str(o.yLabel, 40) } : {}) });
      return { viz: out };
    }
    case "venn": {
      const sets = list(o.sets, 3).map((s) => str(s, 30)).filter((s): s is string => !!s);
      if (sets.length < 2) return need(`"sets": two or three names`);
      const items = list(o.items, 24).map((x) => (typeof x === "string" ? { text: x, in: [] } : obj(x))).map((x) => ({ text: str(x.text, 40) ?? "", in: list(x.in, 3).map((s) => str(s, 30)).filter((s): s is string => !!s && sets.includes(s)) })).filter((x) => x.text);
      if (!items.length) return need(`"items": [{"text", "in": [set names]}]`);
      Object.assign(out, { sets, items });
      return { viz: out };
    }
    case "timeline": case "steps": {
      const key = type === "timeline" ? "events" : "steps";
      const rows = list(o[key], 20).map(obj).map((x) => ({ ...(type === "timeline" ? { when: str(x.when, 30) ?? "" } : {}), title: str(x.title, 80) ?? "", ...(str(x.text, 500) ? { text: str(x.text, 500) } : {}) })).filter((x) => x.title);
      if (rows.length < 2) return need(`"${key}": at least two, each with a title${type === "timeline" ? ` and when` : ""}`);
      out[key] = rows;
      return { viz: out };
    }
    case "sort": {
      const groups = list(o.groups, 4).map((g) => str(g, 30)).filter((g): g is string => !!g);
      const items = list(o.items, 24).map(obj).map((x) => ({ text: str(x.text, 50) ?? "", group: str(x.group, 30) ?? "" })).filter((x) => x.text);
      if (groups.length < 2 || items.length < 2) return need(`"groups" (two to four) and "items": [{"text", "group"}]`);
      const stray = items.find((x) => !groups.includes(x.group));
      if (stray) return { problem: `In the sort, “${stray.text}” goes in “${stray.group}”, which isn't one of its groups (${groups.join(", ")}).` };
      Object.assign(out, { groups, items });
      return { viz: out };
    }
    case "match": {
      const pairs = list(o.pairs, 12).map((p) => (Array.isArray(p) ? { left: p[0], right: p[1] } : obj(p))).map((p) => ({ left: str(p.left, 80) ?? "", right: str(p.right, 80) ?? "" })).filter((p) => p.left && p.right);
      if (pairs.length < 2) return need(`"pairs": at least two, [{"left", "right"}]`);
      out.pairs = pairs;
      return { viz: out };
    }
    case "calc": {
      const inputs = list(o.inputs, 8).map(obj).map((x) => ({ name: str(x.name, 20) ?? "", label: str(x.label, 40) ?? str(x.name, 20) ?? "", value: fin(x.value) ?? 0, ...(str(x.unit, 12) ? { unit: str(x.unit, 12) } : {}), ...(fin(x.min) !== undefined ? { min: fin(x.min) } : {}), ...(fin(x.max) !== undefined ? { max: fin(x.max) } : {}), ...(fin(x.step) !== undefined ? { step: fin(x.step) } : {}) }));
      if (!inputs.length || inputs.some((x) => !/^[a-z_]\w*$/i.test(x.name))) return need(`"inputs": [{"name" (a plain word, used in the formulas), "label", "value"}]`);
      const names = inputs.map((x) => x.name);
      const outputs = list(o.outputs, 6).map(obj).map((x) => ({ label: str(x.label, 40) ?? "Answer", f: str(x.f, 300) ?? "", ...(str(x.unit, 12) ? { unit: str(x.unit, 12) } : {}), ...(fin(x.digits) !== undefined ? { digits: Math.max(0, Math.min(6, Math.round(fin(x.digits)!))) } : {}) }));
      if (!outputs.length) return need(`"outputs": [{"label", "f": a formula of ${names.join(", ")}}]`);
      for (const x of outputs) { const p = formulaProblem(x.f, names); if (p) return { problem: `In the calculator, ${p}.` }; }
      Object.assign(out, { inputs, outputs });
      return { viz: out };
    }
    case "chance": {
      const kind = o.kind === "dice" || o.kind === "spinner" ? o.kind : "coin";
      Object.assign(out, { kind });
      if (kind === "dice") out.sides = Math.round(Math.min(20, Math.max(2, fin(o.sides) ?? 6)));
      if (kind === "spinner") {
        const sectors = list(o.sectors, 10).map((s) => (typeof s === "string" ? { label: s } : obj(s))).map((s) => ({ label: str(s.label, 20) ?? "", weight: Math.max(0.01, fin(s.weight) ?? 1) })).filter((s) => s.label);
        if (sectors.length < 2) return need(`"sectors": at least two, [{"label", "weight"}]`);
        out.sectors = sectors;
      }
      return { viz: out };
    }
    case "chooser": {
      const groups = list(o.groups, 5).map(obj).map((g) => ({ ...(str(g.label, 40) ? { label: str(g.label, 40) } : {}), options: list(g.options, 8).map((x) => str(x, 40)).filter((x): x is string => !!x), ...(g.multi === true ? { multi: true } : {}) })).filter((g) => g.options.length);
      if (!groups.length) return need(`"groups": [{"label", "options": […]}]`);
      Object.assign(out, { groups, ...(str(o.question, 120) ? { question: str(o.question, 120) } : {}), ...(str(o.send, 30) ? { send: str(o.send, 30) } : {}) });
      return { viz: out };
    }
    case "class": {
      const show = ["progress", "cards", "late", "waiting"].includes(String(o.show)) ? String(o.show) : undefined;
      if (!str(o.course, 80) || !show) return need(`"course" (its id) and "show": progress, cards, late or waiting`);
      Object.assign(out, { course: str(o.course, 80), show });
      return { viz: out };
    }
  }
  return { problem: "That viz can't be drawn." };
}

/** A visualization as a piece: the page that draws it (its description in it as data, never as code). */
export function vizPiece(viz: Viz): Piece {
  const data = JSON.stringify(viz).replace(/</g, "\\u003c");
  return { ...(viz.title ? { title: viz.title } : {}), html: `<div id="v"></div><script type="application/json" id="spec">${data}</script><script>Q.viz("#v", JSON.parse(document.getElementById("spec").textContent));</script>`, viz };
}

/** What a viz was, in a line (for the conversation it's part of): its description, as it was sent. */
export const vizLine = (viz: Viz) => JSON.stringify(viz).slice(0, 3000);

type ClassData = { title: string; weeks: { lessons: { cards: { id: string; title: string; optional: boolean }[] }[] }[]; students: { name: string; demo: boolean; done: number; total: number; late: number; waiting: number; cards: Record<string, { status?: string }> }[] };
/**
 * A chart of a course's own students, drawn from what Questhand knows (the assistant never fetches or copies the
 * numbers): who's done how much, which cards are finished, who's late, whose work is waiting. Real students only, unless
 * there are none yet (then its demo students, said so).
 */
export function classChart(viz: Viz, data: ClassData): Viz {
  const real = data.students.filter((s) => !s.demo), demo = !real.length && data.students.length > 0;
  const who = (demo ? data.students : real).slice(0, 40);
  const base = { type: "chart", title: viz.title ?? data.title, kind: "bar" } as Viz;
  const note = demo ? " (its demo students: no real ones yet)" : "";
  if (viz.show === "cards") {
    const cards = data.weeks.flatMap((w) => w.lessons.flatMap((l) => l.cards)).filter((c) => !c.optional).slice(0, 40);
    return { ...base, caption: viz.caption ?? `How many of ${who.length} students have finished each card${note}`, labels: cards.map((c) => c.title), series: [{ name: "Finished", values: cards.map((c) => who.filter((s) => s.cards[c.id]?.status === "done").length) }], xLabel: "Card", yLabel: "Students" };
  }
  const key = viz.show === "late" ? "late" : viz.show === "waiting" ? "waiting" : "done";
  const said = { done: "Cards done", late: "Cards late", waiting: "Waiting for feedback" }[key];
  return { ...base, caption: viz.caption ?? `${said}, each student${key === "done" && who[0] ? ` (of ${who[0].total})` : ""}${note}`, labels: who.map((s) => s.name), series: [{ name: said, values: who.map((s) => s[key]) }], xLabel: "Student", yLabel: said };
}

/** What a student's feedback may draw: a few kinds, from their own numbers, and only when it shows their mistake. */
export const VIZ_FEEDBACK = `Only if one picture would show this student their own mistake better than words (most feedback needs none): after the feedback, one block
\`\`\`viz
{"type": …, "caption": "one line: what to look at"}
\`\`\`
made from their own numbers. Kinds: {"type":"fractions","parts":4,"shaded":3,"also":[{"parts":8,"shaded":6}]}; {"type":"numberline","from":0,"to":2,"step":0.25,"marks":[{"at":0.75,"label":"3/4"}]}; {"type":"graph","fns":[{"f":"2*x + 1","label":"y = 2x + 1"}],"xLabel":"x","yLabel":"y"}; {"type":"chart","kind":"bar","labels":["A","B"],"series":[{"values":[3,5]}]}; {"type":"steps","steps":[{"title":"…","text":"…"}]}.`;

/** Feedback as written, with its picture (a \`\`\`viz block) taken out: a picture that can't be drawn is left off, quietly. */
export function feedbackViz(raw: string): { text: string; viz?: Viz } {
  const block = raw.match(/```[ \t]*viz[ \t]*\n?([\s\S]*?)```/i);
  // (One cut off, with no end, goes too.)
  const text = raw.replace(/```[ \t]*viz[\s\S]*?(?:```|$)/gi, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!block) return { text };
  try {
    const r = vizOf(JSON.parse(block[1].trim()), false);
    return r.viz && r.viz.type !== "chooser" && r.viz.type !== "class" ? { text, viz: r.viz } : { text };
  } catch { return { text }; }
}
