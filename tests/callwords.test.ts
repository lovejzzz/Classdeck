// What a teacher's words on a call mean for the page: a hologram only for something new; a spoken yes or no to what
// waits for their OK. Runs anywhere:
//   npx tsx tests/callwords.test.ts
import { countOf, okAnswer, wantsNew } from "../lib/callwords";

let bad = 0;
const check = (name: string, ok: boolean) => { if (!ok) { bad++; console.log(`  ✗ ${name}`); } else console.log(`  ✓ ${name}`); };
for (const w of ["So let's put two cards here and uh up to you", "Add a card here", "make three follow-up cards", "Can you write a quiz here?", "another one like that", "give me a pair of cards"]) check(`new: ${w}`, wantsNew(w));
for (const w of ["Okay, delay these two cards", "No, delayed, not deal, delayed it", "No, I mean remove it. Remove these two cards", "delete these", "move it to the next lesson", "bundle these two", "rename it to Fire drill", "open the first one"]) check(`not new: ${w}`, !wantsNew(w));
for (const w of ["Yes", "yeah, do it", "Okay", "Sure, go ahead", "yes please", "Delete them.", "That's right"]) check(`yes: ${w}`, okAnswer(w) === "yes");
for (const w of ["No", "not now", "wait", "Yes... no, hold on", "don't", "cancel that", "keep them"]) check(`no: ${w}`, okAnswer(w) === "no");
for (const w of ["What is it for?", "hmm", "Which cards?", "Okay, what is that one about?"]) check(`neither: ${w}`, okAnswer(w) === null);
for (const [w, n] of [["Um, could you add two cards here on, one is text card, one is multiple choice", 2], ["Add a card here", 1], ["make three quiz cards", 3], ["give me a pair of cards", 2], ["put 4 cards here", 4], ["add a quiz here", 1], ["add two here, one is a poll and the other is a page", 2]] as const) check(`count ${n}: ${w}`, countOf(w) === n);
console.log(bad ? `${bad} failed` : "all passed");
process.exit(bad ? 1 : 0);
