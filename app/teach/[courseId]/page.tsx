"use client";
import { markCourseSeen } from "@/components/CourseCard";

import { AccountMenu } from "@/components/AccountMenu";
import { plainText } from "@/lib/markdown";
import { ConnectionBanner } from "@/components/ConnectionBanner";
import { MarksContext } from "@/components/Marks";
import { SignInNeeded } from "@/components/SignInNeeded";
import { StudentsPage } from "@/components/teacher/StudentsPage";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { InboxCenter } from "@/components/InboxCenter";
import type { Note } from "@/components/NotificationCenter";
import { Shortcuts } from "@/components/ShortcutHelp";
import { Deck } from "@/components/teacher/Deck";
import { Schedule } from "@/components/teacher/Schedule";
import { Settings } from "@/components/teacher/Settings";
import { InviteStudents } from "@/components/teacher/ShareDialog";
import { LogoMark } from "@/components/Logo";
import { op, setPreview, useConnectors, useCourse } from "@/lib/client";
import { toast } from "@/lib/toast";
import { useUrlState } from "@/lib/urlState";
import type { ClassEvent, Module } from "@/lib/types";
import { reviewsCard } from "@/components/teacher/CardFeedback";
import { openAnswers, reviewableCard } from "@/lib/kinds";
import { dueAt, unchecked } from "@/lib/grading";
import { signupGroupingId } from "@/lib/shared";
import { visibleModules } from "@/lib/profile";
import { treeView } from "@/lib/branching";
import type { Attachment } from "@/lib/types";
import { StudentViewButton } from "@/components/teacher/StudentViewButton";
import { SiteFooter } from "@/components/SiteFooter";
import { ask } from "@/components/Confirm";
import { useAiSetup } from "@/components/teacher/AiSettings";
import { Conversation } from "@/components/MessageThread";

// Map (the course as a card tree) is the default; List is the same cards in rows of weeks.
const TABS = [["map", "Map"], ["students", "Students"], ["schedule", "Schedule"], ["settings", "Settings"]] as const;
type Tab = (typeof TABS)[number][0];

const KIND: Record<ClassEvent["kind"], { icon: string; tint: string }> = {
  done: { icon: "check", tint: "var(--color-ok)" },
  post: { icon: "discuss", tint: "#995293" },
  wrong: { icon: "x", tint: "var(--color-bad)" },
  quiz: { icon: "quiz", tint: "#6a5ac0" },
  tool: { icon: "tool", tint: "var(--color-ink-2)" },
  studio: { icon: "studio", tint: "#ae502f" },
  feedback: { icon: "message", tint: "#367195" },
};

/** The bell's sections for a teacher, each of which can be turned off. */
const TEACHER_SECTIONS = [
  { id: "mentions", label: "Mentions", hint: "@mentions of you in discussions" },
  { id: "handins", label: "Handed in", hint: "Work waiting for your feedback" },
  { id: "discussion", label: "Discussions", hint: "Posts and replies on discussion cards" },
  { id: "progress", label: "Progress", hint: "Cards finished, answers (and wrong ones), quizzes" },
];

function readSeen(key: string) {
  try {
    return Number(localStorage.getItem(key) ?? 0);
  } catch {
    return 0;
  }
}

