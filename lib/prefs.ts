// How the site looks for one person on one device: light or dark, text size, motion, font, links, contrast.
// Kept in localStorage and put on <html> as data-* attributes (globals.css reads them). A small script in the
// root layout applies them before the first paint, so a page never flashes in the wrong theme.

export type Theme = "light" | "dark" | "auto";
export type A11y = {
  theme: Theme;
  /** 1 (as designed), 2 (larger), 3 (largest). */
  text: 1 | 2 | 3;
  /** Less movement: no sliding, popping or swaying. "auto" follows the device. */
  motion: "auto" | "reduce";
  /** A typeface made to be easier to read (Atkinson Hyperlegible). */
  readable: boolean;
  underline: boolean;
  contrast: boolean;
};

export const A11Y_KEY = "qh-a11y";
export const A11Y_DEFAULT: A11y = { theme: "light", text: 1, motion: "auto", readable: false, underline: false, contrast: false };

export function readA11y(): A11y {
  try { return { ...A11Y_DEFAULT, ...JSON.parse(localStorage.getItem(A11Y_KEY) ?? "{}") }; } catch { return A11Y_DEFAULT; }
}

/** The same steps as the inline script, for changes made on the page. */
export function applyA11y(a: A11y) {
  const d = document.documentElement;
  const dark = a.theme === "dark" || (a.theme === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  d.dataset.theme = dark ? "dark" : "light";
  d.dataset.text = String(a.text);
  const still = a.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still) d.dataset.motion = "reduce"; else delete d.dataset.motion;
  if (a.readable) d.dataset.font = "readable"; else delete d.dataset.font;
  if (a.underline) d.dataset.links = "underline"; else delete d.dataset.links;
  if (a.contrast) d.dataset.contrast = "more"; else delete d.dataset.contrast;
}

export function saveA11y(a: A11y) {
  try { localStorage.setItem(A11Y_KEY, JSON.stringify(a)); } catch {}
  applyA11y(a);
  window.dispatchEvent(new Event("a11y-changed"));
}

/** Less movement wanted: the device says so, or the person chose it here. For animations run from code. */
export const stillWanted = () => typeof document !== "undefined" && document.documentElement.dataset.motion === "reduce";

/** Runs in <head> before the page paints (kept tiny and self-contained: no imports). */
export const A11Y_SCRIPT = `(function(){try{var a=JSON.parse(localStorage.getItem("${A11Y_KEY}")||"{}"),d=document.documentElement,m=function(q){return matchMedia(q).matches};
function go(){var dk=a.theme==="dark"||(a.theme==="auto"&&m("(prefers-color-scheme: dark)"));d.setAttribute("data-theme",dk?"dark":"light");}
go();if(a.theme==="auto")matchMedia("(prefers-color-scheme: dark)").addEventListener("change",function(){a=JSON.parse(localStorage.getItem("${A11Y_KEY}")||"{}");if(a.theme==="auto")go();});
if(a.text>1)d.setAttribute("data-text",String(a.text));
if(a.motion==="reduce"||m("(prefers-reduced-motion: reduce)"))d.setAttribute("data-motion","reduce");
if(a.readable)d.setAttribute("data-font","readable");if(a.underline)d.setAttribute("data-links","underline");if(a.contrast)d.setAttribute("data-contrast","more");}catch(e){}})()`;
