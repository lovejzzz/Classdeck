// Due dates by course time zone on the server (lib/duezone, lib/grading): two requests about courses in different
// zones, worked on at the same time, each get their own course's midnight.
//   npx tsx tests/duezone.test.mts
// (This computer's own clock, for the test: Los Angeles.)
process.env.TZ = "America/Los_Angeles";
import { zoneStore } from "../lib/duezone";
import { dueAt, dueOf, setDueZone } from "../lib/grading";

const rows: [string, boolean, unknown?][] = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// One request: its course's zone, a wait (as a request waits on the network), then the due moment.
async function request(tz: string, ms: number) { setDueZone(tz); await wait(ms); return dueAt("2026-12-01"); }
// (Each in its own context, as the server answers each request: app/api/course/[courseId]/route.ts.)
const [tokyo, la] = await Promise.all([zoneStore.run({}, () => request("Asia/Tokyo", 40)), zoneStore.run({}, () => request("America/Los_Angeles", 10))]);
rows.push(["Tokyo's request: midnight in Tokyo", tokyo === Date.UTC(2026, 11, 1, 14, 59, 59), new Date(tokyo).toISOString()]);
rows.push(["…while Los Angeles's, at the same time: midnight in Los Angeles", la === Date.UTC(2026, 11, 2, 7, 59, 59), new Date(la).toISOString()]);
// Work about no course in particular isn't handed the zone of the last course asked about.
const other = await zoneStore.run({}, async () => { await wait(5); return dueAt("2026-12-01"); });
rows.push(["a request that set no zone doesn't get another course's", other === new Date(2026, 11, 1, 23, 59, 59).getTime(), new Date(other).toISOString()]);
// A meeting at 3 pm in the course's zone (New York), seen by a student whose own clock is Los Angeles's (this test runs
// on a Los Angeles clock): noon for them.
const meet = { due: "2026-12-10", dueTime: "15:00", attachments: [{ id: "a", kind: "link" as const, url: "https://zoom.us/j/123" }] };
const label = await zoneStore.run({}, async () => { setDueZone("America/New_York"); return dueOf(meet, Date.UTC(2026, 11, 1))?.label; });
rows.push(["a meeting set for 3 pm in New York shows as 12 pm in Los Angeles", /12:00\sPM/.test(label ?? ""), label]);
let failed = 0;
for (const [name, ok, detail] of rows) { console.log(ok ? "  ✓" : "  ✗", name, ok || detail === undefined ? "" : JSON.stringify(detail)); if (!ok) failed++; }
console.log(`${rows.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
