"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { toast } from "@/lib/toast";
import { ask } from "../Confirm";
import { ProviderLogo } from "../ProviderLogo";

type Where = "chatgpt" | "claude" | "gemini" | "other";
type App = { id: string; name: string; at: number; used: number | null };
type State = { url: string; link: string | null; used: number | null; apps: App[] };

/** The apps, in this order everywhere (ChatGPT, Claude, Gemini, then the rest). */
const SLOTS: { id: Where; name: string }[] = [
  { id: "chatgpt", name: "ChatGPT" },
  { id: "claude", name: "Claude" },
  { id: "gemini", name: "Gemini" },
  { id: "other", name: "Other apps" },
];
/** Which slot a connected app belongs in, by the name it gave when it signed in. (Claude Code is under Other apps.) */
const slotOf = (name: string): Where => (/chatgpt|openai/i.test(name) ? "chatgpt" : /claude/i.test(name) && !/code/i.test(name) ? "claude" : /gemini/i.test(name) ? "gemini" : "other");
/** What a connected AI can do here: our features, not example prompts. */
const CAN: { icon: string; name: string; say: string }[] = [
  { icon: "edu-book", name: "Build a course", say: "from a topic, a syllabus or your files" },
  { icon: "layers", name: "Add & edit cards", say: "choices, pages, pictures, quizzes" },
  { icon: "message", name: "Give feedback", say: "drafts on work waiting, for you to check" },
  { icon: "chart", name: "See progress", say: "who’s behind, what’s hard" },
  { icon: "send", name: "Message students", say: "reminders and notes" },
  { icon: "download", name: "Bring in material", say: "Google Docs, Slides, PDFs" },
];
function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return <li className="flex gap-2.5"><span className="mono mt-px grid h-5 w-5 flex-none place-items-center rounded-full bg-lane text-[11px] text-ink-3">{n}</span><span>{children}</span></li>;
}
const B = ({ children }: { children: React.ReactNode }) => <span className="font-medium text-ink">{children}</span>;
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60_000); return m < 2 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

/**
 * Use Questhand from your own AI (Claude, ChatGPT…), through MCP. One address for everyone: the AI app sends the teacher
 * here to sign in and press Allow (lib/mcp/oauth), and the app shows below as connected, the moment it is. For apps that
 * can't sign in, a personal link (it works like a password).
 */
