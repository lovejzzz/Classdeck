"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { VERSION } from "@/lib/version";

// How a piece looks before it adds anything of its own: the site's type, colours and controls.
const LOOK = `
:root{--ink:#1b1b1a;--ink-2:#55554f;--muted:#8a8a84;--line:#e4e3de;--lane:#f5f4f0;--accent:#4b56a8;--ok:#2f9e6e;--warn:#b7791f;--bad:#c9534f}
*{box-sizing:border-box}
html,body{margin:0;background:transparent}
body{font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;color:var(--ink);padding:14px;overflow-x:hidden;-webkit-font-smoothing:antialiased}
h1,h2,h3,h4{margin:0 0 .45em;line-height:1.25;letter-spacing:-.01em;font-weight:650}h1{font-size:19px}h2{font-size:16px}h3,h4{font-size:14px}
p{margin:0 0 .7em}p:last-child{margin-bottom:0}small{color:var(--muted)}
button{font:inherit;font-weight:500;min-height:34px;padding:0 14px;border-radius:10px;border:1px solid var(--line);background:#fff;color:var(--ink);cursor:pointer;transition:transform .12s,border-color .12s,background .12s}
button:hover{border-color:#c4c3bd}button:active{transform:scale(.97)}button:disabled{opacity:.5;cursor:default}
button.primary{background:var(--ink);border-color:var(--ink);color:#fff}button.primary:hover{background:#000}
input,select,textarea{font:inherit;color:inherit;border:1px solid var(--line);border-radius:10px;padding:6px 10px;background:#fff;min-height:34px;max-width:100%}
input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible{outline:2px solid rgba(75,86,168,.45);outline-offset:1px}
input[type=range]{padding:0;min-height:0;border:0;accent-color:var(--accent);width:100%}
input[type=checkbox],input[type=radio]{min-height:0;accent-color:var(--accent)}
input[type=number]{width:6.5em}
label{font-size:13px;color:var(--ink-2)}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left}th{font-weight:600}
canvas,svg{max-width:100%}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.col{display:flex;flex-direction:column;gap:8px}.grid{display:grid;gap:8px}
.card{border:1px solid var(--line);border-radius:14px;padding:12px 14px;background:#fff}
.muted{color:var(--muted)}.big{font-size:26px;font-weight:650;letter-spacing:-.02em;line-height:1.15}
.pill{display:inline-flex;align-items:center;height:22px;padding:0 9px;border-radius:999px;background:var(--lane);font-size:12px;color:var(--ink-2)}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const noop = () => () => {};
const TALLEST = 720;

// What a piece draws with (public/piece-kit.js), read once and written into each piece's own page: the frame loads
// nothing from anywhere, this site included.
let kitText: Promise<string> | null = null;
const kitFile = (f: string) => fetch(`/${f}?v=${VERSION}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error("no kit"))));
// (The ready visualizations, Q.viz, come after what they draw with.)
const kit = () => (kitText ??= Promise.all([kitFile("piece-kit.js"), kitFile("viz-kit.js")]).then((t) => t.join("\n;\n")).catch((e) => { kitText = null; throw e; }));

// What a piece's page may do: run its own script and style, show pictures it carries itself; nothing from anywhere.
const RULES = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; form-action 'none'; base-uri 'none'";
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

/**
 * The page a piece is drawn in. Two frames, one inside the other: the piece is in the inner one, and the outer one
 * (nothing of the piece's in it) is there because a frame is free to send ITSELF to another address, and only the page
 * around it can say where its frames may go: nowhere (frame-src). So a piece can't carry what's in it, or what its
 * reader typed into it, off to a site of its writer's choosing. The outer one passes on what the inner one says
 * (its height, a mistake, a choice), and takes it away if it ever loads a second time.
 */
