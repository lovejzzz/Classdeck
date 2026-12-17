// When AI feedback fails for a reason only the teacher can fix (their key is out of credit, or isn't accepted), the
// student just doesn't get AI feedback (the card shows none). Olive tells the teacher by email, once a day at most per
// service, what's wrong and where to fix it. Once it's fixed (a key saved or put back in use, or the service answering
// again), Olive asks in the teacher's Inbox whether to give the work that missed out its feedback now.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { db, save, type User } from "./store";
import { mailReady, undeliverable } from "./mail";
import type { AiProvider } from "./aimeta";
import type { Course, Module, Progress } from "./types";

export { aiWhy, teacherFixes, whyLine, type AiWhy } from "./aiwhy";
import { NAMES, aiWhy, teacherFixes, type AiWhy } from "./aiwhy";

type Missed = { course: Course; m: Module; sid: string; p: Progress };
/** Work in the teacher's courses whose AI feedback failed for a reason they fix. */
export function missedFeedback(user: User): Missed[] {
  const d = db(), out: Missed[] = [];
  for (const c of Object.values(d.courses ?? {})) {
    if (!c || c.ownerId !== user.id) continue;
    const cards = new Map(c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).map((m) => [m.id, m]));
    for (const [sid, row] of Object.entries(d.progress[c.id] ?? {})) for (const [mid, p] of Object.entries(row ?? {})) {
      const m = cards.get(mid);
      // (Only work whose feedback would go to a service that works now: a recording still goes to a ChatGPT key that's
      // out of credit, so it waits for that key, rather than being offered and failing again.)
      // (A failure from before this was kept (no reason saved) or over a month old isn't offered, nor work taken back.)
      if (m?.aiFeedback && p?.ai?.state === "error" && p.ai.why && Date.now() - p.ai.at < 30 * 24 * 3600_000 && (p.status === "done" || !!p.handedAt) && teacherFixes(p.ai.why) && !troubled(user, routeOf(user, p))) out.push({ course: c, m, sid, p });
    }
  }
  return out;
}

const DAY = 24 * 3600_000;
/** A failure the teacher must fix: remembered on their account, and Olive emails them (once a day at most per service). */
export function noteTrouble(course: Course, provider: AiProvider, why: AiWhy) {
  if (!teacherFixes(why)) return;
  const owner = course.ownerId ? db().users[course.ownerId] : undefined;
  if (!owner) return;
  const t = ((owner.aiTrouble ??= {})[provider] ??= { why, at: Date.now() });
  t.why = why; t.at = Date.now(); t.fixedAt = undefined;
  if (t.mailedAt && Date.now() - t.mailedAt < DAY) { save(); return; }
  t.mailedAt = Date.now();
  save();
  // (Counted a moment later, once this card's failure is kept too.)
  setTimeout(() => void mailTrouble(owner, provider, why), 1500);
}

