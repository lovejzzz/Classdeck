"use client";

import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { numberIn } from "@/lib/markdown";

type At = { cell: HTMLTableCellElement; top: number; left: number; w: number; h: number; tTop: number; tLeft: number; row: number; rows: number; cols: number };

/**
 * A table's rows and columns, changed on the table itself: pointing at a cell shows a + on its edges (a row or column
 * there) and a − at the head of its row and column. Cells chosen together are added up.
 */
export function TableTools({ editor, box }: { editor: Editor; box: React.RefObject<HTMLDivElement | null> }) {
  const [at, setAt] = useState<At | null>(null);
  const [sum, setSum] = useState<{ total: number; n: number; left: number; top: number } | null>(null);
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    let cell: HTMLTableCellElement | null = null;
    const measure = (c: HTMLTableCellElement | null): At | null => {
      const t = c?.closest("table");
      if (!c || !t || !b.contains(c)) return null;
      const o = b.getBoundingClientRect(), r = c.getBoundingClientRect(), q = t.getBoundingClientRect(), tr = c.parentElement as HTMLTableRowElement;
      return { cell: c, top: r.top - o.top, left: r.left - o.left, w: r.width, h: r.height, tTop: q.top - o.top, tLeft: q.left - o.left, row: tr.rowIndex, rows: t.rows.length, cols: tr.cells.length };
    };
    /** The cell the cursor's in (there's nothing to point with on a touch screen). */
    const mine = () => {
      const { $from } = editor.state.selection;
      for (let d = $from.depth; d > 0; d--) if (["tableCell", "tableHeader"].includes($from.node(d).type.name)) return editor.view.nodeDOM($from.before(d)) as HTMLTableCellElement | null;
      return null;
    };
    const show = () => setAt(measure(cell?.isConnected ? cell : editor.isFocused ? mine() : null));
    const over = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.buttons) return;
      const t = e.target as HTMLElement;
      if (t.closest("[data-table-tool]")) return;
      const c = t.closest<HTMLTableCellElement>("td, th");
      if (c) cell = c;
      // Just outside it is still it: its buttons stand on its edge.
      else { const q = cell?.closest("table")?.getBoundingClientRect(); if (!q || e.clientX < q.left - 18 || e.clientX > q.right + 18 || e.clientY < q.top - 18 || e.clientY > q.bottom + 18) cell = null; }
      show();
    };
    const out = () => { cell = null; show(); };
    const cells = () => {
      const s = editor.state.selection;
      let total = 0, n = 0;
      if (s instanceof CellSelection) s.forEachCell((c) => { const v = numberIn(c.textContent); if (v !== null && !c.textContent.trim().startsWith("=")) { total += v; n++; } });
      if (!(s instanceof CellSelection) || n < 2) return setSum(null);
      const o = b.getBoundingClientRect(), r = [...b.querySelectorAll(".selectedCell")].map((x) => x.getBoundingClientRect());
      setSum(r.length ? { total: Math.round(total * 100) / 100, n, left: Math.max(...r.map((x) => x.right)) - o.left, top: Math.max(...r.map((x) => x.bottom)) - o.top } : null);
    };
    const all = () => { show(); requestAnimationFrame(cells); };
    b.addEventListener("pointermove", over); b.addEventListener("pointerleave", out);
    editor.on("transaction", all); editor.on("blur", all);
    const ro = new ResizeObserver(all);
    ro.observe(b);
    return () => { b.removeEventListener("pointermove", over); b.removeEventListener("pointerleave", out); editor.off("transaction", all); editor.off("blur", all); ro.disconnect(); };
  }, [editor, box]);
  if (!editor.isEditable) return null;
  const run = (what: "rowBefore" | "rowAfter" | "colBefore" | "colAfter" | "row" | "col") => {
    if (!at?.cell.isConnected) return;
    const c = editor.chain().focus().setTextSelection(editor.view.posAtDOM(at.cell, 0));
    if (what === "rowBefore") c.addRowBefore().run();
    else if (what === "rowAfter") c.addRowAfter().run();
    else if (what === "colBefore") c.addColumnBefore().run();
    else if (what === "colAfter") c.addColumnAfter().run();
    // The last row or column: the table.
    else if (what === "row" ? at.rows <= 1 : at.cols <= 1) c.deleteTable().run();
    else if (what === "col") c.deleteColumn().run();
    // The first row is the header: the next one takes its place.
    else if (at.row === 0) { c.deleteRow().run(); editor.chain().toggleHeaderRow().run(); }
    else c.deleteRow().run();
  };
  /** The total, into the cell under what's chosen (a new row, when there's none or it's taken). */
  const put = () => {
    const s = editor.state.selection;
    if (!sum || !(s instanceof CellSelection)) return;
    const table = s.$anchorCell.node(-1), start = s.$anchorCell.start(-1), map = TableMap.get(table);
    const rect = map.rectBetween(s.$anchorCell.pos - start, s.$headCell.pos - start), text = String(sum.total);
    const fill = (row: number) => {
      const t = editor.state.doc.nodeAt(start - 1)!, pos = start + TableMap.get(t).map[row * map.width + rect.right - 1];
      editor.chain().focus().setTextSelection(pos + 2).insertContent(text).run();
    };
    const under = rect.bottom < map.height ? table.nodeAt(map.map[rect.bottom * map.width + rect.right - 1]) : null;
    if (under && !under.textContent.trim()) return fill(rect.bottom);
    const last = start + map.map[(rect.bottom - 1) * map.width + rect.right - 1];
    editor.chain().focus().setTextSelection(last + 2).addRowAfter().run();
    fill(rect.bottom);
  };
  const knob = "press absolute z-[5] grid h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-[13px] leading-none text-ink-3 shadow-[0_1px_3px_rgba(20,20,18,0.16)] before:absolute before:-inset-1 before:content-[''] hover:border-[#4b56a8] hover:bg-[#4b56a8] hover:text-white pointer-coarse:h-6 pointer-coarse:w-6";
  const gone = "hover:!border-bad hover:!bg-bad";
  const K = (p: { label: string; x: number; y: number; on: () => void; minus?: boolean }) => <button type="button" data-table-tool tabIndex={-1} aria-label={p.label} title={p.label} onMouseDown={(e) => e.preventDefault()} onClick={p.on} className={`${knob} ${p.minus ? gone : ""}`} style={{ left: p.x, top: p.y }}>{p.minus ? "−" : "+"}</button>;
  return (
    <>
      {at && <>
        {K({ label: "Add a column here", x: at.left, y: at.tTop, on: () => run("colBefore") })}
        {K({ label: "Add a column here", x: at.left + at.w, y: at.tTop, on: () => run("colAfter") })}
        {K({ label: "Delete this column", x: at.left + at.w / 2, y: at.tTop, on: () => run("col"), minus: true })}
        {at.row > 0 && K({ label: "Add a row here", x: at.tLeft, y: at.top, on: () => run("rowBefore") })}
        {K({ label: "Add a row here", x: at.tLeft, y: at.top + at.h, on: () => run("rowAfter") })}
        {K({ label: "Delete this row", x: at.tLeft, y: at.top + at.h / 2, on: () => run("row"), minus: true })}
      </>}
      {sum && <button type="button" data-table-tool data-table-sum title="Put it in the cell below" onMouseDown={(e) => e.preventDefault()} onClick={put}
        className="press pop absolute z-[6] -translate-x-full whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[12px] font-medium text-white shadow-[0_6px_16px_-6px_rgba(20,20,18,0.5)]" style={{ left: sum.left, top: sum.top + 5 }}>Sum {sum.total}</button>}
    </>
  );
}
