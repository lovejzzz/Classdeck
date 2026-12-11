"use client";

// A camera just turned on gives dark frames while it finds its light: wait for it (the debug recorder and its editor).
// zoom-safe: no screen positions here (it reads the camera's own pixels).

/** A camera that has just been turned on gives dark frames while it finds its exposure: wait (at most 2.5 s) until
 *  its picture stops getting brighter, so the take doesn't open on a black second. */
export async function warmUp(cam: MediaStream) {
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.srcObject = cam;
  await v.play().catch(() => {});
  const c = document.createElement("canvas"); c.width = 16; c.height = 12;
  const g = c.getContext("2d", { willReadFrequently: true });
  const t0 = performance.now();
  let last = -1, still = 0;
  while (g && performance.now() - t0 < 2500) {
    await new Promise((r) => setTimeout(r, 100));
    if (!v.videoWidth) continue;
    g.drawImage(v, 0, 0, 16, 12);
    const d = g.getImageData(0, 0, 16, 12).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    const lum = sum / (d.length / 4);
    still = last >= 0 && Math.abs(lum - last) < 1.5 && lum > 8 ? still + 1 : 0;
    last = lum;
    if (still >= 3 && performance.now() - t0 > 500) break;
  }
  v.pause(); v.srcObject = null;
}
