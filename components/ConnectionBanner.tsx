"use client";

/** Shown over a loaded page when the session has ended or the server can't be reached, so work doesn't silently stop saving. */
export function ConnectionBanner({ needAuth, error, signInHref }: { needAuth: "teacher" | "student" | null; error: string | null; signInHref: string }) {
  if (!needAuth && !error) return null;
  return (
    <div role="alert" className="fixed inset-x-0 top-0 z-[60] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-ink px-4 py-2.5 text-center text-[13.5px] text-white">
      {needAuth ? (
        <>
          <span>You’ve been signed out. Changes won’t save until you sign in again.</span>
          {/* (In a new tab: this page stays as it is, with whatever is written on it not saved yet, and saves again once
              you're signed in.) */}
          <a href={signInHref} target="_blank" rel="noopener" className="rounded-md bg-white px-2.5 py-1 font-medium text-ink">Sign in</a>
          <span className="text-white/70">(opens a new tab, so nothing here is lost)</span>
        </>
      ) : (
        <span>Can’t reach the server right now. Changes may not save; this page will reconnect on its own.</span>
      )}
    </div>
  );
}