/** Olive's email: what's wrong, how much work is waiting, where to fix it. */
export function troubleMail(owner: User, provider: AiProvider, why: AiWhy, waiting: number, origin: string) {
  const name = NAMES[provider];
  const first = owner.firstName || owner.name?.split(" ")[0] || "there";
  const subject = why === "credit" ? `Your ${name} key is out of credit: AI feedback has stopped` : `Your ${name} key wasn’t accepted: AI feedback has stopped`;
  const what = why === "credit" ? `your ${name} key is out of credit (or over its limit)` : `${name} didn’t accept your key`;
  const link = `${origin}/settings#ai`;
  const text = [
    `Hi ${first},`, ``,
    `I couldn’t give AI feedback just now: ${what}.`,
    waiting ? `${waiting} piece${waiting === 1 ? "" : "s"} of work ${waiting === 1 ? "is" : "are"} waiting. Your students still handed in; they just don’t see AI feedback yet.` : `Your students can still hand in; they just won’t see AI feedback until it’s fixed.`,
    ``, `Fix it in Settings → AI: ${link}`,
    `Once it works again, I’ll ask you in your Inbox whether to give the waiting work its feedback.`, ``, `Olive`,
  ].join("\n");
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  const font = `-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f6f6f4"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f6f6f4"><tr><td align="center" style="padding:40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background:#ffffff;border:1px solid #e6e6e3;border-radius:18px">
<tr><td style="padding:30px 32px 0;font:600 17px/1.35 ${font};color:#1b1b1a">🦉 AI feedback has stopped</td></tr>
<tr><td style="padding:14px 32px 0;font:400 15px/1.6 ${font};color:#3f3f3c">Hi ${esc(first)}, I couldn’t give AI feedback just now: ${esc(what)}.</td></tr>
<tr><td style="padding:10px 32px 0;font:400 15px/1.6 ${font};color:#3f3f3c">${waiting ? `<b>${waiting}</b> piece${waiting === 1 ? "" : "s"} of work ${waiting === 1 ? "is" : "are"} waiting. Your students still handed in; they just don’t see AI feedback yet.` : "Your students can still hand in; they just won’t see AI feedback until it’s fixed."}</td></tr>
<tr><td style="padding:20px 32px 0"><a href="${esc(link)}" style="display:inline-block;background:#1b1b1a;color:#ffffff;text-decoration:none;font:600 14px/1 ${font};padding:12px 18px;border-radius:10px">Open Settings → AI</a></td></tr>
<tr><td style="padding:18px 32px 30px;font:400 13px/1.6 ${font};color:#6b6b66">Once it works again, I’ll ask you in your Inbox whether to give the waiting work its feedback. — Olive</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

async function mailTrouble(owner: User, provider: AiProvider, why: AiWhy) {
  const waiting = missedFeedback(owner).length;
  // (No request here: the site's address as set online, else the local server's.)
  const origin = process.env.PUBLIC_URL?.replace(/\/+$/, "") || `http://localhost:${process.env.PORT ?? 3000}`;
  const mail = troubleMail(owner, provider, why, waiting, origin);
  // Not on the live site (or to a test address): kept as a file to look at, never sent.
  if (process.env.NODE_ENV !== "production" || !mailReady() || undeliverable(owner.email)) {
    if (process.env.NODE_ENV === "production") return;
    const dir = path.join(os.tmpdir(), "questhand-mail");
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-ai-trouble-${owner.id}.html`);
    fs.writeFileSync(file, `<!-- To: ${owner.email}\nSubject: ${mail.subject}\n\n${mail.text}\n-->\n${mail.html}`);
    console.log(`[mail] not sent (local): ${mail.subject} → ${owner.email} · ${file}`);
    return;
  }
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [owner.email], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch { /* the Inbox still asks once it's fixed */ }
}

/**
 * The teacher fixed it (a key saved or put in use, or the service answering again): the trouble is forgotten, and if
 * work missed its feedback, Olive asks in their Inbox whether to give it now (once: not again while that's waiting).
 */
export async function troubleFixed(owner: User, provider?: AiProvider | null) {
  // (When Olive last emailed is kept: trouble again soon after doesn't mean another email the same day.)
  // The service that works again is fixed (another one put in use fixes none: the work that would go to it is offered).
  const had = troubled(owner);
  for (const [k, t] of Object.entries(owner.aiTrouble ?? {})) if (t && (provider === undefined || k === provider)) t.fixedAt = Date.now();
  const missed = missedFeedback(owner);
  if (!missed.length) { if (had) save(); return; }
  const { assistantsOf } = await import("./assistants");
  const a = assistantsOf(owner)[0];
  if (!a) return;
  if ((a.pending ?? []).some((x) => x.name === REDO && x.state === "waiting")) { save(); return; }
  const n = missed.length, people = new Set(missed.map((x) => `${x.course.id}:${x.sid}`)).size;
  const id = `pr-${Date.now().toString(36)}`;
  const title = `Give AI feedback on ${n} piece${n === 1 ? "" : "s"} of work`;
  (a.pending ??= []).push({ id, name: REDO, args: {}, title, at: Date.now(), state: "waiting", about: `${people} student${people === 1 ? "" : "s"}`, text: missed.slice(0, 6).map((x) => `${x.m.title}`).join(" · ") });
  (a.chat ??= []).push({ from: "ai", at: Date.now(), job: "AI feedback", proposal: id,
    text: `AI feedback works again. ${people} student${people === 1 ? "" : "s"}’ work (${n} card${n === 1 ? "" : "s"}) didn’t get AI feedback while it wasn’t working. Give them feedback now?` });
  a.unread = (a.unread ?? 0) + 1;
  save();
}

/** The service a piece of work's AI feedback goes to now: a recording to the ChatGPT key (it listens), else the one in use. */
function routeOf(owner: User, p: Progress): AiProvider | undefined {
  const heard = (p.work ?? []).some((w) => w.kind === "audio");
  const chatgpt = owner.ai?.provider === "openai" ? !!owner.ai.key : !!owner.ai?.saved?.openai?.key;
  return heard && chatgpt ? "openai" : (owner.ai?.provider as AiProvider | undefined);
}

/** Whether AI feedback has trouble the teacher hasn't fixed yet (on one service, or any). */
export const troubled = (owner: User, provider?: AiProvider) =>
  Object.entries(owner.aiTrouble ?? {}).some(([p, t]) => !!t && !t.fixedAt && (!provider || p === provider));

/** The name of Olive's offer to redo it (not one of her tools: run here when the teacher says yes). */
export const REDO = "redo_ai_feedback";
/** Give the work that missed out its AI feedback now. */
export async function redoMissed(owner: User): Promise<string> {
  const { startAiFeedback } = await import("./aifeedback");
  const missed = missedFeedback(owner);
  for (const x of missed) startAiFeedback(x.course, x.m, x.sid, x.p);
  save();
  return missed.length ? `Started AI feedback on ${missed.length} piece${missed.length === 1 ? "" : "s"} of work: it lands on their cards as it's ready.` : "Nothing is waiting for AI feedback any more.";
}
