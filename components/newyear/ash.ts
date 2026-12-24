// Words that go as ash does: from one end to the other they come apart into specks, which the air carries off.
// zoom-safe: drawn into the New Year window, which is in the window's own pixels.
import { reducedMotion } from "@/lib/spring";

export function toAsh(p: HTMLElement, into: HTMLElement) {
  const text = p.textContent ?? "", range = document.createRange(); range.selectNodeContents(p);
  const r = range.getBoundingClientRect(), css = getComputedStyle(p); if (!text || !r.width || reducedMotion()) return;
  const L = 60, R = 190, UP = 150, DOWN = 40, dpr = Math.min(2, window.devicePixelRatio || 1), W = r.width + L + R, H = r.height + UP + DOWN;
  const cv = document.createElement("canvas"), ink = document.createElement("canvas"); cv.width = ink.width = Math.ceil(W * dpr); cv.height = ink.height = Math.ceil(H * dpr);
  cv.setAttribute("aria-hidden", "true"); cv.className = "ny-ash"; Object.assign(cv.style, { left: `${r.left - L}px`, top: `${r.top - UP}px`, width: `${W}px`, height: `${H}px` });
  const g = cv.getContext("2d")!, k = ink.getContext("2d", { willReadFrequently: true })!;
  k.scale(dpr, dpr); k.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`; k.letterSpacing = css.letterSpacing === "normal" ? "0px" : css.letterSpacing; k.fillStyle = css.color; k.textAlign = "left"; k.textBaseline = "alphabetic";
  const m = k.measureText(text), box = (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent); 
  // (Line by line, as the page has broken it.)
  const lines: { s: string; x: number; y: number; h: number }[] = [], one = document.createRange(), walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) for (let i = 0; i < n.textContent!.length; i++) { one.setStart(n, i); one.setEnd(n, i + 1); const q = one.getBoundingClientRect(), l = lines.at(-1); if (l && (!q.width || Math.abs(q.top - l.y) < q.height / 2)) l.s += n.textContent![i]; else lines.push({ s: n.textContent![i], x: q.left, y: q.top, h: q.height }); }
  for (const l of lines) k.fillText(l.s, L + l.x - r.left, UP + l.y - r.top + (l.h - box) / 2 + m.fontBoundingBoxAscent);
  // Every speck starts on the ink.
  const data = k.getImageData(0, 0, ink.width, ink.height).data, at: number[] = []; for (let y = 0; y < ink.height; y += 2) for (let x = 0; x < ink.width; x += 2) if (data[(y * ink.width + x) * 4 + 3] > 110) at.push(x / dpr, y / dpr);
  const all = at.length / 2, n = Math.min(all, 2600), step = all / n, SWEEP = 0.75;
  const specks = Array.from({ length: n }, (_, i) => { const j = Math.floor(i * step) * 2, x = at[j], y = at[j + 1]; return { x, y, t0: ((x - L) / r.width) * SWEEP + Math.random() * 0.12, life: 0.9 + 1.3 * Math.random() ** 1.6, vx: 14 + 62 * Math.random(), vy: -(8 + 46 * Math.random()), z: Math.random() * 6.28, size: 0.7 + 1.1 * Math.random() ** 2, warm: Math.random() }; });
  const puff = document.createElement("canvas"); puff.width = puff.height = 64; { const q = puff.getContext("2d")!, f = q.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, "rgba(214,200,180,1)"); f.addColorStop(0.45, "rgba(206,196,184,.35)"); f.addColorStop(1, "rgba(200,190,180,0)"); q.fillStyle = f; q.fillRect(0, 0, 64, 64); }
  const smoke = Array.from({ length: 24 }, (_, i) => { const u = (i + Math.random()) / 24; return { x: L + u * r.width, y: UP + r.height * (0.35 + 0.4 * Math.random()), t0: u * SWEEP + 0.08, life: 1.3 + Math.random() * 0.8, vx: 20 + 34 * Math.random(), vy: -(14 + 26 * Math.random()), s: 9 + 11 * Math.random() }; });
  into.append(cv); const t0 = performance.now();
  const frame = (now: number) => {
    const t = (now - t0) / 1000; if (t > 3.1 || !cv.isConnected) { cv.remove(); return; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, cv.width, cv.height);
    // What hasn't gone yet stands as it was, up to a ragged, soft edge.
    const edge = L + (t / SWEEP) * r.width;
    if (edge < L + r.width + 30) { g.drawImage(ink, 0, 0); g.globalCompositeOperation = "destination-out"; const f = g.createLinearGradient((edge - 26) * dpr, 0, (edge + 8) * dpr, 0); f.addColorStop(0, "#000"); f.addColorStop(1, "transparent"); g.fillStyle = f; g.fillRect(0, 0, cv.width, cv.height); g.globalCompositeOperation = "source-over"; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const s of smoke) { const a = t - s.t0, u = a / s.life; if (a <= 0 || u >= 1) continue; const q = s.s * (1 + 2.2 * u); g.globalAlpha = 0.085 * Math.sin(Math.PI * Math.sqrt(u)); g.drawImage(puff, s.x + s.vx * a - q, s.y + s.vy * a - q, q * 2, q * 2); }
    for (const s of specks) {
      const a = t - s.t0, u = a / s.life; if (a <= 0 || u >= 1) continue; const go = a * a / (a + 0.35), wild = 15 * go; // (It lets go slowly, then the air has it.)
      const x = s.x + s.vx * go * 1.25 + Math.sin(s.y * 0.09 + t * 2.1 + s.z * 0.35) * wild, y = s.y + s.vy * go * 1.25 + Math.cos(s.x * 0.05 + t * 1.7 + s.z * 0.35) * wild, c = Math.min(1, a * 2.2);
      g.globalAlpha = (1 - u) ** 1.4 * (0.55 + 0.45 * s.warm); g.fillStyle = s.warm > 0.86 && a < 0.5 ? "#ffd98c" : `rgb(${246 - 60 * c},${207 - 30 * c},${128 + 34 * c})`; const q = s.size * (1 - 0.45 * u); g.fillRect(x - q / 2, y - q / 2, q, q);
    }
    requestAnimationFrame(frame);
  };
  frame(t0);
}
