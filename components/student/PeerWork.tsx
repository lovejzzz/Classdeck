"use client";

import { useEffect, useRef, useState } from "react";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import type { Attachment, Comment, Module, PeerNote, PeerWork as PeerWorkT } from "@/lib/types";
import { Edited, Stamp } from "../Stamp";
import { Avatar, Icon } from "../Icon";
import { MediaView } from "../cards/Media";
import { GoogleWhoseContext } from "../cards/GoogleFrame";
import { RichText } from "../RichText";
import { WorkText } from "../CodeBlock";
import { Composer, focusBox, Reply, type Draft, type ThreadCtx } from "../WallBoard";
import { peerPartsToWrite } from "@/lib/peerparts";

/**
 * The feedback on one page (a student's, or a group's), with the answers under each, and a box to add to it. The same
 * for a student and for the teacher, who may also delete any of it.
 */
export function FeedThread({ courseId, m, to, name, notes, me, canStart, onChanged, readOnly, indent }: {
  courseId: string; m: Module;
  /** In a discussion's thread: the replies sit indented under the post, with a line down their left. */
  indent?: boolean;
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
  const comments: Comment[] = notes.map((n) => ({ id: n.id, from: n.by, text: n.text, at: n.at, work: n.work, replyTo: n.replyTo, stale: n.stale, helpful: n.helpful, edited: n.editedAt }));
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
    async edit(c, text) {
      const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "editPeerNote", asTeacher: true, studentId: to, moduleId: m.id, to, noteId: c.id, text });
      if (r.ok === false) { toast(r.error ?? "Couldn’t save it", { icon: "x", tone: "bad" }); return false; }
      await onChanged();
      return true;
    },
    async remove(c) {
      if (!confirm(teacher && c.from === "teacher" ? "Delete your reply (and the replies to it)? If it’s your feedback, the feedback goes too." : c.from === me ? "Delete what you wrote (and the replies to it)?" : "Delete this (and the replies to it) for everyone?")) return;
      const r = await op<{ ok?: boolean; error?: string }>(courseId, { op: "removePeerNote", ...(teacher ? { asTeacher: true, studentId: to } : { studentId: me }), moduleId: m.id, to, noteId: c.id });
      if (r.ok === false) return void toast(r.error ?? "Couldn’t delete it", { icon: "x", tone: "bad" });
      toast("Deleted", { icon: "trash", tone: "plain" });
      onChanged();
    },
  };
  if (!top.length && (!canStart || readOnly)) return null;
  return (
    <div className={indent ? (top.length ? "ml-[34px] mt-2 border-l-2 border-line pl-3" : "ml-[34px] mt-1.5") : "mt-3 border-t border-line pt-3"} role="group" aria-label={indent ? `Replies to ${name}` : name.toLowerCase() === "your" ? "Feedback on your page" : `Feedback on ${name}’s page`}>
      {top.map((c) => <Reply key={c.id} c={c} all={comments} depth={0} ctx={ctx} />)}
      {canStart && !readOnly && (writing
        ? <div ref={focusBox}><Composer compact parts={m.peerPrompts && !teacher ? peerPartsToWrite(m) : undefined} placeholder={`Feedback for ${name}…`} autoFocusLabel={`Feedback for ${name}`} onCancel={() => setWriting(false)}
            onSend={async (text, work) => { const ok = await send(text, work); if (ok) setWriting(false); return ok; }} /></div>
        : <button onClick={() => setWriting(true)} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="message" size={12} /> {indent ? "Reply" : teacher ? "Reply in the discussion" : "Give feedback"}</button>)}
    </div>
  );
}

/** What a student made, as it's shown to others: their words, and anything they added. */
export function PageView({ output, work, rich, edited, whose = "theirs" }: { output?: string; work?: Attachment[]; rich?: boolean; /** Whose Google copies these are, to the one reading. */ whose?: "mine" | "theirs"; /** Changed since it was posted: when. */ edited?: number }) {
  return (
    <>
      {output?.trim() && (rich ? <RichText text={output} className="mt-2 text-[14px] leading-relaxed" /> : <WorkText text={output} className="mt-2 text-[14px] leading-relaxed" />)}
      {!!work?.length && <div className="mt-2 grid gap-2"><GoogleWhoseContext.Provider value={whose}>{work.map((a) => <MediaView key={a.id} a={a} />)}</GoogleWhoseContext.Provider></div>}
      {!output?.trim() && !work?.length && <p className="mt-2 text-[12.5px] text-ink-3">Nothing written.</p>}
      <Edited at={edited} />
    </>
  );
}

