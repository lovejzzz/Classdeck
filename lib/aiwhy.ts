// Why AI feedback failed, sorted into kinds the page and the teacher can act on (no server code: the page uses it too).
import type { AiProvider } from "./aimeta";

/** Why AI feedback failed, in kinds the teacher and the page can act on. */
export type AiWhy = "credit" | "key" | "time" | "media" | "other";
/** The kinds the teacher fixes (in Settings → AI): Olive writes to them about these, and offers to redo the work. */
export const teacherFixes = (w?: string) => w === "credit" || w === "key";

/** Sort an AI error into a kind (from its quota code, or what it says). */
export function aiWhy(message: string, quota?: string): AiWhy {
  if (quota) return "credit";
  if (/out of credit|over its limit|usage limit|quota|billing|purchase more credits|insufficient/i.test(message)) return "credit";
  if (/didn[’']t accept the key|invalid api key|unauthori[sz]ed|\b401\b/i.test(message)) return "key";
  if (/in time|timed out|took too long|stopped before/i.test(message)) return "time";
  if (/video|watch|upload/i.test(message)) return "media";
  return "other";
}

export const NAMES: Record<AiProvider, string> = { openai: "ChatGPT", anthropic: "Claude", gemini: "Gemini" };
/** One plain line for the teacher (the raw error stays folded under it). */
export function whyLine(why: AiWhy | undefined, provider?: string): string {
  const who = provider && provider in NAMES ? `your ${NAMES[provider as AiProvider]} key` : "your AI key";
  return why === "credit" ? `Olive couldn’t give feedback: ${who} is out of credit or over its limit. Fix it in Settings → AI.`
    : why === "key" ? `Olive couldn’t give feedback: ${who} wasn’t accepted. Check it in Settings → AI.`
    : why === "time" ? "Olive couldn’t give feedback: the AI took too long to answer."
    : why === "media" ? "Olive couldn’t give feedback: the AI couldn’t open this video or file."
    : "Olive couldn’t give feedback this time.";
}

