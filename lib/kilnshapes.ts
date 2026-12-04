// The 3D models the site has ready (Kiln programs, each built and checked at both ends of every slider by
// tests/kiln.test.ts): an assistant shows one by name, with the sizes it wants, instead of writing a program.
export type Shape = { id: string; title: string; kiln: string };

export const SHAPES: Shape[] = [
  { id: "cube", title: "A cube", kiln: "param side = 2 [0.5, 4, 0.1]\ncube = box(side, side, side, z0=0) | mat(\"plastic\", color=(0.29, 0.34, 0.66))\n? volume(cube)" },
  { id: "cuboid", title: "A box (cuboid)", kiln: "param length = 3 [0.5, 5, 0.1]\nparam width = 2 [0.5, 5, 0.1]\nparam height = 1.5 [0.5, 5, 0.1]\ncuboid = box(length, width, height, z0=0) | mat(\"plastic\", color=(0.29, 0.34, 0.66))\n? volume(cuboid)" },
  { id: "prism", title: "A prism", kiln: "param sides = 6 [3, 12, 1]\nparam radius = 1 [0.5, 2, 0.1]\nparam height = 2 [0.5, 4, 0.1]\nprism = extrude(ngon(sides, radius), height) | mat(\"plastic\", color=(0.18, 0.62, 0.43))\n? volume(prism)" },
  { id: "pyramid", title: "A pyramid", kiln: "param sides = 4 [3, 12, 1]\nparam radius = 1.2 [0.5, 2, 0.1]\nparam height = 2 [0.5, 4, 0.1]\npyramid = extrude(ngon(sides, radius), height, scale=0) | mat(\"plastic\", color=(0.85, 0.5, 0.15))\n? volume(pyramid)" },
  { id: "cylinder", title: "A cylinder", kiln: "param radius = 1 [0.5, 2, 0.1]\nparam height = 2 [0.5, 4, 0.1]\ncylinder = cyl(radius, height, z0=0, segs=72) | mat(\"plastic\", color=(0.29, 0.34, 0.66))\n? volume(cylinder)" },
  { id: "cone", title: "A cone", kiln: "param radius = 1 [0.5, 2, 0.1]\nparam height = 2 [0.5, 4, 0.1]\ncone = cone(radius, 0, height, z0=0, segs=72) | mat(\"plastic\", color=(0.85, 0.5, 0.15))\n? volume(cone)" },
  { id: "sphere", title: "A sphere", kiln: "param radius = 1 [0.5, 2, 0.1]\nball = sphere(radius, z0=0) | mat(\"plastic\", color=(0.79, 0.33, 0.31))\n? volume(ball)" },
  { id: "cubes", title: "A block built from unit cubes, to count volume", kiln: "param length = 3 [1, 6, 1]\nparam width = 2 [1, 6, 1]\nparam height = 2 [1, 6, 1]\ncubes = box(0.94, 0.94, 0.94, z0=0) | array(length, (1, 0, 0)) | array(width, (0, 1, 0)) | array(height, (0, 0, 1)) | mat(\"plastic\", color=(0.29, 0.34, 0.66))" },
  { id: "fraction", title: "A round cake cut into equal parts, some shaded", kiln: "param parts = 4 [2, 16, 1]\nparam shaded = 1 [0, 16, 1]\nt = min(shaded, parts)\nslice = [(0, 0), (1, 0), (1, 0.35), (0, 0.35)]\ngaps = box(1.2, 0.03, 1, at=(0.6, 0, 0)) | radial(parts)\nblue = revolve(slice, angle=max(360 * t / parts, 0.5)) | cut(gaps) | mat(\"plastic\", color=(0.29, 0.34, 0.66))\nrest = revolve(slice, angle=max(360 * (parts - t) / parts, 0.5)) | rot(0, 0, 360 * t / parts) | cut(gaps) | mat(\"plastic\", color=(0.9, 0.89, 0.86))" },
  { id: "cone_slice", title: "A cone cut by a tilting plane (circle, ellipse, parabola)", kiln: "param tilt = 25 [0, 60, 1]\nc = cone(0.8, 0, 1.6, z0=0, segs=96)\nlower = c | clip((0, sin(tilt), -cos(tilt)), d=-0.75) | mat(\"plastic\", color=(0.93, 0.38, 0.2))\ntop = c | clip((0, -sin(tilt), cos(tilt)), d=0.75) | mat(\"ghost\")" },
  { id: "gears", title: "Two gears that mesh", kiln: "param teeth = 24 [14, 40, 1]\nwheel = gear(teeth, 0.08, 0.3, bore=0.12) | mat(\"brass\")\npinion = gear(12, 0.08, 0.3, bore=0.07) | rot(0, 0, 15) | move((teeth + 12) * 0.08 / 2, 0, 0) | mat(\"steel\")\n? gap(wheel, pinion)" },
  { id: "cube_net", title: "A cube's net that folds up into the cube", kiln: "param fold = 90 [0, 90, 1]\nt = 0.04\np = box(1, 1, t, z0=0)\nbase = p | mat('plastic', color=(0.29, 0.34, 0.66))\neast = p | move(0.5, 0, 0) | rot(0, -fold, 0) | move(0.5, 0, 0) | mat('plastic', color=(0.88, 0.54, 0.12))\nwest = p | move(-0.5, 0, 0) | rot(0, fold, 0) | move(-0.5, 0, 0) | mat('plastic', color=(0.18, 0.62, 0.43))\nnorth = p | move(0, 0.5, 0) | rot(fold, 0, 0) | move(0, 0.5, 0) | mat('plastic', color=(0.84, 0.2, 0.42))\nsouth = p | move(0, -0.5, 0) | rot(-fold, 0, 0) | move(0, -0.5, 0) | mat('plastic', color=(0.12, 0.56, 0.7))\ntop = p | move(0.5, 0, 0) | rot(0, -fold, 0) | move(1, 0, 0) | rot(0, -fold, 0) | move(0.5, 0, 0) | mat('plastic', color=(0.48, 0.31, 0.82))" },
  { id: "angle", title: "An angle that opens and closes", kiln: "param angle = 50 [5, 180, 1]\narm = box(2, 0.07, 0.07) | move(1, 0, 0.035)\nfixed = arm | mat('plastic', color=(0.29, 0.34, 0.66))\nturning = arm | rot(0, 0, angle) | mat('plastic', color=(0.88, 0.54, 0.12))\nsweep = arc(0.6, 0, angle, 0.025, center=(0, 0, 0.035), plane=xy) | mat('plastic', color=(0.84, 0.2, 0.42))" },
  { id: "sphere_in_cylinder", title: "A sphere inside the cylinder that just holds it (its volume is 2/3 of the cylinder's)", kiln: "param radius = 1 [0.5, 2, 0.1]\nball = sphere(radius, at=(0, 0, radius)) | mat('plastic', color=(0.84, 0.2, 0.42))\ncylinder = cyl(radius, 2 * radius, z0=0, segs=72) | mat('ghost')\n? volume(ball)\n? volume(cylinder)" },
];

