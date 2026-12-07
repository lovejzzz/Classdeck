"use client";
// zoom-safe: drawn into <body> (not zoomed); its tilt is the pointer as a fraction of the card. (See lib/zoom.ts.)

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Module } from "@/lib/types";
import type { Proposal } from "@/lib/assistants";
import { CARD_SIZE } from "@/lib/cards";
import { faceLabel } from "@/lib/kinds";
import { suitOfCard } from "@/lib/ui";
import { CardFace } from "../cards/CardFace";
import { Icon } from "../Icon";
import { RichText } from "../RichText";
import { CardShow } from "../CardShow";

/** The card face drawn at full size, shown at this share of it (so it is exactly the card, small). */
const SCALE = 0.62;
const { w: W, h: H } = CARD_SIZE.comfortable;

/** A draft's cards as they sit in a lesson: the ones at the top (a group's own cards come with the group). */
function topOf(cards: Module[]) {
  const inner = new Set(cards.flatMap((m) => m.members ?? []));
  return cards.filter((m) => !inner.has(m.id));
}
const groupOf = (m: Module, all: Module[]) => (m.members?.length ? all.filter((c) => m.members!.includes(c.id)) : undefined);
const looksOf = (m: Module, all: Module[]) => { const g = groupOf(m, all); return g ? { tints: g.map((c) => suitOfCard(c).tint), count: g.length } : undefined; };

/** One drawn card, small: the real face, leaning toward the pointer; pressed, it opens to be read. */
function Face({ m, all, onOpen, dim = false }: { m: Module; all: Module[]; onOpen: () => void; dim?: boolean }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Open “${m.title}” to read it`} title="Open it"
      className={`group relative block flex-none [perspective:700px] ${dim ? "opacity-45 saturate-50" : ""}`} style={{ width: W * SCALE, height: H * SCALE }}
      onPointerMove={(e) => {
        const t = e.currentTarget.querySelector<HTMLElement>("[data-tilt]");
        if (!t || e.pointerType !== "mouse") return;
        const r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        t.style.transform = `rotateX(${-y * 14}deg) rotateY(${x * 14}deg) translateY(-3px) scale(1.04)`;
      }}
      onPointerLeave={(e) => { const t = e.currentTarget.querySelector<HTMLElement>("[data-tilt]"); if (t) t.style.transform = ""; }}>
      <span data-tilt className="relative block h-full w-full overflow-hidden rounded-[10px] shadow-[0_10px_22px_-12px_rgba(20,20,18,0.55)] transition-transform duration-300 ease-[var(--ease-spring)]">
        <span className="absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${SCALE})` }}><CardFace m={m} group={looksOf(m, all)} /></span>
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-gradient-to-t from-ink/70 to-transparent pb-1.5 pt-5 text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"><Icon name="eye" size={11} /> Open</span>
      </span>
    </button>
  );
}

