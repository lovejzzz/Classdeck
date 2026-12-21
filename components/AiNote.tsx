"use client";

import { aiWhy, teacherFixes, whyLine } from "@/lib/aiwhy";
import { useState } from "react";
import { Icon } from "./Icon";
import { RichText } from "./RichText";
import { AI_LABELS, OLD_AI_LABELS, momentsIn, tidyFeedback } from "@/lib/aiprompt";
import { AssistantFace } from "./AssistantFace";
import { LivePiece } from "./LivePiece";
import { vizPiece } from "@/lib/viz";
import type { Attachment, Progress } from "@/lib/types";

const esc = (l: string) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** The labels at the start of a part, made bold: the usual ones, or a guided card's own. */
const labelsRe = (labels: readonly string[]) => new RegExp(`^(${labels.map(esc).join("|")}):`, "gm");
const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;

/** One line of What you said / How you said it: Keep or Change, what it's about (How you said it: Pace, Pauses…), its
 *  words, and the moments it names (a time right after the colon, or anywhere in it). */
type Line = { verdict?: "Keep" | "Change"; name?: string; text: string; times: number[] };
function lineOf(raw: string): Line {
  const s = raw.replace(/^[-*•]\s*/, "").trim();
  const m = /^\**(Keep|Change)\**\s*(?:[·•|–—-]\s*([^:]{1,40}?))?\s*\**:\s*(.*)$/i.exec(s);
  let text = m ? m[3] : s;
  const verdict = m ? (m[1].toLowerCase() === "keep" ? "Keep" : "Change") : undefined;
  const lead = /^(?:at\s+)?(\d{1,2}):([0-5]\d)(?:\s*(?:[–—-]|to)\s*(\d{1,2}):([0-5]\d))?(?:\s+and\s+[\d:–—-]+)?\s*[,:.·—–-]?\s*/i.exec(text);
  // (A stretch of most of the recording, "0:00–0:39", is no moment to play from.)
  const long = !!lead?.[3] && Number(lead[3]) * 60 + Number(lead[4]) - (Number(lead[1]) * 60 + Number(lead[2])) > 20;
  // (Every moment the lead names: "0:00–0:04 and 0:25–0:33" is two.)
  const first = lead && !long ? momentsIn(lead[0]) : [];
  if (lead) { const rest = text.slice(lead[0].length); text = rest.charAt(0).toUpperCase() + rest.slice(1); }
  const times = [...new Set([...first, ...momentsIn(text)])].slice(0, 3);
  return { verdict, name: m?.[2]?.trim(), text, times };
}

/**
 * Feedback as a coach gives it (0.6.94 on): What you said (the content) and, with a recording or video, How you said
 * it (a first impression, then expression, emphasis, phrasing…), Keep and Change side by side, each moment a ▶ time that
 * plays it from there; then the next step.
 */
