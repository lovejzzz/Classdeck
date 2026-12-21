// An assistant's learning and its work on its own: what makes it better at its job over time, and able to do things
// when the teacher isn't there. (After Hermes Agent's learning loop, made for a teacher and their classes.)
//
// - Looking back: every few turns (and when there's feedback of the teacher's to learn from) it reads back over what
//   was said, in the background, and keeps what's worth keeping: facts about its teacher (only what they said or did,
//   never guesses), and know-how: how this teacher wants a kind of task done, fixed in place when it was wrong. What it
//   keeps has a size, so it's tidied rather than piled up.
// - Learning from the teacher's feedback: where the teacher gave a student feedback after it did, and said it
//   differently, the difference is the best lesson there is. It doesn't change itself from that: it asks first
//   (Always / Just on this card / No).
// - Its own tools: read its know-how, search the whole conversation, set up tasks it does on a schedule (a summary
//   every Friday, a reminder before a due date) or once in the background (a long job), and report back.
import { hasLab } from "./labs";
import { searchManual, whatsNew } from "./manual";
import { changesOf, sayRound, undoRound } from "./changes";
import { aiOf, ask } from "./aifeedback";
import { assistantsOf, talk, uid, type Assistant, type Correction, type Job, type JobRule, type KnowHow, type MadeTool, type Memory } from "./assistants";
import type { May } from "./assistanttools";
import { db, save, type User } from "./store";
import { SPOTS_PROMPT } from "./spots";

/** How much it keeps about its teacher and of what it's been told, in characters (tidied, not piled up). */
export const ABOUT_LIMIT = 1400;
export const MEMORY_LIMIT = 2200;
export const KNOW_MAX = 12, KNOW_CHARS = 2500;
/** Every so many turns, it looks back. */
const REVIEW_EVERY = 5;

export const size = (list?: Memory[]) => (list ?? []).reduce((n, x) => n + x.text.length + 1, 0);
const clock = () => Date.now();

// —— Its own tools ——

export const OWN_TOOLS = `Your own tools (use them like the others, in "tools"):
- how_questhand_works: Questhand's own guide (the Questhand 101 course): how to do things on the site, what a feature is for. Use it whenever your teacher asks how something works or how to do something, before you answer, and answer from it (then show them where, with "show"). args: {"question": "…"}
- read_know_how: one of your know-how notes in full, before doing that kind of task. args: {"id": "…"}
- search_conversation: find what you and your teacher said before (the last few lines are above; this searches all of it). args: {"query": "words to look for"}
- schedule: set up a task you'll do on your own and report back on, when your teacher asks for something regular or later ("every Friday, tell me who hasn't handed in", "remind me tomorrow at 8"). Write the prompt so it makes sense on its own, later, with no conversation. args: {"title": "Friday hand-in check", "prompt": "…", "when": {"every": "week", "day": "fri", "time": "16:00"}}. "when" is one of: {"every": "once", "date": "2026-12-05", "time": "09:00"} · {"every": "once", "in": 120} (minutes from now) · {"every": "day", "time": "08:00"} · {"every": "weekday", "time": "08:00"} · {"every": "week", "day": "mon", "time": "09:00"} · {"every": "hours", "hours": 6}. Times are your teacher's.
- list_schedule: your scheduled tasks (id, when, next run). args: {}
- unschedule: stop one. args: {"id": "…"}
- change_schedule: pause one, resume it, or run it now (once, as well as when it's due). args: {"id": "…", "do": "pause"|"resume"|"run"}
- work_in_background: a long job (feedback on all the work waiting, building a whole unit): you do it on your own, now, with more steps, and report here when it's done, so your teacher doesn't wait. Say so in your reply. args: {"title": "…", "prompt": "everything you'll need to know to do it"}
- run_code: when no tool does what's needed, write your own: a few lines of JavaScript, run at once, where it can't reach the internet or anything outside Questhand. Good for counting, totalling, sorting, comparing, finding who or what fits, working through every student or card in one go, or building a table or the text of a file. args: {"code": "…", "input": {…}}. The code is the body of a function of input: return what you want back (console.log(…) comes back too). In it: data(course_id) gives a course as JSON, {id, title, weeks: [{id, title, lessons: [{id, title, cards: [{id, title, kind (content, page, quiz, poll, group, discussion), optional, minutes, due (YYYY-MM-DD), graded}]}]}], students: [{id, name, demo, done, total (cards that count), late, waiting (for feedback), grade_pct, quiz_pct (0–100), cards: {card_id: {status (todo, doing, done), score (questions right), out_of (questions that score), chars (characters written)}}}]}; tool(name, args) runs a Questhand tool from the list above and gives back its text (what you may do without asking; for what needs your teacher's OK, call that tool yourself in "tools"). 20 seconds and 80 calls a run. Example: {"code": "const c = data(input.course_id); return c.students.filter(s => !s.demo && s.late > 0).sort((a, b) => b.late - a.late).map(s => s.name + ': ' + s.late + ' late');", "input": {"course_id": "…"}}
- make_tool: keep code you'll want again as a tool of your own. args: {"name": "late_by_week", "what": "one line on what it gives back", "input": "what to pass it: course_id", "code": "…"} (the same kind of code as run_code)
- use_tool: run a tool you made. args: {"name": "…", "input": {…}}
- drop_tool: remove a tool you made. args: {"name": "…"}
- piece_guide: how to write a page of your own (a piece), when no viz fits. No args: {}
- text_guide: how a card's text can look beyond plain words (colour, fonts, sizes, alignment, tables that add up, Python that runs, a web page that runs in the text). No args: {}
- keep_piece: keep a viz or piece you sent, under a name, to use again (it's listed for you from then on). args: {"name": "fraction wall", "from": "last" (or its title)}
- get_sent: a live piece or a 3D model you sent earlier in this conversation, as you wrote it (its html, or its Kiln program), when your teacher wants an older one changed. The one from your last answer is above already. args: {"title": "a few words of its title"}
- kiln_guide: how to send a 3D model (the ready shapes, and the language for writing your own), when that isn't above already. No args: {}
- show_card: draw a card and hand it to your teacher here in the conversation, as the card itself: they open it, read it through the way their students will, and put it in the lesson with one press (or tell you what to change). Use it whenever your teacher describes a card they want, or asks you to make, write or draft a card or a few ("a quiz on photosynthesis for week 2, lesson 3"). Write the whole card properly (its text, its questions with the right answers, how long it takes), never a sketch; the cards are written exactly as for add_cards. Find the lesson first with get_course ("week 2, lesson 3" is the third lesson of the second week). For two or three versions of one card to choose from, use add_cards instead, with the others in the card's versions: one card on the map (your pick), the others lying behind it; they open it to compare and pick. Asked to change a card you drew, draw the whole card again; but asked for something only a card in the course takes (a picture on it, narration, a video, a grade weight), they want it: put it in yourself (add_cards, the same card, where it was to go) and then do it, never "once you place it". Build straight into the course instead (add_cards, add_lesson, create_course) only when they ask for a lot at once (a lesson, a week, a course) or tell you to just add it. In a course with real students, what you add waits on Hold anyway, where they read it and Deal it: there, put a card they asked to add straight in with add_cards (it goes on Hold), not as a drawing too. args: {"course_id": "…", "lesson_id": "…", "after_card_id": "optional: right after this card, otherwise at the lesson's end", "cards": [the same cards add_cards takes], "pick_one": false}`;

