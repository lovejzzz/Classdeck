"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { A11Y_DEFAULT, readA11y, saveA11y, type A11y, type Theme } from "@/lib/prefs";

/**
 * Settings → Accessibility: how the site looks and moves for this person, on this device.
 * Light or dark (or as the device is), text size, less movement, an easier-to-read font, underlined links, more contrast.
 * Saved in the browser and applied at once (lib/prefs.ts; globals.css does the rest).
 */
export function A11ySettings() {
  const [a, setA] = useState<A11y>(A11Y_DEFAULT);
  // Read from this browser, and again when it changes from elsewhere (the assistant, asked to).
  useEffect(() => {
    const f = () => setA(readA11y());
    f();
    window.addEventListener("a11y-changed", f);
    return () => window.removeEventListener("a11y-changed", f);
  }, []);
  const set = (patch: Partial<A11y>) => { const n = { ...a, ...patch }; setA(n); saveA11y(n); };

  const themes: { id: Theme; label: string; icon: string }[] = [
    { id: "light", label: "Light", icon: "sun" },
    { id: "dark", label: "Dark", icon: "moon" },
    { id: "auto", label: "Same as device", icon: "screen" },
  ];
  const sizes: { id: A11y["text"]; label: string; px: number }[] = [
    { id: 1, label: "Standard", px: 12 },
    { id: 2, label: "Larger", px: 14.5 },
    { id: 3, label: "Largest", px: 17 },
  ];
  const row = "flex items-center gap-4 border-t border-line px-5 py-3.5";
  const seg = "inline-flex rounded-[10px] border border-line bg-lane p-0.5";
  const segBtn = (on: boolean) => `press inline-flex h-8 items-center gap-1.5 rounded-[8px] px-3 text-[12.5px] ${on ? "seg-on bg-white text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`;
  const toggles: { key: "still" | "readable" | "underline" | "contrast"; label: string; hint: string; on: boolean; flip: () => void }[] = [
    { key: "still", label: "Reduce motion", hint: "Things appear without sliding, flipping or swaying", on: a.motion === "reduce", flip: () => set({ motion: a.motion === "reduce" ? "auto" : "reduce" }) },
    { key: "readable", label: "Easier-to-read font", hint: "Atkinson Hyperlegible, with letters that are hard to mix up", on: a.readable, flip: () => set({ readable: !a.readable }) },
    { key: "underline", label: "Underline links", hint: "Links stand out without relying on colour", on: a.underline, flip: () => set({ underline: !a.underline }) },
    { key: "contrast", label: "More contrast", hint: "Darker grey text, firmer lines, a clear focus ring", on: a.contrast, flip: () => set({ contrast: !a.contrast }) },
  ];

  return (
    <section className="card rise mt-4 overflow-hidden" aria-labelledby="a11y-h">
      <div className="flex items-baseline gap-2 px-5 pb-3 pt-4">
        <h2 id="a11y-h" className="text-[13.5px] font-semibold">Accessibility</h2>
        <span className="text-[12px] text-ink-3">· on this device</span>
      </div>
      <div className={row}>
        <span className="w-48 flex-none text-[13.5px]">Theme</span>
        <span className="flex flex-1 justify-end">
          <span role="radiogroup" aria-label="Theme" className={seg}>
            {themes.map((t) => (
              <button key={t.id} role="radio" aria-checked={a.theme === t.id} onClick={() => set({ theme: t.id })} className={segBtn(a.theme === t.id)} title={t.label}>
                <Icon name={t.icon} size={14} />
                {t.id === "auto" ? <span className="sr-only">{t.label}</span> : t.label}
              </button>
            ))}
          </span>
        </span>
      </div>
      <div className={row}>
        <span className="w-48 flex-none text-[13.5px]">Text size</span>
        <span className="flex flex-1 justify-end">
          <span role="radiogroup" aria-label="Text size" className={seg}>
            {sizes.map((s) => (
              <button key={s.id} role="radio" aria-checked={a.text === s.id} onClick={() => set({ text: s.id })} className={`${segBtn(a.text === s.id)} min-w-[2.6rem] justify-center`} title={s.label}>
                <span aria-hidden="true" className="font-semibold leading-none" style={{ fontSize: s.px }}>A</span>
                <span className="sr-only">{s.label}</span>
              </button>
            ))}
          </span>
        </span>
      </div>
      {toggles.map((t) => (
        <div key={t.key} className={row}>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px]">{t.label}</span>
            <span className="block text-[12px] text-ink-3">{t.hint}</span>
          </span>
          <button role="switch" aria-checked={t.on} aria-label={t.label} onClick={t.flip}
            className={`press relative h-6 w-10 flex-none rounded-full transition-colors ${t.on ? "bg-ink" : "bg-line-strong"}`}>
            <span className={`absolute left-0 top-0.5 h-5 w-5 rounded-full shadow-sm transition-transform ${t.on ? "translate-x-[18px]" : "translate-x-0.5"}`} style={{ background: t.on ? "var(--color-canvas)" : "#fff" }} />
          </button>
        </div>
      ))}
    </section>
  );
}
