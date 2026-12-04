// What an outside AI (connected through MCP) gets beyond the tools Questhand's own assistants share: the guides an
// assistant is told in its conversation (pictures, pages, 3D models, the site itself), a 3D model built and measured
// before it goes on a card, and a course's whole class as data. (Olive has her own ways to these, so they're here.)
import { ToolError, COURSE_ID, obj, ro, type Tool } from "./tools";

const TOPICS = ["text", "pictures", "pages", "models", "questhand"] as const;

async function guideText(topic: string, question: string): Promise<string> {
  switch (topic) {
    case "text": {
      const { TEXT_HOW } = await import("../texthow");
      return TEXT_HOW;
    }
    case "pictures": {
      const { VIZ_PROMPT } = await import("../viz");
      return `Ready pictures: a card's "show" is one of these descriptions (no code: Questhand draws it, on any screen, phones included). Students move its sliders, drag, press Check; nothing they do in it is saved, so what they answer stays a quiz or page card.
${VIZ_PROMPT}
Make it teach: one idea in each; a caption that says what to try ("Guess first, then slide"); axes named, with units; plain words a student understands. Pick the plainest that shows the idea: fractions → fractions or numberline; a formula or a rate → graph; numbers compared → chart; a process → steps; history → timeline; kinds of things → sort or venn; terms and meanings → match; working something out → calc; probability → chance; a solid → a 3D model (topic models). Put it on with add_cards or update_card: "show": {"type": "fractions", …}; null takes it off.`;
    }
    case "pages": {
      const { PIECE_HOW } = await import("../pieces");
      return `A page of your own, for when no ready picture fits (a simulation, a game, a diagram of your own): "show": {"piece": {"title": "…", "html": "…"}} on add_cards or update_card. It's run through before it's kept: what's wrong comes back to you to put right.
${PIECE_HOW}`;
    }
    case "models": {
      const [{ KILN_HOW }, { SHAPES_PROMPT }] = await Promise.all([import("../kiln"), import("../kilnshapes")]);
      return `A 3D model on a card: students turn it with a finger, a slider for each of its sizes, its measurements (volume) shown as they move. For solids and their volume, a cut-away or a cross-section, counting cubes, a fraction of a whole, a mechanism.
Ready shapes (nothing to write): ${SHAPES_PROMPT}. "show": {"model": {"title": "…", "shape": "cylinder", "set": {"radius": 1.5}}}.
Anything else you write in Kiln: "show": {"model": {"title": "…", "kiln": "the program"}}. Build it with check_model first: it says what the engine says (and each part's volume), so you put it right before it's on a card.
${KILN_HOW}`;
    }
    default: {
      const { guide } = await import("../assistantmind");
      return question.trim() ? guide(question) : `Ask a question about how Questhand works: {"topic": "questhand", "question": "…"}.`;
    }
  }
}

export const EXTRA_TOOLS: Tool[] = [
  {
    name: "guide", title: "Read a guide", annotations: { ...ro, title: "Read a guide" },
    description: "How to make what goes beyond plain words, read before you make it: text (colour, fonts, sizes, alignment, tables that add up, Python and web pages that run in a card's text), pictures (ready interactive pictures for a card: number lines, fractions, graphs with sliders, charts, Venn, timelines, steps, sorting, matching, calculators, chance), pages (a page of your own when no picture fits), models (3D models: ready shapes and the Kiln language). questhand: how something on the site works, for the teacher (give question).",
    inputSchema: obj({ topic: { type: "string", enum: [...TOPICS] }, question: { type: "string", description: "questhand: what you want to know" } }, ["topic"]),
    async run(a) {
      const topic = String(a.topic ?? "");
      if (!(TOPICS as readonly string[]).includes(topic)) throw new ToolError(`topic is one of ${TOPICS.join(", ")}`);
      return guideText(topic, String(a.question ?? "").slice(0, 300));
    },
  },
  {
    name: "check_model", title: "Build a 3D model", annotations: { ...ro, title: "Build a 3D model" },
    description: "Build a Kiln program (guide: models) the way Questhand will, without putting it anywhere: the engine's report, with each part's size and volume and its sliders. Put it right until it builds cleanly, then put it on a card.",
    inputSchema: obj({ kiln: { type: "string", description: "The program" } }, ["kiln"]),
    async run(a) {
      const src = typeof a.kiln === "string" ? a.kiln : "";
      if (!src.trim()) throw new ToolError("Give the program in kiln.");
      const { buildModel, MODEL_MAX } = await import("../kiln");
      if (src.length > MODEL_MAX) throw new ToolError(`It's too long (${src.length} characters; ${MODEL_MAX} at most). Use def for what repeats, and leave detail out.`);
      const built = await buildModel(src);
      return `${built.ok ? (built.warnings ? "It builds, with warnings to put right:" : "It builds.") : "It doesn't build."}\n${built.report}`;
    },
  },
  {
    name: "class_data", title: "Read a class as data", annotations: { ...ro, title: "Read a class as data" },
    description: "A course's whole class as JSON, to count, compare or chart: its weeks, lessons and cards, and each student with their totals (done, late, waiting for feedback) and where they are on each card (status, score). Demo students are marked.",
    inputSchema: obj(COURSE_ID, ["course_id"]),
    async run(a, ctx) {
      const { courseData } = await import("../assistanttools");
      const data = courseData(ctx.user, ctx.origin, a.course_id);
      const text = JSON.stringify(data);
      if (text.length <= 200_000) return text;
      throw new ToolError(`This class is too big to read in one go (${Math.round(text.length / 1000)}K characters). Use list_students and review_queue instead.`);
    },
  },
];

/** Ready-made requests the teacher can pick in their AI (slash commands in some): each is a prompt, filled in. */
export const PROMPTS: { name: string; title: string; description: string; arguments: { name: string; description: string; required?: boolean }[]; text: (a: Record<string, string>) => string }[] = [
  {
    name: "build_lesson", title: "Build a lesson", description: "A new lesson in one of your courses, in its style",
    arguments: [{ name: "topic", description: "What the lesson is about", required: true }, { name: "course", description: "Which course (its name)" }],
    text: (a) => `Build a lesson on ${a.topic}${a.course ? ` in my course “${a.course}”` : ""} in Questhand. Read the course first and continue in its style. Where trying something explains better than words, put a ready picture or a 3D model on a card (read the guide first). Check it with check_course, then tell me what you made.`,
  },
  {
    name: "review_work", title: "Feedback on work waiting", description: "Draft feedback for the work waiting for you; nothing is sent until you say so",
    arguments: [{ name: "course", description: "Which course (its name)" }],
    text: (a) => `Go through the work waiting for my feedback${a.course ? ` in “${a.course}”` : ""} in Questhand. For each, draft short, specific feedback on the student's own work, and show me all the drafts, with who they're for, before you send anything.`,
  },
  {
    name: "check_course", title: "Check a course", description: "Check a course the way a teacher would, then fix what's wrong",
    arguments: [{ name: "course", description: "Which course (its name)", required: true }],
    text: (a) => `Check my Questhand course “${a.course}” the way a teacher would: run check_course, try it as a demo student, and read the questions for repeats. Fix what you can, and tell me what's left.`,
  },
  {
    name: "class_overview", title: "How the class is doing", description: "Where your students are, with a chart",
    arguments: [{ name: "course", description: "Which course (its name)", required: true }],
    text: (a) => `How is the class doing in my Questhand course “${a.course}”? Read class_data and tell me who's ahead, who's behind and which cards hold people up, in a few lines, with a chart if your app can draw one.`,
  },
];
