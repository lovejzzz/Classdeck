// A teacher's AI assistants (lib/assistants): listed (the three they start with, the first time), talked to, made,
// changed and let go. Each is the teacher's own and works on any of their cards.
import { getSession, isAdmin, teacherOf, unauthorized } from "@/lib/auth";
import { hasLab, LABS } from "@/lib/labs";
import { AiError, aiOf, ask } from "@/lib/aifeedback";
import { keepShot } from "@/lib/pageshot";
import { answerProposal, assistantsOf, cleanFields, cleanLook, isLive, newAssistant, talk, uid, type ChatLine, type Field, type Live, type Slot } from "@/lib/assistants";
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

/** A call's few words: written by the teacher's AI, in the assistant's voice; a plain line if that can't be had. */
async function sumUpCall(t: NonNullable<ReturnType<typeof teacherOf>>, name: string, line: ChatLine, did: string[] = []) {
  const heard = line.call!.lines.map((l) => `${l.from === "me" ? "Teacher" : name}: ${l.text}`).join("\n").slice(-24_000);
  // (What was asked for and what came of it, from the conversation itself: the words alone can say "delay this card"
  // of a card that was never delayed.)
  const said = did.length ? `${heard}\n\nWhat you answered after each request on the call (the record of what was really done: trust it over the spoken words):\n${did.join("\n").slice(-8000)}` : heard;
  const setup = aiOf(t);
  const plain = `We talked for ${Math.max(1, Math.round(line.call!.ms / 60_000))} min.`;
  if (!setup) { line.text = plain; return; }
  try {
    const out = await ask(setup.provider, setup.key, setup.model, `You are ${name}, a teacher's assistant on Questhand. You just had a call (out loud) with your teacher; below is what was said, from speech recognition (read past misheard words). Sum it up for the conversation, in your own voice, in the language of the call: two or three short sentences at most, or a few bullets if several things were settled. Say what you talked about, what was decided or done, and anything left to do. No greeting, no heading, nothing about it being a summary.`, said, undefined, setup.thinking);
    line.text = out.trim().slice(0, 1200) || plain;
  } catch (e) { console.error("[call] sum up", e instanceof AiError ? e.message : e); line.text = plain; }
}

/** The card open on the teacher's screen (its ids, as the page sent them). */
/** The window in front of them and its buttons (by their words), as the page says. */
function buttonsOf(v: unknown): { in: string; labels: string[] } | undefined {
  if (!v || typeof v !== "object") return undefined;
  const g = v as { in?: unknown; labels?: unknown };
  const labels = Array.isArray(g.labels) ? g.labels.filter((l): l is string => typeof l === "string" && !!l.trim()).map((l) => l.trim().slice(0, 120)).slice(0, 24) : [];
  return labels.length ? { in: typeof g.in === "string" ? g.in.slice(0, 80) : "a window", labels } : undefined;
}
function openOf(v: unknown): { course: string; card: string; waiting?: "update" | "deal"; boxes?: "update" } | undefined {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, ok = (x: unknown) => typeof x === "string" && /^[\w-]{1,80}$/.test(x);
  return ok(o.course) && ok(o.card) ? { course: o.course as string, card: o.card as string, ...(o.waiting === "update" || o.waiting === "deal" ? { waiting: o.waiting } : {}), ...(o.boxes === "update" ? { boxes: "update" as const } : {}) } : undefined;
}

/** The box the teacher is writing in (as the page sent it). */
function fieldOf(v: unknown): Field | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  return typeof o.id === "string" && /^f\d{1,6}$/.test(o.id) ? { id: o.id, label: typeof o.label === "string" ? o.label.slice(0, 120) : undefined, text: typeof o.text === "string" ? o.text.slice(0, 6000) : "", rich: o.rich === true } : undefined;
}

