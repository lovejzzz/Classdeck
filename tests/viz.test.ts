// Ready visualizations (lib/viz.ts): what an assistant sends is checked, kept to what it takes, and made into a piece.
// Run: npx tsx --tsconfig tsconfig.json tests/viz.test.ts
import { classChart, feedbackViz, formulaProblem, vizOf, vizPiece, VIZ_FEEDBACK, VIZ_PROMPT, VIZ_TEACHER } from "../lib/viz";

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) passed++; else { failed++; console.log(`  ✗ ${name}${detail === undefined ? "" : ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`); } };

// One of each, as an assistant would send it: every one is drawn.
const good: Record<string, unknown> = {
  numberline: { type: "numberline", from: 0, to: 2, step: 0.25, fractions: true, marks: [{ at: 0.75, label: "3/4" }], drag: { at: 1, label: "Your guess" } },
  fractions: { type: "fractions", parts: 8, shaded: 3, shape: "circle", also: [{ parts: 4, shaded: 2 }] },
  graph: { type: "graph", fns: [{ f: "a*x^2 + b", label: "y = ax² + b" }], sliders: { a: [-3, 3, 0.5, 1], b: [-5, 5, 1, 0] }, xLabel: "x", yLabel: "y" },
  chart: { type: "chart", kind: "bar", labels: ["Mon", "Tue"], series: [{ name: "Handed in", values: [3, 5] }], yLabel: "Students" },
  venn: { type: "venn", sets: ["Mammals", "Can fly"], items: [{ text: "Bat", in: ["Mammals", "Can fly"] }, { text: "Dog", in: ["Mammals"] }, { text: "Fish", in: [] }] },
  timeline: { type: "timeline", events: [{ when: "1789", title: "The Bastille falls" }, { when: "1793", title: "The Terror" }] },
  steps: { type: "steps", steps: [{ title: "Evaporation" }, { title: "Condensation", text: "Clouds form." }] },
  sort: { type: "sort", groups: ["Solid", "Liquid"], items: [{ text: "Ice", group: "Solid" }, { text: "Milk", group: "Liquid" }] },
  match: { type: "match", pairs: [{ left: "Photosynthesis", right: "Making food from light" }, ["Respiration", "Releasing energy"]] },
  calc: { type: "calc", inputs: [{ name: "old", label: "Before", value: 80 }, { name: "new", label: "After", value: 100 }], outputs: [{ label: "Change", f: "(new - old) / old * 100", unit: "%", digits: 1 }] },
  chance: { type: "chance", kind: "spinner", sectors: [{ label: "Red", weight: 2 }, "Blue"] },
  chooser: { type: "chooser", question: "What should the quiz be like?", groups: [{ label: "Length", options: ["3 questions", "5 questions"] }] },
  class: { type: "class", course: "c1", show: "progress" },
};
for (const [t, v] of Object.entries(good)) {
  const r = vizOf(v);
  check(`a ${t} is read`, !!r.viz && r.viz.type === t, r.problem);
}
check("the match's pairs can come as [left, right]", (vizOf(good.match).viz?.pairs as unknown[])?.length === 2);
check("a spinner's sector can be just its name", (vizOf(good.chance).viz?.sectors as { label: string }[])?.[1]?.label === "Blue");

// What's wrong is said, so it can be put right.
const bad: [string, unknown, RegExp][] = [
  ["no type", { parts: 3 }, /needs a "type"/],
  ["a type there isn't", { type: "radar" }, /one of numberline/],
  ["a graph with a letter it has no slider for", { type: "graph", fns: [{ f: "m*x + c" }], sliders: { m: [0, 2] }, xLabel: "x", yLabel: "y" }, /no value for c/],
  ["a graph without named axes", { type: "graph", fns: [{ f: "x^2" }] }, /xLabel/],
  ["a graph with a function there isn't", { type: "graph", fns: [{ f: "foo(x)" }], xLabel: "x", yLabel: "y" }, /no function foo/],
  ["a formula with an open bracket", { type: "calc", inputs: [{ name: "a", value: 1 }], outputs: [{ f: "(a + 1" }] }, /without its \)/],
  ["a sort with a group it doesn't have", { type: "sort", groups: ["A", "B"], items: [{ text: "x", group: "C" }, { text: "y", group: "A" }] }, /isn't one of its groups/],
  ["a chart with values missing", { type: "chart", labels: ["a", "b"], series: [{ values: [1] }] }, /one value for each label/],
  ["a pie below zero", { type: "chart", kind: "pie", labels: ["a", "b"], series: [{ values: [1, -2] }] }, /below zero/],
  ["a number line that's backwards", { type: "numberline", from: 5, to: 1 }, /from smaller/],
  ["a timeline of one event", { type: "timeline", events: [{ when: "1", title: "a" }] }, /at least two/],
];
for (const [name, v, why] of bad) { const r = vizOf(v); check(`${name}: it says why`, !r.viz && why.test(r.problem ?? ""), r.problem); }
check("a chooser and a class chart are for a teacher's conversation only", /only for your teacher/.test(vizOf(good.chooser, false).problem ?? "") && /only for your teacher/.test(vizOf(good.class, false).problem ?? ""));

