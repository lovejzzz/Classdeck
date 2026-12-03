import type { Module } from "./types";

/** One part of guided feedback on a classmate's page: its name, and a line on what to write in it. */
export type PeerPart = { label: string; hint?: string };

/** The parts a card starts with when its feedback is guided (the teacher can rename, remove and add to them). */
export const DEFAULT_PEER_PARTS: PeerPart[] = [
  { label: "What I noticed", hint: "Something specific in their work" },
  { label: "What it did", hint: "The effect it had on you" },
  { label: "One thing to try", hint: "A small, kind suggestion" },
];

/** The parts of a card's guided feedback: its own, or the ones it starts with. */
export const peerPartsOf = (m: Pick<Module, "peerParts">): PeerPart[] => (m.peerParts?.length ? m.peerParts : DEFAULT_PEER_PARTS);
/** The parts a student writes in: the named ones (one just added, not named yet, isn't one). */
export const peerPartsToWrite = (m: Pick<Module, "peerParts">): PeerPart[] => {
  const named = peerPartsOf(m).filter((p) => p.label.trim());
  return named.length ? named : DEFAULT_PEER_PARTS;
};

/** A card's parts, kept tidy: up to 8, names and hints short. (One not named yet is kept: it's being written.) */
export function cleanPeerParts(v: unknown): PeerPart[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v.flatMap((p) => {
    const label = typeof p?.label === "string" ? p.label.replace(/\s+/g, " ").trim().slice(0, 60) : "";
    const hint = typeof p?.hint === "string" ? p.hint.replace(/\s+/g, " ").trim().slice(0, 140) : "";
    return [{ label, ...(hint ? { hint } : {}) }];
  }).slice(0, 8);
  return out.length ? out : undefined;
}

/** The AI's usual parts (when a card doesn't set any), as a teacher would start their own from. */
export const AI_USUAL_PARTS: PeerPart[] = [
  { label: "Works well", hint: "One concrete strength" },
  { label: "Try next", hint: "At most two changes that would help most" },
  { label: "Your next step", hint: "One small thing to practise" },
];
/** Classmates write in guided parts on this card. */
export const peersGuided = (m: Pick<Module, "peers" | "peerPrompts">) => m.peers === "comment" && !!m.peerPrompts;
/** Where the AI's parts come from on a card: its own, classmates' (the default when they're guided), or its usual. */
export const aiPartsFrom = (m: Pick<Module, "aiParts" | "peers" | "peerPrompts">): "own" | "classmates" | "usual" =>
  m.aiParts?.length ? "own" : peersGuided(m) ? "classmates" : "usual";
/** The parts the AI writes in on a card, or null for its usual ones. */
export function aiPartsOf(m: Pick<Module, "aiParts" | "peers" | "peerPrompts" | "peerParts">): PeerPart[] | null {
  const from = aiPartsFrom(m);
  if (from === "own") { const named = m.aiParts!.filter((p) => p.label.trim()); return named.length ? named : null; }
  return from === "classmates" ? peerPartsToWrite(m) : null;
}
