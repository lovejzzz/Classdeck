// Talking out loud with an assistant: a live voice session (OpenAI's gpt-live with the teacher's ChatGPT key, or
// Google's Gemini Live Duplex 1 with their Gemini key; Settings → AI, Custom, picks when there are both) that the page connects
// to straight from the browser (WebRTC; the key stays here). The voice only talks: whenever the teacher asks for
// something to be looked up, made or changed, it hands the words to the assistant's usual turn (the page sends them to
// "talk"), so what it may do, what it asks first and what it did are the same as when typed, and stay in the conversation.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { openKey } from "@/lib/aifeedback";
import { assistantsOf } from "@/lib/assistants";
import { hasLab } from "@/lib/labs";
import { VOICE_MODELS, voiceFor, voiceModelOf, type VoiceProvider } from "@/lib/aimeta";
import type { User } from "@/lib/store";

// The voice model: picked in Settings → AI (Custom), else VOICE_MODELS (it's the voice, not the thinking; that stays the
// assistant's own AI). Gemini's is Gemini Live Duplex 1, which listens while it talks, like gpt-live.
/** Gemini's voice for her (Duplex 1's own default voice). */
const GEMINI_SPEAKER = "Fola";

/** The voice a call uses, its model and key (opened): the one picked in Settings → AI, if there's a key for it. */
function voiceKey(t: User): { provider: VoiceProvider; model: string; key: string } | null {
  const sealedOf = (p: VoiceProvider) => (t.ai?.provider === p ? t.ai.key : t.ai?.saved?.[p]?.key);
  const pick = t.ai?.picks?.voice;
  const picked = pick && (pick.provider === "openai" || pick.provider === "gemini") ? pick : undefined;
  const provider = voiceFor((p) => !!sealedOf(p), picked?.provider as VoiceProvider | undefined ?? t.ai?.voice);
  const key = provider ? openKey(sealedOf(provider)!) : null;
  return provider && key ? { provider, key, model: picked?.provider === provider ? voiceModelOf(provider, picked.model) : VOICE_MODELS[provider] } : null;
}

/** What the voice is told: who it is, that it hands the work on, and how to say what comes back. */
function instructionsOf(a: { name: string; role: string; chat: { from: string; text: string }[] }, v02 = false, gemini = false, page = "") {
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
    // (Gemini: delegating is a tool call, and what comes back arrives as messages marked as the working self's.)
    // (Gemini Duplex 1 takes no messages in a call: what comes back is the answer of a tool it keeps calling.)
    gemini ? `To delegate, call hand_on with what the teacher asked, in their words (all of it, with what they added), and then call wait_for_result. wait_for_result returns how it's going: progress (pass it on in a few words, then call wait_for_result again), an answer (say it), or that nothing is being worked on. Keep calling it until it gives the answer; keep talking with the teacher meanwhile if they speak. Until it gives the answer you don't know the result: never guess it (no numbers, names, counts or findings of your own), never make up what's being done ("pulling up your course", "tallying them up"), and don't fill the wait with talk: a few words that it's still going, once, are enough. Only say what wait_for_result told you.${page ? ` The teacher is on ${page}.` : ""}` : "",
    gemini ? "" : `The teacher may show you their screen during the call (a box on their screen asks them when the backend needs it). While they do, you see it: questions about what's on it you answer yourself from what you see, briefly; asking for something to be done still goes to the backend. Small text can be hard to read: say so rather than guess. When they're not showing it, you can't see it: never pretend to.`,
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
  // The voice and its key: the one in use for writing, or one saved (the everyday AI can be another service).
  const v = voiceKey(t);
  if (!v) return Response.json({ ok: false, error: "Talking out loud uses a ChatGPT or Gemini key: add one in Settings → AI (it can stay saved while another AI does the rest)." }, { status: 400 });
  // (First, before the microphone: which voice, so the page opens the connection that one speaks.)
  if (body.which) return Response.json({ ok: true, provider: v.provider });
  const sdp = typeof body.sdp === "string" ? body.sdp : "";
  if (!sdp.startsWith("v=")) return Response.json({ ok: false, error: "The microphone didn’t connect" }, { status: 400 });
  if (v.provider === "gemini") return gemini(v.key, v.model, a, sdp, hasLab(t, "olive02"), typeof body.page === "string" ? body.page.slice(0, 300) : "");
  const key = v.key;
  const r = await fetch("https://api.openai.com/v1/live/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      session: {
        model: v.model,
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
      : r.status === 404 ? `This ChatGPT key can’t use ${v.model} yet.`
      : `OpenAI couldn’t start the voice${j.error?.message ? `: ${j.error.message.slice(0, 200)}` : ` (${r.status})`}.`;
    console.error("[voice]", r.status, j.error?.message);
    return Response.json({ ok: false, error: why }, { status: 502 });
  }
  return Response.json({ ok: true, sdp: j.transport.sdp, session: j.session?.id });
}

