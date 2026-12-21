// Runs once when the server starts (Next.js instrumentation).
export async function register() {
  // Only on the Node.js server, where the database and storage are.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Due dates by each request's own course time zone (lib/duezone), from the start, wherever they're worked out.
    await import("./lib/duezone");
    const { startSweeps } = await import("./lib/sweep");
    startSweeps();
    // Assistants' scheduled tasks, and looking back at the teacher's feedback to learn from it.
    const { startAssistants } = await import("./lib/assistantmind");
    startAssistants();
    // AI feedback that was being written when the server stopped: started again (lib/aifeedback).
    setTimeout(() => { void import("./lib/aifeedback").then((f) => { const n = f.resumeAiFeedback(); if (n) console.log(`[ai] restarted ${n} interrupted feedback`); }).catch((e) => console.error("[ai] resume", e)); }, 5000).unref?.();
    // A deploy stops the server: save and go at once (it used to hang until systemd killed it 10s later, while every
    // page waited on it).
    const { save } = await import("./lib/store");
    const stop = (sig: string) => { try { save(); } catch (e) { console.error("[stop] save failed", e); } console.log(`[stop] ${sig}: saved, exiting`); process.exit(0); };
    process.once("SIGTERM", () => stop("SIGTERM"));
    process.once("SIGINT", () => stop("SIGINT"));
    // Whether the server ever stops answering (one long piece of work holding everything up): logged when it's held up
    // for more than 0.4s, with how much memory it's using, so a slow moment can be told from a slow network.
    let last = performance.now();
    setInterval(() => {
      const now = performance.now(), held = now - last - 100;
      last = now;
      if (held > 400) console.warn(`[lag] the server was held up ${Math.round(held)}ms (heap ${Math.round(process.memoryUsage().heapUsed / 1e6)}MB)`);
    }, 100).unref?.();
  }
}
