// A card's icon says what it's about: from its words, never from its answers.
import { topicOf, topicOfCard } from "../lib/topics";
let pass = 0, fail = 0;
const is = (what: string, got: unknown, want: unknown) => { if (got === want) pass++; else { fail++; console.log("FAIL", what, got, want); } };
for (const [t, want] of Object.entries({ "What is photosynthesis?": "leaf", "Newton's laws": "magnet", "Fractions on a number line": "pie", "World War II": "sword", "Why did Rome fall?": "columns", "Jazz chords": "music", "Python loops": "code", "Welcome to the reef": "fish", "Why not warm water?": "drop", "光合作用": "leaf", "法国大革命": "flag", "细胞的结构": "cell", "Romeo and Juliet": "mask", "Seasoning": undefined, "Pick all that apply": undefined, "Read the Code Noir": "book", "The Tennis Court Oath": undefined, "Use of space on stage": undefined, "Space is big": "rocket", "How confident are you with your body language?": undefined, "Video: The cell": "cell", "Put the zones in order": "mountain", "x": undefined, "": undefined })) is(t, topicOf(t), want);
const q = { id: "q", text: "Which organ pumps blood?", options: ["Lungs", "Brain", "Heart"], answer: 2 };
is("options aren't read", topicOfCard({ title: "Quick one", body: "", questions: [{ ...q, text: "Which one?" }] } as never), undefined);
is("one stray word in a text isn't its topic", topicOf("Untitled", "", "We met near the river on the way."), undefined);
is("how to answer isn't the topic", topicOf("Quick one", "Drag each card into place. Put the steps in order."), undefined);
is("one word in a question isn't its topic", topicOf("Quick", "A new hire made a mistake. Where is it?"), undefined);
is("a title keeps a longer text from deciding", topicOf("Volcano", "", "music songs rhythm melody piano"), "volcano");
is("a title beats the text", topicOf("Volcanoes", "", "rivers oceans water music"), "volcano");
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
