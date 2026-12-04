// Code an assistant writes for itself, run where it can't touch anything: a tool it makes when it has none for the job
// (count, sort, compare, work through a whole class in one go, build a table or a file's text).
//
// It runs in QuickJS compiled to WebAssembly: its own little JavaScript, with no way out. There is no network, no
// files, no clock tricks, nothing of this server: only what is handed in here ("host" functions), which is the same
// reading and doing the assistant may already do with its tools, as its teacher. A limit on time, memory and how
// often it may ask the host for something keeps a mistake (or a loop) from holding anything up.
import { newAsyncContext } from "quickjs-emscripten";

/** What the code may ask for: each by name, given JSON, answering JSON (or throwing, which the code can catch). */
export type Host = Record<string, (...args: unknown[]) => unknown | Promise<unknown>>;
export type Ran = { ok: true; value: string; log: string } | { ok: false; error: string; log: string };

const MS = 20_000, CALLS = 80, OUT = 24_000;

/**
 * Run it: the code is the body of a function of `input` (it may `return` something); the host functions are there by
 * name (`tool(…)`, `data(…)`), and answer at once as far as the code can tell. What it returned comes back as text
 * (JSON unless it was a string), with what it printed.
 */
export async function runCode(code: string, input: unknown, host: Host, opt: { ms?: number; stop?: () => boolean } = {}): Promise<Ran> {
  // (If the sandbox itself can't start, that's said like any other failure: the assistant does it another way.)
  const context = await newAsyncContext().catch((e) => { console.error("[assistant] the code sandbox didn't start", e); return null; });
  if (!context) return { ok: false, error: "Code can't be run just now. Do it another way.", log: "" };
  const runtime = context.runtime;
  const until = Date.now() + (opt.ms ?? MS);
  let calls = 0;
  try {
    runtime.setMemoryLimit(64 * 1024 * 1024);
    runtime.setMaxStackSize(512 * 1024);
    runtime.setInterruptHandler(() => Date.now() > until || !!opt.stop?.());
    // The one door out: a name and JSON in, JSON back. (Each wait is one at a time, as this kind of sandbox needs.)
    const door = context.newAsyncifiedFunction("__host", async (nameHandle, argsHandle) => {
      const name = context.getString(nameHandle);
      let out: { ok: boolean; value?: unknown; error?: string };
      try {
        if (++calls > CALLS) throw new Error(`Too many calls in one run (${CALLS} at most): do it in parts.`);
        if (Date.now() > until) throw new Error("Out of time.");
        const f = Object.prototype.hasOwnProperty.call(host, name) ? host[name] : undefined;
        if (!f) throw new Error(`There's no ${name}() here.`);
        const args = JSON.parse(context.getString(argsHandle)) as unknown[];
        out = { ok: true, value: (await f(...args)) ?? null };
      } catch (e) { out = { ok: false, error: e instanceof Error ? e.message : String(e) }; }
      return context.newString(JSON.stringify(out));
    });
    door.consume((fn) => context.setProp(context.global, "__host", fn));
    const names = Object.keys(host).filter((n) => /^[a-zA-Z_]\w*$/.test(n));
    const prelude = `
      const __log = [];
      const __say = (...a) => { if (__log.length < 200) __log.push(a.map((x) => typeof x === "string" ? x : JSON.stringify(x)).join(" ")); };
      globalThis.console = { log: __say, info: __say, warn: __say, error: __say };
      ${names.map((n) => `globalThis.${n} = (...a) => { const r = JSON.parse(__host(${JSON.stringify(n)}, JSON.stringify(a))); if (!r.ok) throw new Error(r.error); return r.value; };`).join("\n")}
      globalThis.__run = (input) => {\n${code}\n};
      (() => {
        let value, error;
        try { value = __run(${JSON.stringify(input ?? null)}); } catch (e) { error = String(e && e.message || e); }
        return JSON.stringify({ value: value === undefined ? null : value, error, log: __log.join("\\n") });
      })()`;
    const result = await context.evalCodeAsync(prelude, "tool.js");
    if (result.error) {
      const e = context.dump(result.error) as { message?: string; name?: string } | string;
      result.error.dispose();
      const msg = typeof e === "string" ? e : `${e?.name ? `${e.name}: ` : ""}${e?.message ?? "it couldn't be run"}`;
      return { ok: false, error: /interrupted/i.test(msg) ? "It ran out of time (20 seconds at most): do less in one run." : msg.slice(0, 600), log: "" };
    }
    const text = context.getString(result.value);
    result.value.dispose();
    const got = JSON.parse(text) as { value: unknown; error?: string; log: string };
    const log = got.log.slice(0, 4000);
    if (got.error) return { ok: false, error: got.error.slice(0, 600), log };
    const value = typeof got.value === "string" ? got.value : JSON.stringify(got.value, null, 1);
    return { ok: true, value: value.length > OUT ? `${value.slice(0, OUT)}\n… (cut here: return less)` : value, log };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 600), log: "" };
  } finally {
    try { context.dispose(); runtime.dispose(); } catch { /* a run that was cut off leaves things it couldn't free: the whole sandbox goes with it */ }
  }
}