export function McpSettings({ bare }: { bare?: boolean } = {}) {
  const [state, setState] = useState<State | null>(null);
  // The app picked on the left: its steps (or its connections) show on the right; none picked, what it can do.
  const [where, setWhere] = useState<Where | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const load = () => fetch("/api/mcp-link").then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (!j) return;
    const apps = (j.apps ?? []) as App[];
    // A new app while they're setting one up: say so.
    if (known.current) for (const a of apps) if (!known.current.has(a.id)) { toast(`${a.name} is connected`, { icon: "check" }); setWaiting(false); setWhere(null); }
    known.current = new Set(apps.map((a) => a.id));
    setState({ url: j.url, link: j.link, used: j.used, apps });
  }).catch(() => {});
  useEffect(() => { void load(); }, []);
  // While they're in the other app, look every few seconds for it to connect (for ten minutes at most).
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void load(), 3000), stop = setTimeout(() => setWaiting(false), 600_000);
    return () => { clearInterval(t); clearTimeout(stop); };
  }, [waiting]);
  if (!state) return null;

  async function copy(text: string, what = "Copied") {
    try { await navigator.clipboard.writeText(text); toast(what, { icon: "check" }); } catch { toast("Couldn’t copy; select it and copy", { icon: "x", tone: "bad" }); }
  }
  async function disconnect(a: App) {
    if (!(await ask({ title: `Disconnect ${a.name}?`, body: "It stops working in your courses straight away. You can connect it again any time.", confirm: "Disconnect", danger: true }))) return;
    await fetch(`/api/mcp-link?app=${encodeURIComponent(a.id)}`, { method: "DELETE" });
    void load();
  }
  async function makeLink(again: boolean) {
    if (again && !(await ask({ title: "Make a new link?", body: "The old link stops working. Any AI using it will need the new one.", confirm: "Make a new link" }))) return;
    setBusy(true);
    const j = await fetch("/api/mcp-link", { method: "POST" }).then((r) => r.json()).catch(() => null);
    setBusy(false);
    if (j?.link) { setState((s) => s && { ...s, link: j.link, used: null }); if (again) toast("New link made; the old one stopped", { icon: "check" }); }
  }
  async function linkOff() {
    if (!(await ask({ title: "Turn off your link?", body: "Any AI using it loses access to your courses straight away.", confirm: "Turn off", danger: true }))) return;
    await fetch("/api/mcp-link", { method: "DELETE" });
    setState((s) => s && { ...s, link: null, used: null });
  }

  const claudeAdd = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Questhand&connectorUrl=${encodeURIComponent(state.url)}`;
  const shownLink = state.link ? state.link.replace(/(qh_.{4}).+(.{4})$/, "$1••••••••$2") : "";
  const connected = state.apps.length > 0 || !!state.used;
  const Address = (
    <div className="flex h-9 items-center gap-3 rounded-[10px] border border-line bg-[#fafaf9] px-3">
      <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink">{state.url}</span>
      <button onClick={() => { void copy(state.url, "Address copied"); setWaiting(true); }} className="press flex items-center gap-1.5 text-[12.5px] font-medium text-[#4b56a8] hover:underline"><Icon name="link" size={12} />Copy</button>
    </div>
  );

  const of = (w: Where) => state.apps.filter((a) => slotOf(a.name) === w);
  const steps = (w: Where) => (
    <div className="space-y-3 text-[13px] text-ink-2">
      {w === "chatgpt" && (
        <>
          {Address}
          <ol className="space-y-1.5">
            <Step n={1}>Copy the address, then in ChatGPT go to <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer" onClick={() => setWaiting(true)} className="font-medium text-[#4b56a8] hover:underline">chatgpt.com/plugins</a></Step>
            <Step n={2}>Click <B>+ → Add custom MCP server</B>, name it Questhand, paste the address, Authentication <B>OAuth</B></Step>
            <Step n={3}>Questhand opens: click <B>Allow</B>. Then type <B>@Questhand</B> in a chat.</Step>
          </ol>
          <p className="text-[12px] text-ink-3">ChatGPT asks before each change to your courses; you can let it remember for a chat.</p>
        </>
      )}
      {w === "claude" && (
        <>
          <a href={claudeAdd} target="_blank" rel="noopener noreferrer" onClick={() => setWaiting(true)} className="btn btn-dark press h-9 gap-2 px-4 text-[13px]"><ProviderLogo p="anthropic" size={14} />Open Claude</a>
          <ol className="space-y-1.5">
            <Step n={1}>In Claude, click <B>Add</B>, then <B>Connect</B></Step>
            <Step n={2}>Questhand opens: click <B>Allow</B>. That’s it.</Step>
          </ol>
          <details className="text-[12.5px] text-ink-3">
            <summary className="cursor-pointer hover:text-ink">Didn’t open the right page?</summary>
            <p className="mt-2">In Claude: <B>Customize → Connectors → + → Add custom connector</B>, name it Questhand and paste this address:</p>
            <div className="mt-2">{Address}</div>
            <p className="mt-2">Every Claude plan can add it (Free: one custom connector). On Team and Enterprise, an owner adds it once in Organization settings → Connectors.</p>
          </details>
        </>
      )}
      {w === "gemini" && (
        <>
          <p>With the Gemini CLI, in a terminal run:</p>
          {Command(`gemini mcp add --transport http questhand ${state.url}`)}
          <ol className="space-y-1.5">
            <Step n={1}>Start <B>gemini</B> and type <B>/mcp auth questhand</B></Step>
            <Step n={2}>Questhand opens: click <B>Allow</B>.</Step>
          </ol>
        </>
      )}
      {w === "other" && (
        <>
          <p>Apps that sign in (Cursor, VS Code, Claude Code and most others): add a server of type <B>http</B> with this address, and click <B>Allow</B> when Questhand opens.</p>
          {Address}
          <div><div className="mb-1 text-[12px] text-ink-3">In Claude Code, run:</div>{Command(`claude mcp add --transport http questhand ${state.url}`)}</div>
          <details className="text-[12.5px] text-ink-3" open={!!state.link}>
            <summary className="cursor-pointer hover:text-ink">An app that can’t sign in: a personal link</summary>
            {state.link ? (
              <div className="mt-2">
                <div className="flex h-9 items-center gap-3 rounded-[10px] border border-line bg-[#fafaf9] px-3">
                  <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink-2">{shownLink}</span>
                  <button onClick={() => void copy(state.link!, "Link copied")} className="press flex items-center gap-1.5 text-[12.5px] font-medium text-[#4b56a8] hover:underline"><Icon name="link" size={12} />Copy</button>
                  <button onClick={() => void makeLink(true)} disabled={busy} className="text-[12px] text-ink-3 hover:text-ink">New link</button>
                  <button onClick={() => void linkOff()} className="text-[12px] text-ink-3 hover:text-bad">Turn off</button>
                </div>
                <p className="mt-1.5">It works like a password: whoever has it can work in your courses as you. Make a new one if it’s ever shared.{state.used ? ` Last used ${ago(state.used)}.` : ""}</p>
              </div>
            ) : (
              <button onClick={() => void makeLink(false)} disabled={busy} className="btn btn-quiet press mt-2 h-8 gap-1.5 text-[12.5px]"><Icon name="link" size={12} />Make my link</button>
            )}
          </details>
        </>
      )}
    </div>
  );
  function Command(text: string) {
    return (
      <div className="flex items-center gap-3 rounded-lg bg-[#1f2024] px-3 py-2">
        <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-[#e9e9e4]">{text}</code>
        <button onClick={() => { void copy(text, "Command copied"); setWaiting(true); }} className="text-[12px] text-[#c9cdf5] hover:underline">Copy</button>
      </div>
    );
  }
  const picked = where ? SLOTS.find((x) => x.id === where)! : null;

  return (
    <section id="mcp" className={bare ? "" : "card mt-6 p-6"}>
      {!bare && (
        <div className="flex items-center gap-2">
          <Icon name="plug" size={16} />
          <h2 className="flex-1 text-[16px] font-semibold">MCP connector</h2>
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-2"><span className={`h-2 w-2 rounded-full ${connected ? "bg-ok" : "bg-line-strong"}`} />{connected ? "Connected" : "Not connected"}</span>
        </div>
      )}
      <p className={`${bare ? "" : "mt-1 "}text-[13px] text-ink-3`}>Work in your courses from your own AI app, with your own subscription.</p>

      <div className="mt-4 grid gap-5 md:grid-cols-[220px_1fr]">
        {/* Your apps: connected ones ticked; the rest, Connect. */}
        <div>
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3">Your apps</div>
          <ul className="space-y-1.5" aria-label="Your apps">
            {SLOTS.map((x) => {
              const on = of(x.id).length > 0 || (x.id === "other" && !!state.used), here = where === x.id;
              return (
                <li key={x.id}>
                  <button onClick={() => setWhere(here ? null : x.id)} aria-pressed={here}
                    className={`press flex h-10 w-full items-center gap-2.5 rounded-[10px] border px-3 text-left text-[13px] ${here ? "border-[#4b56a8] shadow-[0_0_0_1px_#4b56a8]" : on ? "border-[#bfd8c8] bg-[#f4faf6]" : "border-line bg-white hover:border-line-strong"}`}>
                    {x.id === "other" ? <Icon name="plug" size={16} /> : <ProviderLogo p={x.id === "chatgpt" ? "openai" : x.id === "claude" ? "anthropic" : "gemini"} size={16} />}
                    <span className="min-w-0 flex-1 truncate font-medium">{x.name}</span>
                    {on ? <Icon name="check" size={14} className="text-ok" /> : <span className="text-[12px] text-[#4b56a8]">Connect</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* The picked app (its connections, or how to connect it); nothing picked, what it can do. */}
        <div className="min-w-0">
          {picked ? (
            <>
              <div className="mb-2 flex items-center gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3">{picked.name}</span>
                <button onClick={() => setWhere(null)} className="ml-auto text-[12px] text-ink-3 hover:text-ink">What it can do</button>
              </div>
              {of(picked.id).length > 0 && (
                <ul className="mb-3 divide-y divide-line rounded-[10px] border border-line bg-white">
                  {of(picked.id).map((a) => (
                    <li key={a.id} className="flex items-center gap-2.5 px-3 py-2 text-[13px]">
                      <span className="h-2 w-2 flex-none rounded-full bg-ok" />
                      <span className="min-w-0 flex-1 truncate"><span className="font-medium">{a.name}</span> <span className="text-ink-3">· {a.used ? `used ${ago(a.used)}` : `connected ${ago(a.at)}`}</span></span>
                      <button onClick={() => void disconnect(a)} className="text-[12px] text-ink-3 hover:text-bad">Disconnect</button>
                    </li>
                  ))}
                </ul>
              )}
              {of(picked.id).length > 0 && picked.id !== "other"
                ? <details className="text-[12.5px] text-ink-3"><summary className="cursor-pointer hover:text-ink">Connect it again</summary><div className="mt-3">{steps(picked.id)}</div></details>
                : steps(picked.id)}
            </>
          ) : (
            <>
              <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3">{connected ? "What it can do" : "Once connected, ask it to"}</div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {CAN.map((c) => (
                  <li key={c.name} className="flex items-center gap-2.5">
                    <span className="grid h-7 w-7 flex-none place-items-center rounded-lg bg-[#efeff6] text-[#4b56a8]"><Icon name={c.icon} size={14} /></span>
                    <span className="min-w-0 leading-tight"><span className="block text-[13px] font-medium">{c.name}</span><span className="block text-[11.5px] text-ink-3">{c.say}</span></span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {waiting && (
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-ink-3" role="status"><span className="h-2 w-2 animate-pulse rounded-full bg-[#4b56a8]" />Waiting for your AI to connect…</p>
      )}
    </section>
  );
}
