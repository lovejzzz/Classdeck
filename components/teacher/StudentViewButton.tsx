"use client";
import { mapLesson } from "@/lib/mapview";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import { useEffect, useRef, useState } from "react";
import { Avatar, Icon } from "../Icon";
import { DEMO_STUDENT_ID, TEST_STUDENT_ID } from "../student/PreviewBar";

/**
 * "Student View" in the teacher's top bar: a demo student, or any student in the class (each has their own cards, from
 * their own answers). What's done as a demo student is kept until it's started over; as a student it's only a test.
 */
export function StudentViewButton({ courseId, students }: { courseId: string; students: { id: string; name: string; demo?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const demos = students.filter((s) => s.demo);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("pointerdown", away); window.removeEventListener("keydown", esc); };
  }, [open]);
  // (On the week the map is on: Student View opens there.)
  const href = (id: string) => { const l = mapLesson(courseId); return `/learn/${courseId}/${id}?preview=1${l ? `&lesson=${encodeURIComponent(l)}` : ""}`; };
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  async function addDemo() {
    setAdding(true);
    const r = await op<{ ok?: boolean; error?: string; studentId?: string }>(courseId, { op: "addDemoStudent", name: "Demo student" });
    setAdding(false);
    if (r.ok === false || !r.studentId) return void toast(r.error ?? "Couldn’t add a demo student", { icon: "x", tone: "plain" });
    router.push(href(r.studentId));
  }
  return (
    <div ref={box} className="relative">
      <button data-olive="Student View: opens the course as a demo student sees it (to try it; nothing reaches real students)" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" title="Try the course as one of your students"
        className="btn btn-ghost press h-7 gap-1.5 px-2.5 text-[12px]">
        <Icon name="eye" size={13} /> <span className="hidden sm:inline">Student View</span>
      </button>
      {open && (
        <div data-mist role="menu" className="pop absolute right-0 top-9 z-40 w-56 rounded-2xl border border-line bg-white p-2 shadow-[0_20px_50px_-18px_rgba(20,20,18,0.3)]">
          {/* No demo student yet: picking one adds "Demo student" to the class list (so Access, groups and Students see
              it, like any demo student), then opens the course as them. */}
          {!demos.length && (
            <button role="menuitem" disabled={adding} onClick={() => void addDemo()} className="press flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-[13px] font-medium hover:bg-lane">
              <Avatar name="Demo student" size={24} />
              <span className="min-w-0 flex-1 truncate">{adding ? "Adding…" : "Demo student"}</span>
            </button>
          )}
          {demos.map((s) => (
            <Link role="menuitem" key={s.id} href={href(s.id)} className="press flex items-center gap-2.5 rounded-xl px-2 py-2 text-[13px] font-medium hover:bg-lane">
              <Avatar name={s.name} size={24} />
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
            </Link>
          ))}
          {students.some((s) => !s.demo) && <div className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-3">Your class</div>}
          <div className="max-h-64 overflow-auto">
            {students.filter((s) => !s.demo && s.id !== DEMO_STUDENT_ID && s.id !== TEST_STUDENT_ID).map((s) => (
              <Link role="menuitem" key={s.id} href={href(s.id)} className="press flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] hover:bg-lane">
                <Avatar name={s.name} size={24} />
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
