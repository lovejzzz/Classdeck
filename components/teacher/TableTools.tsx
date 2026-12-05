"use client";
"use no memo";
// It works on the editor's own document and its DOM, in event handlers: refs and the DOM are read and written there.
/* eslint-disable react-hooks/refs, react-hooks/immutability, react-hooks/preserve-manual-memoization */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { numberIn } from "@/lib/markdown";
import { reducedMotion } from "@/lib/spring";
import { zoomOf } from "@/lib/zoom";

type Box = { x: number; y: number; w: number; h: number };
type Tbl = Box & { el: HTMLTableElement; cols: (Box & { name: string })[]; rows: (Box & { name: string })[] };
type Axis = "c" | "r";
const STRIP = 20, TAB = 20;
const Sign = ({ minus }: { minus?: boolean }) => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d={minus ? "M2 6h8" : "M2 6h8M6 2v8"} /></svg>;

/**
 * A table's rows and columns, changed on the table itself. Over it A B C and beside it 1 2 3: press one to choose the
 * whole column or row (drag for several), twice to name it. − takes away what's chosen, + adds one after it or at the
 * end. The lines between them can be dragged. Cells chosen together are added up.
 */
export function TableTools({ editor, box }: { editor: Editor; box: React.RefObject<HTMLDivElement | null> }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [tables, setTables] = useState<Tbl[]>([]);
  const [on, setOn] = useState<HTMLTableElement | null>(null);
  const [picked, setPicked] = useState<{ el: HTMLTableElement; t: Axis; a: number; b: number } | null>(null);
  const [naming, setNaming] = useState<{ el: HTMLTableElement; t: Axis; k: number } | null>(null);
  const [sum, setSum] = useState<{ total: number; x: number; y: number } | null>(null);
  const [line, setLine] = useState<{ el: HTMLTableElement; t: Axis; k: number; held: boolean } | null>(null);
  const sheet = useRef<HTMLStyleElement>(null);
  const choosing = useRef(false), last = useRef({ key: "", at: 0 });
  const now = useRef({ picked });
  useEffect(() => { now.current.picked = picked; });

  const measure = useCallback(() => {
    const b = box.current;
    if (!b) return;
    // Measured on the screen, placed in the box's own pixels (the page may be zoomed for bigger text: lib/zoom.ts).
    const o = b.getBoundingClientRect(), z = zoomOf(b), at = (e: Element): Box => { const r = e.getBoundingClientRect(); return { x: (r.left - o.left) / z, y: (r.top - o.top) / z, w: r.width / z, h: r.height / z }; };
    setTables([...b.querySelectorAll<HTMLTableElement>(".rich-editor-content table")].filter((t) => t.rows.length).map((el) => ({
      el, ...at(el),
      cols: [...el.rows[0].cells].map((c) => ({ ...at(c), name: c.dataset.name ?? "" })),
      rows: [...el.rows].map((r) => ({ ...at(r), name: r.dataset.name ?? "" })),
    })));
  }, [box]);

  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const mine = () => { const n = editor.view.domAtPos(editor.state.selection.from).node; return (n instanceof Element ? n : n.parentElement)?.closest?.("table") ?? null; };
    let hovered: HTMLTableElement | null = null;
    const show = () => setOn(hovered?.isConnected ? hovered : editor.isFocused || b.contains(document.activeElement) ? (mine() as HTMLTableElement | null) : null);
    const all = () => {
      measure(); show();
      const s = editor.state.selection;
      if (!choosing.current && !(s instanceof CellSelection && (s.isColSelection() || s.isRowSelection()))) setPicked(null);
      let total = 0, n = 0;
      if (s instanceof CellSelection && !now.current.picked && !choosing.current) s.forEachCell((c) => { const v = numberIn(c.textContent); if (v !== null && !c.textContent.trim().startsWith("=")) { total += v; n++; } });
      requestAnimationFrame(() => {
        const o = b.getBoundingClientRect(), z = zoomOf(b), r = n > 1 ? [...b.querySelectorAll(".selectedCell")].map((x) => x.getBoundingClientRect()) : [];
        setSum(r.length ? { total: Math.round(total * 100) / 100, x: (Math.max(...r.map((x) => x.right)) - o.left) / z, y: (Math.max(...r.map((x) => x.bottom)) - o.top) / z } : null);
      });
    };
    const over = (e: PointerEvent) => {
      if (e.buttons || e.pointerType === "touch") return;
      const r = b.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      // It, or the room round it where its strips are.
      const t = [...b.querySelectorAll<HTMLTableElement>(".rich-editor-content table")].find((el) => { const q = el.getBoundingClientRect(); return x > 0 && e.clientY > q.top - STRIP - TAB && e.clientY < q.bottom + TAB + 4 && e.clientX < q.right + TAB + 4 && y > 0; }) ?? null;
      if (t !== hovered) { hovered = t; show(); }
    };
    const out = () => { hovered = null; show(); };
    const press = (e: PointerEvent) => { if (!(e.target as Element).closest("[data-table-tool]")) { setPicked(null); now.current.picked = null; } };
    const key = (e: KeyboardEvent) => {
      const p = now.current.picked;
      if (!p || (e.key !== "Delete" && e.key !== "Backspace") || (e.target as Element).closest("input")) return;
      e.preventDefault(); e.stopPropagation();
      remove.current();
    };
    b.addEventListener("pointermove", over); b.addEventListener("pointerleave", out); b.addEventListener("pointerdown", press); b.addEventListener("keydown", key, true);
    editor.on("transaction", all); editor.on("focus", all); editor.on("blur", all);
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    const first = requestAnimationFrame(all);
    return () => { cancelAnimationFrame(first); ro.disconnect(); b.removeEventListener("pointermove", over); b.removeEventListener("pointerleave", out); b.removeEventListener("pointerdown", press); b.removeEventListener("keydown", key, true); editor.off("transaction", all); editor.off("focus", all); editor.off("blur", all); };
  }, [editor, box, measure]);

  /** Where a table is in the document, and its cells. */
  const find = (el: HTMLTableElement) => {
    const $p = editor.state.doc.resolve(editor.view.posAtDOM(el.rows[0].cells[0], 0));
    for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === "table") { const node = $p.node(d); return { node, pos: $p.before(d), start: $p.start(d), map: TableMap.get(node) }; }
    return null;
  };
  const cellAt = (f: NonNullable<ReturnType<typeof find>>, row: number, col: number) => f.start + f.map.map[row * f.map.width + col];
  const pick = (el: HTMLTableElement, t: Axis, a: number, b: number) => {
    const f = find(el);
    if (!f) return;
    const $ = (k: number) => editor.state.doc.resolve(t === "c" ? cellAt(f, 0, k) : cellAt(f, k, 0));
    const p = { el, t, a, b };
    now.current.picked = p;
    setPicked(p);
    editor.view.dispatch(editor.state.tr.setSelection(t === "c" ? CellSelection.colSelection($(a), $(b)) : CellSelection.rowSelection($(a), $(b))));
    editor.view.focus();
  };
  const remove = useRef(() => {});
  const doRemove = () => {
    const p = now.current.picked, f = p && find(p.el);
    if (!p || !f) return;
    const lo = Math.min(p.a, p.b), n = Math.abs(p.a - p.b) + 1;
    now.current.picked = null;
    setPicked(null);
    const tr = editor.state.tr;
    // All of it: the table.
    if (n >= (p.t === "c" ? f.map.width : f.map.height)) { tr.delete(f.pos, f.pos + f.node.nodeSize); editor.view.dispatch(tr.scrollIntoView()); return editor.view.focus(); }
    if (p.t === "c") for (let r = f.map.height - 1; r >= 0; r--) for (let c = lo + n - 1; c >= lo; c--) { const at = cellAt(f, r, c); tr.delete(at, at + f.node.nodeAt(at - f.start)!.nodeSize); }
    else {
      // The first row goes: the next one is the header, with the columns' widths and names.
      if (lo === 0) for (let c = 0; c < f.map.width; c++) { const at = cellAt(f, n, c), was = f.node.nodeAt(f.map.map[c])!, cell = f.node.nodeAt(at - f.start)!; tr.setNodeMarkup(at, editor.schema.nodes.tableHeader, { ...cell.attrs, w: was.attrs.w, name: was.attrs.name }); }
      let from = f.start;
      for (let r = 0; r < lo; r++) from += f.node.child(r).nodeSize;
      let to = from;
      for (let r = lo; r < lo + n; r++) to += f.node.child(r).nodeSize;
      tr.delete(from, to);
    }
    const left = tr.doc.nodeAt(f.pos);
    if (left) tr.setSelection(TextSelection.near(tr.doc.resolve(f.start + 2)));
    editor.view.dispatch(tr);
    editor.view.focus();
  };
  useEffect(() => { remove.current = doRemove; });
  const add = (el: HTMLTableElement, t: Axis) => {
    const f = find(el), p = now.current.picked;
    if (!f) return;
    const i = p?.el === el && p.t === t ? Math.max(p.a, p.b) : (t === "c" ? f.map.width : f.map.height) - 1;
    const inside = t === "c" ? cellAt(f, 0, i) : cellAt(f, i, 0);
    now.current.picked = null;
    const c = editor.chain().setTextSelection(inside + 2);
    if (t === "c") c.addColumnAfter().run(); else c.addRowAfter().run();
    const g = find(box.current!.querySelectorAll<HTMLTableElement>(".rich-editor-content table")[tables.findIndex((x) => x.el === el)] ?? el);
    if (!g) return;
    const tr = editor.state.tr;
    editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, (t === "c" ? cellAt(g, 0, i + 1) : cellAt(g, i + 1, 0)) + 2)));
    editor.view.focus();
  };
  const rename = (el: HTMLTableElement, t: Axis, k: number, name: string) => {
    const f = find(el);
    setNaming(null);
    if (!f) return;
    let pos = f.start;
    if (t === "c") pos = cellAt(f, 0, k); else for (let r = 0; r < k; r++) pos += f.node.child(r).nodeSize;
    editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, "name", name.trim().replace(/\s+/g, " ").slice(0, 60) || null));
    editor.view.focus();
  };
  /** The total, into the cell under what's chosen (a new row, when there's none or it's taken). */
  const putSum = () => {
    const s = editor.state.selection;
    if (!sum || !(s instanceof CellSelection)) return;
    const table = s.$anchorCell.node(-1), start = s.$anchorCell.start(-1), map = TableMap.get(table), text = String(sum.total);
    const rect = map.rectBetween(s.$anchorCell.pos - start, s.$headCell.pos - start);
    const fill = (row: number) => { const t = editor.state.doc.nodeAt(start - 1)!, m = TableMap.get(t); editor.chain().focus().setTextSelection(start + m.map[row * m.width + rect.right - 1] + 2).insertContent(text).run(); };
    const under = rect.bottom < map.height ? table.nodeAt(map.map[rect.bottom * map.width + rect.right - 1]) : null;
    if (under && !under.textContent.trim()) return fill(rect.bottom);
    editor.chain().focus().setTextSelection(start + map.map[(rect.bottom - 1) * map.width + rect.right - 1] + 2).addRowAfter().run();
    fill(rect.bottom);
  };

  /** A rule for a table that the document doesn't know of (it's only while its line is in hand). */
  const path = (el: Element) => {
    let p = "", n: Element | null = el;
    while (n && !n.classList.contains("rich-editor-content")) { const up: Element | null = n.parentElement; p = ` > :nth-child(${[...(up?.children ?? [])].indexOf(n) + 1})${p}`; n = up; }
    return `[data-rt="${uid}"] .rich-editor-content${p}`;
  };
  const rule = (css: string) => { if (sheet.current) sheet.current.textContent = css; };
  /** A line in hand: it follows the pointer on a spring, gives a little past its end, and settles when let go. */
  const dragLine = (e: React.PointerEvent, el: HTMLTableElement, t: Axis, k: number) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    const table = path(el), from = t === "c" ? e.clientX : e.clientY;
    const widths = [...el.rows[0].cells].map((c) => c.getBoundingClientRect().width), full = widths.reduce((a, b) => a + b, 0), MIN = Math.min(48, full / widths.length);
    // A row's height is set in the page's own pixels; it's measured, and the pointer moves, on the screen (lib/zoom.ts).
    const z = t === "r" ? zoomOf(el) : 1;
    const rowEl = el.rows[k], font = parseFloat(getComputedStyle(rowEl).fontSize) || 14, tall = rowEl.getBoundingClientRect().height / z;
    const rowPath = t === "r" ? path(rowEl) : "";
    let least = 0;
    if (t === "r") { rule(`${rowPath}{height:1px!important}`); least = rowEl.getBoundingClientRect().height / z; rule(""); }
    const pair = t === "c" ? widths[k] + widths[k + 1] : 0, lo = t === "c" ? MIN : least, hi = t === "c" ? pair - MIN : 1600;
    const start = t === "c" ? widths[k] : tall;
    let at = start, v = 0, target = start, held = true, frame = 0, before = e.timeStamp;
    const soft = (x: number) => (x < lo ? lo - (lo - x) * 0.18 : x > hi ? hi + (x - hi) * 0.18 : x);
    const draw = () => {
      if (t === "c") { const w = widths.map((x, i) => (i === k ? at : i === k + 1 ? pair - at : x)); rule(w.map((x, i) => `${table} > tbody > tr:first-child > :nth-child(${i + 1}){width:${Math.max(0.5, (x / full) * 100)}%!important}`).join("")); }
      // (What's written in it keeps it open; pulled below that, the line gives a little.)
      else rule(`${rowPath}{height:${Math.max(1, at)}px!important}`);
      measure();
    };
    const done = () => {
      const f = find(el);
      if (f) {
        const tr = editor.state.tr;
        if (t === "c") widths.map((x, i) => (i === k ? at : i === k + 1 ? pair - at : x)).forEach((x, i) => tr.setNodeAttribute(cellAt(f, 0, i), "w", Math.round((x / full) * 1000) / 10));
        else { let pos = f.start; for (let r = 0; r < k; r++) pos += f.node.child(r).nodeSize; tr.setNodeAttribute(pos, "h", at <= least + 1 ? null : Math.min(6000, Math.round((at / font) * 100))); }
        editor.view.dispatch(tr);
      }
      rule(""); measure(); setLine(null);
      choosing.current = false;
    };
    const tick = (time: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (time - before) / 1000));
      before = time;
      // Stiff enough to stay with the pointer, loose enough to swing a little as it stops.
      if (reducedMotion()) { at = target; v = 0; }
      else for (let i = 0; i < 4; i++) { v += (-560 * (at - target) - 29 * v) * (dt / 4); at += v * (dt / 4); }
      draw();
      if (!held && Math.abs(at - target) < 0.25 && Math.abs(v) < 4) { at = target; return done(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => { target = soft(start + ((t === "c" ? ev.clientX : ev.clientY) - from) / z); };
    const up = () => { held = false; target = Math.max(lo, Math.min(hi, target)); end(); };
    const esc = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); target = start; held = false; end(); } };
    const end = () => { document.body.style.cursor = ""; window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); window.removeEventListener("keydown", esc, true); };
    document.body.style.cursor = t === "c" ? "col-resize" : "row-resize";
    choosing.current = true;
    setLine({ el, t, k, held: true });
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up); window.addEventListener("keydown", esc, true);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  };

  const pressStrip = (e: React.PointerEvent, el: HTMLTableElement, t: Axis, k: number) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (naming) (document.activeElement as HTMLElement | null)?.blur();
    const key = `${t}${k}`, twice = last.current.key === key && e.timeStamp - last.current.at < 400;
    last.current = { key: twice ? "" : key, at: e.timeStamp };
    if (twice) {
      // Its name is being typed: the column isn't chosen any more.
      setPicked(null);
      now.current.picked = null;
      const f = find(el);
      if (f) editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, (t === "c" ? cellAt(f, 0, k) : cellAt(f, k, 0)) + 2)));
      return setNaming({ el, t, k });
    }
    pick(el, t, k, k);
    const move = (ev: PointerEvent) => {
      const s = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-strip]")?.dataset.strip;
      const p = now.current.picked;
      if (s && p && s[0] === t && +s.slice(1) !== p.b && box.current?.contains(document.elementFromPoint(ev.clientX, ev.clientY))) pick(p.el, t, k, +s.slice(1));
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };

  const edit = editor.isEditable;
  const tab = (label: string, x: number, y: number, round: string, fn: () => void, minus = false) => (
    <button key={label} type="button" data-table-tool tabIndex={-1} aria-label={label} title={label} onMouseDown={(e) => e.preventDefault()} onClick={fn}
      className={`absolute z-[7] grid place-items-center bg-[#e9e8e3] text-[#6d6d66] transition-colors hover:text-white ${minus ? "hover:bg-bad" : "hover:bg-[#4b56a8]"}`} style={{ left: x, top: y, width: TAB, height: TAB, borderRadius: round }}><Sign minus={minus} /></button>
  );
  return (
    <>
      <style ref={sheet} />
      {tables.map((t, ti) => {
        const open = edit && on === t.el, named = t.cols.some((c) => c.name) || t.rows.some((r) => r.name);
        if (!open && !named) return null;
        const p = open && picked?.el === t.el ? picked : null, lo = p ? Math.min(p.a, p.b) : -1, hi = p ? Math.max(p.a, p.b) : -1;
        const W = t.rows.some((r) => r.name) ? Math.min(96, Math.max(24, 16 + Math.max(...t.rows.map((r) => r.name.length)) * 6.4)) : 24;
        const strip = (axis: Axis, k: number, name: string, b: Box) => {
          const chosen = p?.t === axis && k >= lo && k <= hi;
          if (!open && !(axis === "c" ? t.cols : t.rows).some((x) => x.name)) return null;
          if (naming?.el === t.el && naming.t === axis && naming.k === k) return <NameBox key={`${axis}${k}`} label={axis === "c" ? "Column name" : "Row name"} value={name} hint={axis === "c" ? letters(k) : String(k + 1)} box={axis === "c" ? { ...b, w: Math.max(b.w, 72) } : { ...b, x: b.x + b.w - Math.max(b.w, 92), w: Math.max(b.w, 92) }} onDone={(v) => (v === null ? (setNaming(null), editor.view.focus()) : rename(t.el, axis, k, v))} />;
          return (
            <div key={`${axis}${k}`} data-table-tool data-strip={`${axis}${k}`} role="button" aria-label={`${axis === "c" ? "Column" : "Row"} ${name || (axis === "c" ? letters(k) : k + 1)}`} aria-pressed={chosen} title={edit ? (name ? `${name} (double-click to rename)` : "Double-click to name it") : name}
              onPointerDown={(e) => edit && pressStrip(e, t.el, axis, k)} onMouseDown={(e) => e.preventDefault()}
              className={`absolute z-[5] flex touch-none select-none items-center justify-center border px-1 text-[11px] leading-none ${edit ? "cursor-pointer" : ""} ${chosen ? "border-[#4b56a8] bg-[#4b56a8] text-white" : open ? "border-[#e3e1dc] bg-[#f7f6f3] hover:bg-[#e9ecf9] hover:text-[#4b56a8]" : "border-transparent"} ${name ? "font-semibold" : "font-normal"} ${chosen ? "" : name ? "text-ink-2" : "text-ink-3"}`} style={{ left: b.x, top: b.y, width: b.w, height: b.h }}>
              <span className="truncate">{name || (open ? (axis === "c" ? letters(k) : k + 1) : "")}</span>
            </div>
          );
        };
        const a = p ? (p.t === "c" ? t.cols[lo] : t.rows[lo]) : undefined, z = p ? (p.t === "c" ? t.cols[hi] : t.rows[hi]) : undefined;
        return (
          <div key={ti} data-table-tools>
            {t.cols.map((c, k) => strip("c", k, c.name, { x: c.x - 0.5, y: t.y - STRIP, w: c.w + 1, h: STRIP + 1 }))}
            {t.rows.map((r, k) => strip("r", k, r.name, { x: t.x - W, y: r.y - 0.5, w: W + 1, h: r.h + 1 }))}
            {open && tab(`Add a column${p?.t === "c" ? " after it" : ""}`, t.x + t.w + 1, t.y - STRIP, "0 8px 8px 0", () => add(t.el, "c"))}
            {open && tab(`Add a row${p?.t === "r" ? " after it" : ""}`, t.x - W / 2 - TAB / 2, t.y + t.h + 1, "0 0 8px 8px", () => add(t.el, "r"))}
            {a && z && p && (p.t === "c" ? tab(hi > lo ? "Delete these columns" : "Delete this column", (a.x + z.x + z.w) / 2 - TAB / 2, t.y - STRIP - TAB, "8px 8px 0 0", doRemove, true)
              : tab(hi > lo ? "Delete these rows" : "Delete this row", t.x - W - TAB, (a.y + z.y + z.h) / 2 - TAB / 2, "8px 0 0 8px", doRemove, true))}
            {open && t.cols.slice(0, -1).map((c, k) => {
              const here = line?.el === t.el && line.t === "c" && line.k === k;
              return <div key={`lc${k}`} data-table-tool data-line={`c${k}`} onPointerDown={(e) => dragLine(e, t.el, "c", k)} onMouseDown={(e) => e.preventDefault()} className="group/line absolute z-[4] w-[9px] -translate-x-1/2 cursor-col-resize touch-none" style={{ left: c.x + c.w, top: t.y, height: t.h }}><span className={`pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 rounded-full bg-[#4b56a8] transition-[opacity,width] duration-200 ease-out ${here ? "w-[3px] opacity-90" : "w-[2px] opacity-0 group-hover/line:opacity-40"}`} /></div>;
            })}
            {open && t.rows.map((r, k) => {
              const here = line?.el === t.el && line.t === "r" && line.k === k;
              return <div key={`lr${k}`} data-table-tool data-line={`r${k}`} onPointerDown={(e) => dragLine(e, t.el, "r", k)} onMouseDown={(e) => e.preventDefault()} className="group/line absolute z-[4] h-[7px] -translate-y-1/2 cursor-row-resize touch-none" style={{ top: r.y + r.h, left: t.x, width: t.w }}><span className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full bg-[#4b56a8] transition-[opacity,height] duration-200 ease-out ${here ? "h-[3px] opacity-90" : "h-[2px] opacity-0 group-hover/line:opacity-40"}`} /></div>;
            })}
          </div>
        );
      })}
      {edit && sum && <button type="button" data-table-tool data-table-sum title="Put it in the cell below" onMouseDown={(e) => e.preventDefault()} onClick={putSum}
        className="press pop absolute z-[8] -translate-x-full whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[12px] font-medium text-white shadow-[0_6px_16px_-6px_rgba(20,20,18,0.5)]" style={{ left: sum.x, top: sum.y + 5 }}>Sum {sum.total}</button>}
      <RtMark box={box} uid={uid} />
    </>
  );
}
/** A, B … Z, AA, AB … */
const letters = (k: number): string => (k >= 26 ? letters(Math.floor(k / 26) - 1) : "") + String.fromCharCode(65 + (k % 26));
/** Marks the editor, so a rule for one of its tables is only for it. */
function RtMark({ box, uid }: { box: React.RefObject<HTMLDivElement | null>; uid: string }) {
  useEffect(() => { if (box.current) box.current.dataset.rt = uid; }, [box, uid]);
  return null;
}
/** A column's or row's name, being typed: Enter (or leaving) keeps it, Escape doesn't. Empty: its letter or number again. */
function NameBox({ value, hint, label, box, onDone }: { value: string; hint: string; label: string; box: Box; onDone: (v: string | null) => void }) {
  const [text, setText] = useState(value), done = useRef(false);
  const el = useRef<HTMLInputElement>(null);
  useEffect(() => { el.current?.focus(); el.current?.select(); }, []);
  const end = (v: string | null) => { if (!done.current) { done.current = true; onDone(v); } };
  return <input ref={el} data-table-tool aria-label={label} value={text} placeholder={hint} maxLength={60} onChange={(e) => setText(e.target.value)} onBlur={() => end(text)} onPointerDown={(e) => e.stopPropagation()}
    onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); end(text); } else if (e.key === "Escape") { e.preventDefault(); end(null); } }}
    className="absolute z-[9] border-2 border-[#4b56a8] bg-white px-1 text-center text-[11px] font-semibold text-ink outline-none" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />;
}
