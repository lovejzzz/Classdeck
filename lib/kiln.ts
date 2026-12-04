// A 3D model an AI wrote in Kiln (public/kiln: a small language for exact solids, built by the Manifold kernel):
// a real object to turn around, with sliders for what its writer made changeable. It is text that is read and built,
// never code that is run: the browser builds and draws it (components/KilnModel.tsx), and here it is built once,
// in a process of its own, to hear what the engine says about it before anyone sees it.
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { SHAPES, SHAPES_PROMPT, withValues } from "./kilnshapes";

export type Model = { /** What it is, in a few words (shown above it). */ title?: string; kiln: string; /** One of the ready shapes (lib/kilnshapes), with the sizes it was asked for. */ shape?: string; set?: Record<string, number> };
export const MODEL_MAX = 12_000;
/** The most triangles a model may come to: it has to turn smoothly on a student's phone. */
const TRIS = 400_000;

/** The language, as its writer is told (the engine's own short reference, and the rules that keep a model sound). */
export const KILN_HOW = `Kiln (Z-up, units are yours; one statement per line, continue a chain with a leading "|").
Statements: name = expr | def name(a, b=1) = expr (your own shape or number; call it like any function, also after "|") | param name = value [min, max, step] | view cut = height (slices everything drawn at that height, like a floor plan) | view light = studio|day|dusk|overcast | ? query(...) | # comment
Parts not used by another part are shown. Math: + - * / ^ ( ) sin cos tan sqrt abs min max pi deg (angles in degrees).
Solids (centered on origin): box(x,y,z, r=0, chamfer=0) cyl(r,h, r2=, segs=, axis=z, fillet=0, chamfer=0) cone(r0,r1,h) sphere(r) torus(R,r)
  gear(teeth, module, h, bore=0, backlash=0.04) tube([(x,y,z),...], r) arc(radius, from, to, r, center=(x,y,z), plane=xz)
Solids from z=0 up: revolve([(r,z),...], angle=360) extrude(shape2d|[(x,y),...], h, twist=0, scale=1) thread(r, pitch, length, depth=)
Shapes 2D: circle(r) rect(w,h, r=0) ngon(n,r) poly([(x,y),...])   2D ops: offset(d) round(r) add cut move rot
Every primitive accepts at=(x,y,z) or at=[(..),(..)] (copies), z0= (put bottom at z), rot=(rx,ry,rz).
Ops (chain with |): add(b, at=) attaches (warns if it floats) · with(b, at=) groups separate objects · cut(b, at=) intersect(b) move(x,y,z) rot(rx,ry,rz) scale(s) mirror(x|y|z) sym(x|y|z)
  radial(n, r=0) array(n, (dx,dy,dz)) hull() round(r) (simple solids only) clip((nx,ny,nz), d=0) (keeps the side where n·p ≥ d) z0(z) on(base)
  copies([(x,y,z),...], rot=deg|[deg,...])
  mat(name, color=(r,g,b), metal=, rough=, glass=, emit=)  names: wood ebony concrete stone plaster tile fabric rubber leather steel brass aluminium black rust ceramic ivory plastic glass water ghost (ghost: a faint shell, for what a cut took away)
Queries: ? volume(part)  ? section(part, z) (area of the slice)  ? gap(a, b)  ? bbox(part): their answers are shown under the model, and follow the sliders.
Rules: every size a person might want to change is a param with a range (param radius = 1 [0.5, 2, 0.1]): each becomes a slider, named as you named it, so name them in plain words (radius, height, sides, tilt). One part per colour or material; give every part a mat() with a color. Write names in single quotes (mat('steel')): the program travels inside JSON. Make a cutter longer than what it cuts through; overlap parts you join (never let them only touch). Keep it light: no segs above 96, no more than a few hundred copies. A model is finished when its report says OK with no warn lines.
Examples:
  param radius = 1 [0.5, 2, 0.1]
  param height = 2 [0.5, 4, 0.1]
  can = cyl(radius, height, z0=0, segs=64) | mat('plastic', color=(0.29, 0.34, 0.66))
  ? volume(can)

  param tilt = 22 [0, 40, 1]
  c = cone(0.6, 0, 1.2, segs=96)
  lower = c | clip((0, sin(tilt), -cos(tilt)), d=-0.1) | mat('plastic', color=(0.93, 0.38, 0.2))
  top = c | clip((0, -sin(tilt), cos(tilt)), d=0.1) | mat('ghost')`;