export default function TeachPage() {
  const { courseId } = useParams<{ courseId: string }>();
  // Opened: not New on Your courses any more.
  useEffect(() => { markCourseSeen(courseId); }, [courseId]);
  // Back from Student View: this is the teacher again, not the student they were testing as.
  if (typeof window !== "undefined") setPreview(null);
  const { state, error, refresh, needAuth, authDetail } = useCourse(courseId, undefined, 3000);
  // A course without a time zone yet takes its teacher's (due dates end at midnight there).
  const noZone = !!state && !state.course.timeZone && !state.course.sample;
  useEffect(() => {
    if (!noZone) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) void op(courseId, { op: "setTimeZone", timeZone: tz }).catch(() => {});
  }, [noZone, courseId]);
  // Their AI (Settings → AI): their assistants in the Inbox answer with it.
  const aiSetup = useAiSetup();
  const { connectors } = useConnectors(courseId);
  // A note left by the page that made this course (what a course file made), said once the course is on screen.
  const loaded = !!state;
  useEffect(() => {
    if (!loaded) return;
    try {
      const key = `questhand:made:${courseId}`;
      const note = sessionStorage.getItem(key);
      if (note) { sessionStorage.removeItem(key); toast(note, { icon: "upload", action: { label: "OK", run: () => {} } }); }
    } catch { /* storage blocked: nothing to say */ }
  }, [loaded, courseId]);
  // The tab lives in the address, so Back returns to the previous tab and a reload stays put.
  const [tabParam, setTabParam] = useUrlState("tab");
  // "class" was its own tab before it joined Students; "plan" (the List) is part of the Map now.
  // Grades is part of Students now (a student's own view), as the class view was before.
  const tab: Tab = tabParam === "class" || tabParam === "grades" ? "students" : TABS.some(([id]) => id === tabParam) ? (tabParam as Tab) : "map";
  // Every tab change is its own Back step, including going back to the map.
  const setTab = (t: Tab) => setTabParam(t === "map" ? null : t, { push: true, drop: ["run", "qr", ...(t === "map" ? [] : ["card"])] });
  const [picked, setPicked] = useState<string | null>(null);
  // The week or lesson whose day was pressed on the map: the Schedule opens on it.
  const [scheduleAt, setScheduleAt] = useState<{ id: string; at: number } | null>(null);
  // The "No students yet" box, closed by the teacher (remembered per course on this device).
  const [hideStart, setHideStart] = useState(() => { try { return typeof window !== "undefined" && localStorage.getItem(`hide-start:${courseId}`) === "1"; } catch { return false; } });
  const [sel, setSel] = useState<{ sid: string; mid: string } | null>(null);
  // Students tab: who is picked in its list ("class" for the whole class, "manage" for the class list and groups).
  const [who, setWho] = useState("class");
  // Opened from a discussion note: the Students tab shows the class page (where the discussion is), not the newest work.
  const [classFirst, setClassFirst] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- only for the next time the Students tab opens
  useEffect(() => { if (tab !== "students") setClassFirst(false); }, [tab]);
  const seenKey = `seen-at:teacher:${courseId}`;
  const [seenAt, setSeenAt] = useState(() => (typeof window === "undefined" ? 0 : readSeen(seenKey)));
  // (When the page opened: a sign-up's due date that has passed is said from then.)
  const [openedAt] = useState(() => Date.now());
  const [inviting, setInviting] = useState(false);
  // The conversation with one student that's open (Students → Message, or a new message in Class activity).
  const [talkingTo, setTalkingTo] = useState<string | null>(null);

  if (needAuth && !state) return <SignInNeeded who="teacher" courseId={courseId} next={`/teach/${courseId}`} detail={authDetail} />;
  if (error && !state) return <p className="p-10 text-center text-ink-2">{error}</p>;
  if (!state) {
    // Nothing for the first moment (most courses arrive by then); only a slow load shows the placeholders.
    return (
      <div className="slow-reveal mx-auto w-full max-w-[100rem] pl-4 pr-4 sm:pl-10 sm:pr-6 py-6">
        <div className="skeleton h-8 w-72" />
        <div className="mt-8 flex gap-3">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-[238px] w-[170px]" />)}</div>
      </div>
    );
  }
  const { course } = state;
  const viewer = state.me?.role === "viewer";
  const lessons = course.weeks.flatMap((w) => w.lessons);
  const lesson = lessons.find((l) => l.id === (picked ?? course.currentLessonId)) ?? lessons[0];
  const studentName = (id: string) => course.students.find((s) => s.id === id)?.name ?? "Student";
  const moduleOf = (mid: string) => {
    for (const l of lessons) {
      const m = l.modules.find((x) => x.id === mid);
      if (m) return { l, m };
    }
  };

  // A student working through quick cards makes a finished note (and a wrong-answer note) per card. Answers and
  // finished cards close together in one lesson are one note per student: "Answered 4 cards · 1 wrong", the misses spelled out.
  // Quizzes, posts and the rest stay notes of their own.
  const RUN = 15 * 60_000;
  const fresh = state.events.filter((e) => e.at > seenAt).sort((a, b) => a.at - b.at);
  const runs: ClassEvent[][] = [];
  const openRun = new Map<string, ClassEvent[]>();
  // Work handed in for the teacher to read (an open answer, a note to the teacher) is never folded into a run.
  const handIn = (e: ClassEvent) => {
    const m = e.kind === "done" ? moduleOf(e.moduleId)?.m : undefined;
    return !!m && reviewableCard(m);
  };
  // Handed in more than once: one note, the latest (it reads what's there now).
  const cardKey = (e: ClassEvent) => `${e.studentId}|${e.moduleId}`;
  const lastIn = new Map<string, ClassEvent>();
  for (const e of fresh) if (handIn(e)) lastIn.set(cardKey(e), e);
  const again = (e: ClassEvent) => state.events.some((x) => x !== e && x.at < e.at && cardKey(x) === cardKey(e) && handIn(x));
  for (const e of fresh) {
    if (handIn(e) && lastIn.get(cardKey(e)) !== e) continue;
    if ((e.kind !== "done" && e.kind !== "wrong") || handIn(e)) { runs.push([e]); continue; }
    // One run per student and lesson: catching up on several lessons stays several notes.
    const key = `${e.studentId}|${moduleOf(e.moduleId)?.l.id ?? ""}`;
    const r = openRun.get(key);
    if (r && e.at - r[r.length - 1].at <= RUN) r.push(e);
    else { const n = [e]; runs.push(n); openRun.set(key, n); }
  }
  const notes: Note[] = runs.map((r) => {
    const e = r[r.length - 1];
    const cards = [...new Set(r.map((x) => x.moduleId))];
    const wrong = r.filter((x) => x.kind === "wrong");
    const one = cards.length === 1;
    // The note opens the first card answered wrong (or the last one done).
    const lead = wrong[0] ?? e;
    const lessonsHit = [...new Set(cards.map((id) => moduleOf(id)?.l.title).filter(Boolean))];
    return {
      id: lead.id,
      at: e.at,
      group: e.studentId,
      groupLabel: studentName(e.studentId),
      source: one ? moduleOf(e.moduleId)?.m.title ?? "" : lessonsHit.length === 1 ? lessonsHit[0]! : `${lessonsHit.length} lessons`,
      // Its section: work handed in, a discussion (a mention of you is a message), or progress (answers, quizzes, done).
      // Work handed in is the Handed in section's for the teachers who give feedback on that card (all of them, unless some are picked).
      cat: r.length === 1 && handIn(e) && reviewsCard(moduleOf(e.moduleId)?.m ?? ({} as Module), state.me?.email) ? "handins" : r.length === 1 && handIn(e) ? "progress" : e.kind === "post" && e.text.startsWith("Waiting for approval") ? "handins" : e.kind === "post" && e.text.startsWith("Mentioned you") ? "mentions" : e.kind === "post" || e.kind === "studio" || e.kind === "feedback" ? "discussion" : "progress",
      icon: KIND[wrong.length ? "wrong" : e.kind].icon,
      tint: KIND[wrong.length ? "wrong" : e.kind].tint,
      title: studentName(e.studentId),
      text: r.length === 1 && handIn(e) ? (() => {
          // What they wrote, so a question to the teacher is read here, not found later.
          const pr = state.progress[e.studentId]?.[e.moduleId];
          // As words: markdown marks and a code block's ```python line left out.
          const said = pr?.output ? plainText(pr.output.replace(/^```[\w+-]*[ \t]*$/gm, "")).replace(/\s+/g, " ").trim() : "";
          const mm = moduleOf(e.moduleId)?.m;
          // What else came with it, said as what it is: a 0:04 recording, a PDF and a photo, a link…
          const made = workWords(pr?.work ?? []);
          // Open answers on a Choices card: how many are left to check.
          const toCheck = mm && openAnswers(mm) ? unchecked(mm, pr).length : 0;
          const what = [said && `“${said.length > 140 ? `${said.slice(0, 140)}…` : said}”`, made, toCheck ? `${toCheck} open answer${toCheck === 1 ? "" : "s"} to check` : ""].filter(Boolean).join(" · ");
          return `${again(e) ? "Handed in again" : "Handed in"}${what ? `: ${what}` : ""}`;
        })()
        : r.length === 1 ? e.text
        : one ? wrong.map((x) => x.text).concat(r.some((x) => x.kind === "done") ? ["Finished"] : []).join(" · ")
        : `Worked through ${cards.length} cards${wrong.length ? ` · ${wrong.length} wrong: ${wrong.map((x) => `${moduleOf(x.moduleId)?.m.title ?? "a card"} (${x.text.replace(/^Q\d+: /, "")})`).join("; ")}` : ""}`,
    };
  }).reverse();
  // Students' messages the teacher hasn't read yet, newest first among the notes.
  const unreadMsgs = (state.nudges ?? []).filter((n) => n.from === "student" && !n.read);
  for (const n of unreadMsgs) notes.push({ id: `msg:${n.id}`, at: n.at, group: n.studentId, groupLabel: studentName(n.studentId), source: "Message", icon: "message", cat: "messages", title: studentName(n.studentId), text: n.text.length > 160 ? `${n.text.slice(0, 160)}…` : n.text });
  // A sign-up whose due date has passed with students still not in a group: the teacher puts them in one (said once,
  // as a note from the due date; it goes when everyone is in a group). Students were reminded by themselves before.
  for (const l of lessons) for (const m of l.modules) {
    if (!m.signup || !m.poll || !m.due || !/^\d{4}-\d{2}-\d{2}$/.test(m.due)) continue;
    const end = dueAt(m.due);
    if (openedAt < end || end + 1000 <= seenAt) continue;
    const gs = course.groupings?.find((g) => g.id === signupGroupingId(m.id));
    const tree = (sid: string) => treeView(course.weeks, state.progress[sid] ?? {});
    // (Demo students count only in a class that has no one else, as elsewhere.)
    const left = course.students.filter((st) => (!st.demo || course.students.every((x) => x.demo)) && !gs?.groups.some((g) => g.studentIds.includes(st.id)) && visibleModules(l, st.id, state.choices?.[st.id], tree(st.id), course).some((x) => x.id === m.id));
    if (!left.length) continue;
    notes.push({ id: `signup-due:${m.id}`, at: end + 1000, group: m.id, groupLabel: m.title, source: m.title, icon: "groups", cat: "handins", title: "Sign-up closed",
      text: `${left.length} student${left.length === 1 ? "" : "s"} didn’t sign up for “${m.title}”. Put them in a group.` });
  }
  notes.sort((a, b) => b.at - a.at);

  return (
    <MarksContext.Provider value={{ courseId, me: "teacher", marks: state.marks ?? [], names: Object.fromEntries(state.course.students.map((s) => [s.id, s.name])), refresh }}>
    <div data-page className="flex-1 overflow-x-clip">
      {courseId !== "demo" && <ConnectionBanner needAuth={needAuth} error={error} signInHref={`/login?next=/teach/${courseId}`} />}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur">
        <div className="mx-auto w-full max-w-[100rem] pl-4 pr-4 sm:pl-10 sm:pr-6 flex h-14 items-center gap-3">
          <Link href="/" className="flex items-center gap-2 text-[13px] font-medium text-ink-2 hover:text-ink">
            <LogoMark size={20} />Questhand
          </Link>
          <span className="text-line-strong">/</span>
          <h1 className="truncate text-[14px] font-medium">{course.title}</h1>
          <span className="flex-1" />
          {!viewer && <StudentViewButton courseId={courseId} students={course.students} />}
          <Shortcuts
            list={[
              { keys: "1", label: "Map", run: () => setTab("map") },
              { keys: "2", label: "Students", run: () => setTab("students") },
              { keys: "3", label: "Schedule", run: () => setTab("schedule") },
              ...(viewer ? [] : [{ keys: "4", label: "Settings", run: () => setTab("settings") }]),
            ]}
          />
          {/* The Inbox: messages (from every course) and this course's notifications. Messages show as conversations, so
              the notes about new messages aren't listed twice. */}
          <InboxCenter
            assistants={!viewer}
            aiConnected={!!aiSetup}
            courseId={courseId}
            courseTitle={state.course.title}
            notes={notes.filter((n) => !n.id.startsWith("msg:"))}
            sections={TEACHER_SECTIONS}
            muteKey="notify-off:teacher:v2"
            defaultOn={["handins"]}
            emptyText="You’re all caught up"
            onClear={() => {
              const now = Date.now();
              try {
                localStorage.setItem(seenKey, String(now));
              } catch {}
              setSeenAt(now);
            }}
            onPick={(n) => {
              if (n.id.startsWith("msg:")) { setTalkingTo(n.group); return; }
              // A sign-up that closed with people left out: its card opens on its Work tab, where they're put in groups. (Loaded
              // anew: the map opens a card from the address only as it loads.)
              // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load, so the map opens the card
              if (n.id.startsWith("signup-due:")) { window.location.href = `/teach/${courseId}?card=${encodeURIComponent(n.id.slice(11))}&cardTab=work`; return; }
              const ev = state.events.find((e) => e.id === n.id);
              const found = ev && moduleOf(ev.moduleId);
              if (!ev || !found) return;
              setPicked(found.l.id);
              setTab("students");
              // A discussion post opens the lesson's class page, where the discussion is (and posts are approved).
              if (ev.kind === "post") { setWho("class"); setSel(null); setClassFirst(true); return; }
              // Handed-in work opens in the Students tab's work view, with the class list beside it.
              setWho("work");
              setSel({ sid: ev.studentId, mid: ev.moduleId });
            }}
          />
          <AccountMenu inboxElsewhere />
          {courseId === "demo" && <button
            onClick={async () => {
              if (!(await ask({ title: "Restore the sample data?", body: "All edits and student work will be cleared.", confirm: "Restore", danger: true }))) return;
              await op(courseId, { op: "reset" });
              setPicked(null);
              setSel(null);
              refresh();
              toast("Sample data restored", { icon: "reset", tone: "plain" });
            }}
            className="btn btn-quiet press h-8 w-8 justify-center px-0"
            aria-label="Restore sample data"
            title="Restore sample data"
          >
            <Icon name="reset" size={15} />
          </button>}
        </div>
      </header>

      <div className="mx-auto w-full max-w-[100rem] pl-4 pr-4 sm:pl-10 sm:pr-6 py-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex max-w-full overflow-x-auto rounded-lg bg-lane p-0.5 [--tab:4.25rem] [scrollbar-width:none] sm:[--tab:5rem]" role="tablist">
            <span
              className="absolute inset-y-0.5 left-0.5 w-[var(--tab)] rounded-md bg-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-transform duration-300 ease-[var(--ease-out)]"
              style={{ transform: `translateX(calc(${TABS.findIndex((t) => t[0] === tab)} * var(--tab)))` }}
            />
            {TABS.filter(([id]) => !(viewer && id === "settings")).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`relative h-7 w-[var(--tab)] flex-none rounded-md text-[13px] transition-colors duration-300 ${tab === id ? "font-medium text-ink" : "text-ink-2 hover:text-ink"}`}
              >
                {label}
                {id === "students" && !!course.waiting?.length && (
                  <span title={`${course.waiting.length} waiting to join`} aria-label={`${course.waiting.length} waiting to join`} className="absolute right-1.5 top-1 h-1.5 w-1.5 rounded-full bg-[#ae502f]" />
                )}
              </button>
            ))}
          </div>

          <span className="flex-1" />
          {/* The Deck puts its undo, redo and save status here, in the row with the tabs. */}
          <div id="deck-status" className="flex items-center" />
          {tab === "students" && !viewer && (
            <button onClick={() => setInviting(true)} className="btn btn-dark press h-8"><Icon name="plus" size={13} /> Invite students</button>
          )}
        </div>

        <main key={tab} className="rise mt-6">
          {viewer && (
            <p className="mb-5 rounded-xl bg-lane px-4 py-2.5 text-[13px] text-ink-2">You can view this course. Only its owner and editors can change it.</p>
          )}
          {course.students.length === 0 && courseId !== "demo" && tab !== "settings" && (tab !== "schedule" || !!course.waiting?.length) && !viewer && (!hideStart || !!course.waiting?.length) && (
            <section aria-label="Getting started" className="card relative mb-6 flex flex-wrap items-center gap-x-6 gap-y-3 p-5 pr-12">
              {!course.waiting?.length && (
                // Closed for this course on this device; anyone waiting to be let in still shows.
                <button onClick={() => { setHideStart(true); try { localStorage.setItem(`hide-start:${courseId}`, "1"); } catch {} }} aria-label="Close" title="Close"
                  className="btn btn-quiet press absolute right-2 top-2 h-8 w-8 justify-center px-0"><Icon name="x" size={14} /></button>
              )}
              <div className="min-w-[14rem] flex-1">
                <h2 className="text-[15px] font-medium">{course.waiting?.length ? `${course.waiting.length} student${course.waiting.length === 1 ? " is" : "s are"} waiting to be let in` : "No students yet"}</h2>
                <p className="mt-1 text-[13px] text-ink-2">{course.waiting?.length ? `${course.waiting.map((w) => w.name).slice(0, 3).join(", ")}${course.waiting.length > 3 ? " and others" : ""} joined with the class code. Let them in or turn them away.` : "Invite students by email, or share the class link or QR code."}</p>
              </div>
              {!viewer && (
                <button onClick={() => setInviting(true)} className="btn btn-dark press h-9">
                  {course.waiting?.length ? <>Review <Icon name="arrow" size={13} /></> : <><Icon name="plus" size={13} /> Invite students</>}
                </button>
              )}
            </section>
          )}
          {/* Someone waiting to join shows on every tab but Settings, not only Students, so nobody is left on the waiting page. */}
          {course.students.length > 0 && !!course.waiting?.length && tab !== "settings" && !viewer && (
            <button onClick={() => setInviting(true)} className="press mb-5 flex w-full items-center gap-2 rounded-xl bg-[#fbf3ee] px-4 py-2.5 text-left text-[13px]">
              <span className="h-2 w-2 rounded-full bg-[#ae502f]" />
              <span className="flex-1"><span className="font-medium">{course.waiting.length === 1 ? `${course.waiting[0].name} is waiting to join.` : `${course.waiting.length} waiting to join: ${course.waiting.map((w) => w.name).slice(0, 3).join(", ")}${course.waiting.length > 3 ? " and others" : ""}.`}</span> Let them in or turn them away.</span>
              <Icon name="arrow" size={13} />
            </button>
          )}
          {tab === "map" && <Deck course={course} readOnly={viewer} onRefresh={refresh} progress={state.progress} choices={state.choices} view="map" me={state.me} held={state.held} onSchedule={(id) => { setScheduleAt({ id, at: Date.now() }); setTab("schedule"); }} />}
          {tab === "schedule" && <Schedule course={course} held={state.held} readOnly={viewer} focus={scheduleAt} onChanged={refresh} />}
          {tab === "students" && lesson && (
            <StudentsPage courseId={courseId} state={state} connectors={connectors} lesson={lesson} setLesson={setPicked} who={who} setWho={setWho} sel={sel} setSel={setSel} classFirst={classFirst}
              readOnly={viewer} onMessage={viewer ? undefined : setTalkingTo} onInvite={() => setInviting(true)} onChanged={refresh} />
          )}
          {tab === "settings" && !viewer && <><Settings course={course} me={state.me} onChanged={refresh} /><SiteFooter /></>}
        </main>
      </div>
    </div>
      {talkingTo && (() => {
        const st = course.students.find((x) => x.id === talkingTo);
        if (!st) return null;
        return (
          <Conversation c={{ course: courseId, me: "teacher", with: st.id, name: st.name, subtitle: `Your student · ${course.title}` }} onClose={() => { setTalkingTo(null); void refresh(); }} onChanged={refresh} />
        );
      })()}
      {inviting && <InviteStudents course={course} me={state.me} onClose={() => setInviting(false)} onChanged={refresh} />}
    </MarksContext.Provider>
  );
}

/** What a student handed in besides writing, in words for the Inbox: "a 0:04 recording", "a PDF and a photo", "3 files". */
function workWords(work: Attachment[]): string {
  if (!work.length) return "";
  if (work.length > 3) return `${work.length} files`;
  const time = (s?: number) => (s ? ` ${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "");
  const one = (a: Attachment) => {
    const ext = (a.name || a.url).match(/\.([a-z0-9]{2,5})(?:$|\?)/i)?.[1]?.toLowerCase();
    if (a.kind === "audio") return `a${time(a.duration)} recording`;
    if (a.kind === "video") return `a${time(a.duration)} video`;
    if (a.kind === "image") return /^drawing/i.test(a.name ?? "") ? "a drawing" : "a photo";
    if (a.kind === "link") return "a link";
    if (ext === "pdf") return "a PDF";
    if (ext && ["doc", "docx"].includes(ext)) return "a Word file";
    if (ext && ["ppt", "pptx", "key"].includes(ext)) return "slides";
    return "a file";
  };
  const words = work.map(one);
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
