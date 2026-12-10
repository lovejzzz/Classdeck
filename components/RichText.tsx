"use client";

import { CodeBlock } from "./CodeBlock";
import { createContext, Fragment, useContext, useMemo } from "react";
import { blocks, computed, inline, type Block } from "@/lib/markdown";
import { TableChart } from "./TableChart";
import { BASE_SIZE, colorCss } from "@/lib/fonts";
import { FAMILY } from "./fonts";
import { MathText } from "./MathText";

/** Passages to mark (the words a comment is about), found within a run of text. */
const Marks = createContext<string[]>([]);

function Marked({ text, marks }: { text: string; marks: string[] }) {
  const found = marks.map((m) => ({ m, at: m ? text.indexOf(m) : -1 })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  if (!found.length || text.includes("$")) return <MathText text={text} />;
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const f of found) {
    if (f.at < at) continue;
    if (f.at > at) out.push(text.slice(at, f.at));
    out.push(<mark key={f.at} className="rounded-sm bg-[#fff1b8] px-0.5 text-inherit">{f.m}</mark>);
    at = f.at + f.m.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

/** One line, with bold, italic, code, links and math. */
function Line({ text }: { text: string }) {
  const marks = useContext(Marks);
  return (
    <>
      {inline(text).map((x, i) => {
        if (x.note) return <sup key={i} className="px-px text-[0.72em] text-ink-3"><a href={`#fn-${x.note}`} className="hover:text-ink">{x.note}</a></sup>;
        let el: React.ReactNode = x.mention ? <span className="mention" data-mention={x.mention}>{x.t}</span> : x.code ? <code className="rounded bg-lane px-1 py-px font-mono text-[0.9em]">{x.t}</code> : marks.length ? <Marked text={x.t} marks={marks} /> : <MathText text={x.t} />;
        if (x.b) el = <strong className={x.style?.color ? "font-semibold" : "font-semibold text-ink"}>{el}</strong>;
        if (x.i) el = <em>{el}</em>;
        if (x.s) el = <s>{el}</s>;
        if (x.href) el = <a href={x.href} target="_blank" rel="noopener noreferrer" className="text-[#4b56a8] underline underline-offset-2 hover:text-ink">{el}</a>;
        if (x.style) el = <span style={{ fontFamily: x.style.font ? FAMILY[x.style.font] : undefined, fontSize: x.style.size ? `${x.style.size / BASE_SIZE}em` : undefined, color: x.style.color ? colorCss(x.style.color) : undefined }}>{el}</span>;
        return <Fragment key={i}>{el}</Fragment>;
      })}
    </>
  );
}

/** Lines kept as written (a single line break stays a line break, as in a plain-text card). */
/** A short text (a note, a line of feedback) with its **bold**, _italic_, `code` and links shown, line breaks kept. */
export const InlineText = ({ text }: { text: string }) => <Lines lines={text.split("\n")} />;

const Lines = ({ lines }: { lines: string[] }) => <>{lines.map((l, i) => <Fragment key={i}>{i > 0 && <br />}<Line text={l} /></Fragment>)}</>;

function BlockView({ b }: { b: Block }) {
  switch (b.k) {
    case "p": return <p style={b.align ? { textAlign: b.align } : undefined}><Lines lines={b.lines} /></p>;
    case "code": return <CodeBlock code={b.text} lang={/^py/.test(b.lang) ? "python" : "other"} />;
    case "h": {
      const cls = b.level === 1 ? "text-[1.35em] font-semibold tracking-tight" : b.level === 2 ? "text-[1.18em] font-semibold tracking-tight" : "text-[1.05em] font-semibold";
      const st = b.align ? { textAlign: b.align } : undefined;
      return b.level === 1 ? <h3 style={st} className={`${cls} text-ink`}><Line text={b.text} /></h3> : b.level === 2 ? <h4 style={st} className={`${cls} text-ink`}><Line text={b.text} /></h4> : <h5 style={st} className={`${cls} text-ink`}><Line text={b.text} /></h5>;
    }
    case "ul": case "ol": {
      // Items of a list inside the list (indented) sit further in, with a hollow bullet.
      const List = b.k === "ol" ? "ol" : "ul";
      return (
        <List start={b.start} className={`${b.k === "ol" ? "list-decimal" : "list-disc"} space-y-1 pl-6 marker:text-ink-3`}>
          {(() => {
            // Only the list's own items are numbered; items of a list inside it don't count.
            let n = (b.start ?? 1) - 1;
            return b.items.map((x, i) => x.d
              ? <li key={i} className="list-[circle]" style={{ marginLeft: `${x.d * 1.25}rem` }}><Lines lines={x.t.split("\n")} /></li>
              : <li key={i} value={b.k === "ol" ? ++n : undefined}><Lines lines={x.t.split("\n")} /></li>);
          })()}
        </List>
      );
    }
    case "quote": return <div className="rounded-xl border-l-4 border-[#4b56a8]/50 bg-[#eef0fb]/70 px-4 py-2.5"><Lines lines={b.lines} /></div>;
    case "hr": return <hr className="border-line" />;
    case "notes": return (
      <ol className="space-y-0.5 border-t border-line pt-2 text-[0.85em] text-ink-2">
        {b.items.map((n) => <li key={n.id} id={`fn-${n.id}`} className="flex gap-1.5"><sup className="mt-[0.55em] text-[0.8em] text-ink-3">{n.id}</sup><span><Line text={n.text} /></span></li>)}
      </ol>
    );
    case "chart": return <TableChart table={b.table} kind={b.kind} />;
    case "table": {
      // Cells that add up (=SUM, =AVERAGE…) show their result, in bold; a sheet's formulas (=C3-B3…) show theirs.
      const { head, rows, formula, total } = computed(b);
      const names = !!b.shape?.r?.some(Boolean), tall = (r: number) => (b.shape?.h?.[r] ? { height: `${b.shape.h[r]! / 100}em` } : undefined);
      // From a Google Sheet: merged cells (the head is row 0) and cell colours.
      const span = new Map<string, { rs: number; cs: number }>(), hidden = new Set<string>();
      for (const m of b.shape?.m ?? []) {
        span.set(`${m.r},${m.c}`, { rs: m.rs, cs: m.cs });
        for (let r = m.r; r < m.r + m.rs; r++) for (let c = m.c; c < m.c + m.cs; c++) if (r !== m.r || c !== m.c) hidden.add(`${r},${c}`);
      }
      const fill = new Map((b.shape?.f ?? []).map((x) => [`${x.r},${x.c}`, `#${x.color}`]));
      const at = (r: number, c: number) => ({ rowSpan: span.get(`${r},${c}`)?.rs, colSpan: span.get(`${r},${c}`)?.cs, bg: fill.get(`${r},${c}`) });
      const tip = (ri: number, i: number) => (total[ri][i] ? b.rows[ri][i].trim().toUpperCase().replace("=", "") + " of the column above" : formula[ri][i] ? b.rows[ri][i].trim().replace(/\\(.)/g, "$1") : undefined);
      return (
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className={`w-full border-collapse text-[0.92em] ${b.shape?.w ? "table-fixed [overflow-wrap:break-word]" : ""}`} style={b.shape?.w ? { minWidth: Math.min(720, Math.round(5600 / Math.min(...b.shape.w))) + (names ? 96 : 0) } : undefined}>
          {b.shape?.w && <colgroup>{names && <col style={{ width: "6.5em" }} />}{b.shape.w.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>}
          <thead className="bg-lane/70">
            {/* Its columns' own names, when they've been given any. */}
            {b.shape?.c?.some(Boolean) && <tr>{names && <td className="border-b border-line/70" />}{b.head.map((_, i) => <td key={i} className="border-b border-line/70 px-3 py-1 text-[0.86em] text-ink-3">{b.shape?.c?.[i] ?? ""}</td>)}</tr>}
            <tr style={tall(0)}>{names && <td className="border-b border-r border-line/70 px-2 py-1 text-[0.86em] font-normal text-ink-3">{b.shape?.r?.[0] ?? ""}</td>}{head.map((c, i) => hidden.has(`0,${i}`) ? null : <th key={i} rowSpan={at(0, i).rowSpan} colSpan={at(0, i).colSpan} className="border-b border-line px-3 py-2 text-left font-semibold text-ink" style={{ textAlign: b.align[i] ?? (at(0, i).colSpan ? "center" : undefined), background: at(0, i).bg }}><Line text={c} /></th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri} style={tall(ri + 1)} className={total[ri].some(Boolean) ? "bg-lane/60" : "even:bg-lane/30"}>
                {names && <td className="border-r border-t border-line/70 px-2 py-1 align-top text-[0.86em] text-ink-3">{b.shape?.r?.[ri + 1] ?? ""}</td>}
                {r.map((c, i) => hidden.has(`${ri + 1},${i}`) ? null : <td key={i} rowSpan={at(ri + 1, i).rowSpan} colSpan={at(ri + 1, i).colSpan} className={`border-t border-line/70 px-3 py-1.5 align-top ${total[ri][i] ? "font-semibold text-ink" : ""}`} style={{ textAlign: b.align[i] ?? undefined, background: at(ri + 1, i).bg }} title={tip(ri, i)}><Line text={c} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      );
    }
  }
}

/**
 * A card's text, formatted: headings, lists, callouts, dividers, links, tables and math. Plain text shows as it was
 * written. Nothing in it is ever treated as HTML.
 */
export function RichText({ text, className, marks = [] }: { text: string; className?: string; marks?: string[] }) {
  const bs = useMemo(() => blocks(text ?? ""), [text]);
  return <Marks.Provider value={marks}><div className={`space-y-3 ${className ?? ""}`}>{bs.map((b, i) => <BlockView key={i} b={b} />)}</div></Marks.Provider>;
}
