"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { toast } from "@/lib/toast";
import { ask } from "../Confirm";

type Where = "claude" | "chatgpt" | "other";
type App = { id: string; name: string; at: number; used: number | null };
type State = { url: string; link: string | null; used: number | null; apps: App[] };

const TRY = [
  "Make a 6-week course on persuasive writing for 15-year-olds, with a quiz each week",
  "Go through the work waiting for my feedback and draft feedback for each, for me to check",
  "Who hasn’t started this week’s cards? Draft a kind reminder",
  "Add a card with a fraction picture students can try to next week’s lesson",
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
  const [where, setWhere] = useState<Where>("claude");
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const load = () => fetch("/api/mcp-link").then((r) => (r.ok ? r.json() : null)).then((j) => {
    if (!j) return;
    const apps = (j.apps ?? []) as App[];
    // A new app while they're setting one up: say so.
    if (known.current) for (const a of apps) if (!known.current.has(a.id)) { toast(`${a.name} is connected`, { icon: "check" }); setWaiting(false); }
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

  return (
    <section id="mcp" className={bare ? "" : "card mt-6 p-6"}>
      {!bare && (
        <div className="flex items-center gap-2">
          <Icon name="plug" size={16} />
          <h2 className="flex-1 text-[16px] font-semibold">Use your own AI</h2>
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-2"><span className={`h-2 w-2 rounded-full ${connected ? "bg-ok" : "bg-line-strong"}`} />{connected ? "Connected" : "Not connected"}</span>
        </div>
      )}
      <p className={`${bare ? "" : "mt-1 "}text-[13px] text-ink-3`}>Connect Claude or ChatGPT, then ask it to build a course, add cards, or go through work waiting for feedback. It uses your own subscription.</p>

      {/* What's connected now. */}
      {state.apps.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-[10px] border border-line">
          {state.apps.map((a) => (
            <li key={a.id} className="flex items-center gap-2.5 px-3 py-2 text-[13px]">
              <span className="h-2 w-2 flex-none rounded-full bg-ok" />
              <span className="min-w-0 flex-1 truncate"><span className="font-medium">{a.name}</span> <span className="text-ink-3">· {a.used ? `used ${ago(a.used)}` : `connected ${ago(a.at)}`}</span></span>
              <button onClick={() => void disconnect(a)} className="text-[12px] text-ink-3 hover:text-bad">Disconnect</button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 inline-flex rounded-[10px] border border-line-strong p-0.5" role="tablist" aria-label="Your AI">
        {([["claude", "Claude"], ["chatgpt", "ChatGPT"], ["other", "Other apps"]] as [Where, string][]).map(([k, name]) => (
          <button key={k} role="tab" aria-selected={where === k} onClick={() => setWhere(k)}
            className={`press h-8 rounded-[8px] px-3.5 text-[13px] ${where === k ? "bg-[#eef0fb] font-medium text-[#3d4796]" : "text-ink-2 hover:text-ink"}`}>{name}</button>
        ))}
      </div>

      {where === "claude" && (
        <div className="mt-3">
          <a href={claudeAdd} target="_blank" rel="noopener noreferrer" onClick={() => setWaiting(true)} className="btn btn-dark press h-10 gap-2 px-4 text-[13.5px]"><Icon name="plug" size={14} />Add to Claude</a>
          <ol className="mt-3 space-y-1.5 text-[13px] text-ink-2">
            <Step n={1}>In Claude, click <B>Add</B>, then <B>Connect</B></Step>
            <Step n={2}>Questhand opens: click <B>Allow</B>. That’s it.</Step>
          </ol>
          <details className="mt-3 text-[12.5px] text-ink-3">
            <summary className="cursor-pointer hover:text-ink">Didn’t open the right page?</summary>
            <p className="mt-2">In Claude: <B>Customize → Connectors → + → Add custom connector</B>, name it Questhand and paste this address:</p>
            <div className="mt-2">{Address}</div>
            <p className="mt-2">Every Claude plan can add it (Free: one custom connector). On Team and Enterprise, an owner adds it once in Organization settings → Connectors.</p>
          </details>
        </div>
      )}

      {where === "chatgpt" && (
        <div className="mt-3">
          {Address}
          <ol className="mt-3 space-y-1.5 text-[13px] text-ink-2">
            <Step n={1}>Copy the address, then in ChatGPT go to <a href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer" onClick={() => setWaiting(true)} className="font-medium text-[#4b56a8] hover:underline">chatgpt.com/plugins</a></Step>
            <Step n={2}>Click <B>+ → Add custom MCP server</B>, name it Questhand, paste the address, Authentication <B>OAuth</B></Step>
            <Step n={3}>Questhand opens: click <B>Allow</B>. Then type <B>@Questhand</B> in a chat.</Step>
          </ol>
          <p className="mt-2 text-[12px] text-ink-3">ChatGPT asks before each change to your courses; you can let it remember for a chat.</p>
        </div>
      )}

      {where === "other" && (
        <div className="mt-3 space-y-3 text-[13px] text-ink-2">
          <p>Apps that sign in (Cursor, VS Code, Claude Code and most others): add a server of type <B>http</B> with this address, and click <B>Allow</B> when Questhand opens.</p>
          {Address}
          <div>
            <div className="mb-1 text-[12px] text-ink-3">In Claude Code, run:</div>
            <div className="flex items-center gap-3 rounded-lg bg-[#1f2024] px-3 py-2">
              <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-[#e9e9e4]">claude mcp add --transport http questhand {state.url}</code>
              <button onClick={() => { void copy(`claude mcp add --transport http questhand ${state.url}`, "Command copied"); setWaiting(true); }} className="text-[12px] text-[#c9cdf5] hover:underline">Copy</button>
            </div>
          </div>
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
        </div>
      )}

      {waiting && state.apps.length === 0 && (
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-ink-3" role="status"><span className="h-2 w-2 animate-pulse rounded-full bg-[#4b56a8]" />Waiting for your AI to connect…</p>
      )}

      {connected && (
        <div className="mt-5 border-t border-line pt-3.5">
          <div className="mb-2 text-[12px] text-ink-3">Try asking</div>
          <div className="flex flex-wrap gap-2">
            {TRY.map((t) => (
              <button key={t} onClick={() => void copy(t, "Copied: paste it into your AI")} className="press rounded-full border border-line px-3 py-1.5 text-left text-[12.5px] text-ink-2 hover:border-line-strong hover:text-ink">{t}</button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
