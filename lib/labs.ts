/** Things being tried out before every teacher gets them, switched on per account (Settings, by the site owner).
 *  Off, the site is exactly as it was. */
export const LABS = [
  { id: "olive01", name: "Olive v0.1", what: "Olive checks her own work, presses through what comes up, keeps her changes for your OK, and works on her laptop in the Inbox." },
  { id: "olive02", name: "Olive v0.2", what: "Olive looks things up like a scholar: she searches, reads the sources themselves, checks every quote and number, and never names a source she hasn't read. She presents on calls, and hangs up when you say goodbye." },
] as const;
export type Lab = (typeof LABS)[number]["id"];
export const hasLab = (u: { labs?: string[] } | null | undefined, lab: Lab) => !!u?.labs?.includes(lab);
