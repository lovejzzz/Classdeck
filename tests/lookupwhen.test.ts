// Olive v0.2 (S6): which everyday messages start a check in the background. Runs anywhere: npx tsx tests/lookupwhen.test.ts
// Accepted: of 20 fact and research questions, at most 2 missed; of 20 requests and chat, at most 1 looked up.
import { wantsLookup } from "../lib/lookupwhen";

const look = [
  "Does homework actually help primary school kids?", "What does the research say about phones in classrooms?",
  "Is it true that we only use 10% of our brains?", "How many words does an average 7th grader know?",
  "Do learning styles really matter?", "Is there any evidence that brain gym works?",
  "When did the Great Depression start?", "Does sleep affect how well teenagers remember things?",
  "Who discovered penicillin?", "Can music while studying improve focus?", "Is reading aloud better than silent reading for comprehension?",
  "What percentage of students cheat on online tests?", "Does class size matter for learning?",
  "Are growth mindset interventions effective?", "I heard that handwriting notes helps memory more than typing, is that true?",
  "How long should a 10 year old be able to concentrate?", "Do grades motivate students or reduce motivation?",
  "What do studies show about recess and attention?", "Does praising effort work better than praising intelligence?",
  "Is the forgetting curve real?",
];
const not = [
  "Can you make a quiz for week 2?", "Thanks Olive!", "How do I turn on peer feedback?", "Add a card about photosynthesis to this lesson",
  "Which of my students haven't handed in the essay?", "Does my course have a due date for week 3?", "Okay, that works.",
  "Please rename the lesson to Fractions.", "What did you change in the course?", "Is the card in week 2 ready for students?",
  "Can you draft feedback for Maya?", "Move the quiz to Tuesday.", "Hi Olive, good morning", "Does this card look okay?",
  "Where can I see the grades?", "I'm going to teach fractions tomorrow.", "Could you send everyone a reminder?",
  "How many students are in my class?", "Show me the schedule", "Great, can you open the laptop?",
];

let missed = 0, extra = 0;
for (const s of look) if (!wantsLookup(s)) { missed++; console.log(`  missed: “${s}”`); }
for (const s of not) if (wantsLookup(s)) { extra++; console.log(`  looked up, shouldn't: “${s}”`); }
console.log(`missed ${missed} of 20 (≤ 2), looked up ${extra} of 20 that shouldn't be (≤ 1)`);
process.exit(missed <= 2 && extra <= 1 ? 0 : 1);