/**
 * How to send a 3D model, whole: the ready shapes (sent by name, nothing to write), and the language for anything else.
 * An assistant isn't told this on every step (it would pay for it each time): it's put before it when its teacher's
 * words call for a model (wantsModel), and the tool kiln_guide gives it otherwise.
 */
export const MODEL_HOW = `How to send a 3D model: "model" in your answer, one per answer, with a line or two of words.
Ready shapes (nothing to write): ${SHAPES_PROMPT}. Send "model": {"title": "a few words on what it is", "shape": "cylinder", "set": {"radius": 1.5}} (set: the sizes it starts from; leave it out for the usual ones).
Any other object you write yourself, in Kiln, and send as "model": {"title": "…", "kiln": "the program"}. It's built and checked before your teacher sees it, and what's wrong with it comes back to you. (To measure something or try a draft first: the tool check_model, args {"kiln": "…"}, gives the engine's report.)
${KILN_HOW}`;

/** Whether what a teacher said calls for a 3D model (in a few languages: missing one only costs a call to kiln_guide). */
export const wantsModel = (said: string) => /\b(3\s?-?d|models?|solids?|cubes?|cuboids?|prisms?|pyramids?|cylinders?|cones?|spheres?|volumes?|cross[- ]?sections?|polyhedr\w*|gears?|tetrahedr\w*|rotate|turn (it )?around|cubos?|cilindros?|conos?|esferas?|volumen|modelos?|cylindres?|cônes?|sphères?|modèles?|würfel|zylinder|kegel|kugel|volumen|modell)\b|三维|立体|模型|体积|圆柱|圆锥|球体|立方|棱柱|棱锥|截面/i.test(said);

/** What was sent as a model, read: the model, or why it can't be one (said to its writer). */
export function modelOf(v: unknown): { model?: Model; problem?: string } {
  if (v == null || v === "" || v === false) return {};
  const o = (typeof v === "string" ? { kiln: v } : typeof v === "object" ? v : {}) as Record<string, unknown>;
  const raw = [o.kiln, o.src, o.code, o.program].find((x): x is string => typeof x === "string" && !!x.trim());
  if (!raw) return { problem: `A model is {"title": "…", "kiln": "…"}: yours had no kiln program.` };
  const kiln = raw.trim().replace(/^```(?:kiln)?\s*/i, "").replace(/\s*```$/, "");
  if (kiln.length > MODEL_MAX) return { problem: `It's too long (${kiln.length} characters; ${MODEL_MAX} at most). Use def for what repeats, and leave detail out.` };
  const title = typeof o.title === "string" && o.title.trim() ? o.title.trim().slice(0, 80) : undefined;
  return { model: { ...(title ? { title } : {}), kiln } };
}

export type Built = { ok: boolean; report: string; warnings: number; params: { name: string; value: number; min?: number; max?: number; step?: number }[]; parts: { name: string; tris: number; volume: number; size: number[]; pieces: number }[]; tris: number };

/** The most memory a build may take (a light model takes a tenth of it; one too heavy takes gigabytes within seconds, and this machine has few). */
const ROOM = 500 * 1024 * 1024;
/** How much memory a process holds now, in bytes (0 when it can't be told). */
const heldBy = (pid: number): Promise<number> => new Promise((done) => {
  if (process.platform === "linux") { try { done(Number(fs.readFileSync(`/proc/${pid}/statm`, "utf8").split(" ")[1]) * 4096 || 0); } catch { done(0); } return; }
  execFile("ps", ["-o", "rss=", "-p", String(pid)], (e, out) => done(e ? 0 : Number(String(out).trim()) * 1024 || 0));
});

const SCRIPT = () => path.join(process.env.QUESTHAND_DIR || process.cwd(), "scripts", "kiln-check.mjs");
let line: Promise<unknown> = Promise.resolve();
let queued = 0;