// (As the engine reads one: spaces before it and a "# comment" after it are fine.)
const PARAM = /^\s*param\s+(\w+)\s*=\s*(-?[\d.]+)\s*(?:\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*(?:,\s*(-?[\d.]+)\s*)?\])?\s*(?:#.*)?$/;

/** The sliders a Kiln program has, read from its param lines. */
export function paramsOf(kiln: string): { name: string; value: number; min?: number; max?: number; step?: number }[] {
  return kiln.split("\n").flatMap((l) => {
    const m = l.match(PARAM);
    return m ? [{ name: m[1], value: Number(m[2]), ...(m[3] !== undefined ? { min: Number(m[3]), max: Number(m[4]), ...(m[5] !== undefined ? { step: Number(m[5]) } : {}) } : {}) }] : [];
  });
}

/** The same program starting from other values: each one kept inside its slider's range (and on its steps). */
export function withValues(kiln: string, set: Record<string, unknown> | undefined): string {
  if (!set || typeof set !== "object") return kiln;
  return kiln.split("\n").map((l) => {
    const m = l.match(PARAM);
    const want = m ? Number((set as Record<string, unknown>)[m[1]]) : NaN;
    if (!m || !Number.isFinite(want)) return l;
    let x = want;
    if (m[3] !== undefined) {
      const min = Number(m[3]), max = Number(m[4]), step = m[5] !== undefined ? Number(m[5]) : 0;
      x = Math.max(min, Math.min(max, x));
      if (step > 0) x = Math.min(max, min + Math.round((x - min) / step) * step);
    }
    return l.replace(/=\s*-?[\d.]+/, `= ${Number(x.toFixed(6))}`);
  }).join("\n");
}

/** One line per ready shape, for the assistant: its name and what can be set. */
export const SHAPES_PROMPT = SHAPES.map((s) => `${s.id}(${paramsOf(s.kiln).map((p) => `${p.name}=${p.value}`).join(", ")}): ${s.title.replace(/^An? /, "").toLowerCase()}`).join("; ");
