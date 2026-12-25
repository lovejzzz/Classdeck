/** The New Year welcome comes before the page, not after it: while it's on its way the window is already dark (html[data-newyear]). Decided from what the browser knows by itself, in <head>; NewYearGate then shows the welcome or lets the page be seen.
 *  Shared by the page's head and the gate, so that both go by the same rules. */
export const NEW_YEAR_KEY = "qh-newyear-2";
/** Not over signing in, an invitation, letting an app in, or the pages anyone reads. */
export const NEW_YEAR_QUIET = /^\/(login|legal|privacy|terms|changelog|guest|oauth|dev)(\/|$)|^\/learn\/[^/]+\/welcome/;

const DUE = `new Date()<new Date(2027,1,1)&&window.self===window.top&&!navigator.webdriver&&!/bot|crawl|spider/i.test(navigator.userAgent)&&localStorage.getItem("${NEW_YEAR_KEY}")===null`;
export const NEW_YEAR_SCRIPT = `(function(){try{if(${DUE}&&!${NEW_YEAR_QUIET}.test(location.pathname))document.documentElement.setAttribute("data-newyear","")}catch(e){}})()`;
/** Its look, in <head> too: there before anything is painted. Should nothing come, it lifts by itself. */
export const NEW_YEAR_STYLE = `html[data-newyear]{background:#020308}html[data-newyear]::after{content:"";position:fixed;inset:0;z-index:105;background:#020308;animation:newyear-night .5s 8s ease-out both!important}@keyframes newyear-night{to{opacity:0;visibility:hidden}}`;

/** Lays the night over the page if the welcome may still be owed here, or lifts it. */
export function newYearNight(on: boolean) {
  const d = document.documentElement;
  if (!on) { d.removeAttribute("data-newyear"); return; }
  try { if (new Date() < new Date(2027, 1, 1) && window.self === window.top && !navigator.webdriver && !/bot|crawl|spider/i.test(navigator.userAgent) && localStorage.getItem(NEW_YEAR_KEY) === null) d.setAttribute("data-newyear", ""); } catch { /* storage blocked: no welcome */ }
}