function SaidHow({ parts, video, audio }: { parts: { label: string; body: string }[]; video?: string; audio?: string }) {
  const [at, setAt] = useState<{ key: string; t: number } | null>(null);
  const media = video ?? audio;
  const linesOf = (body: string) => body.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const said = parts.find((p) => p.label === "What you said"), how = parts.find((p) => p.label === "How you said it");
  const question = parts.find((p) => p.label === "Your question"), next = parts.find((p) => p.label === "Your next step");
  const others = parts.filter((p) => !["What you said", "How you said it", "Your question", "Your next step"].includes(p.label));
  const howLines = how ? linesOf(how.body) : [];
  // A coach's first impression in one sentence, said by the assistant before anything else (no numbers on top).
  const overall = howLines.map((l) => /^[-*•]?\s*\**Overall\**\s*:\s*(.+)$/i.exec(l)?.[1]).find(Boolean);
  const chip = (key: string, t: number) => {
    const on = at?.key === key && at.t === t;
    return (
      <button key={t} onClick={() => setAt(on ? null : { key, t })} aria-label={`Play your ${video ? "video" : "recording"} from ${clock(t)}`} aria-pressed={on}
        className={`press ml-1 inline-flex h-[22px] translate-y-[-1px] items-center gap-1 rounded-full border px-1.5 align-middle font-mono text-[11px] ${on ? "border-[#4b56a8] bg-[#4b56a8] text-white" : "border-[#d9dcf1] bg-white/80 text-[#4b56a8] hover:border-[#4b56a8]"}`}>
        <Icon name="play" size={8} />{clock(t)}
      </button>
    );
  };
  const item = (key: string, x: Line) => (
    <li key={key} className="border-t border-black/[0.06] pt-2 first:border-0 first:pt-0">
      {x.name && <div className="text-[12px] font-semibold text-ink-2">{x.name}</div>}
      <RichText text={x.text} className="inline [&>p]:inline" />
      {media ? x.times.map((t) => chip(key, t))
        // (Feedback on more than one recording: no one to play from, but the moment it names still shows.)
        : x.times.map((t) => <span key={t} className="ml-1 inline-flex h-[22px] translate-y-[-1px] items-center rounded-full border border-black/[0.08] px-1.5 align-middle font-mono text-[11px] text-ink-2">{clock(t)}</span>)}
      {at?.key === key && media && (video
        ? <video key={at.t} src={`${video}#t=${at.t}`} controls autoPlay playsInline className="mt-2 max-h-[320px] w-full rounded-xl bg-black" />
        : <audio key={at.t} src={audio} controls autoPlay className="mt-2 w-full" onLoadedMetadata={(e) => { e.currentTarget.currentTime = Math.max(0, (at?.t ?? 1) - 1); }} />)}
    </li>
  );
  // Keep and Change side by side (stacked on a phone), so the balance of the two shows at a glance.
  const columns = (section: string, lines: Line[]) => {
    const keep = lines.filter((x) => x.verdict === "Keep"), change = lines.filter((x) => x.verdict === "Change"), plain = lines.filter((x) => !x.verdict);
    const col = (v: "Keep" | "Change", xs: Line[]) => xs.length > 0 && (
      <div className={`rounded-xl px-3 py-2.5 ${v === "Keep" ? "bg-[#eef6f0]" : "bg-[#f8f1e4]"}`}>
        <div className={`mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.07em] ${v === "Keep" ? "text-ok" : "text-warn"}`}>
          <Icon name={v === "Keep" ? "check" : "arrow"} size={11} strokeWidth={2.6} className={v === "Keep" ? "" : "-rotate-45"} />{v}
        </div>
        <ul className="grid gap-2">{xs.map((x) => item(`${section}${lines.indexOf(x)}`, x))}</ul>
      </div>
    );
    return (
      <>
        <div className={`grid items-start gap-2.5 ${keep.length && change.length ? "sm:grid-cols-2" : ""}`}>{col("Keep", keep)}{col("Change", change)}</div>
        {plain.length > 0 && <ul className="mt-2 grid gap-2">{plain.map((x) => item(`${section}${lines.indexOf(x)}`, x))}</ul>}
      </>
    );
  };
  const head = (text: string) => <h4 className="mb-2 mt-4 text-[13px] font-semibold text-ink">{text}</h4>;
  return (
    <div className="mt-2.5 text-[13.5px] leading-relaxed text-ink">
      {overall && (
        <p className="relative mt-3 rounded-2xl bg-white px-3.5 py-2.5 text-[15px] leading-snug text-ink shadow-[0_1px_2px_rgba(30,35,90,.06)]">
          {/* A speech bubble from the assistant's face above. */}
          <span aria-hidden className="absolute -top-[6px] left-[9px] h-3 w-3 rotate-45 bg-white" />
          <span className="relative">{overall}</span>
        </p>
      )}
      {question && <div className="mt-3"><RichText text={`**Your question:** ${question.body}`} /></div>}
      {said && <div>{head("What you said")}{columns("said", linesOf(said.body).map(lineOf))}</div>}
      {how && <div>{head("How you said it")}{columns("how", howLines.filter((l) => !/^[-*•]?\s*\**Overall\**\s*:/i.test(l)).map(lineOf))}</div>}
      {others.map((p) => <div key={p.label} className="mt-3"><RichText text={`**${p.label}:** ${p.body}`} /></div>)}
      {next && (
        <div className="mt-4 rounded-xl border-[1.5px] border-dashed border-[#c9cdea] px-3 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#4b56a8]">Your next step</div>
          <RichText text={next.body} />
        </div>
      )}
    </div>
  );
}

