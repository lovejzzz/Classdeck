"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteFooter } from "@/components/SiteFooter";
import { useEffect, useRef, useState } from "react";
import { AccountMenu } from "@/components/AccountMenu";
import { InboxCenter } from "@/components/InboxCenter";
import { CourseGrid } from "@/components/CourseGrid";
import { DeleteCourseDialog } from "@/components/teacher/DeleteCourse";
import { CourseTrash } from "@/components/teacher/CourseTrash";
import { toast } from "@/lib/toast";
import { CourseCover } from "@/components/CourseCover";
import type { Course } from "@/lib/types";
import { SignInPanel } from "@/components/SignInPanel";
import { prefetchCourse, useQuery } from "@/lib/client";
import { TemplatePreview, size as tplSize } from "@/components/TemplatePreview";
import type { TemplateInfo } from "@/lib/mytemplates";
import { Icon } from "@/components/Icon";
import { Clearable } from "@/components/Clearable";
import { LogoMark, Wordmark } from "@/components/Logo";
import { CARD_SIZE } from "@/lib/cards";

type CourseTile = { id: string; title: string; subtitle?: string; cover?: Course["cover"]; weeks: number; cards: number; students: number; today?: string | null; toReview?: number; waiting?: number; role?: "owner" | "editor" | "viewer" };
const SIZE = CARD_SIZE.deck;

type Studying = { id: string; title: string; subtitle?: string; cover?: Course["cover"]; studentId: string; teacher: string | null; done?: number; total?: number; waiting?: boolean };

