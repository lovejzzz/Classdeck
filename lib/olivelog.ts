import { LABS } from "./labs";

/** Olive's versions, newest first: where each began on the site (the release whose changelog first carries it), and
 *  what it is in a line. Her changelog is the site's own entries about her, in those ranges (app/api/assistants/changelog). */
export const OLIVE_VERSIONS = [
  { v: "v0.25", from: "0.6.56", lab: null, what: "Olive keeps going: when your AI doesn't answer she carries on with another one you've connected and says so; you can add to what she's doing while she works; she's told her seldom-used tools only when she needs them, so every step costs less; and a scheduled task with nothing new stays quiet. For everyone." },
  { v: "v0.3", from: "0.6.23", lab: null, what: "Olive understands what you mean and does it right: tried on 95 real requests, each one she got wrong traced to its cause and fixed. Being built now; its fixes reach everyone as they come." },
  { v: "v0.2", from: "0.5.84", lab: "olive02", what: LABS.find((l) => l.id === "olive02")!.what },
  { v: "v0.1", from: "0.5.53", lab: "olive01", what: LABS.find((l) => l.id === "olive01")!.what },
  { v: "v0", from: "0.0.0", lab: null, what: "Where she began: talking with you on any card and in the Inbox, and making and changing your courses for you." },
] as const;

/** The version this account has: the newest one whose switch is on for it (v0.3 isn't one to switch on yet). */
export function oliveVersion(labs: readonly string[] | undefined): string {
  for (const x of OLIVE_VERSIONS) if (x.lab && labs?.includes(x.lab)) return x.v;
  return "v0";
}