/** Build it once and say what the engine said. One at a time, and never for long: one that's too heavy is stopped. */
export function buildModel(kiln: string, ms = 15_000): Promise<Built> {
  const none = (report: string): Built => ({ ok: false, report, warnings: 0, params: [], parts: [], tris: 0 });
  const run = () => new Promise<Built>((done) => {
    let out = "", over = false, full = false;
    // (It gets nothing of this server's: no keys, no settings.)
    const child = spawn(process.execPath, [SCRIPT()], { stdio: ["pipe", "pipe", "ignore"], env: { PATH: process.env.PATH ?? "", NODE_ENV: "production" } as NodeJS.ProcessEnv });
    const timer = setTimeout(() => { over = true; child.kill("SIGKILL"); }, ms);
    const watch = setInterval(() => { if (child.pid) void heldBy(child.pid).then((n) => { if (n > ROOM && !full) { full = true; child.kill("SIGKILL"); } }); }, 200);
    child.stdout.on("data", (d: Buffer) => { if (out.length < 400_000) out += d.toString("utf8"); });
    child.on("error", (e: Error) => { clearTimeout(timer); clearInterval(watch); console.error("[kiln] the check didn't start", e); done(none("ERROR it couldn't be built just now")); });
    child.on("close", () => {
      clearTimeout(timer); clearInterval(watch);
      if (full) return done(none("ERROR it's far too heavy to build: make it much lighter (fewer copies, fewer segments, fewer cuts)"));
      if (over) return done(none(`ERROR it took too long to build (${Math.round(ms / 1000)} seconds at most): make it lighter (fewer copies, fewer segments, fewer cuts)`));
      try { done(JSON.parse(out) as Built); } catch { done(none("ERROR it couldn't be built (it may be too heavy): make it lighter")); }
    });
    child.stdin.on("error", () => { /* it went away first: close says why */ });
    child.stdin.end(kiln);
  });
  // One at a time: a few waiting is fine, a crowd is turned away (each one can take seconds).
  if (queued >= 6) return Promise.resolve(none("ERROR too many models are being built just now: try again in a minute"));
  queued++;
  const mine = line.then(run, run).finally(() => { queued--; });
  line = mine.catch(() => undefined);
  return mine;
}

/**
 * A model as its writer sent it, built and looked over: the model, or what's wrong with it, in the engine's own words
 * (written to be read by the one who has to put it right). `strict`: warnings count too (a cut that removed nothing,
 * a piece that floats), as they do while there's still a turn left to fix them in.
 */
export async function checkedModel(v: unknown, strict = true): Promise<{ model?: Model; problem?: string; built?: Built }> {
  const read = modelOf(v);
  if (!read.model) return read;
  const built = await buildModel(read.model.kiln);
  if (!built.ok) return { problem: `It doesn't build. The engine's report:\n${built.report}`, built };
  if (built.tris > TRIS) return { problem: `It's too heavy to turn smoothly (${built.tris} triangles; ${TRIS} at most). Lower segs, use fewer copies, leave small detail out.`, built };
  if (strict && built.warnings) return { problem: `It builds, with warnings to put right first. The engine's report:\n${built.report}`, built };
  return { model: read.model, built };
}

/**
 * What an assistant sent as a model: one of the ready shapes by name (nothing to build: they're checked already), or
 * a program of its own, built and looked over.
 */
export async function sentModel(v: unknown, strict = true): Promise<{ model?: Model; problem?: string }> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof o.shape === "string" && o.shape.trim() && typeof o.kiln !== "string") {
    const shape = SHAPES.find((x) => x.id === (o.shape as string).trim().toLowerCase());
    if (!shape) return { problem: `There's no ready shape “${o.shape}”. The ready ones: ${SHAPES_PROMPT}. For anything else, write it in Kiln (kiln_guide tells you how).` };
    const set = Object.fromEntries(Object.entries(o.set && typeof o.set === "object" ? o.set as Record<string, unknown> : {}).filter(([, x]) => Number.isFinite(Number(x))).map(([k, x]) => [k, Number(x)]).slice(0, 12));
    const title = typeof o.title === "string" && o.title.trim() ? o.title.trim().slice(0, 80) : shape.title;
    return { model: { title, kiln: withValues(shape.kiln, set), shape: shape.id, ...(Object.keys(set).length ? { set } : {}) } };
  }
  return checkedModel(v, strict);
}
