"use client";

import { useState } from "react";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import type { Attachment, Comment, Module, PeerNote, PeerWork as PeerWorkT } from "@/lib/types";
import { Edited, Stamp } from "../Stamp";
import { Avatar, Icon } from "../Icon";
import { MediaView } from "../cards/Media";
import { RichText } from "../RichText";
import { WorkText } from "../CodeBlock";
import { Composer, focusBox, Reply, type Draft, type ThreadCtx } from "../WallBoard";

/**
 * The feedback on one page (a student's, or a group's), with the answers under each, and a box to add to it. The same
 * for a student and for the teacher, who may also delete any of it.
 */
export function FeedThread({ courseId, m, to, name, notes, me, canStart, onChanged, readOnly }: {
  courseId: string; m: Module;
  /** Whose page it is (any student who writes it), and what it's called. */
  to: string; name: string;
  notes: PeerNote[];
  /** Who's looking: a student's id, or "teacher". */
  me: string;
  /** Whether they can give feedback on the page itself (not on their own). */
  canStart: boolean;
  onChanged: () => unknown;
  readOnly?: boolean;
}) {
  const [writing, setWriting] = useState(false);
  const teacher = me === "teacher";
  const comments: Comment[] = notes.map((n) => ({ id: n.id, from: n.by, text: n.text, at: n.at, work: n.work, replyTo: n.replyTo, stale: n.stale, helpful: n.helpful }));
  const names = new Map(notes.map((n) => [n.by, n.name ?? "A classmate"]));
  const top = comments.filter((c) => !c.replyTo || !comments.some((x) => x.id === c.replyTo)).sort((a, b) => a.at - b.at);
  async function send(text: string, work: Draft[], replyTo?: string) {
    const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "peerNote", ...(teacher ? { asTeacher: true, studentId: to } : { studentId: me }), moduleId: m.id, to, text, work, replyTo });
    if (r.ok === false) { toast(r.error ?? "Couldn’t post it", { icon: "x", tone: "bad" }); return false; }
    await onChanged();
    return true;
  }
  const ctx: ThreadCtx = {
    me, teacher: teacher && !readOnly, canReply: !readOnly, 
    // The page's own writer marks feedback helpful.
    structured: !canStart && !teacher, author: !canStart && !teacher ? me : undefined,
    async helpful(c) {
      const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "peerNote", studentId: me, moduleId: m.id, to, helpful: c.id });
      if (r.ok === false) return void toast(r.error ?? "Couldn’t mark it", { icon: "x", tone: "bad" });
      onChanged();
    },
    name: (id) => (id === "teacher" ? "Teacher" : names.get(id) ?? "A classmate"),
    send,
    async remove(c) {
      if (!confirm(c.from === me ? "Delete what you wrote (and the replies to it)?" : "Delete this (and the replies to it) for everyone?")) return;
      const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "removePeerNote", ...(teacher ? { asTeacher: true, studentId: to } : { studentId: me }), moduleId: m.id, to, noteId: c.id });
      if (r.ok === false) return void toast(r.error ?? "Couldn’t delete it", { icon: "x", tone: "bad" });
      toast("Deleted", { icon: "trash", tone: "plain" });
      onChanged();
    },
  };
  if (!top.length && (!canStart || readOnly)) return null;
  return (
    <div className="mt-3 border-t border-line pt-3" role="group" aria-label={`Feedback on ${name}’s page`}>
      {top.map((c) => <Reply key={c.id} c={c} all={comments} depth={0} ctx={ctx} />)}
      {canStart && !readOnly && (writing
        ? <div ref={focusBox}><Composer compact structured={!!m.peerPrompts && !teacher} placeholder={`Feedback for ${name}…`} autoFocusLabel={`Feedback for ${name}`} onCancel={() => setWriting(false)}
            onSend={async (text, work) => { const ok = await send(text, work); if (ok) setWriting(false); return ok; }} /></div>
        : <button onClick={() => setWriting(true)} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="message" size={12} /> {teacher ? "Reply in the discussion" : "Give feedback"}</button>)}
    </div>
  );
}

/** What a student made, as it's shown to others: their words, and anything they added. */
export function PageView({ output, work, rich, edited }: { output?: string; work?: Attachment[]; rich?: boolean; /** Changed since it was posted: when. */ edited?: number }) {
  return (
    <>
      {output?.trim() && (rich ? <RichText text={output} className="mt-2 text-[14px] leading-relaxed" /> : <WorkText text={output} className="mt-2 text-[14px] leading-relaxed" />)}
      {!!work?.length && <div className="mt-2 grid gap-2">{work.map((a) => <MediaView key={a.id} a={a} />)}</div>}
      {!output?.trim() && !work?.length && <p className="mt-2 text-[12.5px] text-ink-3">Nothing written.</p>}
      <Edited at={edited} />
    </>
  );
}

/** Classmates' pages on this card, each with the feedback on it and a way to add yours. */
export function PeerWork({ courseId, studentId, m, peers, left, onChanged }: { courseId: string; studentId: string; m: Module; peers: PeerWorkT[]; left?: number; onChanged: () => void }) {
  const comment = m.peers === "comment";
  return (
    <section className="mt-7 border-t border-line pt-5" aria-label="Your classmates’ pages">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[14px] font-medium">{m.writers === "group" ? "Other groups" : m.peersIn === "group" ? "Your group" : "Your classmates"}</h3>
        {comment && !!m.peerReplies && left !== undefined && (
          <span className={`text-[12.5px] ${left ? "text-[#a0561f]" : "text-ok"}`}>
            {left ? `Give feedback to ${left} more to finish this card` : <><Icon name="check" size={12} className="inline" /> You’ve given enough feedback</>}
          </span>
        )}
      </div>
      {!peers.length && <p className="mt-2 text-[13px] text-ink-3">{m.peersNow ? "No one else has posted yet. What they post shows here." : "No one else has handed in yet. Their work shows here when they do."}</p>}
      <ul className="mt-3 space-y-3">
        {peers.map((w) => (
          <li key={w.studentId} className="rounded-xl border border-line px-4 py-3">
            <div className="flex items-center gap-2"><Avatar name={w.name} size={24} /><span className="text-[13.5px] font-medium">{w.name}</span><Stamp at={w.at} /></div>
            <PageView output={w.output} work={w.work} rich={w.rich} edited={w.edited} />
            {comment && <FeedThread courseId={courseId} m={m} to={w.studentId} name={w.name} notes={w.notes} me={studentId} canStart onChanged={onChanged} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
