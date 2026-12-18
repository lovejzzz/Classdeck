// Olive v0.2 (C2): which words end a call. Runs anywhere: npx tsx tests/hangup.test.ts
import { isGoodbye, saysHangUp } from "../lib/hangup";

const ends = [
  "Okay, bye!", "Bye Olive", "Thanks, bye.", "Alright, that's all for now, thanks Olive.", "Talk to you later.",
  "I'll talk to you later", "Good night Olive", "See you tomorrow!", "Bye bye", "I have to go, bye", "Gotta go.",
  "That's it for today.", "Okay I'm done for today, thank you", "You can hang up now.", "Thanks so much, see you later.",
  "Bye! Thanks Olive.", "Great, that's everything. Bye for now.", "Perfect. Have a good weekend.", "We're all set, thanks.",
  "Okay cool, catch you later",
  // (From a real call: a cut-off word, and a goodbye after a long sentence.)
  " -bye", "Bye-bye!", "Bye-bye", "Okay, bye-bye then", " Uh, bye", " Uh. That's all set. So", "Okay, I'm all set", "Um I- I'll fix it. I- I'll make you do it Uh, later. I'll update the website. Okay. So, bye", "bye You can hang up",
];
const stays = [
  "Is that all set?", "Make sure the groups are all set before Monday", "So", "Okay. So",
  // (0.6.99.96, a real call: "all set" on its own, or hers, "You're all set", answers something; it isn't a goodbye.)
  "Okay .All set Uh", "Okay. All set.", "It's all done", "Yes, it's updated and saved. You're all set.",
  "Tell the class goodbye.", "Can you write 'see you tomorrow' on the last slide?", "Add a card called Goodbye.",
  "Don't hang up yet.", "Should we talk later?", "Remind me to go over the plan later", "That's all the cards for week two?",
  "That's all the students in the class", "We're done with week one, now week two", "Bye, but first can you rename the lesson",
  "I have to go to a meeting at three, can you set a reminder", "Make the last slide say see you next time.",
  "Say bye to Maya for me in a message", "What did we do with the goodbye card", "Wait, don't end the call",
  "Later today I'll grade them", "Send everyone a message saying have a good weekend", "Okay, and then the quiz",
  "Thanks, now let's do the schedule", "Check the hand-ins later and tell me",
];

let bad = 0;
for (const s of ends) if (!isGoodbye(s)) { bad++; console.log(`  ✗ should end the call: “${s}”`); }
for (const s of stays) if (isGoodbye(s)) { bad++; console.log(`  ✗ should not end the call: “${s}”`); }
// "Hang up" said straight out ends it at once; a goodbye waits for hers.
const now = ["You can hang up", "bye You can hang up", "Please hang up now", "Okay, end the call", "hang up Olive"];
const wait = ["Okay, bye!", "Talk to you later.", "Don't hang up yet.", "Can you hang up the poster card?"];
for (const s of now) if (!saysHangUp(s)) { bad++; console.log(`  ✗ should hang up now: “${s}”`); }
for (const s of wait) if (saysHangUp(s)) { bad++; console.log(`  ✗ shouldn't hang up at once: “${s}”`); }
const all = ends.length + stays.length + now.length + wait.length;
console.log(`${all - bad} of ${all} right`);
process.exit(bad ? 1 : 0);