/** Classmates' pages on this card, each with the feedback on it and a way to add yours. */
export function PeerWork({ courseId, studentId, m, peers, left, onChanged, thread }: { courseId: string; studentId: string; m: Module; peers: PeerWorkT[]; left?: number; onChanged: () => void;
  /** A discussion: the pages read as posts in a thread, replies indented under each. */
  thread?: boolean }) {
  const comment = m.peers === "comment";
  // A discussion: the posts in front of you are seen (their writers can't change them after).
  const sent = useRef("");
  const key = thread ? peers.map((w) => w.studentId).join() : "";
  useEffect(() => {
    if (!key || sent.current === key) return;
    sent.current = key;
    void op(courseId, { op: "seePosts", studentId, moduleId: m.id, ids: key.split(",") });
  }, [key, courseId, studentId, m.id]);
  return (
    <section className="mt-7 border-t border-line pt-5" aria-label={thread ? "Posts" : "Your classmates’ pages"}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[14px] font-medium">{thread ? <>Posts <span className="font-normal text-ink-3">· {peers.length}</span></> : m.writers === "group" ? "Other groups" : m.peersIn === "group" ? "Your group" : "Your classmates"}</h3>
        {comment && !!m.peerReplies && left !== undefined && (
          <span className={`text-[12.5px] ${left ? "text-[#a0561f]" : "text-ok"}`}>
            {left ? `Give feedback to ${left} more to finish this card` : <><Icon name="check" size={12} className="inline" /> You’ve given enough feedback</>}
          </span>
        )}
      </div>
      {!peers.length && <p className="mt-2 text-[13px] text-ink-3">{m.peersNow ? "No one else has posted yet. What they post shows here." : "No one else has handed in yet. Their work shows here when they do."}</p>}
      <ul className={thread ? "mt-1 divide-y divide-line" : "mt-3 space-y-3"}>
        {peers.map((w) => (
          <li key={w.studentId} className={thread ? "py-4" : "rounded-xl border border-line px-4 py-3"}>
            <div className="flex items-center gap-2"><Avatar name={w.name} size={24} /><span className="text-[13.5px] font-medium">{w.name}</span><Stamp at={w.at} /></div>
            <div className={thread ? "pl-[34px]" : ""}><PageView output={w.output} work={w.work} rich={w.rich} edited={w.edited} /></div>
            {comment && <FeedThread courseId={courseId} m={m} to={w.studentId} name={w.name} notes={w.notes} me={studentId} canStart onChanged={onChanged} indent={thread} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A discussion's opening: what the card says (its Details), pinned at the top of the thread as the teacher's post. */
export function OpeningPost({ children, big }: { children: React.ReactNode; big?: boolean }) {
  return (
    <section className="mt-6 rounded-xl bg-[#f4f2fb] px-4 py-3.5" aria-label="The question">
      <div className="flex items-center gap-2">
        <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-ink text-white"><Icon name="graduation" size={12} /></span>
        <span className="text-[13.5px] font-medium">Your teacher</span>
        <span className="chip h-5 bg-white text-[11px] text-[#4b56a8]">Pinned</span>
      </div>
      <div className={`pl-[32px] [&>*:first-child]:mt-1.5 ${big ? "text-[16px]" : "text-[14px]"}`}>{children}</div>
    </section>
  );
}

/**
 * A discussion where you post first: the others are there, but not shown (only how many, and who) until yours is in, so
 * no one just follows the first answer.
 */
export function PostFirst({ waiting }: { waiting?: { n: number; names: string[] } }) {
  const n = waiting?.n ?? 0;
  return (
    <section className="mt-7 border-t border-line pt-5" aria-label="Posts">
      <h3 className="text-[14px] font-medium">Posts {n > 0 && <span className="font-normal text-ink-3">· {n}</span>}</h3>
      <div className="relative mt-2 overflow-hidden rounded-xl">
        <div aria-hidden="true" className="space-y-4 px-1 py-3 opacity-60 blur-[3px]">
          {[78, 92, 64].map((w, i) => (
            <div key={i} className="flex gap-2.5">
              <span className="h-6 w-6 flex-none rounded-full bg-line-strong" />
              <span className="flex-1 space-y-1.5 pt-1"><span className="block h-2.5 w-24 rounded bg-line-strong" /><span className="block h-2.5 rounded bg-line" style={{ width: `${w}%` }} /><span className="block h-2.5 w-1/2 rounded bg-line" /></span>
            </div>
          ))}
        </div>
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-white/40 text-center">
          {n > 0 && <span className="flex">{waiting!.names.map((x, i) => <span key={i} className={i ? "-ml-1.5 rounded-full ring-2 ring-white" : "rounded-full ring-2 ring-white"}><Avatar name={x} size={26} /></span>)}</span>}
          <span className="text-[14px] font-medium">{n === 0 ? "No one has posted yet" : n === 1 ? "1 classmate has posted" : `${n} classmates have posted`}</span>
          <span className="text-[12.5px] text-ink-3">{n === 0 ? "Post yours: you’ll see theirs as they come in." : "Post yours to see what they wrote."}</span>
        </div>
      </div>
    </section>
  );
}
