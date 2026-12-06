"use client";
// Running a student's Python in the browser: Pyodide (Python built for the web), never on our server. Loaded only when
// someone presses Run.
//
// It runs in a worker inside a sandboxed frame of its own (sandbox="allow-scripts", no allow-same-origin): the frame has
// no origin, so the code can't act as whoever pressed Run (a teacher reading a student's answer) — no cookies, no
// site, no page — and the frame's own CSP lets it reach only where Python itself is downloaded from, so it can't send
// anything anywhere either. (A worker made straight from the page would be the site's own: `import js` reaches fetch.)

const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";
const LIMIT = 10_000;

const WORKER = `
importScripts("${PYODIDE}pyodide.js");
const ready = loadPyodide({ indexURL: "${PYODIDE}" });
onmessage = async (e) => {
  const { id, code, input } = e.data;
  let py;
  try { py = await ready; } catch (err) { postMessage({ id, type: "error", text: "Python couldn't load. Check your connection and try again." }); return; }
  postMessage({ id, type: "start" });
  const answers = (input || "").split("\\n");
  let next = 0;
  py.setStdin({ stdin: () => (next < answers.length && answers[next] !== "" ? answers[next++] : null) });
  py.setStdout({ batched: (s) => postMessage({ id, type: "out", text: s }) });
  py.setStderr({ batched: (s) => postMessage({ id, type: "out", text: s }) });
  try {
    await py.loadPackagesFromImports(code);
    const ns = py.globals.get("dict")();
    try { await py.runPythonAsync(code, { globals: ns }); } finally { ns.destroy(); }
    postMessage({ id, type: "done" });
  } catch (err) {
    postMessage({ id, type: "error", text: String((err && err.message) || err) });
  }
};`;

/** The frame: it starts the worker and passes messages both ways. Its CSP: Python's CDN only. */
const FRAME = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: ${PYODIDE}; worker-src blob:; connect-src ${PYODIDE}"><script>
const w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER)}], { type: "text/javascript" })));
w.onmessage = (e) => parent.postMessage({ qhPy: e.data }, "*");
onmessage = (e) => { if (e.source === parent && e.data && e.data.qhPy) w.postMessage(e.data.qhPy); };
parent.postMessage({ qhPy: { ready: true } }, "*");
</script>`;

export type RunEvent = { type: "loading" } | { type: "start" } | { type: "out"; text: string } | { type: "done"; secs: number } | { type: "error"; text: string } | { type: "timeout" } | { type: "stopped" };

let frame: { el: HTMLIFrameElement; ready: Promise<void> } | null = null;
let seq = 0;
let current: { id: number; stop: () => void } | null = null;
const listeners = new Set<(m: { id: number; type: string; text?: string }) => void>();

function fresh(): NonNullable<typeof frame> {
  if (frame) return frame;
  const el = document.createElement("iframe");
  el.setAttribute("sandbox", "allow-scripts");
  el.setAttribute("aria-hidden", "true");
  el.tabIndex = -1;
  el.style.cssText = "position:fixed;width:0;height:0;border:0;left:-9999px;top:0";
  let ok!: () => void;
  const ready = new Promise<void>((r) => (ok = r));
  const on = (e: MessageEvent) => {
    if (e.source !== el.contentWindow) return;
    const m = (e.data as { qhPy?: { ready?: boolean; id?: number; type?: string; text?: string } })?.qhPy;
    if (!m) return;
    if (m.ready) { ok(); return; }
    listeners.forEach((f) => f(m as { id: number; type: string; text?: string }));
  };
  window.addEventListener("message", on);
  el.srcdoc = FRAME;
  document.body.appendChild(el);
  frame = { el, ready };
  (el as HTMLIFrameElement & { _off?: () => void })._off = () => window.removeEventListener("message", on);
  return frame;
}
/** A worker that may be stuck (an endless loop) is thrown away with its frame; the next run starts a new one. */
function kill() {
  if (!frame) return;
  (frame.el as HTMLIFrameElement & { _off?: () => void })._off?.();
  frame.el.remove();
  frame = null;
}

/**
 * Python's error, said about the student's code only: the line it stopped on (the innermost one in their code) and
 * the error. "Line 2 (in area): NameError: name 'w' is not defined".
 */
export function tidyError(text: string): string {
  const lines = text.split("\n").map((l) => l.trimEnd()).filter(Boolean);
  // "line 3, in area" in a traceback; a syntax error names only the line.
  const frames = [...text.matchAll(/File "<exec>", line (\d+)(?:, in (\S+))?/g)];
  const last = lines[lines.length - 1] ?? text;
  if (!frames.length) return last.trim();
  const [, line, where] = frames[frames.length - 1];
  return `Line ${line}${!where || where === "<module>" ? "" : ` (in ${where})`}: ${last.trim()}`;
}

/**
 * Run some Python; events come as it goes (its printing, then done or an error). Stops itself after 10 seconds of
 * running (the first load, which downloads Python, doesn't count). Returns a function that stops it.
 */
export function runPython(code: string, input: string, on: (e: RunEvent) => void): () => void {
  current?.stop();
  const id = ++seq;
  const f = fresh();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let started = 0;
  let over = false;
  const finish = () => { over = true; clearTimeout(timer); listeners.delete(listen); if (current?.id === id) current = null; };
  const listen = (m: { id: number; type: string; text?: string }) => {
    if (m.id !== id || over) return;
    if (m.type === "start") { started = performance.now(); timer = setTimeout(() => { finish(); kill(); on({ type: "timeout" }); }, LIMIT); on({ type: "start" }); }
    else if (m.type === "out") on({ type: "out", text: m.text ?? "" });
    else if (m.type === "done") { finish(); on({ type: "done", secs: (performance.now() - started) / 1000 }); }
    else if (m.type === "error") { finish(); on({ type: "error", text: tidyError(m.text ?? "") }); }
  };
  listeners.add(listen);
  on({ type: "loading" });
  void f.ready.then(() => { if (!over) f.el.contentWindow?.postMessage({ qhPy: { id, code, input } }, "*"); });
  const stop = () => { if (over) return; finish(); kill(); on({ type: "stopped" }); };
  current = { id, stop };
  return stop;
}
