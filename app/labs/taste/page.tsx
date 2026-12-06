"use client";
// zoom-safe: nothing here is measured or placed from the screen. (See lib/zoom.ts.)
//
// Olive v0.2 (T5): the taste test. The same page of one of her research briefs, shown two ways side by side: as the
// brief shows it (its designed layout) and as a well-set plain page (good type, good spacing, nothing else). Which
// side is which changes at random. The teacher picks the one that reads better; every fifth pair is one they've
// seen before, sides swapped, to measure how sure their own eye is. The result: how often the design wins (it should
// win at least 7 times in 10, or it isn't earning its place), and how consistent the picks are, which is as far as
// any automatic judge could ever agree with them.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Brief } from "@/lib/research/engine";
import { briefSlides } from "@/components/research/Brief";
import { CONF_WORDS, askedOf, shortCite } from "@/lib/research/briefmd";

type Pick = { pair: string; chose: "designed" | "plain"; repeat?: boolean; at: number };
type Pair = { key: string; brief: Brief; slide: number; designed: "left" | "right"; repeat?: boolean };
const ACCENT = "#4b56a8";
const GOAL = 50;

/** A page of the brief as plain, well-set text: the same words, no design. */
function Plain({ b, slide }: { b: Brief; slide: number }) {
  const n = new Map(b.sources.map((s, i) => [s.id, i + 1]));
  const refs = (ids: string[]) => [...new Set(ids)].map((id) => { const s = b.sources.find((x) => x.id === id); return s ? `[${n.get(id)}] ${shortCite(s)}` : ""; }).filter(Boolean).join("; ");
  const pages: React.ReactNode[] = [
    <><p>{askedOf(b.question)}</p><p><b>{b.answer}</b></p><p>{CONF_WORDS[b.confidence].label}. {b.why}</p></>,
    ...b.findings.map((f, i) => <><p key={i}>{f.text}</p>{f.who && <p>{f.who}</p>}<p>Sources: {refs(f.cites.map((c) => c.source))}</p></>),
    ...b.disagreements.map((d, i) => <><p key={i}>{d.question}</p>{d.sides.map((x, k) => <p key={k}><b>{x.label}.</b> {x.text}</p>)}</>),
    ...(b.forClass ? [<><p>Olive’s suggestion for your class (hers, not the sources’):</p><p>{b.forClass}</p></>] : []),
    <><p>{b.searched.found} found, {b.searched.read} read, {b.searched.used} used. Searched {b.searched.where.join(", ")}. Every quote was found word for word in its source; every number is in a quote.</p>{b.gaps.map((g, i) => <p key={i}>{g}</p>)}<p>Sources: {b.sources.map((s, i) => `[${i + 1}] ${shortCite(s)}`).join("; ")}</p></>,
  ];
  return <div className="space-y-3 font-[Georgia,serif] text-[17px] leading-[1.65] text-[#222]">{pages[slide]}</div>;
}

function Designed({ b, slide }: { b: Brief; slide: number }) {
  const slides = useMemo(() => briefSlides(b, ACCENT), [b]);
  return <div>{slides[slide]?.body}</div>;
}

export default function TasteTest() {
  const [briefs, setBriefs] = useState<Brief[] | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [error, setError] = useState("");
  const [queue, setQueue] = useState<Pair[]>([]);
  useEffect(() => {
    void fetch("/api/assistants?taste=1").then((r) => r.json()).then((j) => {
      if (!j?.ok) { setError(j?.error ?? "Sign in as a teacher first."); return; }
      setBriefs(j.briefs); setPicks(j.taste ?? []);
      // Every page of every brief (but the last, the list of sources), shuffled; sides at random.
      const all: Pair[] = (j.briefs as Brief[]).flatMap((b) => Array.from({ length: briefSlides(b, ACCENT).length - 1 }, (_, k) => ({ key: `${b.id}:${k}`, brief: b, slide: k, designed: Math.random() < 0.5 ? "left" as const : "right" as const })));
      const seen = new Set((j.taste as Pick[] ?? []).filter((p) => !p.repeat).map((p) => p.pair));
      const fresh = all.filter((p) => !seen.has(p.key)).sort(() => Math.random() - 0.5);
      // Every fifth: one already picked, its sides swapped.
      const out: Pair[] = [];
      fresh.forEach((p, i) => { out.push(p); if (i % 4 === 3) { const back = out[Math.floor(Math.random() * (out.length - 1))]; if (back && !back.repeat) out.push({ ...back, designed: back.designed === "left" ? "right" : "left", repeat: true }); } });
      setQueue(out);
    }).catch(() => setError("The test couldn't load."));
  }, []);
  const now = queue[0];
  const choose = useCallback((side: "left" | "right") => {
    if (!now) return;
    void fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "taste", pair: now.key, designed: now.designed, pick: side, repeat: !!now.repeat }) })
      .then((r) => r.json()).then((j) => { if (j?.ok) setPicks(j.taste); });
    setQueue((q) => q.slice(1));
  }, [now]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "ArrowLeft") choose("left"); else if (e.key === "ArrowRight") choose("right"); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [choose]);

  // How it's going: the design's share of first picks, and how often a repeat agreed with the first time.
  const firsts = picks.filter((p) => !p.repeat);
  const won = firsts.filter((p) => p.chose === "designed").length;
  const repeats = picks.filter((p) => p.repeat).map((r) => ({ r, first: firsts.find((f) => f.pair === r.pair && f.at < r.at) })).filter((x) => x.first);
  const same = repeats.filter((x) => x.first!.chose === x.r.chose).length;

  return (
    <main className="mx-auto max-w-[78rem] px-5 py-8">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">Which reads better?</h1>
        <p className="text-[13px] text-ink-3">The same page of one of Olive’s research briefs, two ways. Pick the one you’d rather read (or press ← or →).</p>
        <Link href="/" className="ml-auto text-[13px] text-ink-2 underline">Back</Link>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[13px] text-ink-2" data-taste-score>
        <span><b className="text-ink">{firsts.length}</b> of {GOAL} picked</span>
        {firsts.length > 0 && <span>The designed page won <b className="text-ink">{Math.round((won / firsts.length) * 100)}%</b> <span className="text-ink-3">(it should win at least 70%)</span></span>}
        {repeats.length > 0 && <span>Your repeats agreed <b className="text-ink">{Math.round((same / repeats.length) * 100)}%</b> <span className="text-ink-3">({repeats.length} seen twice)</span></span>}
      </div>
      {error ? <p className="mt-10 text-ink-2">{error}</p> : !briefs ? <p className="mt-10 text-ink-3">Loading…</p> : !now ? (
        <p className="mt-10 text-ink-2">{briefs.length ? "That's every page for now. Ask Olive to look more things up and there'll be more to compare." : "There are no research briefs yet: ask Olive what the research says about something first."}</p>
      ) : (
        <div className="mt-6 grid gap-5 md:grid-cols-2" data-taste-pair={now.key}>
          {(["left", "right"] as const).map((side) => (
            <div key={side} data-side={side} className="flex flex-col">
              <div className="min-h-[22rem] flex-1 rounded-[22px] bg-white px-8 py-8 shadow-[0_0_0_1px_#e7e4dc]">
                {side === now.designed ? <Designed b={now.brief} slide={now.slide} /> : <Plain b={now.brief} slide={now.slide} />}
              </div>
              <button type="button" onClick={() => choose(side)} data-pick={side} className="btn btn-ghost press mt-3 h-10 justify-center text-[13.5px]">{side === "left" ? "← This one reads better" : "This one reads better →"}</button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
