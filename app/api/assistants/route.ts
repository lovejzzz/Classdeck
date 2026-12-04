// A teacher's AI assistants (lib/assistants): listed (the three they start with, the first time), talked to, made,
// changed and let go. Each is the teacher's own and works on any of their cards.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { AiError, aiOf } from "@/lib/aifeedback";
import { answerProposal, assistantsOf, isLive, newAssistant, talk, type Live } from "@/lib/assistants";
import { publicOrigin } from "@/lib/origin";
import { save } from "@/lib/store";


/** The card they're talking from: its title, a little of what it says, and its course. */
function cardOf(c: unknown) {
  if (typeof c === "string") return c.trim() ? { title: c.trim().slice(0, 120) } : undefined;
  if (!c || typeof c !== "object") return undefined;
  const x = c as { title?: unknown; text?: unknown; course?: unknown };
  const title = typeof x.title === "string" ? x.title.trim().slice(0, 120) : "";
  return title ? { title, text: typeof x.text === "string" ? x.text.slice(0, 1500) : undefined, course: typeof x.course === "string" ? x.course.slice(0, 120) : undefined } : undefined;
}

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  // While one works: just what it's doing now (asked for every second), not every conversation.
  const watch = new URL(request.url).searchParams.get("live");
  if (watch) {
    const a = assistantsOf(t).find((x) => x.id === watch);
    if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
    const now = a.watched = Date.now();
    const timed = (l: Live) => ({ ...l, ms: now - l.started });
    return Response.json({ ok: true, live: a.live && isLive(a.live) ? timed(a.live) : null, jobs: (a.jobs ?? []).filter((j) => isLive(j.live)).map((j) => ({ id: j.id, title: j.title, live: timed(j.live!) })), lines: a.chat.length });
  }
  // (What was being worked on and was lost, when the server restarted say, is let go: the page shows what's here.)
  const all = assistantsOf(t), now = Date.now();
  for (const a of all) { if (a.live && !isLive(a.live)) a.live = undefined; else if (a.live) a.live.ms = now - a.live.started; for (const j of a.jobs ?? []) { if (j.live && !isLive(j.live)) j.live = undefined; else if (j.live) j.live.ms = now - j.live.started; } }
  return Response.json({ ok: true, assistants: all });
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const all = assistantsOf(t);
  const a = all.find((x) => x.id === body.id);
  switch (body.op) {
    case "new": {
      const made = newAssistant(t);
      return Response.json({ ok: true, assistant: made, assistants: assistantsOf(t) });
    }
    case "talk": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) return Response.json({ ok: false, error: "Say something first" }, { status: 400 });
      if (typeof body.tz === "string" && body.tz.length < 60) a.tz = body.tz;
      if (!aiOf(t)) return Response.json({ ok: false, error: "Connect your AI in Settings first: your assistants use it." }, { status: 400 });
      if (isLive(a.live)) return Response.json({ ok: false, error: `${a.name} is still working. Send it when she’s done, or press Stop.` }, { status: 409 });
      const w = body.where && typeof body.where === "object" ? body.where : {};
      const where = { path: typeof w.path === "string" ? w.path.slice(0, 200) : undefined, editor: w.editor === true, tab: typeof w.tab === "string" ? w.tab.slice(0, 20) : undefined,
        page: typeof w.page === "string" && w.page ? w.page.slice(0, 300) : undefined, pointing: typeof w.pointing === "string" && w.pointing ? w.pointing.slice(0, 600) : undefined };
      // It works on its own from here (the page watches what it's doing, and may be closed meanwhile): its answer, or
      // that it couldn't, goes in the conversation.
      void talk(t, a, text, cardOf(body.card), false, publicOrigin(request), { where }).catch((e) => console.error("[assistant] talk", e instanceof AiError ? e.message : e));
      a.watched = Date.now();
      return Response.json({ ok: true, started: true, assistant: a });
    }
    case "stop": {
      // Stop what it's working on (a conversation's turn, or a task on its own): it ends where it is and says so.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const live = typeof body.job === "string" ? a.jobs?.find((x) => x.id === body.job)?.live : a.live;
      if (live) live.stop = true;
      // (A turn that was lost, when the server restarted say, has nothing left to stop itself: it's let go here.)
      if (live && live === a.live) setTimeout(() => { if (a.live === live) a.live = undefined; }, 4000);
      return Response.json({ ok: true });
    }
    case "hello": {
      // The first time they meet: it says hello in its own words, for this card, with things to do first.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      if (a.chat.length) return Response.json({ ok: true, assistant: a });
      try {
        const r = await talk(t, a, "", cardOf(body.card), true, publicOrigin(request));
        return Response.json({ ok: true, ...r, assistant: a });
      } catch (e) {
        return Response.json({ ok: false, error: e instanceof AiError ? e.message : "Your assistant couldn’t answer just now." }, { status: 502 });
      }
    }
    case "answer": {
      // Do it, or Not now, to something it asked to do.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const said = await answerProposal(t, a, String(body.proposal ?? ""), body.yes === true, publicOrigin(request));
      return Response.json({ ok: true, said, assistant: a });
    }
    case "may": {
      // What it may do, by area: do all, auto, ask me, never.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      if (!["build", "students"].includes(body.area) || !["all", "do", "ask", "never"].includes(body.level)) return Response.json({ ok: false, error: "Unknown setting" }, { status: 400 });
      a.may = { ...a.may, [body.area]: body.level };
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "unlearn": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      a.about = (a.about ?? []).filter((x) => x.id !== body.about);
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "removeFile": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      a.files = (a.files ?? []).filter((f) => f.id !== body.file);
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "forget": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      a.memory = a.memory.filter((x) => x.id !== body.memory);
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "suggest": {
      // Always, Just on that card, or No, to a rule it noticed in the teacher's feedback.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      if (!["always", "card", "no"].includes(body.answer)) return Response.json({ ok: false, error: "Unknown answer" }, { status: 400 });
      const { answerSuggestion } = await import("@/lib/assistantmind");
      answerSuggestion(a, String(body.suggest ?? ""), body.answer);
      return Response.json({ ok: true, assistant: a });
    }
    case "shot": {
      // A picture it took of a place it showed: kept on that line of the conversation.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const url = typeof body.url === "string" && /^\/api\/upload\/[a-z0-9]+\.png$/i.test(body.url) ? body.url : /^https:\/\/[^\s"]+\.png$/i.test(String(body.url ?? "")) ? String(body.url) : "";
      const line = a.chat.find((l) => l.at === Number(body.at) && l.show);
      if (!url || !line) return Response.json({ ok: false, error: "Couldn’t keep that picture" }, { status: 400 });
      line.shot = url;
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "seen": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      if (a.unread) { a.unread = 0; save(); }
      return Response.json({ ok: true, assistant: a });
    }
    case "job": {
      // A scheduled task: pause, resume, stop, or run it now.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const j = a.jobs?.find((x) => x.id === body.job);
      if (!j) return Response.json({ ok: false, error: "That task isn’t here any more" }, { status: 404 });
      const mind = await import("@/lib/assistantmind");
      if (body.do === "remove") a.jobs = a.jobs!.filter((x) => x !== j);
      else if (body.do === "pause") j.paused = true;
      else if (body.do === "resume") { j.paused = undefined; j.next = mind.nextRun(j.rule, a.tz, Date.now()) ?? Date.now(); }
      else if (body.do === "run") void mind.runJob(t, a, j);
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "dropTool": {
      // A tool it made for itself, taken away by its teacher.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      a.tools = (a.tools ?? []).filter((x) => x.id !== body.tool);
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "forgetKnow": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      a.know = (a.know ?? []).filter((k) => k.id !== body.know);
      save();
      return Response.json({ ok: true, assistant: a });
    }
    case "lookBack": {
      // Look back now (rather than every few turns): what it kept.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const { lookBack } = await import("@/lib/assistantmind");
      const did = await lookBack(t, a);
      return Response.json({ ok: true, did: did ?? null, assistant: a });
    }
    case "delete": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      t.assistants = all.filter((x) => x.id !== a.id);
      save();
      return Response.json({ ok: true, assistants: t.assistants });
    }
    default:
      return Response.json({ ok: false, error: "Unknown request" }, { status: 400 });
  }
}
