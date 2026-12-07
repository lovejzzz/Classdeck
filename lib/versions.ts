import type { Module } from "./types";

/**
 * A new card Olive made in more than one way: the card on the map is the version picked (hers, the first, until the
 * teacher picks another); the others wait behind it, in `versions.others`. Opening the card shows each in the real
 * card window, one at a time: the card itself holds the version being looked at (`at`), so every part of the window
 * works on it as on any card, and closing the window puts the picked one back. Dealing it deals what's shown.
 * Only for cards students don't have yet; students never see versions.
 */
export type Versions = NonNullable<Module["versions"]>;
export type VersionSnap = Versions["others"][number];

/** What stays the card's whatever the version: where it is, who gets it and when. */
const KEEP = ["id", "versions", "members", "fromBundle", "due", "dueTime", "audience", "collected", "personal"] as const;

/** A version of a card, without what stays the card's. */
export function snapOf(m: Module, n: number): VersionSnap {
  const s: Record<string, unknown> = { ...m };
  for (const k of KEEP) delete s[k];
  return { ...(s as Partial<Module>), n } as VersionSnap;
}

/** The card with version `n`'s own parts in it. */
function wear(m: Module, s: VersionSnap): Module {
  const keep: Record<string, unknown> = {};
  for (const k of KEEP) if (m[k] !== undefined) keep[k] = m[k];
  const rest: Record<string, unknown> = { ...s };
  delete rest.n;
  return { ...(rest as Partial<Module>), ...keep, id: m.id } as Module;
}

/** Every version, in order (1, 2, 3…): the one the card holds now is the card itself. */
export function versionsOf(m: Module): { n: number; m: Module }[] {
  const v = m.versions;
  if (!v?.others.length) return [];
  return [{ n: v.at, m }, ...v.others.map((s) => ({ n: s.n, m: wear(m, s) }))].sort((a, b) => a.n - b.n);
}

/** Turn the card to version `n` (its own edits kept in its place). */
export function showVersion(m: Module, n: number): Module {
  const v = m.versions;
  if (!v || v.at === n) return m;
  const s = v.others.find((x) => x.n === n);
  if (!s) return m;
  const others = [...v.others.filter((x) => x.n !== n), snapOf(m, v.at)].sort((a, b) => a.n - b.n);
  return { ...wear(m, s), versions: { ...v, at: n, others } };
}

/** The version shown becomes the one on the map. */
export const pickShown = (m: Module): Module => (m.versions ? { ...m, versions: { ...m.versions, picked: m.versions.at } } : m);

/** Back to the version picked (closing the window). */
export const backToPicked = (m: Module): Module => (m.versions && m.versions.at !== m.versions.picked ? showVersion(m, m.versions.picked) : m);

/** Delete the version shown: the next one is shown (and picked, if this was the picked one). The last one left is a
 *  plain card again. */
export function dropShown(m: Module): Module {
  const v = m.versions;
  if (!v?.others.length) return m;
  const order = versionsOf(m).map((x) => x.n);
  const i = order.indexOf(v.at);
  const next = order[i + 1] ?? order[i - 1];
  const s = v.others.find((x) => x.n === next)!;
  const others = v.others.filter((x) => x.n !== next);
  const picked = v.picked === v.at ? next : v.picked;
  const out = wear(m, s);
  if (!others.length) { delete out.versions; return out; }
  return { ...out, versions: { at: next, picked, others } };
}

/** Pick version `n` without opening it (Olive, on a call): it becomes the card. */
export const pickVersion = (m: Module, n: number): Module => pickShown(showVersion(m, n));

/** Drop every version but the one shown (dealt: it's just a card now). */
export function settle(m: Module): Module {
  if (!m.versions) return m;
  const out = { ...m };
  delete out.versions;
  return out;
}

/** A card with its other versions: `extra` are the other ways, each a card's own parts. The card is version 1. */
export function withVersions(m: Module, extra: Partial<Module>[]): Module {
  if (!extra.length) return m;
  return { ...m, versions: { at: 1, picked: 1, others: extra.map((p, i) => ({ ...snapOf({ ...m, ...p } as Module, i + 2) })) } };
}
