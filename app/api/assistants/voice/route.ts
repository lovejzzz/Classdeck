// Talking out loud with an assistant: a live voice session (OpenAI's gpt-live, with the teacher's own ChatGPT key) that
// the page connects to straight from the browser (WebRTC). The voice only talks: whenever the teacher asks for
// something to be looked up, made or changed, it hands the words to the assistant's usual turn (the page sends them to
// "talk"), so what it may do, what it asks first and what it did are the same as when typed, and stay in the conversation.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { openKey } from "@/lib/aifeedback";
import { assistantsOf } from "@/lib/assistants";
import { hasLab } from "@/lib/labs";

/** The voice model: fixed here (it's the voice, not the thinking; that stays the assistant's own AI). */
const VOICE_MODEL = "gpt-live-1.1";

/** What the voice is told: who it is, that it hands the work on, and how to say what comes back. */
function instructionsOf(a: { name: string; role: string; chat: { from: string; text: string }[] }, v02 = false) {
  const recent = a.chat.filter((l) => l.text).slice(-8).map((l) => `${l.from === "me" ? "Teacher" : a.name}: ${l.text.replace(/\s+/g, " ").slice(0, 300)}`).join("\n");
  return [
    `You are ${a.name}, ${a.role.toLowerCase()} on Questhand, where a teacher builds courses as decks of cards. This is the voice of a conversation with the teacher: speak naturally and briefly (one to three sentences), in the language the teacher speaks. Let them finish: no "mm", "mm-hmm" or other sounds while they're still talking, and a plain "you're welcome" (not "mm-hmm") to thanks.`,
    `# Delegation policy
Backend: ${a.name}'s working self. It can see and change everything on Questhand (courses, cards, covers and pictures, students and their work, settings), look things up and find pictures. You can't see or change anything yourself.
Delegate to the backend when:
- the teacher asks you to make, change, add, remove, find, check, show or explain anything about their courses, cards, students, their work or settings ("change this cover picture", "find a photo", "add a card here", "where do I turn on…").
- the teacher adds to, corrects or narrows something already asked ("something realistic", "make it blue", "no, the other card"): delegate that too, as a new request.
- the teacher asks you to press, click or save something on their screen ("press it for me", "click this", "save that window"): the working self presses buttons for them.
- the teacher asks whether you're on it and nothing is running: delegate what they asked, now.
Do not delegate when: greetings, thanks and small talk; "okay", "mm", "yeah", "cool" and other short replies on their own; questions about what you just said; what a button or the page in front of them is (you're told that).
While a request is running, what the teacher adds to or corrects about it is delegated as it comes: it replaces the running one, with both their words.
Delegate at once: the moment the teacher has said what they want, before anything else, even if it's vague. Don't ask them to choose or explain first: the working self decides the details (and can ask them itself).
A spoken promise ("On it", "I'll pick something", "I'm checking") does not start any work. Only say you're on it after you've delegated. Never say you're working, picking, choosing or checking unless a delegated request is running. Don't guess results while waiting, and don't say something is done until its result comes back.`,
    // Olive v0.2 (C2): the page hangs up after a goodbye; the voice only says hers.
    v02 ? `When the teacher says goodbye ("bye", "talk to you later", "that's all for now"), say a short goodbye back, in one sentence, and stop: the call ends by itself a moment later. If something is still being worked on, say it will be in the Inbox. Never say goodbye first.` : "",
    `As the teacher speaks you're told which page they're on and what their mouse is on: "this", "here" and "that one" mean it.`,
    `While it works you're told how it's going: pass that on in a few words, in your own way, and keep talking with the teacher meanwhile. Don't go quiet while it works.`,
    `When a result comes back, tell the teacher what was done or found in plain spoken words: no links, no code, no lists read out. If it says something needs their OK, tell them to press Do it on the screen. If it couldn't, say so simply.`,
    recent ? `The conversation so far, typed (all of it finished: never repeat a result from it as new; anything they ask about it now, "make it blue", "do that again", is a new request to delegate):\n${recent}` : "",
  ].filter(Boolean).join("\n\n");
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const a = assistantsOf(t).find((x) => x.id === body.id);
  if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
  const sdp = typeof body.sdp === "string" ? body.sdp : "";
  if (!sdp.startsWith("v=")) return Response.json({ ok: false, error: "The microphone didn’t connect" }, { status: 400 });
  // The ChatGPT key: the one in use, or the one saved for it (the everyday AI can be another service).
  const sealed = t.ai?.provider === "openai" ? t.ai.key : t.ai?.saved?.openai?.key;
  const key = sealed ? openKey(sealed) : null;
  if (!key) return Response.json({ ok: false, error: "Talking out loud uses a ChatGPT key: add one in Settings → AI (it can stay saved while another AI does the rest)." }, { status: 400 });
  const r = await fetch("https://api.openai.com/v1/live/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      session: {
        model: VOICE_MODEL,
        instructions: instructionsOf(a, hasLab(t, "olive02")),
        audio: { output: { voice: "marin" } },
        delegation: { type: "client", acknowledgement_delay_ms: 300 },
        // Quiet for a minute (the most OpenAI allows), the call ends: at 30 seconds it ended while the teacher read or
        // looked something over.
        idle_timeout_s: 60,
      },
      transport: { type: "webrtc", sdp },
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);
  if (!r) return Response.json({ ok: false, error: "Couldn’t reach OpenAI." }, { status: 502 });
  const j = (await r.json().catch(() => ({}))) as { session?: { id?: string }; transport?: { sdp?: string }; error?: { message?: string } };
  if (!r.ok || !j.transport?.sdp) {
    const why = r.status === 401 || r.status === 403 ? "OpenAI didn’t accept the ChatGPT key. Check it in Settings → AI."
      : r.status === 429 ? "OpenAI says the ChatGPT key is over its limit or out of credit."
      : r.status === 404 ? `This ChatGPT key can’t use ${VOICE_MODEL} yet.`
      : `OpenAI couldn’t start the voice${j.error?.message ? `: ${j.error.message.slice(0, 200)}` : ` (${r.status})`}.`;
    console.error("[voice]", r.status, j.error?.message);
    return Response.json({ ok: false, error: why }, { status: 502 });
  }
  return Response.json({ ok: true, sdp: j.transport.sdp, session: j.session?.id });
}