// Kept to what it can draw.
const big = vizOf({ type: "fractions", parts: 99, shaded: 3 });
check("too many parts is said, not drawn", !big.viz && /1 to 24/.test(big.problem ?? ""));
const capped = vizOf({ type: "fractions", parts: 6, shaded: 9 }).viz;
check("shaded is kept within the parts", capped?.shaded === 6);
const extra = vizOf({ type: "steps", steps: [{ title: "a", onclick: "x" }, { title: "b" }], script: "alert(1)" }).viz as Record<string, unknown>;
check("only what it takes is kept", extra && !("script" in extra) && !("onclick" in (extra.steps as object[])[0]), extra);

// Formulas.
check("formulas read as they're written", !formulaProblem("2x^2 - 3x + sin(pi*x)/2", ["x"]) && !formulaProblem("(new - old) / old * 100", ["new", "old"]) && !formulaProblem("e^x", ["x"]));
check("a formula that's code isn't read", !!formulaProblem("alert(1)", ["x"]) && !!formulaProblem("x; fetch('y')", ["x"]) && !!formulaProblem("constructor", ["x"]));

// As a piece: its description is data in the page, never code, and nothing in it can close the script it sits in.
const p = vizPiece(vizOf({ type: "steps", title: "</script><script>alert(1)</script>", steps: [{ title: "a</script>" }, { title: "b" }] }).viz!);
check("a viz is a piece that draws it", /Q\.viz\("#v"/.test(p.html) && p.viz?.type === "steps");
check("nothing in it can close its script", (p.html.match(/<\/script>/g) ?? []).length === 2 && !/<\/script><script>alert/.test(p.html), p.html);

// A class chart, from the course itself.
const data: Parameters<typeof classChart>[1] = {
  title: "Fractions", weeks: [{ lessons: [{ cards: [{ id: "k1", title: "Halves", optional: false }, { id: "k2", title: "Extra", optional: true }, { id: "k3", title: "Quarters", optional: false }] }] }],
  students: [
    { name: "Ana", demo: false, done: 2, total: 2, late: 0, waiting: 1, cards: { k1: { status: "done" }, k3: { status: "done" } } },
    { name: "Ben", demo: false, done: 1, total: 2, late: 1, waiting: 0, cards: { k1: { status: "done" } } },
    { name: "Demo", demo: true, done: 0, total: 2, late: 0, waiting: 0, cards: {} },
  ],
};
const prog = classChart(vizOf(good.class).viz!, data);
check("progress: cards done, each real student", JSON.stringify(prog.labels) === '["Ana","Ben"]' && JSON.stringify((prog.series as { values: number[] }[])[0].values) === "[2,1]" && prog.type === "chart", prog);
const cards = classChart(vizOf({ type: "class", course: "c1", show: "cards" }).viz!, data);
check("cards: how many finished each (optional ones left out)", JSON.stringify(cards.labels) === '["Halves","Quarters"]' && JSON.stringify((cards.series as { values: number[] }[])[0].values) === "[2,1]", cards);
const demoOnly = classChart(vizOf({ type: "class", course: "c1", show: "late" }).viz!, { ...data, students: [data.students[2]] });
check("with no real students yet, it says the demo ones are shown", /demo students/.test(String(demoOnly.caption)), demoOnly.caption);
check("the chart it makes is itself a viz that's drawn", !!vizOf(prog).viz);

// In a student's feedback: the picture is taken out of the words, and only a good one is kept.
{
  const fb = feedbackViz('Works well: you shaded 3 parts.\n\nTry next: count the parts.\n\n```viz\n{"type": "fractions", "parts": 4, "shaded": 3, "caption": "Yours: 3 of 4"}\n```');
  check("feedback's picture is taken out of its words", fb.viz?.type === "fractions" && !fb.text.includes("```") && fb.text.endsWith("count the parts."), fb);
  const cut = feedbackViz('Works well: good.\n\n```viz\n{"type": "fractions", "parts"');
  check("one cut off is left off, words kept", !cut.viz && cut.text === "Works well: good.", cut);
  check("one that can't be drawn is left off", !feedbackViz('Good.\n```viz\n{"type": "chooser", "question": "x", "groups": [{"label": "a", "options": ["1", "2"]}]}\n```').viz && !feedbackViz("Good.\n```viz\nnot json\n```").viz);
  check("feedback with none is as it was", feedbackViz("Works well: all of it.").text === "Works well: all of it." && !feedbackViz("Works well: all of it.").viz);
  check("what feedback is told about pictures is short", VIZ_FEEDBACK.length < 800, VIZ_FEEDBACK.length);
}

// What it's told stays short (it's read on every step).
check("what an assistant is told about them is short", VIZ_PROMPT.length + VIZ_TEACHER.length < 3200, VIZ_PROMPT.length + VIZ_TEACHER.length);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