/** The tools it has made, as it's told about them. */
/** Olive v0.1's own tools, told only when it's on for the teacher. */
export const V01_TOOLS = `- my_changes: your recent rounds of changes in a course (each request of your teacher's that changed it is one round), with what each changed, card by card. args: {"course_id": "…"}
- undo_my_changes: take a whole round of yours back, the course as it was before it (what someone else changed since is kept, and said). The last round unless you name one. When your teacher says "undo that", "put it back", "not like that": use this, not the map's Undo (that's theirs). args: {"course_id": "…", "round": "last"}
- walk_as_students: walk a week (or some lessons) of a course as students, before students meet it: on your laptop, in a hidden copy, with three test students marked as yours (Ava careful, Ben quick, Kai who answers wrong on purpose), interacting where cards need classmates; you find where they get stuck and what to fix, then everything is cleared away. Use it when your teacher asks you to try a week as a student, test it, or check it before students start. It runs by itself (a minute or two) and reports to the Inbox: start it and answer at once. args: {"course_id": "…", "week": "week id"} or {"course_id": "…", "lessons": ["lesson id", …]}
- plan_job: whenever material (a file of theirs, or text they paste) or a goal is to become a week or more of a course, use this, not add_lesson yourself — even for one week. (Not when they've already said what each lesson and card is — a week of a few lessons, ten cards at most, spelled out: build that yourself at once with add_lesson and add_cards, and set_dates for its day.) a big piece of work with a plan first, on your laptop: make weeks of a course from a goal, or from material your teacher gave you (a file of yours, by name: a textbook chapter, a syllabus), e.g. "turn chapter 4 into three weeks". You plan it (the plan goes to your teacher; nothing is built until they say go), then your assistants write the weeks side by side, each checked, each week one round of changes your teacher accepts. Start it and answer at once. args: {"course_id": "…", "goal": "what they asked, in full", "file": "a file's name (optional)"}
- outreach_job: on your laptop, draft words for your teacher to send: "message" (default) to each student who is behind (a card past due not done), or to the students named; "report" a progress report on each student (or those named) that the teacher passes on to parents or a school (Questhand doesn't send those). Each from that student's own numbers; nothing goes out without the teacher. args: {"course_id": "…", "to": "message"|"report", "student_ids": ["… (optional)"], "about": "what the teacher wants said (optional)"}
- feedback_job: draft feedback for all handed-in work that waits for it (a course, or one card), on your laptop: your assistants draft each, you read them together so they're fair and alike; nothing is sent until your teacher sends them. args: {"course_id": "…", "card_id": "… (optional)"}
- laptop_job: what's on your laptop, and steering it as your teacher asks: pause, resume, cancel, faster, skip (a card, by its title, during a walk-through), note (a change to a plan, in their words: "make week 3 shorter"), or status. Starting a plan, resuming one and sending drafts to students are the teacher's own presses on your laptop: go, resume and send only tell you to point them there. args: {"do": "status"|"pause"|"resume"|"cancel"|"faster"|"skip"|"go"|"note"|"send", "card": "…", "text": "…", "job": "…"}
- whats_new: what changed on Questhand lately, from its changelog, newest first. Use it when your teacher asks what's new or why something looks different, and when something on their page isn't how you remember it: the site is right, your memory isn't. args: {"versions": 4}`;
/** Olive v0.2's research tools, told only when it's on for the teacher. */
export const V02_TOOLS = `- fact_check: check the facts on a course's cards (numbers, dates, names, research claims) against sources, on your laptop: what looks wrong comes back with the sentence that says so. The first call counts the statements and says the cost to ask about; call again with confirmed: true on their yes. Changing the cards afterwards is a separate request. args: {"course_id": "…", "weeks": ["week ids or titles, if only some"], "confirmed": true}
- check_citations: before any reading, paper, book or chapter goes on a card or into your answer by name, check it here against Crossref and OpenAlex (seconds, free). For a university course's readings (well-known papers and chapters on each topic), name the ones you know, each as a reference line, check them all in one call, and use only what comes back found, written as the record gives it, with its link. Name two or three for each slot, so one that isn't found has a stand-in. args: {"references": ["Authors (year). Title. Journal or publisher.", "…"]}
- find_readings: open texts and primary sources on a topic for a school grade (not a university's papers: those are check_citations), found where texts are open (Wikisource, the Library of Congress, Wikipedia), written up as reading cards with a guide and questions for the grade; each card names its source and licence. You then add them with add_cards. args: {"topic": "a few words, as a library would file it (e.g. \"Great Chicago Fire 1871\")", "grade": "e.g. 7th grade", "n": 3, "primary": true}
- design_guide: read it before you make anything people will look at (a page of your own, slides, a handout, a poster): how to make it look considered, not generated, and what never to do. No args: {}
- look_up: when your teacher asks what research (or a reliable source) says, or asks you to check a fact, or you'd otherwise answer from memory about studies or facts that matter: look it up here, now (about a minute). It searches scholarly databases (and the web), reads the sources themselves, and gives you a brief where every quote and number has been checked against its source. args: {"question": "the teacher's question, in plain words, as they'd say it (it's shown as the brief's title; the search plans itself, so no search instructions or author names)", "students": "their students (age, subject), if known", "links": ["https://… pages your teacher gave"]}
- research: a deep search on your laptop (several minutes; dozens of sources; citations followed both ways; evidence against looked for on purpose): for "what does the research say about…", a literature review, or when look_up wasn't enough. It costs more: the first call tells you the cost to ask your teacher about; call again with confirmed: true once they say yes. args: {"question": "the teacher's question, in plain words (it's the brief's title)", "students": "…", "links": [...], "confirmed": true}
Never name a study, author, year or journal from memory: only as a brief or check_citations gives it.`;

export const madeIndex = (a: Assistant) => (a.tools?.length ? `Tools you've made (run one with use_tool):\n${a.tools.map((t) => `- ${t.name}: ${t.what}${t.input ? ` · input: ${t.input}` : ""}`).join("\n")}` : "");
const TOOLS_MAX = 16, CODE_CHARS = 8000;

/**
 * Its own code, run (lib/assistantcode): what the code can reach is what it may already do as its teacher. Reading,
 * always; a change only where its teacher lets it just do that (what needs their OK is never done from code: it has
 * to be asked for in the open, where they see it). What it changed is noted, to be said.
 */
