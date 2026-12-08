"use client";

import { useEffect, useRef } from "react";
import type { Module, ProgressMap, Student } from "@/lib/types";
import { op } from "@/lib/client";
import { RichText } from "../RichText";
import { Avatar, Icon } from "../Icon";
import { Stamp } from "../Stamp";
import { FeedThread, PageView } from "../student/PeerWork";

/**
 * A discussion card's thread, for the teacher: each student's post with its replies, where they can answer too (on the
 * card's Answers, and in Students, where its opening post, the card's own words, shows above it).
 */
export function DiscussionThread({ m, courseId, students, progress, showOpening, onChanged, focus, readOnly, of, under }: {
  m: Module; courseId?: string; students: Student[]; progress?: ProgressMap;
  /** Show the opening post (what the card says, on Details) above the posts, as students see it. */
  showOpening?: boolean;
  onChanged: () => unknown;
  /** Opened from one student's work (Students): their post is marked, and scrolled to. */
  focus?: string;
  readOnly?: boolean;
  /** How many have the card (Students); everyone in the course otherwise. */
  of?: number;
  /** Under the focused student's post: your answer to it (Students), in place of a Reply there. */
  under?: React.ReactNode;
}) {
  const focused = useRef<HTMLLIElement>(null);
  useEffect(() => { focused.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [focus]);
  const nameOf = (id: string) => (id === "teacher" ? "You" : students.find((s) => s.id === id)?.name ?? "A student");
  const posts = students
    .map((st) => ({ st, p: progress?.[st.id]?.[m.id] }))
    .filter((x) => x.p?.status === "done")
    .sort((a, b) => (a.p!.handedAt ?? 0) - (b.p!.handedAt ?? 0));
  // Posts you've had in front of you are seen: their writers can't change them after.
  const unseen = readOnly || !courseId ? "" : posts.filter((x) => !x.p!.seenAt).map((x) => x.st.id).join();
  useEffect(() => {
    if (!unseen || !courseId) return;
    void op(courseId, { op: "seePosts", asTeacher: true, studentId: unseen.split(",")[0], moduleId: m.id, ids: unseen.split(",") });
  }, [unseen, courseId, m.id]);
  return (
    <div>
      {showOpening && m.body.trim() && (
        <div className="rounded-xl bg-[#f4f2fb] px-3.5 pb-3 pt-3">
          <div className="mb-1 flex items-center gap-2">
            <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-ink text-white"><Icon name="graduation" size={12} /></span>
            <span className="text-[13px] font-medium">Your opening post</span>
          </div>
          <RichText text={m.body} className="pl-[32px] text-[14px] leading-relaxed" />
        </div>
      )}
      <div className={`${showOpening ? "mt-5" : ""} flex items-baseline gap-2`}>
        <h4 className="text-[13.5px] font-medium">Posts</h4>
        <span className="text-[12.5px] text-ink-3">{posts.length} of {of ?? students.length} posted</span>
      </div>
      {focus && !posts.some((x) => x.st.id === focus) && (
        <p className="mt-2 rounded-lg bg-lane px-3 py-2 text-[12.5px] text-ink-2">{students.find((x) => x.id === focus)?.name ?? "They"} {m.peersNow ? "hasn’t posted yet." : "hasn’t posted yet, so they don’t see the others’ posts either."}</p>
      )}
      {focus && under && !posts.some((x) => x.st.id === focus) && under}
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
                <FeedThread courseId={courseId} m={m} to={st.id} name={st.name} me="teacher" canStart={!readOnly && !(under && st.id === focus)} readOnly={readOnly} onChanged={onChanged} indent
                  notes={(p!.peerNotes ?? []).map((n) => ({ ...n, name: nameOf(n.by) }))} />
              )}
              {under && st.id === focus && <div className="pl-[34px]">{under}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
