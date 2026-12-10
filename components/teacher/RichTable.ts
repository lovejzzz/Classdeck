import { Extension, type JSONContent } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Table, TableCell, TableHeader, TableRow, renderTableToMarkdown } from "@tiptap/extension-table";
import { evenWidths, readShape, SHAPE_LINE, writeShape } from "@/lib/tableshape";
import { evaluate, isFormula } from "@/lib/formula";

// The first row's cells say how wide their columns are and what they're called; a row says how tall it is and its name.
const cellAttrs = {
  w: { default: null as number | null, parseHTML: (el: HTMLElement) => Number(el.dataset.w) || null, renderHTML: (a: { w?: number | null }) => (a.w ? { "data-w": a.w, style: `width:${a.w}%` } : {}) },
  name: { default: null as string | null, parseHTML: (el: HTMLElement) => el.dataset.name || null, renderHTML: (a: { name?: string | null }) => (a.name ? { "data-name": a.name } : {}) },
};
const Header = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellAttrs }; } });
const Cell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellAttrs }; } });
const Row = TableRow.extend({
  addAttributes() {
    return {
      h: { default: null, parseHTML: (el: HTMLElement) => Number(el.dataset.h) || null, renderHTML: (a: { h?: number | null }) => (a.h ? { "data-h": a.h, style: `height:${a.h / 100}em` } : {}) },
      name: cellAttrs.name,
    };
  },
});
const Tab = Table.extend({
  // Merged cells and cell colours from a Google Sheet (written as they came: nothing here makes them).
  addAttributes() { return { ...this.parent?.(), merges: { default: null, renderHTML: () => ({}) }, fills: { default: null, renderHTML: () => ({}) } }; },
  // (Not its own: the widths are the cells'.)
  renderHTML({ HTMLAttributes }) { return ["table", HTMLAttributes, ["tbody", 0]]; },
  renderMarkdown: (node, h) => {
    const rows = node.content ?? [], first = rows[0]?.content ?? [];
    const shape = writeShape({ w: first.some((c) => c.attrs?.w) ? evenWidths(first.map((c) => c.attrs?.w)) ?? undefined : undefined, h: rows.map((r) => r.attrs?.h ?? null), c: first.map((c) => c.attrs?.name ?? ""), r: rows.map((r) => r.attrs?.name ?? ""), m: node.attrs?.merges ?? undefined, f: node.attrs?.fills ?? undefined });
    const md = renderTableToMarkdown(node, h);
    return shape ? `\n${shape}\n${md.replace(/^\n+/, "")}` : md;
  },
});