async function runOwn(user: User, ctx: { origin: string; may?: May; stop?: () => boolean }, code: string, input: unknown): Promise<{ text: string; ok: boolean; changed: string[] }> {
  const [{ runCode }, kit] = await Promise.all([import("./assistantcode"), import("./assistanttools")]);
  const changed: string[] = [];
  const ran = await runCode(code, input, {
    data: (courseId) => kit.courseData(user, ctx.origin, courseId),
    tool: async (name, args) => {
      const t = typeof name === "string" ? kit.toolNamed(name) : undefined;
      if (!t) throw new Error(`There's no Questhand tool called ${String(name)}.`);
      const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
      const area = kit.areaOf(t, a);
      if (kit.levelFor(t, a, ctx.may ?? kit.DEFAULT_MAY) !== "do") throw new Error(`${t.name} needs your teacher's OK here: call it yourself in "tools", not from code.`);
      const out = await kit.runTool(user, ctx.origin, t.name, kit.runArgs(t, a));
      if (area !== "read" && !/^That didn't work/.test(out)) changed.push(kit.describeCall(t, a, "past"));
      return out;
    },
  }, { stop: ctx.stop });
  const log = ran.log ? `\nPrinted:\n${ran.log}` : "";
  const did = changed.length ? `\nChanged from this code: ${changed.slice(0, 12).join("; ")}${changed.length > 12 ? ` and ${changed.length - 12} more` : ""}.` : "";
  return ran.ok ? { ok: true, changed, text: `${ran.value}${log}${did}` } : { ok: false, changed, text: `That didn't work: ${ran.error}${log}${did}\n(Fix the code and run it again, or do it another way.)` };
}

type Own = { doing: string; /** Said once it's done. */ past?: string; did?: string; run: () => Promise<string> };

/** One of its own tools, if that's what was called. */
export function ownTool(user: User, a: Assistant, name: string, args: Record<string, unknown>, ctx: { origin: string; background: boolean; may?: May; stop?: () => boolean }): Own | undefined {
  const str = (v: unknown, n = 2000) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  // A tool it made, called by its own name, is used.
  const mine = a.tools?.find((t) => t.name === name);
  if (mine) { args = { name, input: args }; name = "use_tool"; }
  /** Its code, run: what came back, and what it changed (said in the steps, and kept for the next turns). */
  const coded = (doing: string, past: string, code: string, input: unknown, after?: () => void): Own => {
    const own: Own = { doing, past, run: async () => {
      if (!code.trim()) return "That didn't work: there's no code to run.";
      const r = await runOwn(user, ctx, code, input);
      if (r.changed.length) own.did = `${past}: ${r.changed.slice(0, 3).join("; ")}${r.changed.length > 3 ? ` and ${r.changed.length - 3} more` : ""}`;
      if (r.ok) after?.();
      return r.text;
    } };
    return own;
  };
  switch (name) {
    case "run_code":
      return coded("Writing myself a tool for this", "Worked it out with a tool I wrote", typeof args.code === "string" ? args.code.slice(0, CODE_CHARS) : "", args.input ?? null);
    case "use_tool": {
      const t = a.tools?.find((x) => x.name === args.name || x.id === args.name);
      if (!t) return { doing: "Looking for a tool of mine", past: "Looked for a tool of mine", run: async () => `You haven't made a tool called ${str(args.name, 60) || "that"}.${a.tools?.length ? ` Yours: ${a.tools.map((x) => x.name).join(", ")}.` : " Make one with make_tool, or use run_code."}` };
      return coded(`Using my tool “${t.name}”`, `Used my tool “${t.name}”`, t.code, args.input ?? null, () => { t.used = (t.used ?? 0) + 1; save(); });
    }
    case "make_tool": {
      const nm = str(args.name, 40).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, ""), what = str(args.what, 200), code = typeof args.code === "string" ? args.code.slice(0, CODE_CHARS) : "";
      return { doing: `Keeping a tool of my own${nm ? `: “${nm}”` : ""}`, did: `Made a tool of my own: ${nm}`, run: async () => {
        if (!/^[a-z][a-z0-9_]{2,39}$/.test(nm)) return "That didn't work: give it a name of 3 to 40 letters, digits or _ (like late_by_week).";
        if (!what || !code.trim()) return "That didn't work: a tool needs \"what\" (one line on what it gives back) and \"code\".";
        const kit = await import("./assistanttools");
        if (kit.toolNamed(nm) || /^(run_code|make_tool|use_tool|drop_tool|schedule|unschedule|change_schedule|list_schedule|work_in_background|read_know_how|search_conversation|how_questhand_works)$/.test(nm)) return "That didn't work: there's a tool with that name already. Pick another name.";
        // It has to read as code before it's kept (it isn't run here: that's what use_tool is for).
        const { runCode } = await import("./assistantcode");
        const check = await runCode(`new Function("input", ${JSON.stringify(code)}); return "ok";`, null, {});
        if (!check.ok) return `That didn't work: the code can't be read (${check.error}). Fix it and make the tool again.`;
        const kept: MadeTool = { id: uid("mt-"), name: nm, what, ...(str(args.input, 300) ? { input: str(args.input, 300) } : {}), code, at: clock() };
        const others = (a.tools ?? []).filter((x) => x.name !== nm);
        if (others.length >= TOOLS_MAX) return `That didn't work: you have ${TOOLS_MAX} tools already. Drop one you don't use (drop_tool) first.`;
        a.tools = [...others, kept];
        save();
        return `Kept as “${nm}”. Run it with use_tool: {"name": "${nm}", "input": {…}}.`;
      } };
    }
    case "drop_tool": {
      const t = a.tools?.find((x) => x.name === args.name || x.id === args.name);
      return { doing: "Tidying my tools", past: "Tidied my tools", did: t ? `Dropped my tool: ${t.name}` : undefined, run: async () => {
        if (!t) return "You haven't made a tool with that name.";
        a.tools = a.tools!.filter((x) => x !== t);
        save();
        return `Dropped “${t.name}”.`;
      } };
    }
    case "read_know_how": {
      const k = a.know?.find((x) => x.id === args.id || x.title === args.id);
      return { doing: `Reading my notes${k ? ` on ${k.title.toLowerCase()}` : ""}`, past: `Read my notes${k ? ` on ${k.title.toLowerCase()}` : ""}`, run: async () => (k ? `${k.title}\n${k.text}` : "There's no know-how with that id.") };
    }
    case "how_questhand_works": {
      // (Olive v0.1: what the site's own code says too — notes on its buttons, its places, what changed lately.)
      const lab = hasLab(user, "olive01");
      const base = { doing: "Looking it up in the Questhand guide", past: `Looked it up in the Questhand guide${str(args.question, 60) ? `: “${str(args.question, 60)}”` : ""}`, run: async () => `${await guide(str(args.question, 300))}\n\nThe spots you can show your teacher (in "show"):\n${SPOTS_PROMPT}` };
      if (!lab) return base;
      return { ...base, run: async () => { const r = await base.run(); const m = searchManual(str(args.question, 300)); return m ? `${r}\n\nFrom the site itself (its pages and what changed lately; where this and the guide differ, this is right):\n${m}` : r; } };
    }
    case "my_changes": {
      if (!hasLab(user, "olive01")) return undefined;
      const cid = str(args.course_id, 80);
      return { doing: "Looking at what I changed", past: "Looked at what I changed", run: async () => {
        const c = db().courses[cid];
        if (!c) return "That didn't work: there's no such course (use an id from list_courses).";
        const list = changesOf(cid).filter((x) => x.by === a.name).slice(-6).reverse();
        return list.length ? list.map((x) => `Round ${x.id} (${new Date(x.at).toISOString().slice(0, 16).replace("T", " ")}, asked: “${x.asked.slice(0, 80)}”, ${x.state}):\n${sayRound(x, c)}`).join("\n\n") : "You haven't changed anything in this course lately.";
      } };
    }
    case "undo_my_changes": {
      if (!hasLab(user, "olive01")) return undefined;
      const cid = str(args.course_id, 80), rid = str(args.round, 40);
      return { doing: "Taking my changes back", past: "Took my changes back", did: "Took my changes back", run: async () => {
        const c = db().courses[cid];
        if (!c) return "That didn't work: there's no such course (use an id from list_courses).";
        const mine = changesOf(cid).filter((x) => x.by === a.name && x.state !== "undone");
        const x = rid && rid !== "last" ? mine.find((y) => y.id === rid) : mine.at(-1);
        if (!x) return "That didn't work: there's no round of yours to take back in this course (my_changes lists them).";
        const what = sayRound(x, c);
        const r = undoRound(c, x);
        // (v0.3) Nothing actually put back: said as it is, never "as it was before".
        if (!r.undone && !r.kept.length) return `That didn't work: nothing in round ${x.id} (asked: “${x.asked.slice(0, 80)}”) could be put back; the course is as it is now. What that round did:\n${what}`;
        return `Took back round ${x.id} (asked: “${x.asked.slice(0, 80)}”). It's as it was before:\n${what}${r.kept.length ? `\nKept as they are now (changed again since, by someone else): ${r.kept.map((t) => `“${t}”`).join(", ")}.` : ""}`;
      } };
    }
    case "walk_as_students": {
      if (!hasLab(user, "olive01")) return undefined;
      const cid = str(args.course_id, 80);
      const ids = Array.isArray(args.lessons) ? args.lessons.map((x) => String(x).slice(0, 80)) : typeof args.week === "string" ? [args.week.slice(0, 80)] : [];
      return { doing: "Starting the walk-through on my laptop", past: "Started the walk-through on my laptop", did: "Started the walk-through on my laptop", run: async () => {
        const { startWalk } = await import("./laptop");
        try {
          const j = startWalk(user, a.name, cid, ids);
          return `Started on your laptop: “${j.title}” (job ${j.id}), ${j.path.length} cards, as Ava, Ben and Kai (test students marked as yours, in a hidden copy; your course and students are never touched). It runs by itself, a minute or two; your teacher can watch it on the laptop at the top of the Inbox, or just wait: the result comes to the Inbox. Tell them it's started and that, in a sentence. Don't wait for it.`;
        } catch (e) { return `That didn't work: ${String((e as Error).message ?? e)}`; }
      } };
    }
    case "plan_job": {
      if (!hasLab(user, "olive01")) return undefined;
      const cid = str(args.course_id, 80), goal = str(args.goal, 1200), fname = str(args.file, 120).toLowerCase();
      return { doing: "Starting the plan on my laptop", past: "Started the plan on my laptop", did: "Started a long job on my laptop", run: async () => {
        const { startPlan } = await import("./laptop");
        const f = fname ? (a.files ?? []).find((x) => x.id === fname || x.name.toLowerCase().includes(fname)) : undefined;
        if (fname && !f) return `That didn't work: there's no file like “${fname}” (your files: ${(a.files ?? []).map((x) => x.name).join(", ") || "none"}).`;
        try {
          const j = startPlan(user, a.name, cid, goal, f ? { name: f.name, text: f.text } : undefined);
          return `Started on your laptop: “${j.title}” (job ${j.id}). First a plan, which comes to your teacher in the Inbox; nothing is built until they say go (or change it). Tell them that, in a sentence. Don't wait for it.`;
        } catch (e) { return `That didn't work: ${String((e as Error).message ?? e)}`; }
      } };
    }
    case "feedback_job": {
      if (!hasLab(user, "olive01")) return undefined;
      const cid = str(args.course_id, 80), card = str(args.card_id, 80) || undefined;
      return { doing: "Starting the feedback drafts on my laptop", past: "Started drafting feedback on my laptop", did: "Started drafting feedback on my laptop", run: async () => {
        const { startFeedback } = await import("./laptop");
        try {
          const j = await startFeedback(user, a.name, cid, card);
          return `Started on your laptop: “${j.title}” (job ${j.id}): your assistants draft each one, then you read them all together for fairness. Nothing is sent: your teacher sends them from the laptop (Drafts), all or one by one. Tell them that, in a sentence. Don't wait for it.`;
        } catch (e) { return `That didn't work: ${String((e as Error).message ?? e)}`; }
      } };
    }
    case "outreach_job": {
      if (!hasLab(user, "olive01")) return undefined;
      const cid = str(args.course_id, 80), to = args.to === "report" ? "report" : "message";
      const ids = Array.isArray(args.student_ids) ? args.student_ids.map(String).slice(0, 200) : undefined;
      return { doing: to === "report" ? "Starting the progress reports on my laptop" : "Starting the messages on my laptop", past: "Started drafting on my laptop", did: "Started drafting on my laptop", run: async () => {
        const { startOutreach } = await import("./laptop");
        try {
          const j = await startOutreach(user, a.name, cid, to, ids, str(args.about, 600) || undefined);
          return `Started on your laptop: “${j.title}” (job ${j.id}): your assistants draft each from that student's own numbers, then you read them together. ${to === "report" ? "Questhand doesn't send reports: your teacher copies each from the laptop (Drafts) to pass on." : "Nothing is sent: your teacher sends them from the laptop (Drafts), all or one by one."} Tell them that, in a sentence. Don't wait for it.`;
        } catch (e) { return `That didn't work: ${String((e as Error).message ?? e)}`; }
      } };
    }
    case "look_up": {
      // Olive v0.2: a quick look, here in the conversation (a minute or so): a few sources read, every quote checked.
      if (!hasLab(user, "olive02")) return undefined;
      const q = str(args.question, 1000);
      const links = Array.isArray(args.links) ? args.links.map(String).filter((x) => /^https:\/\//.test(x)).slice(0, 5) : undefined;
      return { doing: "Looking it up", past: `Looked up: ${q.slice(0, 80)}`, run: async () => {
        if (!q) return "That didn't work: say what to look up (question).";
        const capped = (await import("./research/caps")).takeResearch(user, "quick");
        if (capped) return capped;
        const { research } = await import("./research/engine");
        const { keepBrief, briefText } = await import("./research/briefs");
        try {
          const b = await research(user, q, { depth: "quick", owner: user.id, links, audience: str(args.students, 200) || undefined });
          // (Nothing found that held up: no brief to show under her answer, only what to say.)
          if (!b.findings.length) return `${briefText(b)}\n\nNothing found held up to checking. Tell your teacher so, plainly, and what you'd try instead (other words, a link they have, a deeper search). Don't name sources.`;
          keepBrief(a, b);
          return `${briefText(b)}\n\nTell your teacher what you found, in a few plain sentences: the answer, how sure (the confidence above), and anything that doesn't fit their students. Don't list every source: the brief with its sources shows under your answer, and every quote in it opens to the page it's on. Name a source only as it's written above.\n[brief ${b.id}]`;
        } catch (e) { return `That didn't work: ${String((e as Error).message ?? e)}`; }
      } };
    }
    case "research": {
      // Olive v0.2: a deep search on her laptop (several minutes): it asks first if it'll cost more than about $0.50.
      if (!hasLab(user, "olive02") || !hasLab(user, "olive01")) return undefined;
      const q = str(args.question, 1000);
      const links = Array.isArray(args.links) ? args.links.map(String).filter((x) => /^https:\/\//.test(x)).slice(0, 10) : undefined;
      return { doing: "Starting the research on my laptop", past: "Started researching on my laptop", did: "Started researching on my laptop", run: async () => {
        if (!q) return "That didn't work: say what to research (question).";
        const { estimate } = await import("./research/engine");
        const e = await estimate("deep", user);
        if (e.usd > 0.5 && args.confirmed !== true) return `Not started yet: a deep search like this reads about ${e.reads} sources and takes about ${e.minutes} minutes; it costs about $${e.usd.toFixed(2)} on your teacher's AI key. Ask them in a sentence (say the cost and time). Once they say yes, call research again with confirmed: true. (For a quick answer instead, use look_up.)`;
        const capped = (await import("./research/caps")).takeResearch(user, "deep");
        if (capped) return capped;
        const { startResearch } = await import("./laptop");
        const j = await startResearch(user, a.name, q, { links, audience: str(args.students, 200) || undefined });
        return `Started on your laptop: “${j.title}” (job ${j.id}), about ${e.minutes} minutes. The brief comes to the Inbox when it's done; your teacher can watch it on your laptop. Tell them that, in a sentence. Don't wait for it.`;
      } };
    }
    case "check_citations": {
      // (v0.3) Readings she knows of (a seminar's papers and chapters), checked against Crossref and OpenAlex before any
      // goes on a card: the record's own authors, year, title and venue come back to use, with a link (and a legal open
      // copy when there is one). Not found isn't put on a card: the teacher hears which, and why that may not mean much.
      if (!hasLab(user, "olive02")) return undefined;
      const refs = (Array.isArray(args.references) ? args.references : []).map((x) => str(x, 400)).filter((x) => x.length > 10).slice(0, 12);
      return { doing: "Checking the citations", past: `Checked ${refs.length} citation${refs.length === 1 ? "" : "s"}`, run: async () => {
        if (!refs.length) return "That didn't work: give references, each as a line with authors, year, title and where it was published (references).";
        const { checkReference } = await import("./research/refs");
        const { openCopy } = await import("./research/sources");
        const { getJson, CONTACT } = await import("./research/net");
        const out: string[] = [];
        const { busyCount } = await import("./research/net");
        const busy0 = busyCount();
        for (let i = 0; i < refs.length; i += 3) {
          const got = await Promise.all(refs.slice(i, i + 3).map(async (line) => {
            const r = await checkReference(line).catch((): import("./research/refs").RefCheck => ({ line, outcome: "not_found", note: "Couldn't be checked just now (the index didn't answer)." }));
            const s = r.record;
            if (!s) return `✗ ${line}\n   ${r.note}`;
            const open = s.doi ? await openCopy(s.doi).catch(() => undefined) : s.open;
            // (Its full record, for a full citation: volume, issue, pages, the year in print, the publisher of a book.)
            const full = s.doi ? (await getJson<{ message?: { volume?: string; issue?: string; page?: string; publisher?: string; "container-title"?: string[]; "published-print"?: { "date-parts"?: number[][] }; editor?: { given?: string; family?: string }[] } }>(`https://api.crossref.org/works/${encodeURIComponent(s.doi)}?mailto=${encodeURIComponent(CONTACT)}`).catch(() => null))?.message : undefined;
            const printed = full?.["published-print"]?.["date-parts"]?.[0]?.[0];
            const detail = full ? [full["container-title"]?.[0] ?? s.venue, full.volume ? `${full.volume}${full.issue ? `(${full.issue})` : ""}` : "", full.page ? `pp. ${full.page.replace("-", "–")}` : "", full.editor?.length ? `eds. ${full.editor.map((e) => [e.given, e.family].filter(Boolean).join(" ")).join(", ")}` : "", full.publisher && s.kind !== "article" ? full.publisher : "", printed && printed !== s.year ? `in print ${printed} (online ${s.year})` : ""].filter(Boolean).join(", ") : "";
            const who = s.authors.length ? `${s.authors.slice(0, 6).join(", ")}${s.authors.length > 6 ? " et al." : ""}` : "(no authors in the record)";
            return `${r.outcome === "found" ? "✓" : "≈"} ${line}\n   ${r.note}\n   The record: ${who} (${s.year ?? "n.d."}). ${s.title}.${s.venue ? ` ${s.venue}.` : ""}${s.kind ? ` [${s.kind}]` : ""}${s.retracted ? " RETRACTED." : ""}${detail ? `\n   Full record: ${detail}` : /ssrn|arxiv|dagstuhl|drops|repository|zenodo|preprint/i.test(s.venue ?? "") ? "\n   (This record is a repository copy: if it was published in a journal or proceedings, check that version too, by its own reference line.)" : ""}\n   Link: ${r.link ?? s.url ?? "none"}${open?.url ? `\n   Free to read: ${open.url}${open.license ? ` (${open.license})` : ""}` : ""}`;
          }));
          out.push(...got);
        }
        const busyNow = busyCount() > busy0 ? `\n\n(Crossref or OpenAlex turned some lookups away just now (too many at once): a ✗ above may only mean it couldn't be looked up. Check those again in a minute before telling your teacher they weren't found.)` : "";
        return `${out.join("\n")}${busyNow}\n\n✓ found and ≈ found with differences: write each citation as the record gives it (its authors, year, title, venue, and volume, issue and pages from its full record) with its link, never your own version. ✗ not found: don't put it on a card; tell your teacher which couldn't be checked (books, chapters and older work are often missing from these indexes), so they can confirm it or send their own. Never write a citation that isn't ✓ or ≈ here.`;
      } };
    }
    case "find_readings": {
      // Olive v0.2 (S3): readings and primary sources for a grade, written up as cards for her to add.
      if (!hasLab(user, "olive02")) return undefined;
      const topic = str(args.topic, 300), grade = str(args.grade, 80) || "their students";
      const n = Math.max(1, Math.min(5, Number(args.n) || 3));
      return { doing: "Finding readings", past: `Found readings: ${topic.slice(0, 60)}`, run: async () => {
        if (!topic) return "That didn't work: say the topic (topic).";
        const { findReadings } = await import("./research/readings");
        try {
          const r = await findReadings(user, topic, grade, n, args.primary === true);
          if (!r.cards.length) return `Nothing open to read on that in ${r.looked.join(", ")}. Tell your teacher, and offer to look another way (another topic word, or a link they have).`;
          return `Ready as cards (each with its source and licence; the source's own words only where the licence allows, checked word for word):\n${JSON.stringify(r.cards)}\n\nAdd them with add_cards (as they are) where your teacher asked, or ask which lesson if they didn't say. Searched ${r.looked.join(", ")}.${r.skipped.length ? ` Left out: ${r.skipped.join("; ")}.` : ""}`;
        } catch (e) { return `That didn't work: ${String((e as Error).message ?? e)}`; }
      } };
    }
    case "fact_check": {
      // Olive v0.2 (S2): a course's facts, checked on her laptop. First the statements are counted and priced; on yes, checked.
      if (!hasLab(user, "olive02") || !hasLab(user, "olive01")) return undefined;
      const cid = str(args.course_id, 80);
      return { doing: "Picking out the statements to check", past: "Picked out the statements to check", run: async () => {
        const { db } = await import("./store");
        const c = db().courses[cid];
        if (!c || c.ownerId !== user.id) return "That didn't work: there's no course of your teacher's with that id (course_id).";
        const wanted = Array.isArray(args.weeks) ? args.weeks.map((x) => String(x).toLowerCase()) : [];
        const weeks = wanted.length ? c.weeks.filter((w) => wanted.includes(w.id.toLowerCase()) || wanted.some((x) => w.title.toLowerCase().includes(x))).map((w) => w.id) : undefined;
        if (wanted.length && !weeks?.length) return `That didn't work: no week like ${wanted.join(", ")} in “${c.title}” (its weeks: ${c.weeks.map((w) => `${w.id} “${w.title}”`).join(", ")}).`;
        const fc = await import("./research/factcheck");
        const { spend } = await import("./pool");
        const claims = await fc.claimsOf(user, c, weeks, spend());
        if (!claims.length) return `Nothing on those cards to check against sources (no numbers, dates, names or research claims). Tell your teacher so.`;
        const e = await fc.checkEstimate(user, claims.length);
        const scope = weeks ? c.weeks.filter((w) => weeks.includes(w.id)).map((w) => w.title).join(", ") : "the whole course";
        if (args.confirmed !== true) return `Not started yet: ${scope} of “${c.title}” has ${claims.length} statements to check (numbers, dates, names, research findings); checking them reads sources for each, about ${e.minutes} minutes and about $${e.usd.toFixed(2)} on your teacher's AI key. Ask them (say the number, time and cost; they can also say just one week). Once they say yes, call fact_check again with confirmed: true.`;
        const capped = (await import("./research/caps")).takeResearch(user, "deep");
        if (capped) return capped;
        const { startResearch } = await import("./laptop");
        const j = await startResearch(user, a.name, `Fact check: ${c.title}${weeks ? ` (${scope})` : ""}`, { factcheck: { course: c.id, weeks, claims } });
        return `Started on your laptop: “${j.title}” (job ${j.id}), ${claims.length} statements, about ${e.minutes} minutes. What looks wrong comes to the Inbox with the source that says so; nothing on the cards changes until your teacher says which to fix. Tell them that, in a sentence. Don't wait for it.`;
      } };
    }
    case "laptop_job": {
      if (!hasLab(user, "olive01")) return undefined;
      const what = str(args.do, 20) as "pause" | "resume" | "cancel" | "faster" | "skip" | "status" | "go" | "note" | "send";
      return { doing: "Checking my laptop", past: what === "status" ? "Checked my laptop" : `On my laptop: ${what}`, run: async () => {
        const { jobsOf, steer } = await import("./laptop");
        const list = jobsOf(user.id);
        const j = str(args.job, 40) ? list.find((x) => x.id === str(args.job, 40)) : [...list].reverse().find((x) => x.state === "running" || x.state === "paused") ?? list.at(-1);
        if (!j) return "Nothing is on your laptop.";
        // What reaches students, or spends more on the teacher's key, is the teacher's own press on the laptop: words in
        // the conversation (a student's work read this turn could have put them there) never do it.
        if (what === "send") return `Not sent: sending is your teacher's to do. Tell them the drafts are ready in Drafts on your laptop (job ${j.id}), where they press Send for all or one by one.`;
        if (what === "go" || what === "resume") return `Not started: your teacher presses ${what === "go" ? "Go" : "Resume"} on your laptop for that (job ${j.id}: “${j.title}”, ${j.state}). Tell them, in a sentence.`;
        if (what === "note") return steer(user.id, j.id, "note", str(args.text, 600) || str(args.card, 600));
        if (what === "status" || !["pause", "resume", "cancel", "faster", "skip", "go"].includes(what)) return `${j.title} (job ${j.id}): ${j.state}; ${j.steps.map((s) => `${s.state === "done" ? "✓" : s.state === "doing" ? "…" : "·"} ${s.text}`).join("; ")}; ${j.snags.filter((s) => s.state === "open").length} things to fix so far.${j.state === "done" ? `\n${j.result ?? ""}` : ""}`;
        return steer(user.id, j.id, what, str(args.card, 120) || undefined);
      } };
    }
    case "whats_new":
      if (!hasLab(user, "olive01")) return undefined;
      return { doing: "Reading what’s new on Questhand", past: "Read what’s new on Questhand", run: async () => whatsNew(typeof args.versions === "number" ? args.versions : 4) };
    case "search_conversation":
      return { doing: "Looking back through what we said", past: `Looked back through what we said${str(args.query, 60) ? `: “${str(args.query, 60)}”` : ""}`, run: async () => searchTalk(a, str(args.query, 200)) };
    case "schedule": {
      const title = str(args.title, 80) || "A task", prompt = str(args.prompt, 3000);
      return {
        doing: `Scheduling “${title}”`, did: `Scheduled: ${title}`,
        run: async () => {
          if (!prompt) return "That didn't work: a schedule needs a prompt.";
          const rule = cleanRule(args.when);
          if (!rule) return `That didn't work: "when" isn't one I can use. ${JSON.stringify(args.when)}`;
          const next = nextRun(rule, a.tz, clock());
          if (!next) return "That didn't work: that time has passed.";
          const job: Job = { id: uid("job-"), title, prompt, rule, next, at: clock() };
          a.jobs = [...(a.jobs ?? []), job].slice(-20);
          save();
          return `Scheduled (id ${job.id}): ${describeRule(rule)}. First run ${when(next, a.tz)}.`;
        },
      };
    }
    case "list_schedule":
      return { doing: "Looking at my schedule", past: "Looked at my schedule", run: async () => (a.jobs?.length ? a.jobs.map((j) => `- ${j.id} · ${j.title} · ${describeRule(j.rule)}${j.paused ? " · paused" : ` · next ${when(j.next, a.tz)}`}${j.quiet ? " · last run: nothing new (nothing said)" : ""}`).join("\n") : "Nothing scheduled.") };
    case "unschedule": {
      const j = a.jobs?.find((x) => x.id === args.id);
      return { doing: "Changing my schedule", past: "Changed my schedule", did: j ? `Stopped: ${j.title}` : undefined, run: async () => {
        if (!j) return "There's no scheduled task with that id.";
        a.jobs = a.jobs!.filter((x) => x !== j);
        save();
        return `Stopped “${j.title}”.`;
      } };
    }
    case "change_schedule": {
      // (As the teacher's own buttons on a scheduled task in her Notebook: pause, resume, run now.)
      const j = a.jobs?.find((x) => x.id === args.id), what = args.do === "pause" || args.do === "resume" || args.do === "run" ? args.do : undefined;
      return { doing: "Changing my schedule", past: "Changed my schedule", did: j && what ? `${what === "pause" ? "Paused" : what === "resume" ? "Resumed" : "Ran now"}: ${j.title}` : undefined, run: async () => {
        if (!j) return "There's no scheduled task with that id (list_schedule).";
        if (!what) return "That didn't work: do is pause, resume or run.";
        if (what === "pause") { j.paused = true; save(); return `Paused “${j.title}”: it won't run until it's resumed.`; }
        if (what === "resume") { j.paused = undefined; j.next = nextRun(j.rule, a.tz, clock()) ?? clock(); save(); return `Resumed “${j.title}”: next run ${when(j.next, a.tz)}.`; }
        if (ctx.background) return "You're already working on your own: do it here.";
        void runJob(user, a, j);
        return `Running “${j.title}” now: its report comes in the conversation when it's done.`;
      } };
    }
    case "work_in_background": {
      const title = str(args.title, 80) || "A job", prompt = str(args.prompt, 4000);
      if (ctx.background) return { doing: "", run: async () => "You're already working on your own: do it here." };
      return { doing: `Starting “${title}” in the background`, did: `Working on: ${title}`, run: async () => {
        if (!prompt) return "That didn't work: say what to do.";
        const job: Job = { id: uid("job-"), title, prompt, rule: { every: "once" }, next: clock(), at: clock() };
        a.jobs = [...(a.jobs ?? []), job].slice(-20);
        save();
        void runJob(user, a, job);
        return "Started. You'll write your report in the conversation when it's done.";
      } };
    }
  }
  return undefined;
}

/** What was said before, found by its words: the best few lines, each with the one before it, and when. */
export function searchTalk(a: Assistant, query: string): string {
  const words = query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
  if (!words.length) return "Say what to look for.";
  const scored = a.chat.map((l, i) => {
    const t = l.text.toLowerCase();
    return { i, n: words.reduce((s, w) => s + (t.includes(w) ? 1 : 0), 0) };
  }).filter((x) => x.n > 0).sort((x, y) => y.n - x.n || y.i - x.i).slice(0, 6).sort((x, y) => x.i - y.i);
  if (!scored.length) return "Nothing found.";
  const line = (i: number) => { const l = a.chat[i]; return `[${new Date(l.at).toISOString().slice(0, 10)}] ${l.from === "me" ? "Teacher" : a.name}${l.card ? ` (on “${l.card}”)` : ""}: ${l.text.slice(0, 600)}`; };
  return scored.map((x) => [x.i > 0 && !scored.some((y) => y.i === x.i - 1) ? line(x.i - 1) : "", line(x.i)].filter(Boolean).join("\n")).join("\n…\n");
}

/** Questhand's guide (the Questhand 101 course), searched by its words: the best few cards, in full. */
let guideCards: { title: string; where: string; text: string }[] | null = null;
export async function guide(question: string): Promise<string> {
  if (!guideCards) {
    const g = (await import("./questhand101.json")).default as { weeks: { title: string; lessons: { title: string; modules: { title: string; body?: string }[] }[] }[] };
    const plain = (s: string) => s.replace(/\{[^}]*\}/g, " ").replace(/<[^>]+>/g, " ").replace(/[#*_>|]+/g, " ").replace(/\s+/g, " ").trim();
    guideCards = g.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.filter((m) => m.body).map((m) => ({ title: m.title, where: `${w.title} › ${l.title}`, text: plain(m.body ?? "") }))));
    // And what's newer than the course (lib/guidenew), first: where the two differ, it's the newer that's right.
    const { GUIDE_NEW } = await import("./guidenew");
    guideCards = [...GUIDE_NEW, ...guideCards];
  }
  const words = question.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return "Ask a question.";
  const best = guideCards.map((c) => {
    const title = c.title.toLowerCase(), text = c.text.toLowerCase();
    return { c, n: words.reduce((s, w) => s + (title.includes(w) ? 3 : 0) + Math.min(3, text.split(w).length - 1), 0) };
  }).filter((x) => x.n > 0).sort((x, y) => y.n - x.n || 0).slice(0, 4);
  return best.length ? best.map(({ c }) => `## ${c.title} (${c.where})\n${c.text.slice(0, 2500)}`).join("\n\n") : "Nothing in the guide about that.";
}
const STOP = new Set(["the", "and", "how", "what", "where", "can", "does", "for", "with", "this", "that", "you", "your", "are", "about", "into", "from", "when", "why", "who", "which", "make", "use"]);

// —— Schedules (in the teacher's time zone) ——

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const hhmm = (v: unknown) => (typeof v === "string" && /^([01]?\d|2[0-3]):[0-5]\d$/.test(v.trim()) ? v.trim().padStart(5, "0") : undefined);

export function cleanRule(v: unknown): JobRule | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const every = String(r.every ?? "");
  const time = hhmm(r.time);
  if (every === "once") {
    const mins = Number(r.in);
    if (mins > 0) return { every, in: Math.min(60 * 24 * 60, Math.round(mins)) };
    const date = typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : undefined;
    return date ? { every, date, time: time ?? "09:00" } : undefined;
  }
  if (every === "day" || every === "weekday") return { every, time: time ?? "09:00" };
  if (every === "week") { const day = String(r.day ?? "").toLowerCase().slice(0, 3); return DAYS.includes(day) ? { every, day, time: time ?? "09:00" } : undefined; }
  if (every === "hours") { const h = Number(r.hours); return h >= 1 && h <= 168 ? { every, hours: Math.round(h) } : undefined; }
  return undefined;
}

