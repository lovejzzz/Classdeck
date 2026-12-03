// A teacher's AI assistants (lib/assistants): listed (the three they start with, the first time), talked to, made,
// changed and let go. Each is the teacher's own and works on any of their cards.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { AiError } from "@/lib/aifeedback";
import { answerProposal, assistantsOf, newAssistant, talk } from "@/lib/assistants";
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
  return Response.json({ ok: true, assistants: assistantsOf(t) });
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
      try {
        const r = await talk(t, a, text, cardOf(body.card), false, new URL(request.url).origin);
        return Response.json({ ok: true, ...r, assistant: a });
      } catch (e) {
        return Response.json({ ok: false, error: e instanceof AiError ? e.message : "Your assistant couldn’t answer just now." }, { status: 502 });
      }
    }
    case "hello": {
      // The first time they meet: it says hello in its own words, for this card, with things to do first.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      if (a.chat.length) return Response.json({ ok: true, assistant: a });
      try {
        const r = await talk(t, a, "", cardOf(body.card), true);
        return Response.json({ ok: true, ...r, assistant: a });
      } catch (e) {
        return Response.json({ ok: false, error: e instanceof AiError ? e.message : "Your assistant couldn’t answer just now." }, { status: 502 });
      }
    }
    case "answer": {
      // Do it, or Not now, to something it asked to do.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const said = await answerProposal(t, a, String(body.proposal ?? ""), body.yes === true, new URL(request.url).origin);
      return Response.json({ ok: true, said, assistant: a });
    }
    case "may": {
      // What it may do, by area: do it, ask me, never.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      if (!["build", "students"].includes(body.area) || !["do", "ask", "never"].includes(body.level)) return Response.json({ ok: false, error: "Unknown setting" }, { status: 400 });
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
