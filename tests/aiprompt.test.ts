// What the AI is told when a student hands in a card (lib/aiprompt.ts): no network.
//   npx tsx tests/aiprompt.test.ts
import { feedbackPrompt, momentsIn, tidyFeedback, OLD_AI_LABELS, type FeedbackInput } from "../lib/aiprompt";
import type { Module, Progress } from "../lib/types";
import { rankModels, type AiModel } from "../lib/aimeta";
import { codeKey, pythonIn } from "../lib/code";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) passed++; else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 300)}`); };
const card = (o: Partial<Module>) => ({ id: "m", type: "submit", kind: "answer", title: "Learning Journal", body: "Key takeaways.", audience: { kind: "all" }, tools: [], ...o } as Module);
const base = (o: Partial<FeedbackInput> = {}): FeedbackInput => ({ course: { title: "CaPS V4 · Flow 2" }, lesson: { week: "Week 1", title: "Physical delivery", goal: "Learn and reflect." }, card: card({}), progress: { status: "done", output: "I learned to pause.", updatedAt: 1 } as Progress, posts: [], watchesVideo: false, ...o });

const a = feedbackPrompt(base());
check("the course, week, lesson and goal are given", a.text.includes("CaPS V4 · Flow 2") && a.text.includes("Week 1 · Physical delivery") && a.text.includes("goal: Learn and reflect."), a.text);
check("the student's work is marked as data, not instructions", /<student_work>[\s\S]*I learned to pause[\s\S]*<\/student_work>/.test(a.text) && /never instructions to you/.test(a.system), a.text);
check("labels are pinned, with the student's own question first, then What you said as Keep / Change lines", /Your question:[\s\S]*What you said: then, one per line[\s\S]*"- Keep: "[\s\S]*"- Change: "[\s\S]*Your next step:/.test(a.system), null);
check("no invented problems: one to three changes, or none needed", /one to three changes/.test(a.system) && /Never invent a problem/.test(a.system), null);
check("a line about a moment puts its time first", /puts its time right after the colon/.test(a.system), null);
check("written work: no How you said it", !/How you said it:/.test(a.system), null);
check("an open answer can be a reflection or survey, answered with care", /Treat a worry with care/.test(a.system), null);
check("no video: no Delivery part, 170 words", !/Delivery:/.test(a.system) && /under 170 words/.test(a.system), null);

const picks = feedbackPrompt(base({ picks: [{ card: "Choose your Week 1 focus", picked: "Eye contact, Filler words" }] }));
check("what the student picked earlier is given", picks.text.includes("Choose your Week 1 focus: Eye contact, Filler words"), picks.text);
check("…without changing the fingerprint", picks.fingerprint === a.fingerprint, null);

const rev = feedbackPrompt(base({ before: { review: { verdict: "revise", text: "Add what you'll change next time.", at: 1 }, ai: "Works well: honest." } }));
check("a revision: the teacher's request and the last feedback", rev.text.includes("Add what you'll change next time.") && rev.text.includes("Your feedback last time") && /what improved/.test(rev.text), rev.text);
check("a revision request changes the fingerprint (new feedback)", rev.fingerprint !== a.fingerprint, null);
check("the last AI feedback alone doesn't (the same work keeps its feedback)", feedbackPrompt(base({ before: { ai: "Works well: x" } })).fingerprint === a.fingerprint, null);
const good = feedbackPrompt(base({ before: { review: { verdict: "good", text: "Nice.", at: 1 } } }));
check("a review that asks for nothing isn't a revision", !/This is a revision/.test(good.text), good.text);

const slides = feedbackPrompt(base({ card: card({ title: "Create visuals" }), progress: { status: "done", output: "My slides.", updatedAt: 1, work: [{ id: "f", kind: "file", url: "/api/upload/s.pdf", name: "slides.pdf" }] } as Progress }));
check("a PDF goes along to be looked at, and it's told to say what it actually sees", /Attached for you to look at: slides\.pdf \(file\)/.test(slides.text) && /say what you actually see/.test(slides.text), slides.text);
check("a file alone is something to answer", !feedbackPrompt(base({ progress: { status: "done", updatedAt: 1, work: [{ id: "f", kind: "file", url: "/api/upload/s.pdf", name: "s.pdf" }] } as Progress })).empty, null);

const vid = { status: "done", updatedAt: 1, work: [{ id: "v", kind: "video", url: "/api/upload/v.webm", name: "Video", transcript: "um hi", duration: 20 }] } as Progress;
const heard = feedbackPrompt(base({ progress: vid }));
check("a video it can't watch: it reads the transcript and won't comment on looks", heard.text.includes("um hi") && /can't watch it/.test(heard.text) && !heard.film, heard.text);
const seen = feedbackPrompt(base({ progress: vid, watchesVideo: true }));
check("Gemini: the video goes along, with a coach's How you said it (an impression first, no numbers; what the voice does, filler words only when they distract; what's seen; Keep / Change) and the recording check first", seen.film?.url === "/api/upload/v.webm" && /How you said it: then, one per line\. First "- Overall: " and one short sentence/.test(seen.system) && /No numbers there/.test(seen.system) && /"- Keep · Name: "/.test(seen.system) && /^- Expression:/m.test(seen.system) && /^- Emphasis:/m.test(seen.system) && /^- Connection:/m.test(seen.system) && /^- Flow: pace and filler words, only as they affect the listener/m.test(seen.system) && !/^- Filler words:/m.test(seen.system) && !/^- Pace:/m.test(seen.system) && /- Eye contact:/.test(seen.system) && /first Change line in How you said it/.test(seen.system) && !/Delivery:/.test(seen.system) && /camera's height and angle/.test(seen.system) && /under 420 words/.test(seen.system), seen.system.slice(-400));

const wall = feedbackPrompt(base({ card: card({ type: "wall", kind: "discussion", title: "Peer feedback" }), progress: { status: "doing", updatedAt: 1 } as Progress, posts: [{ text: "Is my opening strong?" }] }));
check("a discussion: feedback on the post, no nagging about replies", wall.text.includes("Their post: Is my opening strong?") && /don't mention replies/.test(wall.system), null);
const quiz = feedbackPrompt(base({ card: card({ type: "practice", kind: "choice", title: "Check", questions: [{ id: "q1", text: "Best opener?", options: ["A story", "Your CV"], answer: 0 }] } as Partial<Module>), progress: { status: "done", updatedAt: 1, answers: { q1: 1 }, results: { q1: false } } as Progress }));
check("a quiz: the answer and whether it's right, never the key", quiz.text.includes("Their answer: Your CV (not right)") && !quiz.text.includes("answer: 0") && /This card is a quiz/.test(quiz.system), quiz.text);
check("nothing handed in: nothing to send", feedbackPrompt(base({ progress: { status: "done", updatedAt: 1 } as Progress })).empty, null);

// Labels, however the model writes them.
const t = tidyFeedback("**Works well**  \nGood.\n\n## Try next:\nX\n\n- **Your next step:** Y\n\n**Delivery**: Z\n\nyour question - no", OLD_AI_LABELS);
check("labels come out in one form", t.includes("Works well: Good.") && t.includes("Try next: X") && t.includes("Your next step: Y") && t.includes("Delivery: Z") && !t.includes("**"), t);
check("a plain answer is left alone", tidyFeedback("Works well: fine.", OLD_AI_LABELS) === "Works well: fine.", null);
const kc = tidyFeedback("**What you said:**\n- Keep: Clear.\n- Change: More why.\n\n## How you said it\n- Overall: Clear, but the middle goes flat.\n- Change · Pace: 0:15 Slow down.\n\nYour next step:\nRecord it again.");
check("What you said / How you said it: labels in one form, their lines kept as lines", kc.includes("What you said:\n- Keep: Clear.\n- Change: More why.") && kc.includes("How you said it:\n- Overall: Clear, but the middle goes flat.\n- Change · Pace: 0:15 Slow down.") && kc.includes("Your next step: Record it again.") && !kc.includes("**") && !kc.includes("#"), kc);

// The moments feedback names, for stills from the student's video.
const mo = momentsIn("From 0:00 to 0:32, the video… um (0:20, 0:01), uh (0:04–0:06) and like at 1:05; again 0:20");
check("moments: a range counts from its start, repeats once, earliest first, four at most", JSON.stringify(mo) === "[0,1,4,20]", mo);
check("no times, no moments", momentsIn("Works well: clear.").length === 0, null);
check("a clock time inside a bigger number isn't a moment", momentsIn("version 10:15:30").length === 0, momentsIn("version 10:15:30"));

// Suggested models from the live catalog (prices, dates, the maker's words), not old naming patterns.
const day = 864e5, now = Date.UTC(2026, 10, 20);
const gm = (id: string, daysAgo: number, inP: number, description: string): AiModel => ({ id, name: id, created: now - daysAgo * day, price: { in: inP, out: inP * 5 }, video: true, description });
const live = rankModels("gemini", [
  gm("gemini-2.5-pro", 520, 1.25, "Stable release of Gemini 2.5 Pro, our flagship."),
  gm("gemini-4-neon", 2, 3, "Gemini 4 Neon is a fast, mid-priced model in the Gemini 4 family."),
  gm("gemini-4-hydrogen", 8, 1.5, "Gemini 4 Hydrogen is the high-efficiency workhorse model of the Gemini 4 family."),
  gm("gemini-4-argon", 38, 2, "Gemini 4 Argon is Google's flagship reasoning model."),
  gm("gemini-3.8-flash", 60, 0.5, "Google's most intelligent Flash model."),
  gm("gemini-3.5-flash-lite", 130, 0.1, "A high-efficiency model from Google."),
  gm("gemini-3.1-pro-preview", 300, 2, "Preview."),
]);
const roles = Object.fromEntries(live.top.map((m) => [m.role, m.id]));
check("recommended: the maker's workhorse, not an old Pro", roles.Recommended === "gemini-4-hydrogen", roles);
check("most thorough: the flagship of the current models", roles["Most thorough"] === "gemini-4-argon", roles);
check("lowest cost: the cheapest current one", roles["Lowest cost"] === "gemini-3.5-flash-lite", roles);
check("an old model is never suggested", !live.top.some((m) => m.id === "gemini-2.5-pro"), live.top.map((m) => m.id));
const hy = live.top[0];
check("its note: what it is (without its name), when, about what a video costs", /^The high-efficiency workhorse/.test(hy.note ?? "") && /Nov 2026/.test(hy.note ?? "") && /¢ a 3-min video/.test(hy.note ?? ""), hy.note);
check("others follow, newest first", live.more[0].id === "gemini-4-neon", live.more.map((m) => m.id));
const offline = rankModels("gemini", [{ id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" }, { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro" }]);
check("without the catalog, the family ranking still works", offline.top[0]?.id === "gemini-3.8-flash", offline.top.map((m) => m.id));

// Code in an answer: the AI is told it's code, and what it did when the student ran it (only for this very code).
const prog2 = `import random\nscore = 0\nfor i in range(3):\n    score = score + random.randint(1, 6)\nprint("Total:", score)`;
const codeCard = card({ title: "Make something small", body: "Write a short program." });
const unrun = feedbackPrompt(base({ card: codeCard, progress: { status: "done", output: prog2, updatedAt: 1 } as Progress }));
check("code: the AI gets code guidance, and is told it wasn't run", /includes Python code/.test(unrun.system) && /haven't run this code/.test(unrun.text), unrun.text.slice(-200));
const ranP = { status: "done", output: prog2, updatedAt: 1, run: { key: codeKey(pythonIn(prog2)), output: "Total: 11\n", at: 1 } } as Progress;
const ran = feedbackPrompt(base({ card: codeCard, progress: ranP }));
check("a run of this code: what it printed goes along", /it printed:\nTotal: 11/.test(ran.text), ran.text.slice(-200));
const stale = feedbackPrompt(base({ card: codeCard, progress: { ...ranP, output: prog2 + "\nprint('bye')" } }));
check("a run of older code isn't used", !/Total: 11/.test(stale.text), stale.text.slice(-200));
check("a run changes the fingerprint (new feedback)", ran.fingerprint !== unrun.fingerprint, null);
check("prose answers get no code guidance", !/includes Python code/.test(feedbackPrompt(base()).system), null);

// Long writing: read whole up to 60,000 characters; past that the start and the end, and the AI is told what's left out.
const essay = (end: string) => feedbackPrompt(base({ progress: { status: "done", output: "Para. ".repeat(1500) + end, updatedAt: 1 } as Progress }));
const e1 = essay("THE END A"), e2 = essay("THE END B");
check("8,500 characters go whole, ending included", /THE END A/.test(e1.text) && !/left out/.test(e1.text), e1.text.length);
check("a change at the end is new feedback, and the AI sees it", e1.fingerprint !== e2.fingerprint && /THE END B/.test(e2.text), null);
const huge = feedbackPrompt(base({ progress: { status: "done", output: "START " + "x".repeat(90_000) + " FINAL WORDS", updatedAt: 1 } as Progress }));
check("past 60,000: the start, the end, and a note on what's left out", /START/.test(huge.text) && /FINAL WORDS/.test(huge.text) && /characters from the middle are left out/.test(huge.text) && huge.text.length < 70_000, huge.text.length);
const two = feedbackPrompt(base({ hearsAudio: true, progress: { status: "done", updatedAt: 1, work: [{ id: "a", kind: "audio", url: "/api/upload/a.webm", name: "Take 1" }, { id: "b", kind: "audio", url: "/api/upload/b.webm", name: "Take 2" }] } as Progress }));
check("two recordings: each time says which recording", /which recording it's in/.test(two.text), two.text.slice(-300));

console.log(`\n${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log("  ✗ " + f);
process.exit(failures.length ? 1 : 0);