export default function Home() {
  const router = useRouter();
  const query = useQuery();
  // A class link (/?code=…) or the class code on a slide: sign in, then it's ready under As Student.
  const codeParam = (query?.get("code") ?? "").trim().toUpperCase();
  // From the email sent with a template to someone not on Questhand yet: they make an account, and it's in their inbox.
  const sharedParam = query?.get("shared") === "1";
  const [courses, setCourses] = useState<CourseTile[] | null>(null);
  const [studying, setStudying] = useState<Studying[]>([]);
  const [firstRole, setFirstRole] = useState<"teacher" | "student" | null>(null);
  const [unclaimed, setUnclaimed] = useState<{ id: string; title: string; students: number }[]>([]);
  // /?new=<template id> (from a template someone sent): New course opens with it picked.
  const newFrom = query?.get("new") ?? "";
  const [creatingAsked, setCreating] = useState(false);
  const [newClosed, setNewClosed] = useState(false);
  const creating = creatingAsked || (!!newFrom && !newClosed);
  const [joining, setJoining] = useState(false);
  const [me, setMe] = useState<{ kind: string | null; name?: string; courseId?: string; studentId?: string; courseTitle?: string } | null>(null);
  // A teacher's AI is connected (Settings → AI): their assistants in the Inbox can answer.
  const [aiReady, setAiReady] = useState(false);
  useEffect(() => { if (me?.kind === "teacher") fetch("/api/ai").then((r) => (r.ok ? r.json() : null)).then((j) => setAiReady(!!j?.ai?.active)).catch(() => {}); }, [me?.kind]);
  // Hold a course and they come loose: drag them into order, × deletes one (after typing its name).
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState<CourseTile | null>(null);
  // Bumped when a course goes in the trash, so the list of deleted courses looks again.
  const [binned, setBinned] = useState(0);
  useEffect(() => {
    if (!editing || deleting) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setEditing(false);
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest?.("[data-course], [data-toast]")) setEditing(false); };
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", away);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("pointerdown", away); };
  }, [editing, deleting]);
  // One order is saved at a time, so the last one made is the last one kept.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const reorder = (ids: string[]) => {
    saving.current = saving.current.then(() => fetch("/api/courses", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order: ids }), keepalive: true }).then((r) => { if (!r.ok) throw 0; })
      .catch(() => toast("Couldn’t save the order. Check your connection.", { icon: "x", tone: "bad" })));
  };
  const inOrder = <T extends { id: string }>(ids: string[], l: T[]) => ids.flatMap((id) => l.find((c) => c.id === id) ?? []);
  const load = () => {
    fetch("/api/courses").then((r) => r.json()).then((d) => { setCourses(d.courses ?? []); setStudying(d.studying ?? []); setFirstRole(d.firstRole ?? null); setUnclaimed(d.unclaimed ?? []); }).catch(() => setCourses([]));
    fetch("/api/auth").then((r) => r.json()).then(setMe).catch(() => setMe({ kind: null }));
  };
  useEffect(load, []);
  // Waiting to be let into a class: look again every few seconds (and on coming back to the tab), so the course opens
  // up here as soon as the teacher says yes, without reloading.
  const [letIn, setLetIn] = useState<string[]>([]);
  const waitingNow = studying.some((x) => x.waiting);
  useEffect(() => {
    if (!waitingNow) return;
    const again = () => fetch("/api/courses").then((r) => r.json()).then((d) => {
      const next: Studying[] = d.studying ?? [];
      // Let in since the last look: the course is dealt into its place.
      const was = new Set(studying.filter((x) => x.waiting).map((x) => x.id));
      const inNow = next.filter((x) => !x.waiting && was.has(x.id)).map((x) => x.id);
      if (inNow.length) setLetIn((l) => [...l, ...inNow]);
      setStudying(next);
    }).catch(() => {});
    const t = setInterval(again, 8000);
    const back = () => document.visibilityState === "visible" && again();
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [waitingNow, studying]);

  // Until we know who's here, show nothing: otherwise a signed-in person sees the sign-in page flash past.
  if (me === null) return <main className="flex-1" aria-busy="true" />;

  // Everyone signs in. Signed out, the home page is the way in: the name, one line, and signing in or making an account.
  if (me.kind !== "teacher") {
    return (
      <>
      <main className="flex w-full flex-1 flex-col items-center justify-center px-4 py-16">
        <div className="rise"><Wordmark /></div>
        <p className="rise mt-6 max-w-xl text-center text-[clamp(18px,2.6vw,24px)] font-medium leading-snug tracking-tight text-ink" style={{ "--i": 1 } as React.CSSProperties}>
          One course. A different hand for every student.
        </p>
        <div className="rise mt-8 w-full max-w-sm" style={{ "--i": 2 } as React.CSSProperties}>
          <SignInPanel as={codeParam ? "student" : undefined} startMode={codeParam || sharedParam ? "signup" : "login"} onDone={() => window.location.reload()}
            note={sharedParam && !codeParam
              ? <p className="rounded-xl bg-white px-4 py-3 text-[13.5px] text-ink-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">Someone shared a template with you. Make an account with <span className="font-medium text-ink">the email address it was sent to</span> (or sign in with Google using it), and it’s waiting in your inbox.</p>
              : codeParam
              ? <p className="rounded-xl bg-white px-4 py-3 text-[13.5px] text-ink-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">Sign in, or make an account, to join the class with code <span className="font-mono font-medium tracking-[0.15em] text-ink">{codeParam}</span>.</p>
              : <p className="text-center text-[13.5px] text-ink-2">Sign in to your courses, or make an account to start one. Invited to a class? Open the link in your invitation email.</p>} />
          <Link href="/teach/demo" className="mt-6 block text-center text-[12.5px] text-ink-3 hover:text-ink">How to use Questhand →</Link>
          {me.kind === "student" && me.courseId && (
            // A student signed in the old way (before accounts) can still get to their board.
            <Link href={`/learn/${me.courseId}/${me.studentId}`} className="mt-6 flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-[13px] text-ink-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] hover:text-ink">
              <span className="flex-1">Continue as <span className="font-medium text-ink">{me.name}</span> in {me.courseTitle}</span><Icon name="arrow" size={13} />
            </Link>
          )}
        </div>
      </main>
      <SiteFooter />
      </>
    );
  }

  // Signed in: the courses they teach and the ones they're a student in. Whichever way they first came leads.
  const list = courses ?? [];
  const studentFirst = (firstRole ?? (list.length ? "teacher" : studying.length ? "student" : "teacher")) === "student";
  const showStudent = studying.length > 0 || !!codeParam || joining;
  const teacherPart = (
    <section key="t" className="mt-8">
      <h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-ink-3">As Teacher</h2>
      <CourseGrid items={list} editing={editing} setEditing={setEditing} onOrder={(ids) => { setCourses(inOrder(ids, list)); reorder(ids); }}
        canDelete={(c) => c.role === "owner"} onDelete={setDeleting} render={(c) => <CourseCard c={c} />}>
        {courses === null && [0, 1].map((i) => <div key={i} className="skeleton rounded-[14px]" style={{ width: SIZE.w, height: SIZE.h }} />)}
        {courses !== null && (
          <button onClick={() => setCreating(true)} style={{ width: SIZE.w, height: SIZE.h }}
            className="press flex flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-line-strong px-4 text-center text-[13px] text-ink-2 hover:border-ink-3 hover:text-ink">
            <Icon name="plus" size={18} />{list.length ? "New course" : "Make your first course"}
          </button>
        )}
      </CourseGrid>
    </section>
  );
  const studentPart = showStudent ? (
    <section key="s" className="mt-8">
      <h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-ink-3">As Student</h2>
      <CourseGrid items={studying} editing={editing} setEditing={setEditing} onOrder={(ids) => { setStudying(inOrder(ids, studying)); reorder(ids); }} render={(c) => <StudyCard c={c} dealt={letIn.includes(c.id)} />}>
        <JoinTile code={codeParam} onJoined={(r) => { if (r.waiting) load(); else router.push(`/learn/${r.courseId}/${r.studentId}`); }} />
      </CourseGrid>
    </section>
  ) : null;
  return (
    <>
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">
      <header className="flex items-center gap-3">
        <span className="flex items-center gap-2 text-[13px] font-medium text-ink-2"><LogoMark size={20} />Questhand</span>
        <span className="flex-1" />
        {/* The same Inbox as in a course: messages from every course, and (for a teacher) their assistants. */}
        {me?.kind && <InboxCenter notes={[]} sections={[]} muteKey="notify-off:home" courseId="" courseTitle="" onClear={() => {}} assistants={me.kind === "teacher"} aiConnected={aiReady} emptyText="No messages yet" />}
        <AccountMenu inboxElsewhere={!!me?.kind} />
      </header>
      <div className="mt-8 flex items-center gap-3">
        <h1 className="flex-1 text-[26px] font-semibold tracking-tight">Your courses</h1>
        {editing && <button onClick={() => setEditing(false)} className="btn btn-dark press -my-1 h-9 px-4">Done</button>}
      </div>
      {studentFirst ? <>{studentPart}{teacherPart}</> : <>{teacherPart}{studentPart}</>}
      {!showStudent && (
        <button onClick={() => setJoining(true)} className="mt-8 text-[13px] text-ink-2 hover:text-ink">Joining a class as a student? Enter its class code <Icon name="arrow" size={12} className="inline" /></button>
      )}

      <CourseTrash stamp={binned} onRestored={load} />
      {unclaimed.length > 0 && (
        <section className="mt-10">
          <h2 className="text-[13px] font-medium text-ink-2">Courses made before accounts</h2>
          <div className="mt-2 divide-y divide-line rounded-xl border border-line bg-white">
            {unclaimed.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                <span className="min-w-0 flex-1 text-[13.5px]">{c.title} <span className="mono">· {c.students} students</span></span>
                <button onClick={async () => {
                  const r = await fetch("/api/courses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ claim: c.id }) }).then((x) => x.json());
                  if (r.ok) router.push(`/teach/${c.id}`);
                }} className="btn btn-ghost press h-8">Make it mine</button>
              </div>
            ))}
          </div>
        </section>
      )}
      {deleting && <DeleteCourseDialog course={deleting} onClose={() => setDeleting(null)} onDone={() => { const id = deleting.id; setDeleting(null); setEditing(false); setCourses((l) => (l ?? []).filter((c) => c.id !== id)); setBinned((n) => n + 1); }} />}
      {creating && <NewCourse from={newFrom || undefined} onClose={() => { setCreating(false); setNewClosed(true); if (newFrom) router.replace("/"); }} />}
    </main>
    <SiteFooter />
    </>
  );
}

