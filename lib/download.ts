/** Save a text file in the browser. */
export function download(name: string, content: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  a.download = name.replace(/[\\/:*?"<>|]/g, "");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Build a CSV (with a BOM so Excel reads UTF-8). */
export function toCsv(rows: (string | number)[][]) {
  // A cell that starts like a formula (= + - @, or a tab or return) is kept as text: a student's name or answer
  // shouldn't run in the teacher's spreadsheet. (Numbers stay numbers.)
  const esc = (v: string | number) => { const t = typeof v === "number" || /^[+-]?\d+(\.\d+)?%?$/.test(v) || v === "-" || v === "—" ? String(v) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return `"${t.replace(/"/g, '""')}"`; };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\n");
}
