// Olive v0.25 (after Hermes Agent's deferred tools): the tools she uses all the time are told in full on every step;
// the rest are a line each (what it's for, what it takes), and tool_help gives one in full when she's about to use it.
// Every step sends her standing prompt again, so a tool she uses once a month shouldn't cost on every step of every turn.
// A call to a tool she hasn't read up on still runs; when it doesn't work, its help comes with the result.

/** Told in full, always: reading a course, building and changing cards and lessons, her checks, and her own tools that
 *  carry rules she must have in mind before she'd think of asking (show_card, plan_job, look_up…). */
export const CORE_TOOLS = new Set([
  // Questhand's
  "list_courses", "get_course", "get_lesson", "get_card", "get_work", "review_queue", "card_stats", "list_students",
  "add_cards", "update_card", "add_lesson", "update_lesson", "update_week", "update_course", "create_course",
  "move_card", "delete_cards", "set_dates", "look_at_page", "give_feedback", "wire_cards", "post_to_discussion",
  // her own
  "how_questhand_works", "read_know_how", "search_conversation", "run_code", "show_card", "work_in_background",
  "piece_guide", "text_guide", "my_changes", "undo_my_changes", "plan_job", "look_up", "check_citations",
]);

const FULL = new Map<string, string>();

/** One sentence, the first, as the line it's listed with (cut at a word if it runs long). */
export function firstSentence(desc: string, max = 170): string {
  const flat = desc.replace(/\s+/g, " ").trim();
  const m = flat.match(/^.*?[.!?](?=\s|$)/);
  let s = (m ? m[0] : flat).trim();
  if (s.length > max) s = `${s.slice(0, max).replace(/\s+\S*$/, "")}…`;
  return s;
}

/** A tool's line when it isn't told in full: what it's for, and the names of what it takes (* must be given). */
export function briefLine(name: string, desc: string, takes: string[]): string {
  // (What must be given, by name; that there's more, said once.)
  const must = takes.filter((t) => t.endsWith("*")), more = takes.length > must.length;
  const said = must.length ? `${must.join(", ")}${more ? ", …" : ""}` : more ? "…" : "";
  return `- ${name}: ${firstSentence(desc, 120)}${said ? ` (${said})` : ""}`;
}

/** Keep a tool's whole text, for tool_help. */
export function keepHelp(name: string, full: string) { FULL.set(name, full.trim()); }

/**
 * A block of tools written as "- name: what it does… args: {…}" lines (her own tools, v0.1's, v0.2's): the ones not
 * in CORE_TOOLS become a line each; every one is kept whole for tool_help. Lines that aren't tools are kept as they are.
 */
export function shortBlock(block: string): string {
  return block.split(/\n(?=- [a-z_]+:)/).map((part) => {
    const m = part.match(/^- ([a-z_]+): ([\s\S]*)$/);
    if (!m) return part;
    const [, name, rest] = m;
    // (A last line after the tools that isn't one of them, like v0.2's "Never name a study…": kept.)
    const [body, ...after] = rest.split(/\n(?!\s)/);
    keepHelp(name, `- ${name}: ${body}`);
    if (CORE_TOOLS.has(name)) return part;
    const args = body.match(/args: (\{[\s\S]*)$/)?.[1] ?? "";
    // (Her own tools' args aren't marked must-give: the first few are named.)
    const takes = [...new Set([...args.matchAll(/"([a-z_]+)":/g)].map((x) => x[1]))].slice(0, 3).map((x) => `${x}*`);
    return [briefLine(name, body.replace(/\s*(?:No )?args: \{[\s\S]*$/, ""), takes), ...after].join("\n");
  }).join("\n");
}

/** tool_help's answer: each tool asked for, in full. */
export function toolHelp(names: unknown): string {
  const list = (Array.isArray(names) ? names : [names]).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()).slice(0, 8);
  if (!list.length) return `Give the tools' names: {"names": ["set_cover"]}.`;
  return list.map((n) => {
    const full = FULL.get(n);
    if (full) return full;
    const near = [...FULL.keys()].filter((k) => k.includes(n) || n.includes(k) || k.split("_").some((w) => w.length > 3 && n.includes(w))).slice(0, 4);
    return `- ${n}: there's no tool called that.${near.length ? ` Did you mean ${near.join(", ")}?` : ""}`;
  }).join("\n");
}

/** Core tools whose standing text was cut short (a long choice of ids said as how many). */
const SHORTENED = new Set<string>();
export function markShortened(name: string) { SHORTENED.add(name); }
const CARD_TOOLS = new Set(["add_cards", "update_card", "show_card", "add_lesson", "create_course"]);

/** A tool's whole text, when what she was told of it was short (to come with a result that didn't work): a line-only
 *  tool, a core one whose ids were cut, or a card's fields when a card's look is what went wrong. */
export function helpIfShort(name: string, result = ""): string | undefined {
  if (!CORE_TOOLS.has(name) || SHORTENED.has(name)) return FULL.get(name);
  if (CARD_TOOLS.has(name) && /colou?r|font|icon|finish|\blook\b|title_type|label_type/i.test(result)) return FULL.get("card");
  return undefined;
}

export const TOOL_HELP_LINE = `Tools in a line each are as real as the rest. Before you first use one, call tool_help with its name for what it does and takes, in full: {"name": "tool_help", "args": {"names": ["set_cover"]}} (several at once is fine). Never tell your teacher something can't be done because its tool is only a line here.`;
