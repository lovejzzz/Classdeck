"use client";

import { useEffect, useRef } from "react";
import type { Module, ProgressMap, Student } from "@/lib/types";
import { RichText } from "../RichText";
import { Avatar, Icon } from "../Icon";
import { Stamp } from "../Stamp";
import { FeedThread, PageView } from "../student/PeerWork";
import { RichBodyEditor } from "./RichBodyEditor";

/**
 * A discussion card's Answers, for the teacher: the thread as the class sees it. Their opening post (pinned at the top
 * for everyone), then each student's post with its replies, where they can answer too.
 */
export function DiscussionThread({ m, courseId, students, progress, onStart, onChanged, focus, readOnly }: {
  m: Module; courseId?: string; students: Student[]; progress?: ProgressMap;
  /** Editing the opening post (on the card); without it, the opening post is shown as students see it. */
  onStart?: (start: string) => void; onChanged: () => unknown;
  /** Opened from one student's work (Students): their post is marked, and scrolled to. */
  focus?: string;
  readOnly?: boolean;
}) {
  const focused = useRef<HTMLLIElement>(null);
  useEffect(() => { focused.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [focus]);
  const nameOf = (id: string) => (id === "teacher" ? "You" : students.find((s) => s.id === id)?.name ?? "A student");
  const posts = students
    .map((st) => ({ st, p: progress?.[st.id]?.[m.id] }))
    .filter((x) => x.p?.status === "done")
    .sort((a, b) => (a.p!.handedAt ?? 0) - (b.p!.handedAt ?? 0));
  return (
    <div>
      {(onStart || m.start?.trim()) && (
        <div className="rounded-xl bg-[#f4f2fb] px-3.5 pb-3 pt-3">
          <div className="mb-2 flex items-center gap-2">
            <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-ink text-white"><Icon name="graduation" size={12} /></span>
            <span className="text-[13px] font-medium">Your opening post</span>
            <span className="text-[12px] text-ink-3">· pinned at the top for everyone</span>
          </div>
          {onStart
            ? <RichBodyEditor key={`${m.id}-start`} value={m.start ?? ""} onChange={onStart} placeholder="The question everyone answers, or how to begin. Students write their own posts under it." label="Your opening post" />
            : <RichText text={m.start ?? ""} className="pl-[32px] text-[14px] leading-relaxed" />}
        </div>
      )}
      <div className="mt-5 flex items-baseline gap-2">
        <h4 className="text-[13.5px] font-medium">Posts</h4>
        <span className="text-[12.5px] text-ink-3">{posts.length} of {students.length} {students.length === 1 ? "student has" : "students have"} posted{m.peersNow ? "" : " · each sees the others once theirs is in"}</span>
      </div>
      {focus && !posts.some((x) => x.st.id === focus) && (
        <p className="mt-2 rounded-lg bg-lane px-3 py-2 text-[12.5px] text-ink-2">{students.find((x) => x.id === focus)?.name ?? "They"} {m.peersNow ? "hasn’t posted yet." : "hasn’t posted yet, so they don’t see the others’ posts either."}</p>
      )}
      {!posts.length ? (
        <div className="mt-3 flex flex-col items-center py-6 text-center">
          <span aria-hidden="true" className="block h-[46px] w-[34px] rounded-[7px] border-[1.5px] border-dashed border-line-strong" />
          <p className="mt-3 text-[13px] text-ink-3">No posts yet. They show here as students post.</p>
        </div>
      ) : (
        <ul className="mt-1 divide-y divide-line">
          {posts.map(({ st, p }) => (
            <li key={st.id} ref={st.id === focus ? focused : undefined} className={st.id === focus ? "-mx-3 my-1 scroll-mt-4 rounded-xl bg-[#fff8df] px-3 py-4 ring-1 ring-[#f0d98a]" : "py-4"}>
              <div className="flex items-center gap-2"><Avatar name={st.name} size={24} /><span className="text-[13.5px] font-medium">{st.name}</span><Stamp at={p!.handedAt} /></div>
              <div className="pl-[34px]"><PageView output={p!.output} work={p!.work} rich edited={p!.editedAt} /></div>
              {courseId && m.peers === "comment" && (
                <FeedThread courseId={courseId} m={m} to={st.id} name={st.name} me="teacher" canStart={!readOnly} readOnly={readOnly} onChanged={onChanged} indent
                  notes={(p!.peerNotes ?? []).map((n) => ({ ...n, name: nameOf(n.by) }))} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
