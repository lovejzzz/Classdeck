// The ways a lesson's pack can open: only their names (the server uses this too). What they look like is loaded when one
// is wanted (lib/openings/theatre.ts). In the order of the wheel under Preview.
export const PACK_OPENINGS = [
  { id: "tear", name: "Tear" },
  { id: "forge", name: "Forge" },
  { id: "popup", name: "Pop-up book" },
  { id: "arcade", name: "Arcade" },
  { id: "dragon", name: "Dragon" },
  { id: "bloom", name: "Stardust" },
  { id: "planet", name: "Make a planet" },
  { id: "freeze", name: "Bullet time" },
  { id: "disco", name: "Disco" },
  { id: "birds", name: "Flock" },
  { id: "world", name: "Into the picture" },
  { id: "mercury", name: "Mercury" },
  { id: "fireworks", name: "Fireworks" },
  { id: "kaleido", name: "Kaleidoscope" },
  { id: "alive", name: "Alive" },
  { id: "summon", name: "Summoning" },
  { id: "tunnel", name: "Infinite" },
] as const;

/** One of the openings kept on a lesson. (Tear is what an unset one does, so it's never kept.) */
export const isPackOpening = (id: unknown): id is string => typeof id === "string" && id !== "tear" && PACK_OPENINGS.some((o) => o.id === id);
export const openingName = (id?: string) => PACK_OPENINGS.find((o) => o.id === id)?.name ?? PACK_OPENINGS[0].name;