function pageOf(html: string, kitCode: string) {
  const inner = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${RULES}"><style>${LOOK}</style><script>${kitCode.replace(/<\/script/gi, "<\\/script")}</script></head><body>${html}</body></html>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${RULES}; frame-src about:"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}iframe{display:block;width:100%;height:100%;border:0}</style></head><body><iframe id="f" title="" sandbox="allow-scripts" srcdoc="${attr(inner)}"></iframe><script>(function(){var f=document.getElementById("f"),n=0,up=function(m){parent.postMessage(m,"*")};f.addEventListener("load",function(){if(++n>1){f.remove();up({questhandPiece:true,gone:true})}});addEventListener("message",function(e){if(f.isConnected&&e.source===f.contentWindow&&e.data&&e.data.questhandPiece===true)up(e.data)});addEventListener("keydown",function(e){if(e.key==="Escape")up({questhandPiece:true,esc:true})})})();</script></body></html>`;
}

/** The frame itself: as tall as what's in it (it says so), gone if it ever tries to go somewhere else. */
function Frame({ html, title, tall, onError, onSay, onEsc }: { html: string; title: string; tall?: number; onError: (m: string) => void; onSay?: (words: string) => void; onEsc?: () => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(tall ?? 160);
  const [gone, setGone] = useState(false);
  const loads = useRef(0);
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    kit().then((t) => { if (!off) setCode(t); }).catch(() => { if (!off) onError("It couldn’t be loaded just now."); });
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const page = useMemo(() => (code === null ? null : pageOf(html, code)), [html, code]);
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      // Only this frame is listened to, and only for these few things.
      if (!ref.current || e.source !== ref.current.contentWindow) return;
      const d = e.data as { questhandPiece?: boolean; height?: unknown; error?: unknown; say?: unknown; esc?: unknown; gone?: unknown } | null;
      if (!d || d.questhandPiece !== true) return;
      if (typeof d.height === "number" && Number.isFinite(d.height)) setHeight(Math.max(40, Math.min(tall ?? TALLEST, Math.ceil(d.height))));
      if (typeof d.error === "string") onError(d.error.slice(0, 300));
      if (typeof d.say === "string" && d.say.trim() && onSay) onSay(d.say.trim().slice(0, 600));
      if (d.esc === true) onEsc?.();
      if (d.gone === true) setGone(true);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, [onError, onSay, onEsc, tall]);
  if (gone) return <p className="px-3 py-3 text-[12.5px] text-ink-3">This piece was closed: it tried to open another page.</p>;
  if (page === null) return <div style={{ height }} aria-busy="true" />;
  return (
    <iframe ref={ref} title={title} srcDoc={page} sandbox="allow-scripts" referrerPolicy="no-referrer" loading="lazy"
      // It is loaded once. A second load means it sent itself somewhere else: it's taken away.
      onLoad={() => { if (++loads.current > 1) setGone(true); }}
      className="block w-full border-0 bg-white" style={{ height }} />
  );
}

/**
 * Something live in a message, on a card or with feedback: a thing to use, drawn in a frame of its own. `onFix`
 * (a teacher talking with the assistant that made it): when it doesn't run, one press asks for it to be put right.
 * Without it (a student), a piece that doesn't run simply isn't shown.
 */
export function LivePiece({ html, title, onFix, onSay, className = "" }: { html: string; title?: string; onFix?: (error: string) => void; /** Words the piece hands to the conversation (a choice made in it): put in the reply box. */ onSay?: (words: string) => void; className?: string }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const [error, setError] = useState<string | null>(null);
  const [big, setBig] = useState(false);
  const born = useRef(0);
  useEffect(() => { born.current = Date.now(); }, []);
  useEffect(() => {
    if (!big) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setBig(false); } };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [big]);
  const name = title?.trim() || "Something to try";
  if (!mounted) return null;
  // For a student, one that broke as it started isn't shown at all (a mistake later, while it's used, is let be).
  const broke = (m: string) => setError((was) => was ?? (onFix || Date.now() - born.current < 2500 ? m : null));
  if (error && !onFix) return null;
  return (
    // No frame of its own: the piece sits on the card as it is, a full-screen button in its corner. (Always shown: pointing
    // at the piece is pointing into its frame, which the page never hears, so a button shown on hover hardly ever came.)
    <figure className={`group relative m-0 overflow-hidden rounded-2xl ${className}`} aria-label={name}>
      <button type="button" onClick={() => setBig(true)} aria-label={`Open “${name}” full screen`} title="Full screen"
        className="press absolute right-2 top-2 z-10 grid h-8 w-8 place-items-center rounded-lg bg-white/90 text-ink-2 shadow-[0_2px_8px_-2px_rgba(20,20,18,0.35)] backdrop-blur transition-opacity hover:text-ink">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13.5 4H20v6.5M10.5 20H4v-6.5" /></svg>
      </button>
      {!big && <Frame key={html} html={html} title={name} onError={broke} onSay={onSay} />}
      {big && <p className="px-3 py-3 text-[12.5px] text-ink-3">Open full screen.</p>}
      {error && onFix && (
        <div className="flex flex-wrap items-center gap-2 border-t border-[#ecd9b8] bg-[#fdf7ea] px-3 py-2 text-[12.5px]">
          <span className="min-w-0 flex-1">Something in this didn’t run: <span className="text-ink-3">{error}</span></span>
          <button type="button" onClick={() => onFix(error)} className="btn btn-ghost press h-7 px-2.5 text-[12px]">Ask for a fix</button>
        </div>
      )}
      {big && createPortal(
        <div data-over-inbox className="fixed inset-0 z-[96] grid place-items-center bg-ink/35 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setBig(false); }} role="dialog" aria-modal="true" aria-label={name}>
          <div className="flex h-[94vh] w-full max-w-[min(96vw,1400px)] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex flex-none items-center gap-2 border-b border-line px-4 py-2.5 text-[13px]"><Icon name="sparkles" size={13} className="text-[#4b56a8]" /><span className="min-w-0 flex-1 truncate font-medium">{name}</span><button type="button" onClick={() => setBig(false)} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Close</button></div>
            <div className="min-h-0 flex-1 overflow-y-auto"><Frame key={html} html={html} title={name} tall={1400} onError={broke} onEsc={() => setBig(false)} onSay={(w) => { setBig(false); onSay?.(w); }} /></div>
          </div>
        </div>, document.body)}
    </figure>
  );
}
