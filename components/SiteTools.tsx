"use client";
// Site tools (WebMCP): when the teacher's browser has an AI that can use a page's own tools (document.modelContext or
// navigator.modelContext: ChatGPT's desktop browser, Chrome's built-in agent…), Questhand offers it the same tools Olive
// reads and builds with (app/api/site-tools), so it does the work directly, as the teacher, instead of clicking around
// the screen. Nothing shows; in a browser without it, nothing happens.
import { useEffect } from "react";

type SiteTool = { name: string; title?: string; description: string; inputSchema: Record<string, unknown>; annotations?: Record<string, unknown> };
type ModelContext = { registerTool: (tool: Record<string, unknown>) => unknown; unregisterTool?: (name: string) => unknown };

export function SiteTools() {
  useEffect(() => {
    const mc = ((document as unknown as { modelContext?: ModelContext }).modelContext ?? (navigator as unknown as { modelContext?: ModelContext }).modelContext);
    if (!mc?.registerTool) return;
    let gone = false;
    const names: string[] = [];
    void fetch("/api/site-tools").then((r) => r.json()).then(async (j: { tools?: SiteTool[] }) => {
      for (const t of j.tools ?? []) {
        if (gone) return;
        try {
          await mc.registerTool({
            name: `questhand_${t.name}`,
            description: `${t.title ? `${t.title}. ` : ""}${t.description}`,
            inputSchema: t.inputSchema,
            annotations: { readOnlyHint: !!t.annotations?.readOnlyHint },
            // Run on Questhand as the signed-in teacher; the answer is the tool's own words.
            execute: async (args: Record<string, unknown>) => {
              const r = await fetch("/api/site-tools", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: t.name, args: args ?? {} }) })
                .then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach Questhand." }));
              return { content: [{ type: "text", text: r.ok ? r.text : `That didn't work: ${r.error}` }], ...(r.ok ? {} : { isError: true }) };
            },
          });
          names.push(`questhand_${t.name}`);
        } catch { /* a tool the browser won't take is left out */ }
      }
    }).catch(() => {});
    return () => { gone = true; for (const n of names) try { void mc.unregisterTool?.(n); } catch { /* already gone */ } };
  }, []);
  return null;
}