/** A moment's date and time on the wall in a time zone. */
function wall(t: number, tz = "UTC") {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(t).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, dow: DAYS.indexOf(String(p.weekday).toLowerCase().slice(0, 3)) };
}
/** The moment a wall date and time happens in a time zone. */
function at(y: number, m: number, d: number, h: number, min: number, tz = "UTC"): number {
  let t = Date.UTC(y, m - 1, d, h, min);
  for (let i = 0; i < 2; i++) { const w = wall(t, tz); t -= Date.UTC(w.y, w.m - 1, w.d, w.h, w.min) - Date.UTC(y, m - 1, d, h, min); }
  return t;
}
const safeTz = (tz?: string) => { try { if (tz) { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; } } catch {} return "UTC"; };

/** When a task next runs, after a moment (undefined: never again). */
export function nextRun(r: JobRule, tzIn: string | undefined, from: number): number | undefined {
  const tz = safeTz(tzIn);
  if (r.every === "hours") return from + (r.hours ?? 1) * 3600_000;
  if (r.every === "once") {
    if (r.in) return from + r.in * 60_000;
    const [y, m, d] = (r.date ?? "").split("-").map(Number), [h, min] = (r.time ?? "09:00").split(":").map(Number);
    const t = at(y, m, d, h, min, tz);
    return t > from ? t : undefined;
  }
  const [h, min] = (r.time ?? "09:00").split(":").map(Number);
  const w = wall(from, tz);
  for (let i = 0; i < 8; i++) {
    const day = new Date(Date.UTC(w.y, w.m - 1, w.d + i));
    const dow = day.getUTCDay();
    if (r.every === "weekday" && (dow === 0 || dow === 6)) continue;
    if (r.every === "week" && DAYS[dow] !== r.day) continue;
    const t = at(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), h, min, tz);
    if (t > from) return t;
  }
  return undefined;
}

