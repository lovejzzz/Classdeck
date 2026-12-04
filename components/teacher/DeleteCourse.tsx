"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "@/lib/toast";
import type { Course } from "@/lib/types";

/** What goes with a course, and typing its name to delete it. */
function DeleteForm({ id, title, students, onDone, onCancel }: { id: string; title: string; students: number; onDone: () => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  async function del(e: React.FormEvent) {
    e.preventDefault();
    if (busy || name.trim() !== title) return;
    setBusy(true);
    const r = await fetch("/api/courses", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, confirm: name }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
    setBusy(false);
    if (!r.ok) return toast(r.error, { icon: "x", tone: "bad" });
    toast(`Deleted “${title}”: it’s in your trash for 30 days`, { icon: "trash" });
    onDone();
  }
  return (
    <form onSubmit={del}>
      <p className="text-[13.5px] text-ink-2">It goes from the site for everyone in it, and waits in your trash for 30 days (on your courses page) before it’s deleted for good:</p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[13.5px] text-ink-2">
        <li>every week, lesson and card, also those on Hold</li>
        <li>{students ? `the class list (${students} student${students === 1 ? "" : "s"}), and all their work, scores, feedback and messages` : "the class list, with all work, scores, feedback and messages"}</li>
        <li>every video, recording, picture and file uploaded to it, unless it’s also used somewhere else</li>
      </ul>
      <p className="mt-2 text-[12.5px] text-ink-3">Restored, it’s back as it was; students sign in again.</p>
      <label className="mt-4 grid gap-1 text-[13px] text-ink-2"><span>Type <span className="select-text break-words font-medium text-ink">{title}</span> to confirm</span>
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="off" spellCheck={false} className="field h-10" aria-label="Course name to confirm" />
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn btn-quiet press h-9">Cancel</button>
        <button disabled={busy || name.trim() !== title} className="btn press h-9 bg-bad text-white disabled:opacity-40">{busy ? "Deleting…" : "Delete course"}</button>
      </div>
    </form>
  );
}

/** From the courses page: the same, in a window. */
export function DeleteCourseDialog({ course, onDone, onClose }: { course: { id: string; title: string; students: number }; onDone: () => void; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  return createPortal(
    <div data-delete-course className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-ink/25 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="alertdialog" aria-modal="true" aria-label={`Delete ${course.title}`} className="pop w-full max-w-md rounded-2xl bg-white p-6 shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)]">
        <h2 className="mb-2 text-[18px] font-medium leading-snug">Delete “{course.title}”?</h2>
        <DeleteForm {...course} onDone={onDone} onCancel={onClose} />
      </div>
    </div>, document.body);
}

/** Settings → Delete: the box to delete the course (into the trash for 30 days), open at once: typing its name is the step. */
export function DeleteCourse({ course }: { course: Course }) {
  const router = useRouter();
  return (
    <section className="card border-bad/30 p-6" aria-label="Delete this course">
      <h3 className="text-[15px] font-medium text-bad">Delete this course</h3>
      <p className="mt-1 text-[13px] text-ink-3">Export the course first if you might want its cards again somewhere else.</p>
      <div className="mt-3 max-w-md"><DeleteForm id={course.id} title={course.title} students={course.students.length} onDone={() => router.push("/")} onCancel={() => router.push(`/teach/${course.id}`)} /></div>
    </section>
  );
}
