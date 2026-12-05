// Olive v0.1 (B3, V1): Olive's rounds of changes to a course, to see and answer: what each changed (card by card,
// field by field, before → after), Accept (her cards on Hold dealt to students), Undo the round, or Undo one card.
import { canTeach, getSession, teacherOf, unauthorized } from "@/lib/auth";
import { changesOf, diffOf, undoCard, undoRound, unitsOf, type Change } from "@/lib/changes";
import { wordDiff } from "@/lib/diff";
import { hasLab } from "@/lib/labs";
import { runTool } from "@/lib/assistanttools";
import { publicOrigin } from "@/lib/origin";
import { db, save } from "@/lib/store";

type Ctx = { params: Promise<{ courseId: string }> };

/** (B6) What the teacher took back of hers, kept with her: she looks back over it and learns how they want things. */
function remember(t: NonNullable<ReturnType<typeof teacherOf>>, x: Change, what: string) {
  const a = t.assistants?.find((y) => y.name === x.by) ?? t.assistants?.[0];
  if (!a) return;
  a.about = [...(a.about ?? []), { id: `ab-${Date.now().toString(36)}`, text: `When they asked “${x.asked.slice(0, 120)}”, they ${what}.`, at: Date.now() }].slice(-60);
  save();
}

function gate(request: Request, courseId: string) {
  const session = getSession(request);
  const t = teacherOf(session);
  const course = db().courses[courseId];
  if (!t || !course || !canTeach(session, course)) return { error: unauthorized("teacher", "Sign in as a teacher of this course") } as const;
  if (!hasLab(t, "olive01")) return { error: Response.json({ ok: false, error: "Not on for this account" }, { status: 404 }) } as const;
  return { t, course } as const;
}

/** A round, as the page shows it: each card's fields with word-by-word marks where they're text. */
function shown(x: Change, courseId: string) {
  const course = db().courses[courseId];
  const df = diffOf(x, course);
  return {
    id: x.id, at: x.at, by: x.by, asked: x.asked, did: x.did, state: x.state, declined: x.declined ?? [],
    waits: !!unitsOf(course, x).length,
    cards: df.cards.map((c) => ({ ...c, fields: c.fields.map((f) => ({ ...f, marks: f.before && f.after && f.before.length + f.after.length < 6000 ? wordDiff(f.before, f.after) : null })) })),
    other: df.other,
  };
}

export async function GET(request: Request, { params }: Ctx) {
  const { courseId } = await params;
  const g = gate(request, courseId);
  if ("error" in g) return g.error;
  const want = new URL(request.url).searchParams.get("round");
  const list = changesOf(courseId).filter((x) => !want || x.id === want).slice(-10).reverse();
  return Response.json({ ok: true, rounds: list.map((x) => shown(x, courseId)) });
}

export async function POST(request: Request, { params }: Ctx) {
  const { courseId } = await params;
  const g = gate(request, courseId);
  if ("error" in g) return g.error;
  const body = await request.json().catch(() => ({}));
  const x = changesOf(courseId).find((y) => y.id === body.round);
  if (!x) return Response.json({ ok: false, error: "That round of changes isn’t here any more" }, { status: 404 });
  if (x.state === "undone") return Response.json({ ok: false, error: "That was already taken back" }, { status: 409 });
  const course = g.course;
  switch (body.op) {
    case "accept": {
      const units = unitsOf(course, x);
      if (units.length) {
        const r = await runTool(g.t, publicOrigin(request), "deal_cards", { course_id: courseId, unit_ids: units.map((u) => u.id), confirmed: true });
        if (/^That didn't work/.test(r)) return Response.json({ ok: false, error: r.replace(/^That didn't work:?\s*/, "") }, { status: 400 });
      }
      x.state = "accepted"; x.last = Date.now();
      save(courseId);
      return Response.json({ ok: true, round: shown(x, courseId) });
    }
    case "undo": {
      const r = undoRound(course, x);
      remember(g.t, x, "took back everything I did");
      return Response.json({ ok: true, kept: r.kept, round: shown(x, courseId) });
    }
    case "undoCard": {
      if (typeof body.card !== "string") return Response.json({ ok: false, error: "Which card?" }, { status: 400 });
      const title = diffOf(x, course).cards.find((c) => c.id === body.card)?.title;
      undoCard(course, x, body.card);
      remember(g.t, x, `took back my change to “${title ?? "a card"}”`);
      return Response.json({ ok: true, round: shown(x, courseId) });
    }
  }
  return Response.json({ ok: false, error: "Unknown request" }, { status: 400 });
}
