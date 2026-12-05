// Olive v0.1: her laptop's jobs, for the laptop in the Inbox (the small screen and the open one): what's running, its
// steps, what happened (events), what it found; and the teacher's buttons on it (pause, go on, stop, faster, a snag
// dismissed or being fixed).
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { hasLab } from "@/lib/labs";
import { jobsOf, steer, summary } from "@/lib/laptop";
import { save } from "@/lib/store";

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  if (!hasLab(t, "olive01")) return Response.json({ ok: true, jobs: [] });
  const jobs = jobsOf(t.id).slice(-6).reverse().map((j) => ({ ...j, events: j.events.slice(-400) }));
  return Response.json({ ok: true, jobs });
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  if (!hasLab(t, "olive01")) return Response.json({ ok: false, error: "Not on for this account" }, { status: 404 });
  const body = await request.json().catch(() => ({}));
  const id = typeof body.job === "string" ? body.job : "";
  const j = jobsOf(t.id).find((x) => x.id === id);
  if (!j) return Response.json({ ok: false, error: "That job isn’t on the laptop any more" }, { status: 404 });
  if (["pause", "resume", "cancel", "faster"].includes(body.op)) { steer(t.id, id, body.op); return Response.json({ ok: true, job: j }); }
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
