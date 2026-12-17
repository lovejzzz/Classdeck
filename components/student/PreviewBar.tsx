"use client";

import { ask } from "../Confirm";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "../Icon";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import { isDemoStudent } from "@/lib/shared";

/** Student View's blank student (the server's TEST_STUDENT): exists only in the teacher's test. */
export const TEST_STUDENT_ID = "s-test";
/** Student View's demo student (the server's DEMO_STUDENT): in every course, never in the class list; progress is kept. */
export const DEMO_STUDENT_ID = "s-demo";

/**
 * The bar across the top of Student View: who the teacher is testing as, a way to switch to another student (each sees
 * their own cards), start the test over, and go back to teaching. Nothing done here is saved.
 */
export function PreviewBar({ courseId, studentId, students, onReset, board = false, week, weekName }: {
  courseId: string;
  studentId: string;
  students: { id: string; name: string }[];
  /** After the test is started over: read the course again. */
  onReset: () => void;
  /** On the student's board page (keep the switch on the same page). */
  board?: boolean;
  /** The cards of the week on screen: Start over clears only them, so what the student did and chose in other weeks stays,
   *  as it would for them. (Everything starts over with Start all over, beside a demo student in Students.) */
  week?: string[];
  /** That week's name, on the button ("Start over Week 2"). */
  weekName?: string;
}) {
  const wk = weekName || "this week", wks = weekName ? `${weekName}’s` : "this week’s";
  const router = useRouter();
  const demo = studentId === DEMO_STUDENT_ID;
  const go = (id: string) => router.push(`/learn/${courseId}/${id}${board ? "/board" : ""}?preview=1`);
  return (
    <div className="sticky top-0 z-40 border-b border-[#d9c27a] bg-[#fff7dc]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-[13px]">
        <span className="flex items-center gap-1.5 font-medium text-[#7a5a00]"><Icon name="eye" size={14} /><span className="max-sm:sr-only">Student View</span></span>
        <label className="flex items-center gap-1.5 text-ink-2">
          <span className="sr-only sm:not-sr-only">Testing as</span>
          <select value={studentId} onChange={(e) => go(e.target.value)} aria-label="Test as which student"
            className="h-7 max-w-[14rem] rounded-lg border border-[#e3d39c] bg-white px-2 text-[12.5px] text-ink">
            {/* Demo students on the class list (or the one every course has), then the class. */}
            {students.filter((s) => isDemoStudent(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            {(demo || !students.some((s) => isDemoStudent(s.id))) && <option value={DEMO_STUDENT_ID}>Demo student</option>}
            {studentId === TEST_STUDENT_ID && <option value={TEST_STUDENT_ID}>New student</option>}
            {students.some((s) => !isDemoStudent(s.id) && s.id !== TEST_STUDENT_ID && s.id !== DEMO_STUDENT_ID) && (
              <optgroup label="Your class">
                {students.filter((s) => !isDemoStudent(s.id) && s.id !== TEST_STUDENT_ID && s.id !== DEMO_STUDENT_ID).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        <span className="hidden text-[12px] text-[#7a5a00]/80 md:inline">{demo ? "Progress is kept for next time. Never graded; no one is notified." : isDemoStudent(studentId) ? "A demo student: what you do is kept, like a real student’s, and shows in Students." : "Try anything. Nothing here is saved or graded, and no one is notified."}</span>
        <span className="flex-1" />
        <button
          onClick={async () => {
            // Asked first, always: a demo student's work is really cleared; a test is put back to where the student really is.
            const real = isDemoStudent(studentId) || demo;
            if (!(await ask({ title: `Start ${wk} over?`, body: real ? `Their work on ${wks} cards, and the feedback on it, is cleared. Other weeks stay as they are. This can’t be undone.` : `What you tried on ${wks} cards goes, back to this student’s real work. Other weeks stay as they are.`, confirm: `Start over ${wk}`, danger: real }))) return;
            const r = await op(courseId, { op: "endPreview", as: studentId, cards: week ?? [] });
            if (!r.ok) return toast(String(r.error ?? "Couldn’t start over"), { icon: "x", tone: "bad" });
            onReset();
            toast(demo || isDemoStudent(studentId) ? `Started ${wk} over: other weeks are as they were` : `Started ${wk} over: back to where this student really is`, { icon: "reset", tone: "plain" });
          }}
          className="btn btn-quiet press h-7 max-w-[16rem] px-2 text-[12.5px]"
          title={demo || isDemoStudent(studentId) ? `Clear their work on ${wks} cards; other weeks stay. To start the whole course over: Students, beside the demo student` : `Undo what you tried in ${wk}, back to this student's real progress`}
        ><span className="truncate">Start over {wk}</span></button>
        <Link href={`/teach/${courseId}`} className="btn btn-dark press h-7 px-2.5 text-[12.5px]"><Icon name="back" size={12} /> Back<span className="max-sm:hidden">&nbsp;to teaching</span></Link>
      </div>
    </div>
  );
}
