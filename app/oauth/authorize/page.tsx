"use client";

import { useEffect, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { Icon } from "@/components/Icon";

/**
 * Where an AI app (Claude, ChatGPT…) sends a teacher to let it in (lib/mcp/oauth): who's asking, what it can do, and
 * one button. Not signed in: sign in first, then back here.
 */
export default function Authorize() {
  const [ask] = useState(() => (typeof window === "undefined" ? "" : window.location.search.slice(1)));
  const [app, setApp] = useState<{ name: string; to: string } | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void (async () => {
      const who = await fetch("/api/auth").then((r) => r.json()).catch(() => null);
      if (who?.kind !== "teacher") { window.location.replace(`/login?next=${encodeURIComponent(`/oauth/authorize?${ask}`)}`); return; }
      setMe(who.email ?? who.name);
      const j = await fetch(`/api/oauth?ask=${encodeURIComponent(ask)}`).then((r) => r.json()).catch(() => null);
      if (j?.ok) setApp({ name: j.name, to: j.to }); else setError(j?.error ?? "This sign-in link doesn't work.");
    })();
  }, [ask]);
  async function answer(allow: boolean) {
    setBusy(true);
    const j = await fetch("/api/oauth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ask, allow }) }).then((r) => r.json()).catch(() => null);
    if (j?.to) window.location.href = j.to; else { setBusy(false); setError(j?.error ?? "That didn't work. Try again from your AI app."); }
  }
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16">
      <div className="flex items-center gap-2 text-[13px] font-medium text-ink-2"><LogoMark size={20} />Questhand</div>
      {error ? (
        <>
          <h1 className="mt-6 text-[22px] font-semibold tracking-tight">Couldn’t connect</h1>
          <p className="mt-2 text-[14px] text-ink-2">{error}</p>
        </>
      ) : !app ? (
        <p className="mt-6 text-[14px] text-ink-3">One moment…</p>
      ) : (
        <>
          <h1 className="mt-6 text-[22px] font-semibold leading-snug tracking-tight">Let {app.name} work in your courses?</h1>
          <ul className="mt-4 space-y-2 text-[13.5px] text-ink-2">
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 flex-none text-ok" />Build and change courses and cards, as you</li>
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 flex-none text-ok" />Read students’ work and grades; with your yes, send feedback and messages, set grades and groups</li>
            <li className="flex gap-2"><Icon name="check" size={14} className="mt-0.5 flex-none text-ok" />With your yes, delete cards, lessons and weeks: they wait in the trash for 30 days</li>
            <li className="flex gap-2"><Icon name="x" size={14} className="mt-0.5 flex-none text-ink-3" />It can’t delete a course, change your class list, share a course or see your password</li>
          </ul>
          <div className="mt-6 flex gap-2">
            <button onClick={() => void answer(true)} disabled={busy} className="btn btn-dark press h-10 flex-1 text-[14px]">Allow</button>
            <button onClick={() => void answer(false)} disabled={busy} className="btn btn-quiet press h-10 px-4 text-[14px]">Cancel</button>
          </div>
          <p className="mt-4 text-[12px] text-ink-3">Signed in as {me}. You’ll go back to {app.to}. Disconnect it any time in Settings → AI.</p>
        </>
      )}
    </main>
  );
}