/** A course they're a student in, as a card: opens their board (or says they're waiting to be let in). */
function StudyCard({ c, dealt }: { c: Studying; /** Just let in: dealt into its place. */ dealt?: boolean }) {
  const body = (
    <>
      <span className="pointer-events-none absolute inset-[5px] rounded-[10px] border border-line/70" />
      <span className="relative mx-2.5 mt-2.5 h-[42%] flex-none overflow-hidden rounded-[8px] border border-line/80">
        <CourseCover c={c} />
      </span>
      <span className="relative px-3 pt-2.5 text-[14px] font-medium leading-tight line-clamp-2">{c.title}</span>
      {c.teacher && <span className="relative truncate px-3 pt-0.5 text-[11.5px] text-ink-3">{c.teacher}</span>}
      <span className="flex-1" />
      <span className="relative flex flex-wrap gap-1 px-3 pb-3 text-[11px]">
        {c.waiting ? <span className="chip h-5 bg-warn/10 text-warn">Waiting for your teacher</span> : <span className="chip h-5">{c.done ?? 0}/{c.total ?? 0} cards done</span>}
      </span>
    </>
  );
  const cls = "group relative flex flex-col overflow-hidden rounded-[14px] border border-line bg-white";
  return c.waiting
    ? <div style={{ width: SIZE.w, height: SIZE.h }} className={`${cls} opacity-80`} title="Your teacher needs to let you in">{body}</div>
    : <Link draggable={false} href={`/learn/${c.id}/${c.studentId}`} style={{ width: SIZE.w, height: SIZE.h }} className={`${cls} ${dealt ? "deal-in" : ""} transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-1 hover:shadow-[0_16px_30px_-18px_rgba(20,20,18,0.45)]`}>{body}</Link>;
}

