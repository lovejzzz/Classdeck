// Taking over an address whose account was never confirmed (lib/verify.ts): the code goes to that inbox, and only the
// sign-up that asked for it can use it. A second sign-up on the same address can't swap in its own password.
//   npx tsx tests/verify-claim.test.mts
import { claimTicket, issueCode, ticketMatches } from "../lib/verify";

const rows: [string, boolean, unknown?][] = [];
const u: { id: string; email: string; verify?: Parameters<typeof issueCode>[0]["verify"] } = { id: "u-x", email: "x@example.test" };
// Someone signs up on the address and never confirms it: a code goes to the inbox (no claim on it).
const first = await issueCode(u);
rows.push(["set up: the first sign-up's code went out", first.ok]);
// The owner signs up within the wait: their claim rides on that code (same inbox).
const mine = claimTicket();
const r1 = await issueCode(u, { hash: "mine", salt: "s", first: "Real", last: "Owner", ticket: mine.hash });
rows.push(["the owner's sign-up rides on the code just sent", r1.ok && u.verify?.claim?.hash === "mine"]);
// The squatter signs up again within the wait, with their own password.
const theirs = claimTicket();
const r2 = await issueCode(u, { hash: "theirs", salt: "s", first: "Squat", last: "Ter", ticket: theirs.hash });
rows.push(["a second sign-up within the wait can't swap in its password", !r2.ok && u.verify?.claim?.hash === "mine", { r2, claim: u.verify?.claim?.hash }]);
rows.push(["the owner's ticket opens the claim", ticketMatches(u.verify?.claim?.ticket, mine.ticket)]);
rows.push(["the squatter's ticket doesn't", !ticketMatches(u.verify?.claim?.ticket, theirs.ticket)]);
rows.push(["no ticket doesn't either", !ticketMatches(u.verify?.claim?.ticket, undefined) && !ticketMatches(u.verify?.claim?.ticket, "")]);
// After the wait the squatter asks again: a new code and their own claim; the owner's old ticket no longer fits it.
u.verify!.sent -= 60_000;
const r3 = await issueCode(u, { hash: "theirs", salt: "s", first: "Squat", last: "Ter", ticket: theirs.hash });
rows.push(["after the wait, a new sign-up's code carries its own ticket: the owner's doesn't fit", r3.ok && !ticketMatches(u.verify?.claim?.ticket, mine.ticket)]);
let failed = 0;
for (const [name, ok, detail] of rows) { console.log(ok ? "  ✓" : "  ✗", name, ok || detail === undefined ? "" : JSON.stringify(detail)); if (!ok) failed++; }
console.log(`${rows.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
