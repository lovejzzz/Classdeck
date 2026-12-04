"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CardFace } from "@/components/cards/CardFace";
import { CourseCover } from "@/components/CourseCover";
import { Icon } from "@/components/Icon";
import { ask } from "@/components/Confirm";
import { TemplatePreview } from "@/components/TemplatePreview";
import { ShareTemplate } from "@/components/teacher/ShareTemplate";
import { loadLibrary } from "@/components/teacher/NewCardFan";
import { lastPage } from "@/components/LastPage";
import { CARD_SIZE } from "@/lib/cards";
import { faceMeta } from "@/lib/kinds";
import { toast } from "@/lib/toast";
import { size } from "@/lib/templatesize";
import type { TemplateInfo } from "@/lib/mytemplates";
import type { SavedCard } from "@/lib/store";
import type { Lesson, Module } from "@/lib/types";

/** One thing in the Library: a course template, or a saved card, card group or lesson. */
type Item = { key: string; kind: "course"; t: TemplateInfo } | { key: string; kind: "lesson" | "group" | "card"; sc: SavedCard };
const nameOf = (x: Item) => (x.kind === "course" ? x.t.name : x.sc.name);
const atOf = (x: Item) => (x.kind === "course" ? x.t.at : x.sc.at);
const day = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const post = (url: string, method: string, body: object) =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));

