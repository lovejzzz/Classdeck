// Olive v0.2 (S6): which of the teacher's messages are questions of fact or research, worth checking in the background
// after she's answered (answer first, sources after). Not: requests to do something, questions about Questhand or
// their own course and students, chat. A rule, so it's quick and testable, and never asked of a model.

const ASKS_WHAT_IS_TRUE = [
  /\b(?:what does|what do) (?:the )?(?:research|studies|evidence|science|literature|data)\b/,
  /\b(?:research|studies|evidence|science|a study|a meta-?analysis)\b.{0,40}\b(?:say|says|show|shows|suggest|found|find)\b/,
  /\b(?:is it true|is that true|true that|is there (?:any )?evidence|any proof|has it been proven|proven to|backed by)\b/,
  /\b(?:does|do|did|can|will|would|is|are) .{2,80}\b(?:help|improve|improves|work|works|affect|affects|boost|raise|increase|reduce|cause|causes|matter|effective|better than|worse than|lead to|linked to)\b/,
  /\b(?:how (?:many|much|long|old|far|big|often)|what (?:percentage|proportion|share|year)|when (?:did|was|were)|who (?:discovered|invented|wrote|said|first)|where (?:did|was))\b/,
  /^(?:is|are) .{2,60}\b(?:real|a thing|legit|accurate|a myth)\?$/,
  /\b(?:myth|misconception|debunked|fact[- ]check|statistic|statistics)\b/,
];
// About Questhand, their courses, students and work: hers to answer from what she sees, not to look up.
const ABOUT_HERE = /\b(?:questhand|my (?:course|class|classes|students?|lessons?|cards?|week|schedule|grades|map|inbox)|this (?:card|lesson|course|week|page|bundle|slide)|the (?:card|lesson|course|map|inbox|laptop|schedule|button|hold|bundle)|our (?:course|class)|you (?:did|made|changed|sent|just)|olive|how do i|where (?:do|can) i|can you (?:make|add|change|move|send|create|delete|show|open|fix|write|draft|grade|rename|put)|please|i'?m going to)\b/;
const CHAT = /^(?:hi|hello|hey|thanks|thank you|ok|okay|cool|great|nice|good (?:morning|afternoon|evening|night)|bye|lol|haha|yes|no|sure|perfect)\b/;

/** Is this message a question of fact or research, to check in the background? */
export function wantsLookup(text: string): boolean {
  const t = text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  if (t.length < 12 || t.length > 600) return false;
  if (CHAT.test(t) && t.split(" ").length < 6) return false;
  if (ABOUT_HERE.test(t)) return false;
  // A question, or "tell me whether…": a statement on its own isn't one.
  if (!/\?\s*$/.test(t) && !/^(?:tell me|i wonder|i'?m wondering|wondering|i heard|someone told me|apparently|i read)\b/.test(t)) return false;
  return ASKS_WHAT_IS_TRUE.some((r) => r.test(t));
}
