// The ready 3D shapes, each built at its starting sizes and at both ends of every slider: all must build with no
// warnings. And what an assistant sends as a model is read, built and (when it's wrong) said back in the engine's words.
//   R=$(pwd) && npx tsx --tsconfig $R/tsconfig.json $R/tests/kiln.test.ts
import path from "node:path";
process.env.QUESTHAND_DIR = path.join(__dirname, "..");
import { SHAPES, SHAPES_PROMPT, paramsOf, withValues } from "../lib/kilnshapes";
import { MODEL_HOW, wantsModel } from "../lib/kiln";
import { buildModel, checkedModel, modelOf } from "../lib/kiln";

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, more?: unknown) => { if (ok) passed++; else { failed++; console.error(`✗ ${name}`, more ?? ""); } };

(async () => {
  for (const s of SHAPES) {
    const ps = paramsOf(s.kiln);
    const tries: Record<string, number>[] = [{}, Object.fromEntries(ps.map((p) => [p.name, p.min ?? p.value])), Object.fromEntries(ps.map((p) => [p.name, p.max ?? p.value]))];
    for (const p of ps) { tries.push({ [p.name]: p.min ?? p.value }); tries.push({ [p.name]: p.max ?? p.value }); }
    for (const set of tries) {
      const b = await buildModel(withValues(s.kiln, set));
      // (The cake with none or all of it shaded has one part with nothing in it: that's what it should show.)
      const warns = b.report.split("\n").filter((l) => l.startsWith("warn"));
      const fine = warns.length === 0 || (s.id === "fraction" && warns.every((l) => /is empty|removed the whole part/.test(l)));
      check(`${s.id} ${JSON.stringify(set)}`, b.ok && fine && b.tris > 0 && b.tris < 200_000, b.report);
    }
  }
  {
    const written = "  param radius = 1 [0.5, 2, 0.1]  # in metres\nparam height = 2 [1, 4]\ncan = cyl(radius, height) | mat('plastic', color=(0.3, 0.3, 0.6))";
    const ps = paramsOf(written);
    check("a param with spaces before it and a comment after it is still a slider", ps.length === 2 && ps[0].name === "radius" && ps[0].max === 2 && ps[1].name === "height", JSON.stringify(ps));
    const b = await buildModel(written);
    check("names in single quotes build (a program travels inside JSON)", b.ok && b.params.length === 2, b.report);
  }
  check("values are kept inside their sliders, on their steps", /param side = 4 \[/.test(withValues(SHAPES[0].kiln, { side: 99 })) && /param sides = 5 \[/.test(withValues(SHAPES.find((s) => s.id === "prism")!.kiln, { sides: 5.2 })) && withValues(SHAPES[0].kiln, { nope: 3 }) === SHAPES[0].kiln);
  check("the shapes are told in one short line each", /cylinder\(radius=1, height=2\): cylinder/.test(SHAPES_PROMPT) && SHAPES_PROMPT.length < 1200, SHAPES_PROMPT);
  check("a model is its program and a title", modelOf({ title: "A can", kiln: "```kiln\ncan = cyl(1, 2)\n```" }).model?.kiln === "can = cyl(1, 2)" && /no kiln program/.test(modelOf({ title: "x" }).problem ?? ""));
  const bad = await checkedModel({ kiln: "a = bx(1, 1, 1)" });
  check("a slip is said in the engine's words", /unknown function "bx"/.test(bad.problem ?? ""), bad);
  const warn = await checkedModel({ kiln: "a = box(1,1,1) | cut(cyl(0.2, 0.5, at=(3,0,0)))" });
  check("a warning is sent back while there's a turn to fix it, and let through after", /removed nothing/.test(warn.problem ?? "") && !!(await checkedModel({ kiln: "a = box(1,1,1) | cut(cyl(0.2, 0.5, at=(3,0,0)))" }, false)).model);
  const slow = await buildModel("a = sphere(1) | array(400, (0.01, 0, 0)) | array(400, (0, 0.01, 0))", 1500);
  check("one that's too heavy is stopped", !slow.ok && /too long|too heavy|lighter/.test(slow.report), slow.report);
  check("a teacher's words that call for a model are heard, and others aren't", wantsModel("Show me a cone my class can resize") && wantsModel("给我一个圆柱的模型") && wantsModel("a 3D table") && !wantsModel("Where do I set the dates for a week?") && !wantsModel("Draft a quiz on equivalent fractions"));
  check("how to send one is whole: the ready shapes and the language", MODEL_HOW.includes(SHAPES_PROMPT) && MODEL_HOW.includes("check_model") && MODEL_HOW.length < 6500, String(MODEL_HOW.length));
  const t0 = Date.now();
  const greedy = await buildModel("a = sphere(1, segs=96) | array(60, (2.5,0,0)) | array(60, (0,2.5,0)) | mat('steel')");
  check("one that takes too much memory is stopped at once, not after its time", !greedy.ok && /far too heavy/.test(greedy.report) && Date.now() - t0 < 8000, `${greedy.report} (${Date.now() - t0} ms)`);
  const light = await buildModel("a = cyl(1, 2, segs=64) | mat('plastic')");
  check("a light one after it builds as usual", light.ok, light.report);
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