/** A card as itself, at any width. */
function Face({ m, w }: { m: Module; w: number }) {
  const { w: W, h: H } = CARD_SIZE.deck, k = w / W;
  return (
    <span className="relative block overflow-hidden rounded-[12px] shadow-[0_8px_18px_-10px_rgba(20,20,18,0.5)]" style={{ width: w, height: Math.round(H * k) }}>
      <span className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${k})` }}><CardFace m={m} /></span>
    </span>
  );
}

/** How an item looks in the grid: a card; a lesson or group as a small stack of its cards; a course as its cover on a stack. */
function Thumb({ x, w = 116 }: { x: Item; w?: number }) {
  const h = Math.round((CARD_SIZE.deck.h * w) / CARD_SIZE.deck.w);
  if (x.kind === "card") return <Face m={x.sc.module as Module} w={w} />;
  const under = x.kind === "course" ? [] : (x.sc.set?.modules ?? []).filter((m) => m.type !== "group").slice(1, 3);
  const badge = x.kind === "course" ? `${x.t.outline.weeks} week${x.t.outline.weeks === 1 ? "" : "s"}` : `${x.kind === "lesson" ? "Lesson" : "Group"} · ${(x.sc.set?.modules ?? []).filter((m) => m.type !== "group").length}`;
  return (
    <span className="relative block" style={{ width: w, height: h }}>
      {x.kind === "course"
        ? [0, 1].map((i) => <span key={i} className="absolute inset-0 rounded-[12px] border border-line bg-white shadow-sm" style={{ transform: `rotate(${i ? 5 : -5}deg) translate(${i ? 5 : -5}px, 2px)` }} />)
        : under.map((m, i) => <span key={i} className="absolute left-0 top-0" style={{ transform: `rotate(${i ? 5 : -5}deg) translate(${i ? 5 : -5}px, 2px)` }}><Face m={m} w={w} /></span>)}
      <span className="absolute left-0 top-0">
        {x.kind === "course" ? (
          <span className="flex flex-col overflow-hidden rounded-[12px] border border-line bg-white shadow-[0_8px_18px_-10px_rgba(20,20,18,0.5)]" style={{ width: w, height: h }}>
            <span className="block h-[46%] flex-none overflow-hidden"><CourseCover c={{ id: x.t.id, title: x.t.name, subtitle: x.t.subtitle, cover: x.t.cover }} /></span>
            <span className="mt-2.5 block text-center text-[8px] font-semibold uppercase tracking-[0.1em] text-ink-3">Course</span>
            <span className="line-clamp-2 block px-2 text-center text-[11.5px] font-semibold leading-tight">{x.t.name}</span>
          </span>
        ) : <Face m={x.sc.module as Module} w={w} />}
      </span>
      <span className="absolute left-1.5 top-1.5 z-10 rounded-full bg-ink/75 px-1.5 py-px text-[9.5px] font-medium text-white">{badge}</span>
    </span>
  );
}

/**
 * The Library: what a teacher keeps to use again, in two parts. Templates (whole courses, from a course's Settings →
 * Save as template) start new courses; Saved cards (cards, and card groups and lessons, starred) go into a lesson.
 * The one picked shows on the right, big enough to read, with what can be done with it.
 */
export default function LibraryPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateInfo[] | null>(null);
  const [cards, setCards] = useState<SavedCard[] | null>(null);
  const [out, setOut] = useState(false);
  const [from, setFrom] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [sharing, setSharing] = useState<TemplateInfo | null>(null);
  const [using, setUsing] = useState(false);
  const [back, setBack] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [t, c] = await Promise.all([
      fetch("/api/templates").then((r) => (r.status === 401 || r.status === 403 ? null : r.json())).catch(() => ({})),
      fetch("/api/library").then((r) => (r.status === 401 || r.status === 403 ? null : r.json())).catch(() => ({})),
    ]);
    if (!t || !c) return setOut(true);
    setTemplates(t.templates ?? []);
    setCards(c.cards ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once, from this tab's history
    setBack(lastPage());
    void load();
  }, [load]);

  const items: Item[] = useMemo(() => [
    ...(templates ?? []).map((t) => ({ key: `t:${t.id}`, kind: "course" as const, t })),
    ...(cards ?? []).map((sc) => ({ key: `c:${sc.id}`, kind: sc.set ? sc.set.kind : ("card" as const), sc })),
  ].sort((a, b) => atOf(b) - atOf(a)), [templates, cards]);
  const savedOnly = items.filter((x): x is Exclude<Item, { kind: "course" }> => x.kind !== "course");
  // Search, and the courses cards came from, only once there are enough to need them.
  const many = savedOnly.length > 12;
  const froms = useMemo(() => {
    const m = new Map<string, { title: string; n: number }>();
    for (const x of items) if (x.kind !== "course" && x.sc.from) { const f = m.get(x.sc.from.course); m.set(x.sc.from.course, { title: x.sc.from.title, n: (f?.n ?? 0) + 1 }); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [items]);
  const match = (x: Item) => !q.trim() || nameOf(x).toLowerCase().includes(q.trim().toLowerCase());
  const shownT = (templates ?? []).filter((t) => !q.trim() || t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const shown = savedOnly.filter((x) => match(x) && (!from || x.sc.from?.course === from));
  const sel = items.find((x) => x.key === picked) ?? null;

  async function rename(x: Item, name: string) {
    setRenaming(false);
    if (!name.trim() || name.trim() === nameOf(x)) return;
    const r = x.kind === "course" ? await post("/api/templates", "POST", { action: "rename", id: x.t.id, name }) : await post("/api/library", "PATCH", { id: x.sc.id, name });
    if (!r.ok) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    toast("Renamed");
    await load();
    void loadLibrary(true);
  }
  async function remove(x: Item) {
    const ok = await ask(x.kind === "course"
      ? { title: `Delete “${x.t.name}”?`, body: "Courses already made from it stay as they are.", confirm: "Delete", danger: true }
      : { title: `Delete “${x.sc.name}” from your Library?`, body: "Copies already in your courses stay as they are.", confirm: "Delete", danger: true });
    if (!ok) return;
    const r = x.kind === "course" ? await post("/api/templates", "POST", { action: "delete", id: x.t.id }) : await post("/api/library", "DELETE", { id: x.sc.id });
    if (!r.ok) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    toast(`Deleted “${nameOf(x)}”`);
    setPicked(null);
    await load();
    void loadLibrary(true);
  }
  async function newCourse(t: TemplateInfo) {
    const r = await post("/api/courses", "POST", { template: t.id, title: t.name });
    if (!r.ok || !r.id) return toast(r.error ?? "Couldn’t make the course", { icon: "x", tone: "bad" });
    router.push(`/teach/${r.id}`);
  }

  if (out) return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16 text-center">
      <h1 className="text-[20px] font-semibold tracking-tight">Sign in to see your Library</h1>
      <Link href="/login?next=%2Flibrary" className="btn btn-dark press mx-auto mt-5 h-9 px-5">Sign in</Link>
    </main>
  );
  const loading = templates === null || cards === null;
  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl flex-1 px-4 py-8">
      <Link href={back ?? "/"} className="inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"><Icon name="back" size={13} /> {back ? "Back" : "Your courses"}</Link>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <h1 className="rise flex-1 text-[24px] font-semibold tracking-tight">Library</h1>
        {many && <label className="relative">
          <span className="sr-only">Search your Library</span>
          <Icon name="search" size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="field h-9 w-56 pl-8 text-[13px]" />
        </label>}
      </div>
      <p className="mt-1 text-[13px] text-ink-2">Templates start new courses. Saved cards go into a lesson.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_268px]">
        <div className="min-w-0">
          {loading ? <div className="skeleton h-64 rounded-2xl" aria-busy="true" /> : <>
          {/* Templates: whole courses, a few at most, each wide with its lessons drawn small. */}
          <section aria-labelledby="lib-templates">
            <h2 id="lib-templates" className="flex items-baseline gap-2 text-[15px] font-semibold">Templates<span className="text-[12.5px] font-normal text-ink-3">{templates!.length}</span></h2>
            {!templates!.length ? (
              <p className="mt-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-[13px] text-ink-2">None yet. To keep a whole course, open its Settings → Course and press Save as template.</p>
            ) : !shownT.length ? <p className="mt-2 text-[13px] text-ink-3">No template matches.</p> : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {shownT.map((t) => { const key = `t:${t.id}`; return (
                  <li key={t.id}>
                    <button onClick={() => { setPicked(key); setRenaming(false); }} aria-pressed={picked === key} aria-label={t.name}
                      className={`press block w-full rounded-xl text-left transition-shadow ${picked === key ? "shadow-[0_0_0_2px_#4b56a8]" : "hover:shadow-[0_6px_16px_-10px_rgba(20,20,18,0.4)]"}`}>
                      <TemplatePreview t={t} rows={3} compact />
                    </button>
                  </li>
                ); })}
              </ul>
            )}
          </section>

          {/* Saved cards: cards, and card groups and lessons drawn as small stacks. */}
          <section aria-labelledby="lib-saved" className="mt-9">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 id="lib-saved" className="flex-1 text-[15px] font-semibold">Saved cards<span className="ml-2 text-[12.5px] font-normal text-ink-3">{savedOnly.length}</span></h2>
              {many && froms.length > 1 && (
                <select value={from ?? ""} onChange={(e) => setFrom(e.target.value || null)} aria-label="From which course" className="field h-8 py-0 text-[12.5px]">
                  <option value="">From any course</option>
                  {froms.map(([id, f]) => <option key={id} value={id}>From {f.title} ({f.n})</option>)}
                </select>
              )}
            </div>
            {!savedOnly.length ? (
              <p className="mt-2 rounded-xl border border-dashed border-line-strong px-4 py-3 text-[13px] text-ink-2">None yet. Open a card and press the star in its corner to save it here.</p>
            ) : !shown.length ? <p className="py-8 text-center text-[13px] text-ink-3">Nothing matches.</p>
            : (
              <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(128px,1fr))] gap-x-4 gap-y-6">
                {shown.map((x) => (
                  <li key={x.key}>
                    <button onClick={() => { setPicked(x.key); setRenaming(false); }} aria-pressed={picked === x.key} aria-label={nameOf(x)}
                      className={`press group flex w-full flex-col items-center rounded-2xl px-1 pb-2 pt-3 ${picked === x.key ? "bg-white shadow-[inset_0_0_0_2px_#4b56a8]" : "hover:bg-white/70"}`}>
                      <span className="transition-transform group-hover:-translate-y-0.5"><Thumb x={x} /></span>
                      <span className="mt-2.5 block w-full truncate px-1 text-center text-[12.5px] font-medium">{nameOf(x)}</span>
                      <span className="block w-full truncate px-1 text-center text-[11px] text-ink-3">{x.kind === "card" ? faceMeta(x.sc.module as Module).name : x.kind === "lesson" ? "Lesson" : x.kind === "group" ? "Card group" : ""}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          </>}
        </div>

        {/* The one picked: big enough to read, and what can be done with it. On narrower screens, a sheet over the page. */}
        {sel && (
          <aside aria-label={nameOf(sel)} className="fixed inset-x-0 bottom-0 z-40 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-line bg-white p-5 shadow-[0_-20px_50px_-20px_rgba(20,20,18,0.35)] lg:sticky lg:top-6 lg:z-auto lg:max-h-none lg:self-start lg:rounded-2xl lg:border lg:shadow-none">
            <div className="flex items-start gap-2">
              {renaming ? (
                <form className="flex flex-1 gap-1.5" onSubmit={(e) => { e.preventDefault(); void rename(sel, String(new FormData(e.currentTarget).get("name") ?? "")); }}>
                  <input name="name" defaultValue={nameOf(sel)} autoFocus aria-label="Name" onKeyDown={(e) => e.key === "Escape" && setRenaming(false)} className="field h-8 min-w-0 flex-1 text-[13px]" />
                  <button className="btn btn-dark press h-8 px-3 text-[12.5px]">Save</button>
                </form>
              ) : <h2 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug">{nameOf(sel)}</h2>}
              <button onClick={() => setPicked(null)} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0 lg:hidden"><Icon name="x" size={14} /></button>
            </div>
            <p className="mt-1 text-[12px] text-ink-3">
              {sel.kind === "course" ? `Course template · ${size(sel.t.outline)}` : `${sel.kind === "card" ? faceMeta(sel.sc.module as Module).name : sel.kind === "lesson" ? "Lesson" : "Card group"}${sel.sc.from ? ` · from ${sel.sc.from.title}` : ""}`} · saved {day(atOf(sel))}
            </p>
            <div className="mt-4 flex justify-center">
              {sel.kind === "course" ? <div className="w-full"><TemplatePreview t={sel.t} rows={8} compact /></div> : <Thumb x={sel} w={176} />}
            </div>
            {sel.kind !== "course" && sel.sc.set && (
              <ol className="mt-4 space-y-1 text-[12.5px] text-ink-2">
                {sel.sc.set.modules.filter((m) => m.type !== "group").map((m, i) => <li key={i} className="flex gap-2"><span className="w-4 flex-none text-right text-ink-3">{i + 1}</span><span className="min-w-0 flex-1 truncate">{m.title || "Untitled card"}</span><span className="text-ink-3">{faceMeta(m).name}</span></li>)}
              </ol>
            )}
            <div className="mt-5 flex flex-wrap gap-1.5">
              {sel.kind === "course"
                ? <button onClick={() => void newCourse(sel.t)} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="plus" size={12} /> New course from it</button>
                : <button onClick={() => setUsing(true)} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="plus" size={12} /> Use in a course…</button>}
              <button onClick={() => setRenaming(true)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]"><Icon name="pencil" size={12} /> Rename</button>
              {sel.kind === "course" && <button onClick={() => setSharing(sel.t)} className="btn btn-ghost press h-8 px-2.5 text-[12.5px]"><Icon name="send" size={12} /> Share</button>}
              <button onClick={() => void remove(sel)} className="btn btn-quiet press h-8 px-2.5 text-[12.5px] hover:!text-bad"><Icon name="trash" size={12} /> Delete</button>
            </div>
          </aside>
        )}
      </div>
      {sharing && <ShareTemplate t={sharing} onClose={() => setSharing(null)} />}
      {using && sel && sel.kind !== "course" && <UseIn sc={sel.sc} onClose={() => setUsing(false)} onGo={(course, lesson) => router.push(`/teach/${course}?use=${encodeURIComponent(sel.sc.id)}&lesson=${encodeURIComponent(lesson)}`)} />}
    </main>
  );
}

/** Pick a course, then a lesson in it: the course's map opens with a copy put in that lesson, on Hold. */
function UseIn({ sc, onClose, onGo }: { sc: SavedCard; onClose: () => void; onGo: (course: string, lesson: string) => void }) {
  const [courses, setCourses] = useState<{ id: string; title: string }[] | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const [weeks, setWeeks] = useState<{ title: string; lessons: Lesson[] }[] | null>(null);
  useEffect(() => {
    fetch("/api/courses").then((r) => r.json()).then((j: { courses?: { id: string; title: string; role?: string; sample?: boolean }[] }) =>
      setCourses((j.courses ?? []).filter((c) => !c.sample && c.role && c.role !== "viewer"))).catch(() => setCourses([]));
  }, []);
  useEffect(() => {
    if (!course) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new course: its lessons load
    setWeeks(null);
    fetch(`/api/course/${course}`).then((r) => r.json()).then((j) => setWeeks(((j.course ?? j).weeks ?? []) as { title: string; lessons: Lesson[] }[])).catch(() => setWeeks([]));
  }, [course]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose]);
  const one = sc.set?.kind === "lesson" ? "this lesson’s cards" : sc.set ? "this card group" : "this card";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/25 p-4 pt-[10vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={`Use “${sc.name}” in a course`} className="pop w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)]">
        <div className="flex items-center gap-2 px-5 pb-2 pt-5">
          {course && <button onClick={() => setCourse(null)} aria-label="Back" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="back" size={14} /></button>}
          <h2 className="flex-1 text-[17px] font-medium tracking-tight">{course ? "Which lesson?" : `Use “${sc.name}” in…`}</h2>
          <button onClick={onClose} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={14} /></button>
        </div>
        <p className="px-5 text-[12.5px] text-ink-2">{course ? `A copy of ${one} goes at the end of the lesson, on Hold until you Deal.` : "Pick a course."}</p>
        <div className="max-h-[56vh] overflow-y-auto px-3 pb-4 pt-2">
          {!course ? (
            courses === null ? <div className="skeleton m-2 h-24 rounded-xl" />
              : !courses.length ? <p className="px-2 py-4 text-[13px] text-ink-3">You don’t teach any courses yet.</p>
              : courses.map((c) => (
                <button key={c.id} onClick={() => setCourse(c.id)} className="press flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[13.5px] hover:bg-lane">
                  <span className="min-w-0 flex-1 truncate">{c.title}</span><Icon name="chevron" size={12} className="-rotate-90 text-ink-3" />
                </button>
              ))
          ) : weeks === null ? <div className="skeleton m-2 h-24 rounded-xl" /> : weeks.map((w, wi) => (
            <div key={wi} className="mt-1">
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">{w.title}</p>
              {w.lessons.map((l) => (
                <button key={l.id} onClick={() => onGo(course, l.id)} className="press flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13.5px] hover:bg-lane">
                  <span className="min-w-0 flex-1 truncate">{l.title}</span><span className="text-[11.5px] text-ink-3">{l.modules.length} card{l.modules.length === 1 ? "" : "s"}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
