"use client";

import { useState } from "react";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import type { Module, PeerNote, PeerWork as PeerWorkT } from "@/lib/types";
import { Avatar, Icon } from "../Icon";
import { MediaView } from "../cards/Media";
import { RichText } from "../RichText";

/** One comment, with its writer, and a delete for your own. */
function Note({ n, onDelete }: { n: PeerNote; onDelete?: () => void }) {
  return (
    <li className="flex items-start gap-2">
      <Avatar name={n.name ?? "?"} size={22} />
      <span className="min-w-0 flex-1 rounded-xl bg-lane px-2.5 py-1.5 text-[13px] leading-snug">
        <span className="mr-1.5 font-medium">{n.mine ? "You" : n.name}</span>
        <span className="whitespace-pre-wrap">{n.text}</span>
      </span>
      {onDelete && <button onClick={onDelete} aria-label="Delete your comment" className="press mt-1 text-ink-3 hover:text-bad"><Icon name="trash" size={12} /></button>}
    </li>
  );
}

/** Comments classmates left on your own work (cards whose classmates can comment). */
export function NotesOnMine({ notes }: { notes: PeerNote[] }) {
  if (!notes.length) return null;
  return (
    <section className="mt-6" aria-label="Comments on your work">
      <h3 className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-3">Classmates on your work</h3>
      <ul className="mt-2 space-y-1.5">{notes.map((n) => <Note key={n.id} n={n} />)}</ul>
    </section>
  );
}

/**
 * What classmates handed in on this card, once you've handed in yours: each one's work, and (if the teacher allows it)
 * the comments on it and a box to add yours. A card that asks for comments says how many are still to write.
 */
export function PeerWork({ courseId, studentId, m, peers, left, onChanged }: { courseId: string; studentId: string; m: Module; peers: PeerWorkT[]; left?: number; onChanged: () => void }) {
  const comment = m.peers === "comment";
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  async function send(to: string) {
    const text = (drafts[to] ?? "").trim();
    if (!text) return;
    setBusy(to);
    const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "peerNote", studentId, moduleId: m.id, to, text });
    setBusy(null);
    if (r.ok === false) return toast(r.error ?? "Couldn’t post it", { icon: "x", tone: "bad" });
    setDrafts((d) => ({ ...d, [to]: "" }));
    onChanged();
  }
  async function remove(to: string, noteId: string) {
    const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "removePeerNote", studentId, moduleId: m.id, to, noteId });
    if (r.ok === false) return toast(r.error ?? "Couldn’t delete it", { icon: "x", tone: "bad" });
    onChanged();
  }
  return (
    <section className="mt-7 border-t border-line pt-5" aria-label="Your classmates’ work">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[14px] font-medium">Your classmates’ work</h3>
        {comment && !!m.peerReplies && (
          <span className={`text-[12.5px] ${left ? "text-[#a0561f]" : "text-ok"}`}>
            {left ? `Comment on ${left} more classmate${left === 1 ? "" : "s"} to finish this card` : <><Icon name="check" size={12} className="inline" /> You’ve commented on enough classmates</>}
          </span>
        )}
      </div>
      {!peers.length && <p className="mt-2 text-[13px] text-ink-3">No one else has handed in yet. Their work shows here when they do.</p>}
      <ul className="mt-3 space-y-4">
        {peers.map((w) => (
          <li key={w.studentId} className="rounded-xl border border-line px-3.5 py-3">
            <div className="flex items-center gap-2"><Avatar name={w.name} size={24} /><span className="text-[13.5px] font-medium">{w.name}</span></div>
            {w.output && <RichText text={w.output} className="mt-2 text-[13.5px] leading-relaxed" />}
            {!!w.work?.length && <div className="mt-2 grid gap-2">{w.work.map((a) => <MediaView key={a.id} a={a} />)}</div>}
            {!w.output && !w.work?.length && <p className="mt-2 text-[12.5px] text-ink-3">Handed in with nothing written.</p>}
            {comment && (
              <div className="mt-3 border-t border-line pt-2.5">
                {w.notes.length > 0 && <ul className="mb-2 space-y-1.5">{w.notes.map((n) => <Note key={n.id} n={n} onDelete={n.mine ? () => void remove(w.studentId, n.id) : undefined} />)}</ul>}
                <form onSubmit={(e) => { e.preventDefault(); void send(w.studentId); }} className="flex items-end gap-2">
                  <textarea value={drafts[w.studentId] ?? ""} onChange={(e) => setDrafts((d) => ({ ...d, [w.studentId]: e.target.value }))} rows={1} placeholder={`Comment on ${w.name}’s work…`} aria-label={`Comment on ${w.name}’s work`}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(w.studentId); } }}
                    className="field min-h-9 flex-1 resize-none py-1.5 text-[13px]" />
                  <button disabled={busy === w.studentId || !(drafts[w.studentId] ?? "").trim()} className="btn btn-dark press h-9 px-3 text-[12.5px]">Post</button>
                </form>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
