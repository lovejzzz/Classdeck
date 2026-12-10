"use client";
// Small sounds made in the browser (nothing to download). Quiet, short, and only after something the person did.

let ctx: AudioContext | null = null;
const audio = () => {
  if (typeof window === "undefined") return null;
  try { ctx ??= new AudioContext(); if (ctx.state === "suspended") void ctx.resume(); return ctx; } catch { return null; }
};

/** A card turned over: a papery flick, then a soft tap as it lands. */
export function flipSound(volume = 0.5) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.01;
  const out = a.createGain();
  out.gain.value = volume;
  out.connect(a.destination);
  // The flick: a little noise, brightened and quickly gone, swept up as the card turns.
  const noise = a.createBuffer(1, Math.floor(a.sampleRate * 0.16), a.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const flick = (at: number, from: number, to: number, gain: number) => {
    const src = a.createBufferSource(); src.buffer = noise;
    const bp = a.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(from, at); bp.frequency.exponentialRampToValueAtTime(to, at + 0.12);
    const g = a.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
    src.connect(bp).connect(g).connect(out); src.start(at); src.stop(at + 0.16);
  };
  flick(t, 1800, 5200, 0.55);
  flick(t + 0.05, 2600, 6000, 0.3);
  // The landing: a soft, low tap.
  const o = a.createOscillator(); o.type = "sine";
  o.frequency.setValueAtTime(220, t + 0.2); o.frequency.exponentialRampToValueAtTime(90, t + 0.3);
  const g = a.createGain(); g.gain.setValueAtTime(0.0001, t + 0.2); g.gain.exponentialRampToValueAtTime(0.35, t + 0.21); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.33);
  o.connect(g).connect(out); o.start(t + 0.2); o.stop(t + 0.36);
}
