// What the teacher's screen looked like when they last asked their assistant something: a picture the page sends with
// each request, kept in memory only (never saved), for look_at_page. The newest one per teacher.
type Shot = { at: number; bytes: Buffer; mime: string; what: string };
const g = globalThis as unknown as { qhPageShots?: Map<string, Shot>; qhPageWait?: Map<string, (() => void)[]> };
const shots = (g.qhPageShots ??= new Map());
const waiting = (g.qhPageWait ??= new Map());

export function keepShot(user: string, bytes: Buffer, mime: string, what: string) {
  shots.set(user, { at: Date.now(), bytes, mime, what });
  for (const f of waiting.get(user) ?? []) f();
  waiting.delete(user);
}
/** The picture of their screen, taken at or after `since` (waiting a little for one on its way). */
export async function shotSince(user: string, since: number, ms = 9000): Promise<Shot | undefined> {
  const now = shots.get(user);
  if (now && now.at >= since) return now;
  await new Promise<void>((res) => { const t = setTimeout(res, ms); waiting.set(user, [...(waiting.get(user) ?? []), () => { clearTimeout(t); res(); }]); });
  const s = shots.get(user);
  return s && s.at >= since ? s : undefined;
}
