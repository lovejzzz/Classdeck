"use client";

import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";
import { Icon } from "../Icon";

type Binned = { id: string; title: string; at: number; by?: string; left: string; students: number };

/** Deleted courses, on the courses page: each waits 30 days, to restore or delete for good. Shown only when there are some. */
export function CourseTrash({ stamp, onRestored }: { stamp: number; onRestored: () => void }) {
  const [list, setList] = useState<Binned[]>([]);
  const [open, setOpen] = useState(false);
  const [forgetting, setForgetting] = useState<Binned | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => fetch("/api/courses/trash").then((r) => r.json()).then((j) => setList(j.courses ?? [])).catch(() => {});
  useEffect(() => { void load(); }, [stamp]);
  if (!list.length) return null;
  async function act(c: Binned, action: "restore" | "forget") {
    setBusy(true);
    const r = await fetch("/api/courses/trash", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, action, confirm: name }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
    setBusy(false);
    if (!r.ok) return toast(r.error ?? "That didn’t work", { icon: "x", tone: "bad" });
    setForgetting(null); setName("");
    toast(action === "restore" ? `Restored “${c.title}”` : `Deleted “${c.title}” for good`, { icon: action === "restore" ? "reset" : "trash" });
    await load();
    if (action === "restore") onRestored();
  }
  return (
    <section className="mt-10">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink">
        <Icon name="trash" size={13} /> Deleted courses · {list.length} <Icon name="chevron" size={11} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="rise mt-2 divide-y divide-line rounded-xl border border-line bg-white">
          <p className="px-4 py-2 text-[12px] text-ink-3">Each waits here for 30 days, then it’s deleted for good. Restored, it’s back as it was; students sign in again.</p>
          {list.map((c) => (
            <div key={c.id} className="px-4 py-2.5">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 text-[13.5px]"><span className="font-medium">{c.title}</span> <span className="text-[12px] text-ink-3">· {c.students} student{c.students === 1 ? "" : "s"}{c.by ? ` · deleted by ${c.by}` : ""} · {c.left}</span></span>
                <button disabled={busy} onClick={() => void act(c, "restore")} className="press h-8 rounded-lg bg-[#eef0fb] px-3 text-[12.5px] font-medium text-[#4b56a8] hover:bg-[#e3e6f8]">Restore</button>
                <button disabled={busy} onClick={() => { setForgetting(forgetting?.id === c.id ? null : c); setName(""); }} className="btn btn-quiet press h-8 px-2 text-[12.5px] text-ink-3 hover:!text-bad">Delete for good…</button>
              </div>
              {forgetting?.id === c.id && (
                <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim() === c.title) void act(c, "forget"); }}>
                  <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={`Type “${c.title}” to delete it for good`} aria-label="Course name to confirm" className="field h-8 flex-1 text-[13px]" />
                  <button disabled={busy || name.trim() !== c.title} className="btn press h-8 bg-bad px-3 text-[12.5px] text-white disabled:opacity-40">Delete for good</button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
