// Olive v0.1: her laptop's jobs, for the laptop in the Inbox (the small screen and the open one): what's running, its
// steps, what happened (events), what it found; and the teacher's buttons on it (pause, go on, stop, faster, a snag
// dismissed or being fixed).
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { hasLab } from "@/lib/labs";
import { editDraft, jobsOf, sendDrafts, sendToInbox, steer, summary } from "@/lib/laptop";
import { offers } from "@/lib/pool";
import { save } from "@/lib/store";

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  if (!hasLab(t, "olive01")) return Response.json({ ok: true, jobs: [] });
  // (Settings: the models her assistants may use, and the most a job may cost.)
  if (new URL(request.url).searchParams.has("models")) return Response.json({ ok: true, models: await offers(t).catch(() => []), budget: t.oliveModels?.budget ?? null });
  const jobs = jobsOf(t.id).slice(-6).reverse().map((j) => ({ ...j, events: j.events.slice(-400) }));
  return Response.json({ ok: true, jobs });
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  if (!hasLab(t, "olive01")) return Response.json({ ok: false, error: "Not on for this account" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  if (body.op === "models") {
    const off = Array.isArray(body.off) ? body.off.filter((x: unknown): x is string => typeof x === "string").slice(0, 60) : t.oliveModels?.off;
    const budget = typeof body.budget === "number" && body.budget > 0 && body.budget <= 100 ? Math.round(body.budget * 100) / 100 : body.budget === null ? undefined : t.oliveModels?.budget;
    t.oliveModels = { ...(off?.length ? { off } : {}), ...(budget ? { budget } : {}) };
    save();
    return Response.json({ ok: true, models: await offers(t).catch(() => []), budget: t.oliveModels.budget ?? null });
  }
  const id = typeof body.job === "string" ? body.job : "";
  const j = jobsOf(t.id).find((x) => x.id === id);
  if (!j) return Response.json({ ok: false, error: "That job isn’t on the laptop any more" }, { status: 404 });
  if (["pause", "resume", "cancel", "faster", "go"].includes(body.op)) { steer(t.id, id, body.op); return Response.json({ ok: true, job: j }); }
  if (body.op === "note" && typeof body.text === "string" && body.text.trim()) { steer(t.id, id, "note", body.text.trim()); return Response.json({ ok: true, job: j }); }
  if (body.op === "send") { const said = await sendDrafts(t.id, id, Number.isInteger(body.i) ? body.i : undefined); return Response.json({ ok: true, said, job: j }); }
  if (body.op === "inbox") { const ok = sendToInbox(t.id, id); return Response.json({ ok, job: j }); }
  if (body.op === "draft" && Number.isInteger(body.i)) { editDraft(t.id, id, body.i, typeof body.text === "string" ? body.text : undefined, body.drop === true, typeof body.grade === "number" ? body.grade : undefined); return Response.json({ ok: true, job: j }); }
  if (body.op === "snag" && typeof body.snag === "string" && ["dismissed", "fixing", "fixed", "open"].includes(body.state)) {
    const s = j.snags.find((x) => x.id === body.snag);
    if (!s) return Response.json({ ok: false, error: "That isn’t there any more" }, { status: 404 });
    s.state = body.state;
    if (j.state === "done") j.result = summary(j);
    save();
    return Response.json({ ok: true, job: j });
  }
  return Response.json({ ok: false, error: "Unknown request" }, { status: 400 });
}