/** The place in a lesson the teacher pointed at (ids and titles, as the page sent them). */
function slotOf(v: unknown): Slot | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>, id = (k: string) => (typeof o[k] === "string" && /^[\w-]{1,80}$/.test(o[k] as string) ? (o[k] as string) : undefined), txt = (k: string) => (typeof o[k] === "string" ? (o[k] as string).slice(0, 120) : undefined);
  const course = id("course"), lesson = id("lesson");
  return course && lesson ? { course, lesson, lessonTitle: txt("lessonTitle"), after: id("after"), afterTitle: txt("afterTitle"), before: id("before"), beforeTitle: txt("beforeTitle") } : undefined;
}

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  // For the face at the top of every page: whether there's an AI to wake (and a ChatGPT or Gemini key to talk out loud with), and
  // who the first assistant is. Never the keys themselves.
  if (new URL(request.url).searchParams.has("dock")) {
    const a = aiOf(t) ? assistantsOf(t)[0] : undefined;
    const working = !!a && (isLive(a.live) || !!a.jobs?.some((j) => isLive(j.live)));
    return Response.json({ ok: true, ai: !!aiOf(t), voice: (["openai", "gemini"] as const).some((p) => !!(t.ai?.provider === p ? t.ai.key : t.ai?.saved?.[p]?.key)), assistant: a ? { id: a.id, name: a.name, face: a.face } : null, working, labs: t.labs ?? [] });
  }
  // Olive v0.2 (T5): the taste test: every brief of theirs, and the picks so far.
  if (new URL(request.url).searchParams.get("taste")) {
    const briefs = assistantsOf(t).flatMap((x) => x.briefs ?? []).filter((b) => b.findings.length);
    return Response.json({ ok: true, briefs, taste: (t as typeof t & { taste?: unknown[] }).taste ?? [] });
  }
  // Olive v0.2: one research brief (shown under the answer it came with; not sent with every conversation).
  const briefId = new URL(request.url).searchParams.get("brief");
  if (briefId) {
    const b = assistantsOf(t).flatMap((x) => x.briefs ?? []).find((x) => x.id === briefId);
    return b ? Response.json({ ok: true, brief: b }) : Response.json({ ok: false, error: "That brief isn’t here any more" }, { status: 404 });
  }
  // While one works: just what it's doing now (asked for every second), not every conversation.
  const watch = new URL(request.url).searchParams.get("live");
  if (watch) {
    const a = assistantsOf(t).find((x) => x.id === watch);
    if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
    const now = a.watched = Date.now();
    const timed = (l: Live) => ({ ...l, ms: now - l.started });
    const working = a.live && isLive(a.live);
    // (Done: her answer with it, so a call can say it at once.)
    return Response.json({ ok: true, live: working ? timed(a.live!) : null, jobs: (a.jobs ?? []).filter((j) => isLive(j.live)).map((j) => ({ id: j.id, title: j.title, live: timed(j.live!) })), lines: a.chat.length, ...(!working && new URL(request.url).searchParams.has("last") ? { last: a.chat.filter((l) => !l.call).at(-1) } : {}) });
  }
  // (What was being worked on and was lost, when the server restarted say, is let go: the page shows what's here.)
  const all = assistantsOf(t), now = Date.now();
  for (const a of all) { if (a.live && !isLive(a.live)) a.live = undefined; else if (a.live) a.live.ms = now - a.live.started; for (const j of a.jobs ?? []) { if (j.live && !isLive(j.live)) j.live = undefined; else if (j.live) j.live.ms = now - j.live.started; } }
  // (Research briefs come one at a time, by ?brief=: they're big.)
  return Response.json({ ok: true, assistants: all.map(({ briefs: _b, ...x }) => x) }); // eslint-disable-line @typescript-eslint/no-unused-vars
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const all = assistantsOf(t);
  const a = all.find((x) => x.id === body.id);
  switch (body.op) {
    case "taste": {
      // Olive v0.2 (T5): a pick in the taste test (which of two ways of showing the same page reads better), kept
      // on the account to calibrate her design checks against.
      const pair = typeof body.pair === "string" ? body.pair.slice(0, 120) : "";
      const designed = body.designed === "left" || body.designed === "right" ? body.designed : null;
      const pick = body.pick === "left" || body.pick === "right" ? body.pick : null;
      if (!pair || !designed || !pick) return Response.json({ ok: false, error: "Which pair, and which side?" }, { status: 400 });
      const u = t as typeof t & { taste?: { pair: string; chose: "designed" | "plain"; repeat?: boolean; at: number }[] };
      u.taste = [...(u.taste ?? []), { pair, chose: pick === designed ? "designed" as const : "plain" as const, ...(body.repeat === true ? { repeat: true } : {}), at: Date.now() }].slice(-500);
      save();
      return Response.json({ ok: true, taste: u.taste });
    }
    case "labs": {
      // What's being tried out on this account: only the site owner switches these.
      if (!isAdmin(getSession(request))) return Response.json({ ok: false, error: "Only the site owner can change this" }, { status: 403 });
      const lab = LABS.find((x) => x.id === body.lab);
      if (!lab) return Response.json({ ok: false, error: "No such thing to try" }, { status: 400 });
      const on = new Set(t.labs ?? []);
      if (body.on === true) on.add(lab.id); else on.delete(lab.id);
      t.labs = [...on];
      if (!t.labs.length) delete t.labs;
      save();
      return Response.json({ ok: true, labs: t.labs ?? [] });
    }
    case "new": {
      const made = newAssistant(t);
      return Response.json({ ok: true, assistant: made, assistants: assistantsOf(t) });
    }
    case "talk": {
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const text = typeof body.text === "string" ? body.text.trim() : "";
      // (Olive v0.1: going on by herself after a press of hers, with nothing new said.)
      const cont = hasLab(t, "olive01") && body.cont && typeof body.cont === "object" && typeof body.cont.pressed === "string" && body.cont.pressed.trim() ? { pressed: body.cont.pressed.trim().slice(0, 80) } : undefined;
      if (!text && !cont) return Response.json({ ok: false, error: "Say something first" }, { status: 400 });
      if (typeof body.tz === "string" && body.tz.length < 60) a.tz = body.tz;
      if (!aiOf(t)) return Response.json({ ok: false, error: "Connect your AI in Settings first: your assistants use it." }, { status: 400 });
      if (isLive(a.live)) {
        // Olive v0.25: said while she works, it goes into what she's doing at her next step (and into the conversation now).
        // (On a call, the call does its own: the newer words stop the turn and go on with both, VoiceTalk.)
        if (!text || cont || a.live!.stop || body.voice === true) return Response.json({ ok: false, error: `${a.name} is still working. Send it when she’s done, or press Stop.` }, { status: 409 });
        const c = cardOf(body.card);
        a.live!.heard = [...(a.live!.heard ?? []), text.slice(0, 2000)].slice(-5);
        a.chat.push({ from: "me", text: text.slice(0, 2000), at: Date.now(), steer: true, ...(c ? { card: c.title } : {})});
        save();
        return Response.json({ ok: true, steered: true, assistant: a });
      }
      const w = body.where && typeof body.where === "object" ? body.where : {};
      const where = { path: typeof w.path === "string" ? w.path.slice(0, 200) : undefined, editor: w.editor === true, tab: typeof w.tab === "string" ? w.tab.slice(0, 20) : undefined,
        page: typeof w.page === "string" && w.page ? w.page.slice(0, 300) : undefined, pointing: typeof w.pointing === "string" && w.pointing ? w.pointing.slice(0, 600) : undefined, slot: slotOf(w.slot), field: fieldOf(w.field), open: openOf(w.open), look: cleanLook(w.look), buttons: buttonsOf(w.buttons), screen: typeof w.screen === "string" && w.screen.trim() ? w.screen.slice(0, 3600) : undefined, query: typeof w.query === "string" && w.query ? w.query.slice(0, 200) : undefined, fields: cleanFields(w.fields),
        ...(w.canSee === true ? { canSee: true } : {}), ...(w.seeing === true ? { seeing: true } : {}),
        ...(hasLab(t, "olive01") && Array.isArray(w.pressable) ? { pressable: w.pressable.filter((x: unknown): x is string => typeof x === "string" && !!x.trim()).map((x: string) => x.trim().slice(0, 200)).slice(0, 90) } : {}) };
      // It works on its own from here (the page watches what it's doing, and may be closed meanwhile): its answer, or
      // that it couldn't, goes in the conversation.
      void talk(t, a, text, cardOf(body.card), false, publicOrigin(request), { where, voice: body.voice === true, ...(cont ? { cont } : {}) }).catch((e) => console.error("[assistant] talk", e instanceof AiError ? e.message : e));
      a.watched = Date.now();
      return Response.json({ ok: true, started: true, assistant: a });
    }
    case "call": {
      // A call, hung up: one line in the conversation, Olive's few words summing it up (what was talked about, decided,
      // left to do), with everything said folded away under it. What she remembers of it is the summing up.
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const lines = (Array.isArray(body.lines) ? body.lines : []).slice(-200)
        .map((l: { from?: unknown; text?: unknown }) => ({ from: l?.from === "ai" ? "ai" as const : "me" as const, text: typeof l?.text === "string" ? l.text.replace(/\s+/g, " ").trim().slice(0, 2000) : "" }))
        .filter((l: { text: string }) => l.text) as { from: "me" | "ai"; text: string }[];
      if (!lines.length) return Response.json({ ok: true, assistant: a });
      const ms = Math.max(0, Math.min(6 * 3600_000, Number(body.ms) || 0));
      const since = Date.now() - ms - 5000;
      const did = a.chat.filter((l) => l.from === "ai" && !l.call && l.at >= since && l.text).map((l) => `- ${l.text.replace(/\s+/g, " ").slice(0, 400)}`)
        .concat((a.pending ?? []).filter((p) => p.at >= since).map((p) => `- Asked their OK to: ${p.title}. ${p.state === "done" ? "They said yes; it's done." : p.state === "declined" ? "Not done (they said no, or it was let go)." : "Still waiting for their OK."}`));
      const line: ChatLine = { from: "ai", text: "", at: Date.now(), voice: true, call: { lines, ms, summing: true } };
      a.chat.push(line);
      save();
      void sumUpCall(t, a.name, line, did).finally(() => { if (line.call) line.call.summing = undefined; save(); });
      return Response.json({ ok: true, assistant: a });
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
    case "page": {
      // A picture of their screen as they asked (for look_at_page): kept in memory, a little while, never saved.
      const m = typeof body.data === "string" ? /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(body.data) : null;
      if (!m || m[2].length > 3_000_000) return Response.json({ ok: false, error: "That isn't a picture" }, { status: 400 });
      keepShot(t.id, Buffer.from(m[2], "base64"), m[1], typeof body.what === "string" ? body.what.slice(0, 300) : "");
      return Response.json({ ok: true });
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
    case "notebook": {
      // The teacher writes in her Notebook: a line of what she knows about them, or a note of know-how, changed or added.
      // (A line she learned on her own that they change is theirs from then on: lib/style leaves it as they left it.)
      if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
      const { ABOUT_LIMIT, KNOW_MAX, KNOW_CHARS, size } = await import("@/lib/assistantmind");
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) return Response.json({ ok: false, error: "Write something first" }, { status: 400 });
      if (body.kind === "about") {
        const line = text.replace(/\s+/g, " ").slice(0, 400);
        const x = body.item ? a.about?.find((y) => y.id === body.item) : undefined;
        if (body.item && !x) return Response.json({ ok: false, error: "That line isn’t there any more" }, { status: 404 });
        const after = size(a.about) - (x?.text.length ?? -1) + line.length;
        // (Full: a change that doesn't make it longer is still fine.)
        if (after > ABOUT_LIMIT && after > size(a.about)) return Response.json({ ok: false, error: `${a.name}’s page about you is full. Take a line away first.` }, { status: 400 });
        if (x) { x.text = line; x.at = Date.now(); } else (a.about ??= []).push({ id: uid("ab-"), text: line, at: Date.now() });
      } else if (body.kind === "know") {
        const title = (typeof body.title === "string" ? body.title.trim() : "").replace(/\s+/g, " ").slice(0, 60);
        const k = body.item ? a.know?.find((y) => y.id === body.item) : undefined;
        if (body.item && !k) return Response.json({ ok: false, error: "That note isn’t there any more" }, { status: 404 });
        if (!title) return Response.json({ ok: false, error: "Give it a short name" }, { status: 400 });
        if (k) { k.title = title; k.text = text.slice(0, KNOW_CHARS); k.at = Date.now(); }
        else {
          if ((a.know?.length ?? 0) >= KNOW_MAX) return Response.json({ ok: false, error: `${a.name} keeps ${KNOW_MAX} notes at most. Take one away first.` }, { status: 400 });
          (a.know ??= []).push({ id: uid("kh-"), title, when: title, text: text.slice(0, KNOW_CHARS), at: Date.now() });
        }
      } else return Response.json({ ok: false, error: "Unknown page" }, { status: 400 });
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
