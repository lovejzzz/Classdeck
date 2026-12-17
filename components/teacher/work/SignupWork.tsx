"use client";
// A sign-up's Work tab: its groups side by side (who's in each, how full), and who hasn't signed up. The teacher puts
// people in a group by dragging a name, or with a group's + (which lists who isn't in it, those not signed up first);
// locked groups stop students changing theirs, never the teacher. No Remind: students are reminded by themselves.
import { useEffect, useRef, useState } from "react";
import { Avatar, Icon } from "../../Icon";
import { op } from "@/lib/client";
import { toast } from "@/lib/toast";
import { download, toCsv } from "@/lib/download";
import { signupGroupId, signupGroupingId } from "@/lib/shared";
import { visibleModules } from "@/lib/profile";
import { treeView } from "@/lib/branching";
import type { WorkProps } from "./types";

const NONE = "none";

export function SignupWork({ course, m, state, readOnly, onChanged }: WorkProps) {
  const q = m.questions?.[0];
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState<number | null>(null);
  // (Moved here a moment ago: shown where it was dropped until the course comes back.)
  const [moved, setMoved] = useState<Record<string, number | null>>({});
  if (!q || !m.signup) return null;
  const gs = course.groupings?.find((g) => g.id === signupGroupingId(m.id));
  const lesson = course.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((x) => x.id === m.id));
  // Who has the card (demo students only when there's no one else, as elsewhere).
  const people = course.students.filter((s) => !s.demo || course.students.every((x) => x.demo))
    .filter((s) => !lesson || visibleModules(lesson, s.id, state.choices?.[s.id], treeView(course.weeks, state.progress[s.id] ?? {}), course).some((x) => x.id === m.id));
  // (Students on another path, without the card: not counted, still the teacher's to put in a group.)
  const away = course.students.filter((s) => !s.demo && !people.includes(s));
  const groupOf = (sid: string): number | null => {
    if (sid in moved) return moved[sid];
    const i = q.options.findIndex((_, k) => gs?.groups.find((g) => g.id === signupGroupId(m.id, k))?.studentIds.includes(sid));
    return i < 0 ? null : i;
  };
  // (A group shows whoever is in it, from another path too; Not signed up is only those who have the card.)
  const members = (i: number | null) => (i === null ? people : [...people, ...away]).filter((s) => groupOf(s.id) === i);
  const none = members(null);
  const locked = !!m.signup.locked, max = m.signup.max;
  const signedUp = people.length - none.length;

  async function move(sid: string, option: number | null) {
    if (readOnly || groupOf(sid) === option) return;
    setMoved((x) => ({ ...x, [sid]: option }));
    const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "moveSignup", moduleId: m.id, studentId: sid, option });
    const name = course.students.find((s) => s.id === sid)?.name ?? "They";
    if (r.ok === false) toast(r.error ?? "Couldn’t move them", { icon: "x", tone: "plain" });
    else toast(option === null ? `${name} isn’t in a group now` : `${name} is in ${q!.options[option]}`, { icon: "groups" });
    await onChanged();
    setMoved((x) => { const n = { ...x }; delete n[sid]; return n; });
  }
  async function lock() {
    setBusy(true);
    const r = await op<{ ok?: boolean; error?: string }>(course.id, { op: "lockSignup", moduleId: m.id, locked: !locked });
    if (r.ok === false) toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "plain" });
    else toast(locked ? "Students can change groups again" : "Groups locked: students can’t change theirs", { icon: "groups" });
    await onChanged();
    setBusy(false);
  }
  const csv = () => download(`${m.title} - groups.csv`, toCsv([["Group", "Student"], ...q.options.flatMap((o, i) => members(i).map((s) => [o, s.name])), ...none.map((s) => ["(not signed up)", s.name])]), "text/csv");

  // Dragging a name: from anywhere to a group, or back to Not signed up.
  const drag = (sid: string) => ({
    draggable: !readOnly,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData("text/x-student", sid); e.dataTransfer.effectAllowed = "move"; },
  });
  const drop = (key: string, option: number | null) => ({
    onDragOver: (e: React.DragEvent) => { if (readOnly || !e.dataTransfer.types.includes("text/x-student")) return; e.preventDefault(); setOver(key); },
    onDragLeave: () => setOver((o) => (o === key ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); const sid = e.dataTransfer.getData("text/x-student"); if (sid) void move(sid, option); },
  });
  // (In a group, a × takes them out without dragging: back to Not signed up.)
  const Person = ({ id, name, out }: { id: string; name: string; out?: boolean }) => (
    <div {...drag(id)} className={`flex items-center gap-2 rounded-lg border border-line bg-white px-2 py-1.5 text-[13px] ${readOnly ? "" : "cursor-grab active:cursor-grabbing"}`} title={readOnly ? undefined : "Drag to another group"}>
      <Avatar name={name} size={20} /><span className="min-w-0 flex-1 truncate">{name}</span>
      {out && !readOnly && <button onClick={() => void move(id, null)} disabled={busy} aria-label={`Take ${name} out of this group`} title="Take out of this group" className="btn btn-quiet press h-6 w-6 flex-none justify-center px-0 text-ink-3"><Icon name="x" size={12} /></button>}
    </div>
  );

  return (
    <section aria-label="Sign-up groups" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-ink-2">{signedUp} of {people.length} signed up{max ? ` · at most ${max} in a group` : ""}{locked ? " · groups locked" : ""}</span>
        <span className="flex-1" />
        {!readOnly && <button onClick={() => void lock()} disabled={busy} className={`btn press h-8 ${locked ? "btn-ghost" : "btn-dark"}`}><Icon name="lock" size={13} /> {locked ? "Unlock groups" : "Lock groups"}</button>}
        <button onClick={csv} className="btn btn-ghost press h-8"><Icon name="download" size={13} /> CSV</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {q.options.map((o, i) => {
          const list = members(i), full = !!max && list.length > max;
          return (
            <div key={i} {...drop(`g${i}`, i)} className={`relative min-h-[7.5rem] rounded-xl border p-2.5 transition-colors ${over === `g${i}` ? "border-[#4b56a8] bg-[#eef0fb]" : "border-dashed border-line-strong bg-[#fcfcfa]"}`}>
              <div className="mb-2 flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{o || `Option ${i + 1}`}</span>
                <span className={`mono text-[12px] ${full ? "text-bad" : "text-ink-3"}`} title={full ? "More than the most a group can have" : undefined}>{list.length}{max ? `/${max}` : ""}</span>
                {!readOnly && <button onClick={() => setAdding(adding === i ? null : i)} aria-label={`Add someone to ${o}`} aria-expanded={adding === i} className="btn btn-quiet press h-7 w-7 justify-center px-0"><Icon name="plus" size={13} /></button>}
              </div>
              <div className="space-y-1.5">
                {list.map((s) => <Person key={s.id} id={s.id} name={s.name} out />)}
                {!list.length && <p className="px-1 py-2 text-[12px] text-ink-3">No one yet{readOnly ? "" : ": drag a name here, or press +"}</p>}
              </div>
              {adding === i && <AddPicker option={i} people={[...people, ...away].filter((s) => groupOf(s.id) !== i)} groupOf={groupOf} options={q.options} onPick={(sid) => { setAdding(null); void move(sid, i); }} onClose={() => setAdding(null)} />}
            </div>
          );
        })}
      </div>
      <div {...drop(NONE, null)} className={`rounded-xl border p-2.5 transition-colors ${over === NONE ? "border-[#4b56a8] bg-[#eef0fb]" : "border-line bg-white"}`}>
        <div className="mb-2 text-[11.5px] font-medium uppercase tracking-[0.06em] text-ink-3">Not signed up · {none.length}</div>
        {none.length ? <div className="flex flex-wrap gap-1.5">{none.map((s) => <div key={s.id} className="w-44"><Person id={s.id} name={s.name} /></div>)}</div>
          : <p className="text-[12.5px] text-ink-3">Everyone is in a group.</p>}
        {away.length > 0 && <p className="mt-2 text-[12px] text-ink-3">{away.length} on another path {away.length === 1 ? "doesn’t" : "don’t"} have this card: {away.slice(0, 4).map((s) => s.name.split(" ")[0]).join(", ")}{away.length > 4 ? ` and ${away.length - 4} more` : ""}.{readOnly ? "" : " You can still put them in a group with +."}</p>}
      </div>
      {!readOnly && <p className="text-[12px] text-ink-3">Drag a name to move someone, or use a group’s + and a name’s ×. {locked ? "Students can’t change their group now; you still can." : "Students can change their own group until you lock the groups."}</p>}
    </section>
  );
}

/** A group's +: who isn't in it, those not signed up first. */
function AddPicker({ option, people, groupOf, options, onPick, onClose }: { option: number; people: { id: string; name: string }[]; groupOf: (sid: string) => number | null; options: string[]; onPick: (sid: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [onClose]);
  const sorted = [...people].sort((a, b) => Number(groupOf(a.id) !== null) - Number(groupOf(b.id) !== null) || a.name.localeCompare(b.name));
  return (
    <div ref={box} role="listbox" aria-label={`Add to ${options[option]}`} className="pop absolute right-2 top-10 z-20 max-h-64 w-56 overflow-y-auto rounded-xl border border-line bg-white p-1.5 shadow-[0_16px_40px_-16px_rgba(0,0,0,0.35)]">
      {sorted.length ? sorted.map((s) => {
        const g = groupOf(s.id);
        return (
          <button key={s.id} role="option" aria-selected={false} onClick={() => onPick(s.id)} className="press flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-lane">
            <Avatar name={s.name} size={20} /><span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="text-[11.5px] text-ink-3">{g === null ? "not signed up" : options[g]}</span>
          </button>
        );
      }) : <p className="px-2 py-1.5 text-[12.5px] text-ink-3">Everyone is in this group.</p>}
    </div>
  );
}
