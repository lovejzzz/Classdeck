"use client";

import { useState } from "react";
import { GoogleButton } from "./GoogleButton";
import { Icon } from "./Icon";

/**
 * Sign in, or make an account: Google, or email and password. One account is for everything, teaching and learning.
 * `as` says how someone is arriving (from an invitation or a class code: "student"), so their course list leads with
 * that side. `onDone` runs once they're signed in.
 */
export function SignInPanel({ onDone, as, email: startEmail = "", startMode = "login", note, onMode }: {
  onDone: () => void | Promise<void>;
  as?: "student" | "teacher";
  email?: string;
  startMode?: "login" | "signup";
  note?: React.ReactNode;
  /** Told when it switches between signing in and making an account (for the page's heading). */
  onMode?: (m: "login" | "signup") => void;
}) {
  const [mode, setModeRaw] = useState<"login" | "signup">(startMode);
  const setMode = (m: "login" | "signup") => { setModeRaw(m); onMode?.(m); };
  // A forgotten password: the email, then the code sent to it with a new password.
  const [reset, setReset] = useState<null | "email" | "code">(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState(startEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Signing up on an address whose account was never confirmed: the code sent to it makes the account theirs.
  const [claim, setClaim] = useState<{ email: string; note: string; ticket?: string } | null>(null);
  const [code, setCode] = useState("");

  async function send(body: { action: string } & Record<string, unknown>) {
    setBusy(true);
    setError("");
    let r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, as }) })
      .then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach Questhand. Check your connection." }));
    // Asking for a reset code isn't signing in: the code screen comes next.
    if (body.action === "forgot" && r.ok) r = { ...r, ok: false, sentReset: true };
    // Off the live site no email goes out: the code comes back to type in.
    if (r.devCode) console.info(`[dev] Questhand code: ${r.devCode}`);
    if (r.ok) {
      // A new account confirms its email next: the code screen (VerifyGate) opens over the page.
      await onDone(); return;
    }
    setBusy(false);
    if (r.sentReset) { setReset("code"); return; }
    if (r.needCode) { setClaim({ email: r.email, note: r.error, ticket: r.ticket }); setError(""); return; }
    setError(r.error ?? "That didn’t work. Try again.");
  }

  if (claim) return (
    <div>
      {note}
      <form onSubmit={(e) => { e.preventDefault(); void send({ action: "claim", email: claim.email, code, ticket: claim.ticket }); }} className="mt-5 space-y-2.5">
        <p className="text-[13.5px] text-ink-2">{claim.note}</p>
        <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Code from your email" autoFocus className="field h-11 text-center font-mono text-[18px] tracking-[0.3em]" />
        {error && <p className="rise text-[13px] text-bad" role="alert">{error}</p>}
        <button disabled={busy || code.length !== 6} className="btn btn-dark press h-10 w-full justify-center">{busy ? "One moment…" : "Make the account mine"}</button>
      </form>
      <button onClick={() => { setClaim(null); setCode(""); setError(""); }} className="mt-4 text-left text-[13px] text-ink-2 hover:text-ink"><Icon name="back" size={12} className="inline" /> Back</button>
    </div>
  );

  if (reset) return (
    <div>
      <form onSubmit={(e) => { e.preventDefault(); void send(reset === "email" ? { action: "forgot", email } : { action: "reset", email, code, password }); }} className="mt-5 space-y-2.5">
        {reset === "email" ? <>
          <p className="text-[13.5px] text-ink-2">Type the email you signed up with. We’ll send a code to it.</p>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" autoComplete="email" autoFocus className="field h-10" />
        </> : <>
          <p className="text-[13.5px] text-ink-2">If {email} has an account, a 6-digit code is on its way there (look in spam too). Type it with a new password.</p>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Code from your email" autoFocus className="field h-11 text-center font-mono text-[18px] tracking-[0.3em]" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (8+ characters)" aria-label="New password" autoComplete="new-password" className="field h-10" />
        </>}
        {error && <p className="rise text-[13px] text-bad" role="alert">{error}</p>}
        <button disabled={busy || (reset === "code" && (code.length !== 6 || password.length < 8))} className="btn btn-dark press h-10 w-full justify-center">{busy ? "One moment…" : reset === "email" ? "Send me a code" : "Set password and sign in"}</button>
      </form>
      <button onClick={() => { setReset(reset === "code" ? "email" : null); setCode(""); setError(""); }} className="mt-4 text-left text-[13px] text-ink-2 hover:text-ink"><Icon name="back" size={12} className="inline" /> Back</button>
    </div>
  );

  return (
    <div>
      {note}
      <div className="mt-5"><GoogleButton onCredential={(credential) => send({ action: "google", credential })} /></div>
      <form onSubmit={(e) => { e.preventDefault(); send(mode === "signup" ? { action: mode, firstName: first, lastName: last, email, password } : { action: mode, email, password }); }} className="mt-3 space-y-2.5">
        {mode === "signup" && (
          <div className="flex gap-2">
            <input value={first} onChange={(e) => setFirst(e.target.value)} placeholder="First name" aria-label="First name" autoComplete="given-name" className="field h-10 min-w-0 flex-1" />
            <input value={last} onChange={(e) => setLast(e.target.value)} placeholder="Last name" aria-label="Last name" autoComplete="family-name" className="field h-10 min-w-0 flex-1" />
          </div>
        )}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" autoComplete="email" className="field h-10" />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "signup" ? "Password (8+ characters)" : "Password"} aria-label="Password" autoComplete={mode === "signup" ? "new-password" : "current-password"} className="field h-10" />
        {error && <p className="rise text-[13px] text-bad" role="alert">{error}</p>}
        <button disabled={busy} className="btn btn-dark press h-10 w-full justify-center">{busy ? "One moment…" : mode === "login" ? "Sign in" : "Create account"}</button>
      </form>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <button onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }} className="text-left text-[13px] text-ink-2 hover:text-ink">
          {mode === "login" ? "New to Questhand? Create an account" : "Already have an account? Sign in"} <Icon name="arrow" size={12} className="inline" />
        </button>
        {mode === "login" && <button onClick={() => { setReset("email"); setPassword(""); setError(""); }} className="text-[13px] text-ink-3 hover:text-ink">Forgot password?</button>}
      </div>
    </div>
  );
}
