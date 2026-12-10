"use client";
// An answer that's a file (a Google Form's "File upload" question, turned into a card): Add a file, and it's kept as
// [its name](its address). Shown afterwards as a link to it.
import { useRef, useState } from "react";
import { uploadFile } from "@/lib/client";
import { toast } from "@/lib/toast";
import { Icon } from "../Icon";

const parts = (v: string) => v.match(/^\[([^\]]*)\]\(([^)\s]+)\)$/);

export function FileLink({ value }: { value: string }) {
  const m = parts(value);
  if (!m) return <>{value}</>;
  return <a href={m[2]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[#4b56a8] underline underline-offset-2"><Icon name="file" size={13} />{m[1] || "Your file"}</a>;
}

export function FileAnswer({ value, disabled, onChange }: { value: string; disabled?: boolean; onChange: (v: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<number | null>(null);
  async function add(f: File) {
    setBusy(0);
    const r = await uploadFile(f, (x) => setBusy(x));
    setBusy(null);
    if (!r.ok) return toast(r.error, { icon: "x", tone: "plain" });
    onChange(`[${r.name.replace(/[[\]]/g, "")}](${r.url})`);
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      {value && <span className="text-[14px]"><FileLink value={value} /></span>}
      <button type="button" disabled={disabled || busy !== null} onClick={() => input.current?.click()} className="btn btn-ghost press h-9">
        <Icon name="upload" size={14} /> {busy !== null ? `Adding… ${Math.round(busy * 100)}%` : value ? "Change file" : "Add a file"}
      </button>
      <input ref={input} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
    </div>
  );
}