/**
 * Gemini Live Duplex 1 (Live Interactions): the call is made here (its instructions; hand_on, that hands the teacher's
 * words to the assistant's usual turn; and wait_for_result, which the page answers with how it's going), then the
 * browser's offer goes to it and its answer comes back.
 */
async function gemini(key: string, model: string, a: Parameters<typeof instructionsOf>[0], sdp: string, v02: boolean, page: string) {
  const B = "https://generativelanguage.googleapis.com/v1beta";
  const H = { "x-goog-api-key": key, "Content-Type": "application/json" };
  const why = (status: number, message?: string) => status === 400 && /api key|API_KEY/i.test(message ?? "") || status === 401 || status === 403 ? "Google didn’t accept the Gemini key. Check it in Settings → AI."
    : status === 429 ? "Google says the Gemini key is over its limit or out of credit."
    : status === 404 ? "This Gemini key can’t use that voice model yet."
    : `Google couldn’t start the voice${message ? `: ${message.slice(0, 200)}` : ` (${status})`}.`;
  const made = await fetch(`${B}/interactions`, {
    method: "POST", headers: H, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      model, store: false,
      system_instruction: instructionsOf(a, v02, true, page),
      tools: [
        { type: "function", name: "hand_on", description: `Hand the teacher's request to ${a.name}'s working self, which does it (looks up, makes, changes, presses). Call it the moment they've said what they want, then call wait_for_result.`, parameters: { type: "object", properties: { request: { type: "string", description: "What the teacher asked, in their words" } }, required: ["request"] } },
        { type: "function", name: "wait_for_result", description: "How the request handed on is going: progress, its answer, or that nothing is being worked on. Returns within about ten seconds; call it again until it gives the answer.", parameters: { type: "object", properties: {} } },
      ],
      generation_config: { speech_config: [{ voice: GEMINI_SPEAKER }] },
    }),
  }).catch(() => null);
  if (!made) return Response.json({ ok: false, error: "Couldn’t reach Google." }, { status: 502 });
  const m = (await made.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!made.ok || !m.id) { console.error("[voice gemini]", made.status, m.error?.message); return Response.json({ ok: false, error: why(made.status, m.error?.message) }, { status: 502 }); }
  const r = await fetch(`${B}/interactions/${encodeURIComponent(m.id)}:webrtc`, { method: "POST", headers: H, body: JSON.stringify({ offer_sdp: sdp }), signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r) return Response.json({ ok: false, error: "Couldn’t reach Google." }, { status: 502 });
  const j = (await r.json().catch(() => ({}))) as { answer_sdp?: string; error?: { message?: string } };
  if (!r.ok || !j.answer_sdp) { console.error("[voice gemini]", r.status, j.error?.message); return Response.json({ ok: false, error: why(r.status, j.error?.message) }, { status: 502 }); }
  return Response.json({ ok: true, sdp: j.answer_sdp, session: m.id, provider: "gemini" });
}
