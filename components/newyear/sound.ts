"use client";
// What the New Year welcome is heard with: a hum over the lake while the pack waits, the pack out of the
// water, torn open (sounds.js) and away, and from the moment the year bursts one song, round and round, which the hum gives way to.
import { tear } from "./sounds";

const SONG = "/newyear/the-bells-still-ring.m4a";
/** The hum goes round without a seam (its first second follows its end once more in the file: LOOP is where it turns). It is set in the song's own key, so that the two agree while both are heard. */
const HUM = "/newyear/before-2027.m4a", LOOP = 14.0156, HUM_AT = 0.55, SWELL = 0.85;
/** Real recordings, all public domain (CC0, freesound.org/s/…): "Big Water Splash" by qubodup (442773); a hobby rocket's engine by reg7783 (730041); fireworks on New Year's Eve in Warsaw by jakubp.jp (552699) and in Southampton by richwise (455453), over a night of them in Shanghai by erosax (845969). */
const HEARD = { water: "/newyear/out-of-the-water.m4a", away: "/newyear/away.m4a", burst: "/newyear/new-years-eve.m4a" };
const loud = (v: number) => v * v; // (As the ear has it: halfway along sounds half as loud.)

export class NewYearSound {
  private ctx: AudioContext | null = null;
  private all: GainNode | null = null;
  private song: GainNode | null = null;
  private hum: GainNode | null = null;
  private low: AudioBuffer | null = null;
  private el: HTMLAudioElement;
  private made: AudioBuffer | null = null;
  private heard: Record<string, AudioBuffer | undefined> = {};
  private playing = false;
  private off = false;
  private vol = 0.7;
  private hidden = () => {
    if (document.hidden) { if (this.playing) this.el.pause(); void this.ctx?.suspend().catch(() => {}); }
    else { void this.ctx?.resume().catch(() => {}); if (this.playing) void this.el.play().catch(() => {}); }
  };
  private touched = () => { const a = this.ctx; if (a && a.state !== "running" && !document.hidden) void a.resume().catch(() => {}); };

  /** `onSound(true)`: something can be heard now; `(false)`: the browser holds it back until the visitor presses something. */
  constructor(private onSound: (heard: boolean) => void) { this.el = new Audio(); this.el.preload = "auto"; this.el.loop = true; /* (From its first bell again when it has ended, for as long as they stay.) */ this.el.src = SONG; document.addEventListener("visibilitychange", this.hidden); for (const k of ["pointerdown", "pointerup", "click", "keydown"]) window.addEventListener(k, this.touched, true); }

  private torn() { if (!this.made) { const x = tear(44100); this.made = new AudioBuffer({ length: x[0].length, numberOfChannels: 2, sampleRate: 44100 }); x.forEach((d: Float32Array, c: number) => this.made!.copyToChannel(d as Float32Array<ArrayBuffer>, c)); } return this.made; }
  /** Makes the sounds ready, and lets the hum begin as soon as it may. */
  prepare() {
    setTimeout(() => { if (!this.off) try { this.torn(); } catch { /* (No sound here.) */ } }, 300);
    fetch(HUM).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(2, 1, 44100).decodeAudioData(b)).then((b) => { this.low = b; this.murmur(); }).catch(() => {});
    for (const [k, src] of Object.entries(HEARD)) fetch(src).then((r) => r.arrayBuffer()).then((b) => new OfflineAudioContext(2, 1, 44100).decodeAudioData(b)).then((b) => { this.heard[k] = b; }).catch(() => {});
    this.wake();
  }
  /** At once, if the browser lets it (they have pressed something on this site before, or often listen here); if not, with the first press anywhere (touched). */
  private wake() {
    if (this.off || this.ctx) return;
    try {
      const a = (this.ctx = new AudioContext()); void a.resume().catch(() => {});
      this.all = a.createGain(); this.all.gain.value = loud(this.vol); this.all.connect(a.destination); this.song = a.createGain(); this.song.gain.value = 0;
      a.createMediaElementSource(this.el).connect(this.song).connect(this.all); this.murmur();
    } catch { this.ctx = null; }
  }
  private murmur() {
    const a = this.ctx; if (!a || !this.all || !this.low || this.hum || this.playing || this.off) return;
    const s = a.createBufferSource(), g = (this.hum = a.createGain()); s.buffer = this.low; s.loop = true; s.loopStart = 0.5; s.loopEnd = 0.5 + LOOP;
    g.gain.value = 0; g.gain.setTargetAtTime(HUM_AT, a.currentTime, 0.7); s.connect(g).connect(this.all); s.start(0, 0.5);
    void a.resume().then(() => { if (!this.off) this.onSound(true); }).catch(() => {});
    setTimeout(() => { if (!this.off && a.state !== "running" && !document.hidden) this.onSound(false); }, 400);
  }
  /** They have come in: a browser that held the hum back lets it out with this press. */
  enter() { void this.ctx?.resume().catch(() => {}); }
  /** In the press itself: the song runs unheard until it's wanted, and the hum rises toward it. */
  begin() { this.wake(); void this.ctx?.resume().catch(() => {}); void this.el.play().catch(() => {}); if (this.ctx) this.hum?.gain.setTargetAtTime(SWELL, this.ctx.currentTime + 0.3, 0.9); }
  /** One sound, now or not at all (one the browser holds back would come late). */
  play(what: string) { const a = this.ctx, b = what === "tear" ? null : this.heard[what]; if (!a || this.off || a.state !== "running" || (what !== "tear" && !b)) return; try { const s = a.createBufferSource(), g = a.createGain(); g.gain.value = Math.min(1, (b ? 1.53 : 1.9) * loud(this.vol)); s.buffer = b ?? this.torn(); s.connect(g).connect(a.destination); s.start(); } catch { /* (The show goes on without it.) */ } }
  /** The song, from its first bell; the hum stays under it a while and thins out. */
  music() {
    const a = this.ctx; if (!a || !this.song || this.playing) return; this.playing = true; this.el.currentTime = 0; if (this.el.paused) void this.el.play().catch(() => {});
    const t = a.currentTime; this.song.gain.setValueAtTime(0, t); this.song.gain.linearRampToValueAtTime(1, t + 0.5);
    if (this.hum) { this.hum.gain.cancelScheduledValues(t); this.hum.gain.setTargetAtTime(0, t + 0.15, 1.3); }
    this.onSound(true);
  }
  /** On the way out: it goes softer all the while. */
  leave(lasts: number) { if (this.ctx && this.song && !this.off) this.song.gain.setTargetAtTime(0.0, this.ctx.currentTime + lasts * 0.35, lasts * 0.4); }
  /** How loud, 0 to 1. */
  volume(v: number) { this.vol = v; if (this.ctx && this.all && !this.off) this.all.gain.setTargetAtTime(loud(v), this.ctx.currentTime, 0.04); }
  /** The window closes: what is heard goes out with it. */
  end() {
    if (this.off) return; this.off = true; document.removeEventListener("visibilitychange", this.hidden); for (const k of ["pointerdown", "pointerup", "click", "keydown"]) window.removeEventListener(k, this.touched, true); const a = this.ctx;
    if (a && this.all) this.all.gain.setTargetAtTime(0, a.currentTime, 0.45);
    setTimeout(() => { this.playing = false; this.el.pause(); this.el.removeAttribute("src"); this.el.load(); void a?.close().catch(() => {}); this.made = null; }, a ? 2200 : 0);
  }
}