/** Join a class with its code (and passcode, if it has one), as the signed-in account. */
function JoinTile({ code: start, onJoined }: { code: string; onJoined: (r: { courseId: string; studentId: string; waiting?: boolean }) => void }) {
  const [code, setCode] = useState(start);
  const [pass, setPass] = useState("");
  const [needPass, setNeedPass] = useState(false);
  // A classmate already has this name: they choose another one.
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // From a class's link, signed in: that press was the asking. (A passcode, or a name a classmate has, is asked here.)
  const tried = useRef(false);
  useEffect(() => {
    if (!start || tried.current) return;
    tried.current = true;
     
    void join();
  });
  async function join(e?: React.FormEvent) {
    e?.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setError("");
    const r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "joinCode", code, passcode: pass || undefined, name: name?.trim() || undefined }) })
      .then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach Questhand. Check your connection." }));
    setBusy(false);
    if (r.ok) { setCode(""); setName(null); setPass(""); setNeedPass(false); onJoined(r); return; }
    if (r.needPasscode) setNeedPass(true);
    if (r.needName) setName(name ?? r.name ?? "");
    setError(r.error ?? "That didn’t work");
  }
  return (
    <form onSubmit={join} style={{ width: SIZE.w, height: SIZE.h }} className="flex flex-col justify-center gap-2 rounded-[14px] border border-dashed border-line-strong px-4 text-center">
      <span className="text-[13px] font-medium text-ink-2">Join a class</span>
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Class code" aria-label="Class code" autoFocus={!!start}
        className="field h-10 text-center font-mono tracking-[0.2em]" />
      {needPass && <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Passcode" aria-label="Class passcode" className="field h-9 text-center" />}
      {name !== null && <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name in this class" aria-label="Your name in this class" autoFocus className="field h-9 text-center" />}
      <button disabled={busy || !code.trim()} className="btn btn-dark press h-9 justify-center">{busy ? "Joining…" : "Join"}</button>
      {error && <span className="text-[12px] leading-snug text-bad" role="alert">{error}</span>}
    </form>
  );
}

/** A course, as a card the same shape as every other card on the site. */
function CourseCard({ c }: { c: CourseTile }) {
  return (
    // Pointing at it starts loading the course, so it opens drawn rather than as grey placeholders.
    <Link draggable={false} href={`/teach/${c.id}`} style={{ width: SIZE.w, height: SIZE.h }} onPointerEnter={() => prefetchCourse(c.id)} onFocus={() => prefetchCourse(c.id)} onTouchStart={() => prefetchCourse(c.id)}
      className="group relative flex flex-col overflow-hidden rounded-[14px] border border-line bg-white transition-transform duration-300 ease-[var(--ease-spring)] hover:-translate-y-1 hover:shadow-[0_16px_30px_-18px_rgba(20,20,18,0.45)]">
      <span className="pointer-events-none absolute inset-[5px] rounded-[10px] border border-line/70" />
      <span className="relative mx-2.5 mt-2.5 h-[42%] flex-none overflow-hidden rounded-[8px] border border-line/80">
        <CourseCover c={c} />
      </span>
      <span className="relative px-3 pt-2.5 text-[14px] font-medium leading-tight line-clamp-2">{c.title}</span>
      {c.subtitle && <span className="relative truncate px-3 pt-0.5 text-[11.5px] text-ink-3">{c.subtitle}</span>}
      <span className="flex-1" />
      <span className="relative flex flex-wrap gap-1 px-3 pb-3 text-[11px]">
        {!!c.toReview && <span className="chip h-5 bg-[#eef3f7] text-[#3d6f91]">{c.toReview} to review</span>}
        {!!c.waiting && <span className="chip h-5 bg-warn/10 text-warn">{c.waiting} waiting</span>}
        {!c.toReview && !c.waiting && <span className="chip h-5">{c.students ? `${c.students} student${c.students === 1 ? "" : "s"}` : "No students yet"}</span>}
        {c.role && c.role !== "owner" && <span className="chip h-5">{c.role === "viewer" ? "Shared · view" : "Shared · edit"}</span>}
      </span>
    </Link>
  );
}

/** Make a course: a name, and how to start (blank, a course file, or one of their templates). */
function NewCourse({ onClose, from }: { onClose: () => void; from?: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  // How to start: blank, a course file, or one of the teacher's templates ("tpl:<id>").
  const [start, setStart] = useState<string>(from ? `tpl:${from}` : "blank");
  // The teacher's own templates (Settings → Templates), folded under the two starts until wanted.
  const [mine, setMine] = useState<TemplateInfo[]>([]);
  // The window opens once they're known, at its full size (or after a moment, if they're slow to come).
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 1200);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    fetch("/api/templates").then((r) => (r.ok ? r.json() : null)).then((j) => {
      const list: TemplateInfo[] = j?.templates ?? [];
      setMine(list);
      setReady(true);
      // Opened for one template: its name to start from.
      const t = from && list.find((x) => x.id === from);
      if (t) setTitle((v) => v || t.name);
    }).catch(() => setReady(true));
  }, [from]);
  const [showMine, setShowMine] = useState(false);
  const picked = start.startsWith("tpl:") ? mine.find((t) => `tpl:${t.id}` === start) : undefined;
  const startRow = (k: string, label: React.ReactNode, onPick?: () => void) => (
    <label key={k} className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13.5px] transition-colors ${start === k ? "border-ink" : "border-line hover:border-line-strong"}`}>
      <input type="radio" name="start" checked={start === k} onChange={() => { setStart(k); onPick?.(); }} className="accent-[#1b1b1a]" />
      {label}
    </label>
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A course file picked to make the course from: its contents, and a line saying what's in it.
  const [file, setFile] = useState<{ data: unknown; name: string; summary: string; plan?: File } | null>(null);
  async function pick(f: File | undefined) {
    setError("");
    if (!f) return;
    // A course plan (Word, Markdown or text): read into weeks once the course is made.
    if (/\.(docx|md|markdown|txt)$/i.test(f.name)) {
      if (f.size > 8 * 1024 * 1024) { setFile(null); setError("Use a plan under 8 MB."); return; }
      setFile({ data: null, name: f.name, summary: "A course plan: its weeks and lessons become cards, on Hold until you Deal them.", plan: f });
      // Its name: a Markdown plan's "# Title", else the file's name.
      const head = /\.(md|markdown)$/i.test(f.name) ? (await f.text().catch(() => "")).match(/^#\s+(.+)$/m)?.[1].replace(/[*_`]/g, "").trim() : "";
      if (!title.trim()) setTitle((head || f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")).slice(0, 80));
      return;
    }
    if (f.size > 20 * 1024 * 1024) { setFile(null); setError("That file is too big for a course file (20 MB at most)."); return; }
    try {
      const data = JSON.parse(await f.text());
      const weeks = Array.isArray(data?.weeks) ? data.weeks : [];
      if (!weeks.length) throw new Error();
      const lessons = weeks.reduce((n: number, w: { lessons?: unknown[] }) => n + (Array.isArray(w?.lessons) ? w.lessons.length : 0), 0);
      const cards = weeks.reduce((n: number, w: { lessons?: { modules?: { type?: string }[] }[] }) => n + (w?.lessons ?? []).reduce((k, l) => k + (l?.modules ?? []).filter((m) => m?.type !== "group" && (m as { kind?: string })?.kind !== "group").length, 0), 0);
      setFile({ data, name: f.name, summary: `${weeks.length} week${weeks.length === 1 ? "" : "s"} · ${lessons} lesson${lessons === 1 ? "" : "s"} · ${cards} card${cards === 1 ? "" : "s"}` });
      if (!title.trim() && typeof data.title === "string") setTitle(data.title.slice(0, 80));
      if (!subtitle.trim() && typeof data.subtitle === "string") setSubtitle(data.subtitle.slice(0, 120));
    } catch {
      setFile(null);
      setError("That file isn’t a Questhand course file (Settings → Files → Export · Questhand) or a course plan (.docx, .md, .txt).");
    }
  }
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || (start === "file" && !file)) return;
    setBusy(true);
    if (start === "file" && file?.plan) return void fromPlan(file.plan);
    const r = await fetch("/api/courses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(start === "file" ? { title, subtitle, file: file!.data } : picked ? { title, subtitle, template: picked.id } : { title, subtitle, start }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
    // What a file made, and anything that had to change on the way in, said once the course opens.
    if (r.ok && start === "file") { try { sessionStorage.setItem(`questhand:made:${r.id}`, [`Made “${title.trim()}” from ${file!.name}: ${r.cards} card${r.cards === 1 ? "" : "s"}.`, ...(r.notes ?? [])].join(" ")); } catch { /* storage blocked */ } }
    if (r.ok) router.push(`/teach/${r.id}`);
    else { setBusy(false); setError(r.error ?? "That didn’t work"); }
  }
  /** A blank course, then the plan read into it (the same reading as Settings → Files → Import from a document). */
  async function fromPlan(plan: File) {
    const fail = (msg: string) => { setBusy(false); setError(msg); };
    const r = await fetch("/api/courses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, subtitle, start: "blank" }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
    if (!r.ok) return fail(r.error ?? "That didn’t work");
    const fd = new FormData();
    fd.append("file", plan);
    const read = await fetch(`/api/course/${r.id}/import`, { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach the server" }));
    let n = 0;
    if (read.ok) for (const w of read.weeks as { lessons: { modules: unknown[] }[] }[]) {
      const x = await fetch(`/api/course/${r.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "insertWeek", week: w, hold: true }) }).then((y) => y.json()).catch(() => ({ ok: false }));
      if (x.ok) n += w.lessons.reduce((k, l) => k + l.modules.length, 0);
    }
    try {
      sessionStorage.setItem(`questhand:made:${r.id}`, read.ok
        ? `Made “${title.trim()}” from ${plan.name}: ${n} card${n === 1 ? "" : "s"}, on Hold. Look them over, then Deal.`
        : `Made “${title.trim()}”, but ${plan.name} couldn’t be read: ${read.error ?? "try Settings → Files → Import from a document"}.`);
    } catch { /* storage blocked */ }
    router.push(`/teach/${r.id}`);
  }
  if (!ready) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form role="dialog" aria-modal="true" aria-label="New course" onSubmit={create} className="pop max-h-[84vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-6 shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)]">
        <h2 className="text-[20px] font-medium tracking-tight">New course</h2>
        <Clearable><input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Course name" aria-label="Course name" className="field h-11 text-[14px]" /></Clearable>
        <div className="grid gap-1.5">
          {/* Two ways to start, a line each. The teacher's own templates wait folded under them. */}
          {([["blank", "Start blank"], ["file", "From a course file"]] as const).map(([k, label]) => startRow(k, label))}
          {mine.length > 0 && (
            <div className="mt-1 border-t border-line pt-1.5">
              <button type="button" onClick={() => setShowMine((v) => !v)} aria-expanded={showMine || !!picked} className="press flex w-full items-center justify-between px-1 py-1 text-[12.5px] text-ink-3 hover:text-ink">
                Your templates ({mine.length})<Icon name="chevron" size={12} className={`transition-transform ${showMine || picked ? "rotate-180" : "-rotate-90"}`} />
              </button>
              {(showMine || picked) && (
                <div className="mt-1 grid gap-1.5">
                  {mine.map((t) => startRow(`tpl:${t.id}`,
                    <span className="min-w-0 flex-1"><span className="block truncate">{t.name}</span><span className="block truncate text-[11.5px] text-ink-3">{tplSize(t.outline)}</span></span>,
                    () => { if (!title.trim()) setTitle(t.name); }))}
                  {picked && <TemplatePreview t={picked} compact />}
                </div>
              )}
            </div>
          )}
          {start === "file" && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-[13px] hover:border-ink-3">
              <Icon name="upload" size={14} className="flex-none text-ink-2" />
              <span className="min-w-0 flex-1">{file ? <><span className="block truncate font-medium">{file.name}</span><span className="block text-[12px] text-ink-3">{file.summary}</span></> : <span className="text-ink-2">Choose a course file, or a plan (.docx, .md, .txt)…</span>}</span>
              <input type="file" accept="application/json,.json,.docx,.md,.markdown,.txt" aria-label="Course file or plan" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
        </div>
        {error && <p className="text-[13px] text-bad">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn btn-quiet press">Cancel</button>
          <button type="submit" disabled={!title.trim() || busy || (start === "file" && !file)} className="btn btn-dark press">{busy ? "Creating…" : "Create course"}</button>
        </div>
      </form>
    </div>
  );
}
