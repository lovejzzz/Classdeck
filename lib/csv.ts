/** Parses CSV (RFC 4180: quoted fields, doubled quotes, newlines inside quotes) into rows keyed by header. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim())) rows.push(row);
  const [head, ...body] = rows;
  if (!head) return [];
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

/** (Olive v0.25) The tables in a file, as a spreadsheet (CSV): one after another, a blank row between. null: none. */
export function csvOf(md: string): string | null {
  const tables: string[][][] = [];
  let cur: string[][] | null = null;
  for (const line of md.split("\n")) {
    const t = line.trim();
    if (/^\|.*\|$/.test(t)) {
      if (/^\|[\s:|-]+\|$/.test(t)) continue;
      (cur ??= []).push(t.slice(1, -1).split("|").map((c) => c.trim().replace(/\*\*|__/g, "")));
    } else if (cur) { tables.push(cur); cur = null; }
  }
  if (cur) tables.push(cur);
  if (!tables.length) return null;
  const cell = (c: string) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return tables.map((rows) => rows.map((r) => r.map(cell).join(",")).join("\r\n")).join("\r\n\r\n") + "\r\n";
}
