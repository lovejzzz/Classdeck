// A teacher's AI assistants (lib/assistants): listed (the three they start with, the first time), talked to, made,
// changed and let go. Each is the teacher's own and works on any of their cards.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { AiError } from "@/lib/aifeedback";
import { assistantsOf, newAssistant, talk } from "@/lib/assistants";
import { save } from "@/lib/store";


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
      const card = typeof body.card === "string" && body.card.trim() ? { title: body.card.trim().slice(0, 120) } : undefined;
      try {
        const r = await talk(t, a, text, card);
        return Response.json({ ok: true, ...r, assistant: a });
      } catch (e) {
        return Response.json({ ok: false, error: e instanceof AiError ? e.message : "Your assistant couldn’t answer just now." }, { status: 502 });
      }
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