const DAY_NAMES: Record<string, string> = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
export function describeRule(r: JobRule): string {
  switch (r.every) {
    case "once": return r.in ? `once, ${r.in < 120 ? `${r.in} minutes` : `${Math.round(r.in / 60)} hours`} after it was set` : `once, on ${r.date} at ${r.time}`;
    case "day": return `every day at ${r.time}`;
    case "weekday": return `every weekday at ${r.time}`;
    case "week": return `every ${DAY_NAMES[r.day ?? "mon"]} at ${r.time}`;
    case "hours": return `every ${r.hours} hours`;
  }
}
export const when = (t: number, tz?: string) => new Intl.DateTimeFormat("en-GB", { timeZone: safeTz(tz), weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(t);

/** Run one task now, on its own: it does it, and its report goes in the conversation. Then the next run is set. */
export async function runJob(user: User, a: Assistant, job: Job): Promise<void> {
  if (job.running) return;
  job.running = true;
  // What it's doing shows in the conversation while it works (and can be stopped there).
  const live = job.live = { at: clock(), started: clock(), steps: [] };
  try {
    const r = await talk(user, a, job.prompt, undefined, false, a.origin ?? "http://localhost:3000", { job: job.title, steps: 24, live });
    job.quiet = r.reply === "[nothing new]" || undefined;
  } catch (e) {
    a.chat.push({ from: "ai", text: `I couldn't do “${job.title}” just now (${e instanceof Error ? e.message.slice(0, 160) : "something went wrong"}). I'll try again next time.`, at: clock(), job: job.title });
    a.unread = (a.unread ?? 0) + 1;
  } finally {
    job.running = false;
    job.live = undefined;
    job.last = clock();
    const next = job.rule.every === "once" ? undefined : nextRun(job.rule, a.tz, clock());
    if (next) job.next = next; else a.jobs = (a.jobs ?? []).filter((x) => x !== job);
    save();
  }
}

// —— Looking back ——

/** After each turn: every few turns, it looks back (in the background). */
export function afterTurn(user: User, a: Assistant) {
  a.review = { at: a.review?.at ?? 0, turns: (a.review?.turns ?? 0) + 1, running: a.review?.running };
  if (a.review.turns >= REVIEW_EVERY && !a.review.running) void lookBack(user, a);
}

/** The teacher gave feedback on work it gave feedback on too: kept, to learn from (when it says something different). */
export function noteCorrection(owner: User, assistantId: string | undefined, courseId: string, card: string, ai: string, teacher: string) {
  const all = assistantsOf(owner);
  const a = all.find((x) => x.id === assistantId) ?? all[0];
  if (!a || !ai.trim() || teacher.trim().length < 20) return;
  a.corrections = [...(a.corrections ?? []), { id: uid("co-"), courseId, card, ai: ai.slice(0, 2500), teacher: teacher.slice(0, 2500), at: clock() } satisfies Correction].slice(-12);
  save();
}

const REVIEW = `You are looking back over your recent work with your teacher, on your own, to get better at your job. Nobody sees this; what you keep changes how you work from now on. Reply with JSON only.

Three things you can keep, each in its own place. One fact goes in ONE place, never two.
1. "about": who your teacher is: what and whom they teach, how they like to work and be talked to, what they care about. Short facts. Budget: ${ABOUT_LIMIT} characters in all.
2. "know": your know-how: how this teacher wants a KIND of task done (writing feedback, making a rubric, building a unit, a quiz, a weekly check…): the steps in order and their preferences for how it should come out, so next time it's right the first time. Each note is for a class of task, never one day's task: titled like "Writing a rubric", not "Rubric for the colour wheel card". When the teacher corrected how you did something, the note for that kind of task must carry it. Fix a note in place when it was wrong (patch it); don't add a second note on the same kind of task. Mark forFeedback: true on a note about how to give students feedback. Up to ${KNOW_MAX} notes, each under ${KNOW_CHARS} characters.
3. "suggest": a rule you'd follow from now on, noticed in how your teacher's own feedback to students differed from yours (below, if any). You don't change yourself from that: you ask them. Write the rule as an instruction to yourself ("Name the bar where the voice leading slips"), and the card it came from. Only a real, repeatable difference (what they look at, how long, how they end, their tone), not one student's details. Not the shape: the parts your feedback is written in (its headings) are set by the teacher on the card, and their own feedback is written freely, so never suggest dropping or changing parts. At most one or two.

What your teacher told you to always do stays as it is, with one exception: an entry that's really about how to do one KIND of task (how they like rubrics laid out, how a unit should be built) belongs in that task's know-how, where it's read when it's needed rather than every time. Move it: add or patch the know-how note to carry it, and remove the entry in "move" (its id). Rules about how you talk and give feedback stay where they are.

Keep only what's GROUNDED in what you can see below: something your teacher said or did. Never guess their traits, level, mood or preferences from the topic or tone, and never turn a one-off request into a standing preference unless they said "always", "from now on" or "remember", or plainly said what they like or dislike. If unsure, leave it out: a wrong fact misleads every conversation after this.
Don't keep: what's easy to look up again (their courses, students, what's waiting: you can always read those), what was done today (that's in the conversation), or that something didn't work.
When a place is near its budget, shorten or remove old entries in the same reply.

Shape: {"about": [ops], "know": [ops], "move": ["id of an always-entry now carried by know-how"], "suggest": [{"rule": "…", "card": "card title or null"}]}
An op: {"op": "add", "text": "…"} · {"op": "patch", "id": "…", "text": "the whole new text"} · {"op": "remove", "id": "…"}. For "know", add and patch also take "title", "when" (one short line: when to use it) and "forFeedback".
Nothing worth keeping is a fine answer: {"about": [], "know": [], "move": [], "suggest": []}.`;

type Op = { op?: unknown; id?: unknown; text?: unknown; title?: unknown; when?: unknown; forFeedback?: unknown };

/** Look back over the conversation since last time (and the teacher's feedback that differed), and keep what's worth it. */
export async function lookBack(user: User, a: Assistant): Promise<{ about: number; know: number; suggest: number } | undefined> {
  const setup = aiOf(user);
  if (!setup || a.review?.running) return undefined;
  // After one that failed (no credit, the AI down), not again for half an hour: it would only fail, and cost, again.
  if (a.review?.failedAt && Date.now() - a.review.failedAt < 30 * 60_000) return undefined;
  const since = a.review?.at ?? 0;
  const lines = a.chat.filter((l) => l.at > since && !l.job).slice(-60);
  const fixes = (a.corrections ?? []).slice(-6);
  if (!lines.length && !fixes.length) return undefined;
  a.review = { at: a.review?.at ?? 0, turns: a.review?.turns ?? 0, running: true };
  const startedAt = clock();
  try {
    const talkText = lines.map((l) => `${l.from === "me" ? "Teacher" : a.name}${l.card ? ` (on “${l.card}”)` : ""}: ${l.text.slice(0, 1200)}`).join("\n");
    const fixText = fixes.map((c) => `On the card “${c.card}”:\nYou wrote: ${c.ai}\nYour teacher then wrote: ${c.teacher}`).join("\n\n");
    const now = [
      `What you know about your teacher (${size(a.about)} of ${ABOUT_LIMIT} characters):\n${(a.about ?? []).map((x) => `${x.id}: ${x.text}`).join("\n") || "(nothing yet)"}`,
      `What your teacher has told you to always do (id: text):\n${a.memory.map((x) => `${x.id}: ${x.text}${x.card ? ` (on “${x.card}”)` : ""}`).join("\n") || "(nothing)"}`,
      `Your know-how:\n${(a.know ?? []).map((k) => `${k.id} · ${k.title} (${k.when})${k.forFeedback ? " [forFeedback]" : ""}:\n${k.text}`).join("\n\n") || "(none yet)"}`,
      talkText ? `What was said since you last looked back:\n${talkText}` : "",
      fixText ? `Your teacher's own feedback to students, after yours:\n${fixText}` : "",
    ].filter(Boolean).join("\n\n");
    const raw = await ask(setup.provider, setup.key, setup.model, REVIEW, now, undefined, setup.thinking);
    const out = (() => { try { return JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? "{}"); } catch { return {}; } })() as { about?: Op[]; know?: Op[]; move?: unknown[]; suggest?: { rule?: unknown; card?: unknown }[] };
    const did = { about: 0, know: 0, suggest: 0 };
    // About the teacher: add, patch, remove; then kept to its budget (the oldest go first).
    for (const o of Array.isArray(out.about) ? out.about.slice(0, 8) : []) {
      const text = typeof o.text === "string" ? o.text.trim().slice(0, 240) : "";
      if (o.op === "add" && text && !(a.about ?? []).some((x) => x.text === text)) { (a.about ??= []).push({ id: uid("ab-"), text, at: startedAt }); did.about++; }
      else if (o.op === "patch" && text) { const x = a.about?.find((y) => y.id === o.id); if (x) { x.text = text; did.about++; } }
      else if (o.op === "remove") { const n = a.about?.length ?? 0; a.about = a.about?.filter((y) => y.id !== o.id); if ((a.about?.length ?? 0) < n) did.about++; }
    }
    while (a.about && size(a.about) > ABOUT_LIMIT) a.about.shift();
    // Know-how.
    for (const o of Array.isArray(out.know) ? out.know.slice(0, 4) : []) {
      const text = typeof o.text === "string" ? o.text.trim().slice(0, KNOW_CHARS) : "";
      const title = typeof o.title === "string" ? o.title.trim().slice(0, 60) : "";
      const whenLine = typeof o.when === "string" ? o.when.trim().slice(0, 140) : "";
      if (o.op === "add" && text && title) {
        const same = a.know?.find((k) => k.title.toLowerCase() === title.toLowerCase());
        if (same) { same.text = text; if (whenLine) same.when = whenLine; same.at = startedAt; }
        else (a.know ??= []).push({ id: uid("kh-"), title, when: whenLine || title, text, at: startedAt, ...(o.forFeedback === true ? { forFeedback: true } : {}) } satisfies KnowHow);
        did.know++;
      } else if (o.op === "patch") {
        const k = a.know?.find((x) => x.id === o.id);
        if (k && (text || title)) { if (text) k.text = text; if (title) k.title = title; if (whenLine) k.when = whenLine; if (typeof o.forFeedback === "boolean") k.forFeedback = o.forFeedback || undefined; k.at = startedAt; did.know++; }
      } else if (o.op === "remove") { const n = a.know?.length ?? 0; a.know = a.know?.filter((k) => k.id !== o.id); if ((a.know?.length ?? 0) < n) did.know++; }
    }
    if (a.know && a.know.length > KNOW_MAX) a.know = a.know.slice(-KNOW_MAX);
    // Always-entries now carried by know-how (only when this look back wrote some know-how to carry them).
    if (did.know && Array.isArray(out.move)) { const gone = new Set(out.move.filter((x): x is string => typeof x === "string")); a.memory = a.memory.filter((m) => !gone.has(m.id) || m.card); }
    // Rules it noticed in the teacher's feedback: asked, not kept.
    for (const s of Array.isArray(out.suggest) ? out.suggest.slice(0, 2) : []) {
      const rule = typeof s.rule === "string" ? s.rule.trim().slice(0, 300) : "";
      if (!rule || a.memory.some((m) => m.text === rule)) continue;
      const card = typeof s.card === "string" && s.card.trim() ? s.card.trim().slice(0, 120) : undefined;
      a.chat.push({ from: "ai", text: `I noticed something in your feedback${card ? ` on “${card}”` : ""}. Should I do this from now on?\n“${rule}”`, at: clock(), suggest: { id: uid("sg-"), rule, card, state: "waiting" } });
      a.unread = (a.unread ?? 0) + 1;
      did.suggest++;
    }
    // What it looked at is done with.
    a.corrections = (a.corrections ?? []).filter((c) => !fixes.includes(c));
    a.review = { at: startedAt, turns: 0 };
    save();
    return did;
  } catch (e) {
    console.error("[assistant] looking back", e instanceof Error ? e.message : e);
    a.review = { at: a.review?.at ?? 0, turns: a.review?.turns ?? 0, failedAt: Date.now() };
    return undefined;
  }
}

/** The teacher's answer to a rule it noticed: kept for everything, just for that card, or not. */
export function answerSuggestion(a: Assistant, id: string, answer: "always" | "card" | "no"): string {
  const line = a.chat.find((l) => l.suggest?.id === id);
  const s = line?.suggest;
  if (!s || s.state !== "waiting") return "That's been answered already.";
  s.state = answer === "card" && !s.card ? "always" : answer;
  if (s.state !== "no") a.memory.push({ id: uid("mem-"), text: s.rule, at: clock(), ...(s.state === "card" && s.card ? { card: s.card } : {}) });
  while (size(a.memory) > MEMORY_LIMIT) a.memory.shift();
  const text = s.state === "no" ? "OK, I'll leave it." : s.state === "card" ? `Got it: on “${s.card}” from now on.` : "Got it: from now on.";
  a.chat.push({ from: "ai", text, at: clock() });
  save();
  return text;
}

// —— Running on its own ——

/** Every minute: tasks that are due run, and assistants with the teacher's feedback to learn from look back. */
export function startAssistants() {
  const g = globalThis as unknown as { __qhAssistants?: boolean };
  if (g.__qhAssistants) return;
  g.__qhAssistants = true;
  // Nothing is being worked on when the server starts: what was (before it stopped) is let go. Not done again by itself
  // (it may have done part of it, a message sent, say): she says it stopped, and a task that repeats goes on at its next
  // time; one that was to run once waits, paused, for the teacher to ask again.
  for (const u of Object.values(db().users)) for (const a of u.assistants ?? []) {
    a.live = undefined;
    for (const j of a.jobs ?? []) {
      if (j.running) {
        const once = j.rule.every === "once";
        a.chat.push({ from: "ai", text: `The server restarted while I was doing “${j.title}”, so I stopped partway. ${once ? "I’ve paused it: ask me to do it again if you still want it." : "I’ll do it again at its next time."}`, at: clock(), job: j.title });
        a.unread = (a.unread ?? 0) + 1;
        if (once) j.paused = true;
        else { const next = nextRun(j.rule, a.tz, clock()); if (next) j.next = next; }
      }
      j.running = false; j.live = undefined;
    }
  }
  // Olive v0.1: her laptop's jobs go on from where they got to (and copies left behind are cleared away).
  void import("./laptop").then((l) => l.resumeLaptop()).catch((e) => console.error("[laptop] resume", e));
  const tick = () => {
    const now = clock();
    for (const u of Object.values(db().users)) {
      for (const a of u.assistants ?? []) {
        for (const j of a.jobs ?? []) if (!j.paused && !j.running && j.next <= now) void runJob(u, a, j);
        // Feedback of the teacher's waiting, and it hasn't looked back for ten minutes: it does now.
        if (a.corrections?.length && !a.review?.running && now - (a.review?.at ?? 0) > 10 * 60_000) void lookBack(u, a);
      }
    }
  };
  setInterval(tick, 60_000).unref?.();
}
