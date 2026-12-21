// On the server, each request's own course time zone for due dates (lib/grading setDueZone): kept with the request, so
// two requests about courses in different zones, answered at the same time, never use each other's. Imported by the
// server's routes only (it isn't for the browser).
import { AsyncLocalStorage } from "node:async_hooks";

const g = globalThis as { __qhZoneStore?: AsyncLocalStorage<{ zone?: string }> };
g.__qhZoneStore ??= new AsyncLocalStorage<{ zone?: string }>();
export const zoneStore = g.__qhZoneStore;