/** The parts of feedback, by label, in order (a part's words run to the next label). */
function partsOf(text: string, names: readonly string[]): { label: string; body: string }[] {
  const re = new RegExp(`^(${names.map(esc).join("|")}):[ \\t]*`, "gm");
  const out: { label: string; body: string }[] = [];
  let m: RegExpExecArray | null, last: { label: string; start: number } | null = null;
  while ((m = re.exec(text))) {
    if (last) out.push({ label: last.label, body: text.slice(last.start, m.index).trim() });
    last = { label: m[1], start: m.index + m[0].length };
  }
  if (last) out.push({ label: last.label, body: text.slice(last.start).trim() });
  return out;
}

/**
 * The feedback, part by part. When the AI watched the student's video, each moment it names shows as a still from
 * that moment under its part; clicking one plays the video from there. The stills come from the video itself in the
 * browser (a media fragment), so nothing is stored and a file kept elsewhere still works. When it listened to their
 * recording, each moment is a ▶ time that plays the recording from just before it.
 */
function Feedback({ text, video, audio, labels }: { text: string; video?: string; audio?: string; labels?: string[] }) {
  const [at, setAt] = useState<number | null>(null);
  const names = labels?.length ? labels : [...new Set([...AI_LABELS, ...OLD_AI_LABELS])];
  const tidy = tidyFeedback(text, names);
  // What you said / How you said it (the usual parts since 0.6.94): as lists. Older feedback, and a card's own parts,
  // as paragraphs.
  const sections = labels?.length ? [] : partsOf(tidy, names);
  if (sections.some((p) => p.label === "What you said" || p.label === "How you said it")) return <SaidHow parts={sections} video={video} audio={audio} />;
  const parts = tidy.split(/\n{2,}/);
  return (
    <div className="mt-2 space-y-2.5 text-[14px] leading-relaxed text-ink">
      {parts.map((part, i) => {
        const times = video || audio ? momentsIn(part) : [];
        return (
          <div key={i}>
            <RichText text={part.replace(labelsRe(names), "**$1:**")} />
            {times.length > 0 && audio && !video && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {times.map((t) => (
                  <button key={t} onClick={() => setAt(at === t ? null : t)} aria-label={`Play your recording from ${clock(t)}`} aria-pressed={at === t}
                    className={`press inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-mono text-[12px] ${at === t ? "border-[#4b56a8] bg-[#4b56a8] text-white" : "border-[#d9dcf1] bg-white text-[#4b56a8] hover:border-[#4b56a8]"}`}>
                    <Icon name="play" size={10} />{clock(t)}
                  </button>
                ))}
              </div>
            )}
            {at !== null && times.includes(at) && audio && !video && (
              <audio key={at} src={audio} controls autoPlay className="mt-2 w-full"
                // From a second before the moment it names (a breath of what led up to it).
                onLoadedMetadata={(e) => { e.currentTarget.currentTime = Math.max(0, at - 1); }} />
            )}
            {times.length > 0 && video && (
              <div className="mt-2 flex flex-wrap gap-2">
                {times.map((t) => (
                  <button key={t} onClick={() => setAt(at === t ? null : t)} aria-label={`Play your video from ${clock(t)}`}
                    className={`group relative overflow-hidden rounded-lg border bg-black ${at === t ? "border-[#4b56a8] ring-2 ring-[#4b56a8]/30" : "border-[#d9dcf1]"}`}>
                    <video src={`${video}#t=${t + 0.3}`} preload="metadata" muted playsInline tabIndex={-1} className="pointer-events-none h-[68px] w-[120px] object-cover" />
                    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-px font-mono text-[10.5px] text-white">{clock(t)}</span>
                    <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/90 text-ink"><Icon name="play" size={12} /></span></span>
                  </button>
                ))}
              </div>
            )}
            {at !== null && times.includes(at) && video && (
              <video key={at} src={`${video}#t=${at}`} controls autoPlay playsInline className="mt-2 max-h-[320px] w-full rounded-xl bg-black" />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** AI feedback on a student's latest hand-in: still coming, the feedback itself, or why there's none. */
export function AiNote({ ai: given, teacher = false, work, again }: { ai: NonNullable<Progress["ai"]>; teacher?: boolean; work?: Attachment[];
  /** The work has changed since: ask the AI to look at it as it is now. */
  again?: () => void }) {
  // Feedback from before the video was kept with it: the last video the student uploaded on the card.
  const video = given.video ?? work?.filter((w) => w.kind === "video" && /^\/api\/upload\//.test(w.url)).pop()?.url;
  // Still "working" after 15 minutes means it stopped (the server restarted midway, say): say so rather than wait forever.
  const [now] = useState(() => Date.now());
  const ai: typeof given = given.state === "working" && now - given.at > 15 * 60_000
    ? { ...given, state: "error", error: "The AI feedback stopped before it finished. Hand it in again to get it.", forStudent: true } : given;
  // It didn't work: the student sees no AI feedback at all (as on a card without it); the teacher hears why in a line.
  // (Except what's for them too: it stopped midway, hand in again; or this is Student View, where it isn't given.)
  if (ai.state === "error" && !teacher && !ai.forStudent) return null;
  return (
    <section aria-label="AI feedback" className="mt-6 rounded-2xl border border-[#d9dcf1] bg-[#f6f7fd] px-4 py-3.5">
      <div className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.08em] text-[#4b56a8]">
        {ai.by ? <AssistantFace face={ai.by.face} size={22} /> : <Icon name="sparkles" size={13} />}
        <span className="flex-1">{ai.by ? <span className="normal-case tracking-normal text-[13px] text-ink">{ai.by.name} <span className="font-normal text-ink-3">· AI feedback</span></span> : "AI feedback"}</span>
        {/* Which model wrote it matters to the teacher (their key, their choice), not to the student. */}
        {teacher && ai.model && <span className="font-mono text-[10.5px] normal-case tracking-normal text-ink-3">{ai.model}{ai.watched ? " · watched the video" : ai.heard ? " · listened to the recording" : ""}</span>}
      </div>
      {ai.state === "working" ? (
        <p className="mt-2 flex items-center gap-2 text-[13.5px] text-ink-2" role="status">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#4b56a8]" />
          {ai.watched ? "Watching your video…" : ai.heard ? "Listening to your recording…" : "Reading your work…"}
        </p>
      ) : ai.state === "done" && ai.text ? (
        <>
          <Feedback text={ai.text} video={ai.watched ? video : undefined} audio={ai.heard} labels={ai.labels} />
          {/* A picture of the student's own work, when one shows it better than words. */}
          {ai.viz && <LivePiece html={vizPiece(ai.viz).html} title={ai.viz.title} className="mt-3" />}
        </>
      ) : (
        <div className="mt-2 text-[13px] text-ink-2">
          {/* (A word meant for the student too is said as it is: plain, nothing to unfold.) */}
          {ai.forStudent && ai.error ? ai.error : whyLine(ai.why ?? aiWhy(ai.error ?? ""), ai.provider)}
          {teacher && teacherFixes(ai.why ?? aiWhy(ai.error ?? "")) && <span className="text-ink-3"> Olive has emailed you, and will offer to redo it once it works.</span>}
          {ai.error && !ai.forStudent && <details className="mt-1.5 text-[12px] text-ink-3"><summary className="cursor-pointer select-none">Details</summary><p className="mt-1 whitespace-pre-wrap break-words font-mono text-[11px]">{ai.error.replace(/\u001b\[[0-9;]*m|\[[0-9;]*m/g, "")}</p></details>}
        </div>
      )}
      {again && <button onClick={again} className="btn btn-ghost press mt-2.5 h-8 px-3 text-[12.5px]"><Icon name="sparkles" size={12} /> Get feedback on this version</button>}
      {!teacher && ai.state === "done" && <p className="mt-2 text-[11.5px] text-ink-3">From AI. Your teacher sees your work too.</p>}
    </section>
  );
}