/** A table with its {table …} line above it. */
const Shaped = Extension.create({
  name: "shapedTable",
  priority: 1200,
  markdownTokenName: "shapedTable",
  markdownTokenizer: {
    name: "shapedTable",
    level: "block",
    start: (src: string) => src.search(/^\{table /m),
    tokenize: (src, _t, lexer) => {
      const line = src.match(/^(\{table [^\n]*\})[ \t]*\n/);
      if (!line || !SHAPE_LINE.test(line[1])) return undefined;
      const rest = src.slice(line[0].length), blank = rest.search(/\n[ \t]*\n/), only = blank < 0 ? rest : rest.slice(0, blank + 1);
      const table = lexer.blockTokens(only)[0];
      if (table?.type !== "table" || !table.raw) return undefined;
      return { type: "shapedTable", raw: line[0] + rest.slice(0, table.raw.length), shape: line[1], tokens: [table] };
    },
  },
  parseMarkdown: (token, h) => {
    const s = readShape(String(token.shape ?? "")) ?? {}, [t] = h.parseChildren(token.tokens ?? []) as JSONContent[];
    const rows = t?.content ?? [], cols = rows[0]?.content?.length ?? 0, w = s.w?.length === cols ? s.w : undefined;
    rows.forEach((r, i) => {
      r.attrs = { ...r.attrs, h: s.h?.[i] ?? null, name: s.r?.[i] || null };
      if (i === 0) r.content?.forEach((c, j) => { c.attrs = { ...c.attrs, w: w?.[j] ?? null, name: s.c?.[j] || null }; });
    });
    if (t && (s.m || s.f)) t.attrs = { ...t.attrs, merges: s.m ?? null, fills: s.f ?? null };
    return t;
  },
  addKeyboardShortcuts() {
    // A table goes as a line of text does: Backspace right after it, Delete right before it; or in it, when it's empty.
    const gone = (after: boolean) => this.editor.commands.command(({ state, tr, dispatch }) => {
      const { $from, empty } = state.selection;
      if (!empty || !(state.selection instanceof TextSelection)) return false;
      for (let d = $from.depth; d > 0; d--) {
        if ($from.node(d).type.name !== "table") continue;
        const inFirst = $from.index(d) === 0 && $from.index(d + 1) === 0 && $from.parentOffset === 0;
        if ($from.node(d).textContent.trim() || (after && !inFirst)) return false;
        if (dispatch) { tr.delete($from.before(d), $from.after(d)); }
        return true;
      }
      if (after ? $from.parentOffset > 0 : $from.parentOffset < $from.parent.content.size) return false;
      if ($from.depth !== 1) return false;
      const pos = after ? $from.before(1) : $from.after(1), next = after ? state.doc.resolve(pos).nodeBefore : state.doc.resolve(pos).nodeAfter;
      if (next?.type.name !== "table") return false;
      if (dispatch) tr.delete(after ? pos - next.nodeSize : pos, after ? pos : pos + next.nodeSize).scrollIntoView();
      return true;
    });
    return { Backspace: () => gone(true), Delete: () => gone(false) };
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey("tableShape"),
      // Columns added or taken away: the widths make up the whole again. (Each writer's own changes only.)
      appendTransaction(trs, _old, state) {
        if (!trs.some((t) => t.docChanged) || trs.some((t) => t.getMeta("y-sync$"))) return null;
        const tr = state.tr;
        state.doc.descendants((n, pos) => {
          if (n.type.name !== "table") return true;
          const row = n.firstChild, w: (number | null)[] = [];
          row?.forEach((c) => { w.push(c.attrs.w); });
          const even = evenWidths(w);
          if (even && (w.some((x) => !x) || Math.abs(w.reduce<number>((a, x) => a + (x ?? 0), 0) - 100) > 1)) row!.forEach((c, at, j) => { tr.setNodeAttribute(pos + 2 + at, "w", even[j]); });
          return false;
        });
        return tr.docChanged ? tr : null;
      },
      props: {
        // Room left of a table for its rows' names.
        decorations(state) {
          const all: Decoration[] = [];
          const { from, to } = state.selection;
          state.doc.descendants((n, pos) => {
            if (n.type.name !== "table") return true;
            // A sheet's formulas (=C3-B3…) show what they work out to, except in the cell being written in.
            const cells: { pos: number; size: number; r: number; c: number }[] = [];
            const grid: string[][] = [];
            n.forEach((row, rOff, r) => {
              grid[r] = [];
              row.forEach((cell, cOff, c) => { grid[r][c] = cell.textContent; cells.push({ pos: pos + 1 + rOff + 1 + cOff, size: cell.nodeSize, r, c }); });
            });
            if (grid.some((row) => row.some(isFormula))) {
              const shown = evaluate(grid);
              for (const x of cells) {
                if (!isFormula(grid[x.r][x.c])) continue;
                if (from <= x.pos + x.size && to >= x.pos) continue;
                all.push(Decoration.node(x.pos, x.pos + x.size, { class: "qh-formula", "data-value": shown[x.r][x.c] || " ", title: grid[x.r][x.c] }));
              }
            }
            let long = 0;
            n.forEach((r) => { long = Math.max(long, (r.attrs.name ?? "").length); });
            if (long) all.push(Decoration.node(pos, pos + n.nodeSize, { style: `--rows:${Math.min(96, Math.max(24, 16 + long * 6.4))}px` }));
            return false;
          });
          return DecorationSet.create(state.doc, all);
        },
      },
    })];
  },
});

export const RichTable = [Tab.configure({ resizable: false }), Row, Header, Cell, Shaped];
