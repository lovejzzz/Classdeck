// Olive v0.2 (C2): which words end a call. Runs anywhere: npx tsx tests/hangup.test.ts
import { isGoodbye } from "../lib/hangup";

const ends = [
  "Okay, bye!", "Bye Olive", "Thanks, bye.", "Alright, that's all for now, thanks Olive.", "Talk to you later.",
  "I'll talk to you later", "Good night Olive", "See you tomorrow!", "Bye bye", "I have to go, bye", "Gotta go.",
  "That's it for today.", "Okay I'm done for today, thank you", "You can hang up now.", "Thanks so much, see you later.",
  "Bye! Thanks Olive.", "Great, that's everything. Bye for now.", "Perfect. Have a good weekend.", "We're all set, thanks.",
  "Okay cool, catch you later",
];
const stays = [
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
console.log(`${ends.length + stays.length - bad} of ${ends.length + stays.length} right`);
process.exit(bad ? 1 : 0);
