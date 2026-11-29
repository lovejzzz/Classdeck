"use client";

import { useState } from "react";
import { toast } from "@/lib/toast";

/** Sends a code to the account's address and opens the window to type it in (lib/verify). */
export function ConfirmEmailButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy} className="btn btn-dark press mx-auto mt-5 h-9 px-5" onClick={async () => {
      setBusy(true);
      const r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sendCode", start: true }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
      if (r.ok) return window.location.reload();
      setBusy(false);
      toast(r.error ?? "Couldn’t send a code", { icon: "x", tone: "bad" });
    }}>{busy ? "Sending…" : "Send me a code"}</button>
  );
}