/** What's on a card, as its students get it: the words, the questions (with what's right, for the teacher), and the rest. */
function Inside({ m, all }: { m: Module; all: Module[] }) {
  const inner = groupOf(m, all);
  const link = m.attachments?.find((a) => a.kind === "link");
  const facts = [m.minutes ? `${m.minutes} min` : "", m.optional ? "Optional" : "", m.grade ? "Graded" : "", m.due ? `Due ${m.due}` : "", m.attempts && m.attempts > 1 ? `${m.attempts} tries` : ""].filter(Boolean);
  return (
    <div className="space-y-4 text-[14px] leading-relaxed">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: suitOfCard(m).tint }}>{faceLabel(m)}{facts.length ? <span className="font-normal normal-case tracking-normal text-ink-3"> · {facts.join(" · ")}</span> : null}</p>
        <h3 className="mt-0.5 text-[19px] font-semibold leading-snug tracking-tight">{m.title}</h3>
      </div>
      {m.body.trim() && <RichText text={m.body} className="text-[14px] leading-[1.7] text-ink-2" />}
      <CardShow m={m} />
      {link && <p className="flex items-center gap-1.5 text-[13px]"><Icon name="link" size={13} className="flex-none text-ink-3" /><a href={link.url} target="_blank" rel="noopener noreferrer" className="truncate text-[#4b56a8] underline underline-offset-2">{link.url}</a></p>}
      {!!m.playlist?.length && (
        <ol className="space-y-1 text-[13px]">{m.playlist.map((v, i) => <li key={v.id} className="flex gap-2"><span className="w-4 flex-none text-right text-ink-3">{i + 1}</span><span className="min-w-0 flex-1 truncate">{v.title}{v.optional ? <span className="text-ink-3"> · optional</span> : null}</span></li>)}</ol>
      )}
      {!!m.questions?.length && (
        <ol className="space-y-3">
          {m.questions.map((q, i) => {
            const right = (k: number) => (q.kind === "multi" ? !!q.answerSet?.includes(k) : q.kind === "order" || q.kind === "open" || q.poll || m.poll ? false : q.answer === k);
            return (
              <li key={q.id} className="rounded-xl border border-line bg-white px-3.5 py-3">
                <p className="font-medium leading-snug">{m.questions!.length > 1 ? <span className="mr-1.5 text-ink-3">{i + 1}.</span> : null}{q.text}</p>
                {q.kind === "open" ? <p className="mt-1.5 text-[12.5px] text-ink-3">They write an answer; you say whether it’s right.</p>
                  : q.kind === "short" ? <p className="mt-1.5 text-[12.5px] text-ink-3">They type an answer{q.accept?.length ? `: ${q.accept.join(" · ")}` : ""}</p>
                  : (
                    <ul className="mt-2 space-y-1">
                      {q.options.map((o, k) => (
                        <li key={k} className={`flex items-start gap-2 rounded-lg px-2 py-1 text-[13.5px] ${right(k) ? "bg-ok/10 font-medium text-ink" : "text-ink-2"}`}>
                          <span className="mt-[3px] grid h-3.5 w-3.5 flex-none place-items-center">{right(k) ? <Icon name="check" size={13} className="text-ok" /> : q.kind === "order" ? <span className="text-[11px] text-ink-3">{k + 1}</span> : <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />}</span>
                          <span className="min-w-0 flex-1">{o}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                {q.kind === "order" && <p className="mt-1.5 text-[12px] text-ink-3">The right order (students get them mixed).</p>}
                {(q.poll || m.poll) && q.kind !== "open" && <p className="mt-1.5 text-[12px] text-ink-3">A vote: no right answer.</p>}
                {q.explain && <p className="mt-2 border-l-2 border-line pl-2.5 text-[12.5px] text-ink-2">{q.explain}</p>}
              </li>
            );
          })}
        </ol>
      )}
      {m.start?.trim() && <div><p className="mb-1 text-[11.5px] font-medium text-ink-3">The page they start from</p><div className="rounded-xl border border-line bg-white px-3.5 py-3"><RichText text={m.start} className="text-[13.5px] leading-relaxed" /></div></div>}
      {!!m.prompts?.length && <div><p className="mb-1 text-[11.5px] font-medium text-ink-3">What they write about</p><ul className="list-disc space-y-1 pl-5 text-[13.5px] marker:text-ink-3">{m.prompts.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
      {!!m.checklist?.length && <div><p className="mb-1 text-[11.5px] font-medium text-ink-3">Checklist</p><ul className="space-y-1 text-[13.5px]">{m.checklist.map((p, i) => <li key={i} className="flex items-start gap-2"><span className="mt-[5px] h-3 w-3 flex-none rounded-[3px] border border-line-strong" />{p}</li>)}</ul></div>}
      {!!m.form?.questions?.length && <div><p className="mb-1 text-[11.5px] font-medium text-ink-3">{m.form.title}</p><ul className="list-disc space-y-1 pl-5 text-[13.5px] marker:text-ink-3">{m.form.questions.map((q) => <li key={q.id}>{q.text}{q.options?.length ? <span className="text-ink-3"> ({q.options.join(" · ")})</span> : null}</li>)}</ul></div>}
      {m.criteria && <p className="rounded-xl bg-lane px-3 py-2 text-[13px] text-ink-2"><span className="font-medium text-ink">Done when: </span>{m.criteria}</p>}
      {/* A group: its own cards, each in full, one under the other. */}
      {inner?.map((c) => <div key={c.id} className="rounded-2xl border border-line bg-[#fbfbf9] px-4 py-3.5"><Inside m={c} all={all} /></div>)}
    </div>
  );
}

/** A drawn card, opened: the card itself beside everything on it, with the same press that places it. */
function DraftView({ m, all, foot, onClose }: { m: Module; all: Module[]; foot: React.ReactNode; onClose: () => void }) {
  const { w, h } = CARD_SIZE.spacious;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [onClose]);
  return createPortal(
    <div data-over-inbox className="fixed inset-0 z-[95] grid place-items-center bg-ink/35 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label={`A card to look at: ${m.title}`}>
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <div className="flex flex-none items-center justify-center bg-[linear-gradient(160deg,#f6f3ff,#fdf2f6_55%,#f1f9ff)] px-8 py-6 md:w-[290px]">
            <div className="overflow-hidden rounded-[14px] shadow-[0_22px_40px_-22px_rgba(20,20,18,0.6)]" style={{ width: w, height: h }}><CardFace m={m} big group={looksOf(m, all)} /></div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5"><Inside m={m} all={all} /></div>
        </div>
        <div className="flex flex-none flex-wrap items-center gap-2 border-t border-line bg-white px-4 py-3">
          {foot}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="btn btn-ghost press h-9 px-3 text-[13px]">Close</button>
        </div>
      </div>
    </div>, document.body);
}

/**
 * Cards an assistant drew for the teacher, under its answer: each the real card, to open and read; then one press puts
 * them in the lesson they're for. A few versions of the same card sit side by side, each with its own press: one is
 * picked, the others go.
 */
export function DraftCards({ prs, by, connected, going, onAnswer }: { prs: Proposal[]; /** Who drew them. */ by: string; connected: boolean; going: string[]; onAnswer: (pr: Proposal, yes: boolean) => void }) {
  const [open, setOpen] = useState<{ pr: string; card: string } | null>(null);
  const versions = prs.length > 1;
  const waiting = prs.filter((x) => x.state === "waiting");
  const placed = prs.find((x) => x.state === "done");
  const lesson = prs[0].lesson ?? "the lesson";
  const busy = prs.some((x) => going.includes(x.id));
  const put = (pr: Proposal, n: number) => (going.includes(pr.id) ? "Putting it there…" : versions ? "Use this one" : `Put ${n === 1 ? "it" : `all ${n}`} in “${lesson}”`);
  const shownPr = open ? prs.find((x) => x.id === open.pr) : undefined;
  const shown = shownPr?.cards?.find((c) => c.id === open?.card);
  return (
    <div className={`rounded-2xl border bg-white px-3.5 py-3 ${waiting.length ? "border-line-strong" : "border-line"}`} role="group" aria-label={`${by} drew ${versions ? "a few versions of a card" : prs[0].title.replace(/^Put /, "").replace(/ in “.*$/, "")}`}>
      <p className="text-[12px] text-ink-3">{versions ? `${prs.length} versions for ${prs[0].about ?? lesson}: open them, and pick one` : <>For <span className="text-ink-2">{prs[0].about ?? lesson}</span></>}</p>
      <div className="mt-2.5 flex flex-wrap items-start gap-x-4 gap-y-3">
        {prs.map((pr) => {
          const all = pr.cards ?? [], top = topOf(all);
          const gone = pr.state === "declined" || (!!placed && pr !== placed);
          return (
            <div key={pr.id} className="flex flex-col items-center gap-2">
              <div className="flex flex-wrap gap-2.5">{top.map((m) => <Face key={m.id} m={m} all={all} dim={gone} onOpen={() => setOpen({ pr: pr.id, card: m.id })} />)}</div>
              {versions && pr.state === "waiting" && <button type="button" disabled={!connected || busy} onClick={() => onAnswer(pr, true)} className="btn btn-dark press h-8 px-3.5 text-[12.5px]">{put(pr, top.length)}</button>}
              {versions && pr.state === "done" && <p className="flex items-center gap-1 text-[12px] text-ink-2"><Icon name="check" size={12} className="text-ok" /> In “{lesson}”{pr.href && <a href={pr.href} className="ml-1 text-[#4b56a8] hover:underline">Open →</a>}</p>}
              {versions && pr.state === "declined" && pr.result && <p className="max-w-[150px] text-center text-[11.5px] text-warn">Didn’t work: {pr.result}</p>}
            </div>
          );
        })}
      </div>
      {!versions && (() => {
        const pr = prs[0], n = topOf(pr.cards ?? []).length;
        return pr.state === "waiting" ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={!connected || busy} onClick={() => onAnswer(pr, true)} className="btn btn-dark press h-8 px-3.5 text-[12.5px]">{put(pr, n)}</button>
            <button type="button" disabled={busy} onClick={() => onAnswer(pr, false)} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Not now</button>
          </div>
        ) : pr.state === "done"
          ? <p className="mt-2.5 flex items-start gap-1.5 text-[12.5px] text-ink-2"><Icon name="check" size={12} className="mt-[3px] flex-none text-ok" /><span>In “{lesson}” now.{pr.href && <a href={pr.href} className="ml-1.5 whitespace-nowrap text-[#4b56a8] hover:underline">Open →</a>}</span></p>
          : <p className={`mt-2.5 text-[12px] ${pr.result ? "text-warn" : "text-ink-3"}`}>{pr.result ? `Didn’t work: ${pr.result}` : pr.replaced ? "Replaced by the newer draft below" : "Not placed"}</p>;
      })()}
      {versions && waiting.length > 0 && !placed && <button type="button" disabled={busy} onClick={() => waiting.forEach((pr) => onAnswer(pr, false))} className="btn btn-ghost press mt-2.5 h-7 px-2.5 text-[12px]">None of these</button>}
      {versions && !waiting.length && !placed && <p className="mt-2 text-[12px] text-ink-3">Not placed</p>}
      {shown && shownPr && (
        <DraftView m={shown} all={shownPr.cards ?? []} onClose={() => setOpen(null)} foot={shownPr.state === "waiting" ? (
          <>
            <button type="button" disabled={!connected || busy} onClick={() => { onAnswer(shownPr, true); setOpen(null); }} className="btn btn-dark press h-9 px-4 text-[13px]">{versions ? `Use this one in “${lesson}”` : put(shownPr, topOf(shownPr.cards ?? []).length)}</button>
            <span className="text-[12px] text-ink-3">Want it different? Tell {by} what to change.</span>
          </>
        ) : <span className="text-[12.5px] text-ink-3">{shownPr.state === "done" ? `In “${lesson}” now.` : "Not placed"}</span>} />
      )}
    </div>
  );
}
