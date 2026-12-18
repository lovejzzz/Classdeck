// The AI services a teacher can connect for feedback (safe to use in the browser: names, strengths, where to get a key).

export type AiProvider = "anthropic" | "openai" | "gemini";

/** A short fact about a service, shown as a label: "good" (what it does well), "plain", or "note" (a caution). */
export type AiLabel = { text: string; tone: "good" | "plain" | "note" };

// In this order everywhere: ChatGPT, Claude, Gemini.
export const AI_PROVIDERS: { id: AiProvider; name: string; company: string; keyUrl: string; watchesVideo: boolean; labels: AiLabel[]; keyHint: string; keyNote?: string }[] = [
  {
    id: "openai", name: "ChatGPT", company: "OpenAI", keyUrl: "https://platform.openai.com/api-keys", watchesVideo: true,
    labels: [
      { text: "Analyzes video", tone: "good" }, { text: "Listens to recordings", tone: "good" }, { text: "Fast", tone: "good" },
      { text: "Writing", tone: "good" }, { text: "Friendly coaching voice", tone: "plain" },
    ],
    keyHint: "Starts with sk-",
  },
  {
    id: "anthropic", name: "Claude", company: "Anthropic", keyUrl: "https://console.anthropic.com/settings/keys", watchesVideo: false,
    labels: [
      { text: "Most specific feedback", tone: "good" }, { text: "Writing", tone: "good" }, { text: "Recording transcripts", tone: "good" },
      { text: "Structure & argument", tone: "good" }, { text: "Can’t analyze video", tone: "note" },
    ],
    keyHint: "Starts with sk-ant-",
  },
  {
    id: "gemini", name: "Gemini", company: "Google", keyUrl: "https://aistudio.google.com/app/apikey", watchesVideo: true,
    labels: [
      { text: "Analyzes video", tone: "good" }, { text: "Posture & gestures", tone: "good" }, { text: "Eye contact", tone: "good" },
      { text: "Pace & filler words", tone: "good" }, { text: "Writing", tone: "plain" },
    ],
    keyHint: "Starts with AIza",
    keyNote: "For a class, turn on billing: free keys stop after ~20 feedbacks a day, and Google may use what they’re sent.",
  },
];

export const providerMeta = (p: AiProvider) => AI_PROVIDERS.find((x) => x.id === p)!;
export const isProvider = (p: unknown): p is AiProvider => AI_PROVIDERS.some((x) => x.id === p);

/** Whether a saved key works: ready (it answered), no credit left, not accepted, or another problem. */
export type AiStatus = { state: "ready" | "no_credit" | "bad_key" | "error"; at: number; message?: string };

/** What a teacher's AI setup looks like to the browser: never a key itself, only its last characters. */
export type AiSetup = { active: AiProvider | null; providers: Partial<Record<AiProvider, { keyTail: string; model?: string; status?: AiStatus }>>; thinking?: Thinking;
  /** Writing picked by Questhand (the first service with a key, ChatGPT, Claude, Gemini; its recommended model). */
  auto?: boolean;
  /** How hard Gemini thinks when it watches a video (Custom). */
  videoThinking?: Thinking;
  /** Models picked by hand in Custom for the jobs beyond writing (unset: Auto, Questhand's pick). */
  picks?: Picks };
/** The jobs beyond writing, each with a model picked by hand (Settings → AI, Custom), or Auto. */
export type PickJob = "voice" | "video" | "audio" | "image";
export type Picks = Partial<Record<PickJob, { provider: AiProvider; model: string }>>;
/** The models a key offers for each of those jobs (Custom's menus). */
export type JobModels = Partial<Record<PickJob, { id: string; name: string }[]>>;
/** The services with a voice for talking out loud with an assistant, and their models. */
export type VoiceProvider = "openai" | "gemini";
export const VOICE_MODELS: Record<VoiceProvider, string> = { openai: "gpt-live-1.2", gemini: "gemini-live-duplex-1" };
/** ChatGPT voices before the one in use (0.6.99.96: gpt-live-1.2, which also sees a shared screen): a call picked with
 *  one of these uses the newest instead, and Custom's menu leaves them out. */
export const OLD_VOICES = new Set(["gpt-live-1", "gpt-live-1.1"]);
/** The model a voice picked by hand really uses (an old ChatGPT voice is moved up to the newest). */
export const voiceModelOf = (provider: VoiceProvider, model: string) => (provider === "openai" && OLD_VOICES.has(model) ? VOICE_MODELS.openai : model);
/** Which voice a call uses: the one picked, if there's a key for it; else ChatGPT's, else Gemini's. */
export const voiceFor = (has: (p: VoiceProvider) => boolean, picked?: VoiceProvider): VoiceProvider | null =>
  picked && has(picked) ? picked : has("openai") ? "openai" : has("gemini") ? "gemini" : null;
/** Which service writes when it's left to Questhand: the first of these with a key. */
export const WRITE_ORDER: AiProvider[] = ["openai", "anthropic", "gemini"];
/** How hard the AI thinks before it answers, least to most: more is slower and costs more. Each model takes some of
 *  these (thinkLevels), under the same names its maker uses (OpenAI's reasoning effort, Gemini's thinking level,
 *  Claude's effort). */
export const THINKING = ["none", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type Thinking = (typeof THINKING)[number];
const THINK_NAMES: Record<Thinking, string> = { none: "None", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max" };
/** A level as Settings shows it ("xhigh" → "Extra high"). */
export const thinkName = (t: Thinking) => THINK_NAMES[t];
export const isThinking = (t: unknown): t is Thinking => (THINKING as readonly unknown[]).includes(t);

const L = (...l: Thinking[]) => l;
/**
 * The levels each model takes, from its maker's docs (December 2026), most specific first. A model not listed takes
 * its service's usual levels (thinkFallback). Sources:
 * - OpenAI: each model's page, developers.openai.com/api/docs/models/<id>, and the reasoning guide (…/guides/reasoning).
 * - Gemini: aistudio.google.com/docs/thinking (levels table), ai.google.dev/gemini-api/docs/models/<id>.
 * - Claude: platform.claude.com/docs/en/build-with-claude/effort (and …/thinking).
 */
const THINK_RULES: Record<AiProvider, [RegExp, Thinking[]][]> = {
  openai: [
    [/^gpt-5-pro$/, L("high")],
    [/^gpt-5\.\d+-pro$/, L("medium", "high", "xhigh")],
    [/^gpt-6\.3-astra$/, L("low", "medium", "high", "xhigh", "max")],
    // (6.2 Sol and Astra: the docs say only that "none" is turned down; the usual three, then.)
    [/^gpt-6\.2-(sol|astra)$/, L("low", "medium", "high")],
    [/^gpt-6\.1-sol$/, L("low", "medium", "high", "xhigh", "max")],
    [/^gpt-6\.1-terra$/, L("none", "low", "medium", "high", "xhigh", "max")],
    [/^gpt-6-(sol|luna)$/, L("none", "low", "medium", "high", "xhigh", "max")],
    [/^gpt-6-astra$/, L("low", "medium", "high", "xhigh", "max")],
    [/^gpt-5\.6-(terra|sol|luna)$/, L("none", "low", "medium", "high", "xhigh", "max")],
    [/^gpt-5\.[245](-mini|-nano)?$/, L("none", "low", "medium", "high", "xhigh")],
    [/^gpt-5\.1$/, L("none", "low", "medium", "high")],
    [/^gpt-5(-mini|-nano)?$/, L("minimal", "low", "medium", "high")],
    [/^o\d(-mini|-pro)?$/, L("low", "medium", "high")],
  ],
  gemini: [
    // Live (voice) models talk; they aren't asked to think here.
    [/live/, []],
    [/^gemini-4-(neon|hydrogen)/, L("low", "medium", "high", "xhigh")],
    [/^gemini-4-/, L("low", "medium", "high")],
    [/^gemini-3\.[78]-flash(?!-lite)/, L("low", "medium", "high")],
    [/^gemini-3(\.\d+)?-flash-lite/, L("minimal", "low", "medium", "high")],
    [/^gemini-3(\.[56])?-flash/, L("minimal", "low", "medium", "high")],
    [/^gemini-3-pro/, L("low", "high")],
    [/^gemini-3\.1-pro/, L("low", "medium", "high")],
    [/^gemini-2\.5-flash-lite/, L("low", "medium", "high")],
  ],
  anthropic: [
    [/^claude-mythos-preview/, L("low", "medium", "high", "max")],
    [/^claude-(fable|mythos)-/, L("low", "medium", "high", "xhigh", "max")],
    [/^claude-(opus|sonnet|haiku)-5(-|$)/, L("low", "medium", "high", "xhigh", "max")],
    [/^claude-opus-4-[78]/, L("low", "medium", "high", "xhigh", "max")],
    [/^claude-(opus|sonnet)-4-6/, L("low", "medium", "high", "max")],
  ],
};
/** A service's usual levels, for a model its maker doesn't list (what Settings offered before levels were per model). */
const thinkFallback = (p: AiProvider): Thinking[] => (p === "gemini" ? ["low", "high"] : ["low", "medium", "high"]);
/** A model's id as the rules read it: lowercase, without "models/" or a date at the end. */
const plainId = (p: AiProvider, id: string) => {
  const s = id.toLowerCase().replace(/^models\//, "").replace(/-\d{4}-\d{2}-\d{2}$|-\d{8}$/, "");
  // (Claude's ids write versions with dashes; some lists write "claude-opus-5.5".)
  return p === "anthropic" ? s.replace(/(\d)\.(\d)/g, "$1-$2") : s;
};
/** The thinking levels a model takes, least to most (none: it isn't asked to think; the catalog's `reasons: false` too). */
export function thinkLevels(p: AiProvider, model?: string, info?: { reasons?: boolean }): Thinking[] {
  if (info?.reasons === false) return [];
  if (!model) return thinkFallback(p);
  const id = plainId(p, model);
  return THINK_RULES[p].find(([re]) => re.test(id))?.[1] ?? thinkFallback(p);
}
/** The same, with the names Settings shows. */
export const thinkLevelsFor = (p: AiProvider, model?: string, info?: { reasons?: boolean }) => thinkLevels(p, model, info).map((id) => ({ id, name: thinkName(id) }));
/** The level a model is asked for: the one set, if it takes it; else the nearest it takes (the lower of two as near);
 *  nothing when none was set or it takes none. Never a level the model would turn down. */
export function thinkingFor(p: AiProvider, model: string, level: Thinking | undefined): Thinking | undefined {
  if (!level) return undefined;
  const ok = thinkLevels(p, model);
  if (ok.includes(level)) return level;
  const at = (t: Thinking) => THINKING.indexOf(t);
  return [...ok].sort((a, b) => Math.abs(at(a) - at(level)) - Math.abs(at(b) - at(level)) || at(a) - at(b))[0];
}
/** How Claude is told to think: adaptive thinking with an effort (Claude 4.6 and newer), or a budget of tokens (older). */
export const claudeThinks = (model: string): "effort" | "budget" => (THINK_RULES.anthropic.some(([re]) => re.test(plainId("anthropic", model))) ? "effort" : "budget");

/** A model as the service lists it: its id and name, and (when the service says) a description and release date. */
export type AiModel = {
  id: string; name: string; description?: string; created?: number;
  /** From the live catalog (lib/catalog.ts): US dollars per million tokens in and out, and whether it takes video. */
  price?: { in: number; out: number }; video?: boolean;
  /** It can think before it answers, so Settings offers a thinking level (lib/catalog.ts; unknown: not offered). */
  reasons?: boolean;
};
/** A model as the Settings list shows it: whether it can analyze video, its note, and (the picks) why it's suggested. */
export type RankedModel = AiModel & { video: boolean; note?: string; role?: "Recommended" | "Most thorough" | "Lowest cost" };

const ver = (s: string) => s.split(/[.-]/).map(Number).reduce((n, x, i) => n + (Number.isFinite(x) ? x / 100 ** i : 0), 0);
const preview = (id: string) => /preview|exp|latest/.test(id);

/** The newest model of a family that people use: the newest stable release (a preview only when there's none yet). */
function newest(models: AiModel[], re: RegExp): AiModel | undefined {
  return models
    .map((m) => ({ m, v: re.exec(m.id)?.[1] }))
    .filter((x): x is { m: AiModel; v: string } => !!x.v)
    .sort((a, b) => Number(preview(a.m.id)) - Number(preview(b.m.id)) || ver(b.v) - ver(a.v))[0]?.m;
}

/** What a model family is for, when the service doesn't describe its models itself (any version of the family). */
const FAMILY: Record<AiProvider, [RegExp, string][]> = {
  gemini: [[/flash-lite/, "Cheapest; shorter feedback"], [/flash/, "Fast and low-cost, good for most feedback"], [/pro/, "Most thorough; costs more"]],
  anthropic: [[/sonnet/, "Careful and quick, good for most feedback"], [/opus/, "Most capable; costs more"], [/haiku/, "Fastest and cheapest"], [/fable/, "Newest family; most capable"]],
  openai: [[/-nano/, "Cheapest"], [/-mini/, "Faster and cheaper"], [/^o\d/, "Thinks longer before answering; slower"], [/^gpt-\d/, "The main model"]],
};
const MONTH = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", year: "numeric" });

/** A model's note: the service's own description (Gemini lists one for each model), or what its family is for; and when it came out. */
export function noteOf(provider: AiProvider, m: AiModel): string | undefined {
  const own = m.description?.replace(/\s+/g, " ").trim().split(/(?<=\.)\s/)[0]?.replace(/\.$/, "");
  const fam = FAMILY[provider].find(([re]) => re.test(m.id))?.[1];
  // A description that only repeats the model's name says nothing.
  const useful = own && own.length > 12 && own.toLowerCase() !== m.name.toLowerCase() && own.toLowerCase() !== m.id.toLowerCase();
  const text = useful ? (own.length > 120 ? `${own.slice(0, 117)}…` : own) : fam;
  return [text, m.created ? `released ${MONTH(m.created)}` : ""].filter(Boolean).join(" · ") || undefined;
}

const DAY = 864e5;
/** Models made for one field or one job, not feedback on students' work. */
const SPECIAL = /healthcare|medical|search|codex|code|realtime|audio|vision|chat-latest|deep-research|instruct|oss/i;
/** A model's family: its id without its version or date ("gpt-6.2-astra" and "gpt-6-astra" are both "gpt-astra"). */
const familyOf = (id: string) => id.toLowerCase().replace(/-\d{8}$|-\d{4}-\d{2}-\d{2}$/, "").replace(/(^|-)\d+(?:[.-]\d+)*(?=-|$)/g, "").replace(/^-+/, "");
const versionOf = (id: string) => id.match(/(\d+(?:[.-]\d+)*)/)?.[1]?.replace(/-/g, ".") ?? "0";
/** About what one piece of feedback costs: a 3-minute video watched (≈18k tokens in) or a piece of writing read. */
function costOf(m: AiModel, video: boolean): string | undefined {
  if (!m.price || (!m.price.in && !m.price.out)) return undefined;
  const usd = video ? (18000 * m.price.in + 3000 * m.price.out) / 1e6 : (2500 * m.price.in + 1500 * m.price.out) / 1e6;
  const cents = usd * 100;
  const amount = cents < 1 ? "under 1¢" : `≈${cents < 10 ? Math.round(cents * 2) / 2 : Math.round(cents)}¢`;
  return `${amount} ${video ? "a 3-min video" : "a piece of writing"}`;
}
/** The first sentence of a description, without the model's own name in front ("Gemini 4 Hydrogen is the …"). */
function blurb(m: AiModel): string | undefined {
  const first = m.description?.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim().split(/(?<=\.)\s/)[0]?.replace(/\.$/, "");
  if (!first || first.length < 12 || first.toLowerCase() === m.name.toLowerCase()) return undefined;
  // "Gemini 4 Hydrogen is the high-efficiency workhorse …" → "The high-efficiency workhorse …"
  const cut = first.replace(/^[A-Z][\w.\- ]{2,40}?\s+(is|are)\s+(?=(an?|the|\w+['’]s)\s)/, "");
  // Its first clause: what it is. What it's "built for" (coding, agents…) is for developers, not teachers.
  const clause = cut.split(/,\s/)[0].length >= 20 ? cut.split(/,\s/)[0] : cut;
  const text = clause.charAt(0).toUpperCase() + clause.slice(1);
  return text.length > 90 ? `${text.slice(0, 87)}…` : text;
}

/**
 * The models to offer. With the live catalog: from the models released in the last five months, a recommended one
 * (the maker's everyday workhorse), the most thorough (its flagship) and the lowest cost; then every other model,
 * newest first. Each note says what it is, when it came out, and about what a piece of feedback costs. Without the
 * catalog (offline), the newest release of each main family, as before.
 */
export function rankModels(provider: AiProvider, models: AiModel[]): { top: RankedModel[]; more: RankedModel[] } {
  const videoOf = (m: AiModel) => m.video ?? provider === "gemini";
  const ranked = (m: AiModel, role?: RankedModel["role"]): RankedModel => {
    const video = videoOf(m);
    const note = m.price ? [blurb(m), m.created ? MONTH(m.created) : "", costOf(m, video)].filter(Boolean).join(" · ") : noteOf(provider, m);
    return { ...m, video, note, role };
  };
  const live = models.filter((m) => m.price && m.created && !preview(m.id) && !/tts|image|transcribe|robotics|computer|embedding|audio|live|customtools/.test(m.id));
  if (live.length) {
    const newestAt = Math.max(...live.map((m) => m.created!));
    // Only the newest of each family (gpt-6.2-astra, not gpt-6-astra too), and none made for one field or a dated copy.
    const latest = [...new Map(live.filter((m) => !SPECIAL.test(m.id) && !/-\d{4}-?\d{2}-?\d{2}$/.test(m.id))
      .sort((a, b) => b.created! - a.created! || ver(versionOf(b.id)) - ver(versionOf(a.id)))
      .map((m) => [familyOf(m.id), m] as const).reverse()).values()];
    const recent = latest.filter((m) => newestAt - m.created! <= 150 * DAY).sort((a, b) => b.created! - a.created!);
    // The maker's own words, strongest first: its "workhorse" before a model merely "mid-priced".
    const said = (words: string[]) => words.flatMap((w) => recent.filter((m) => new RegExp(`\\b${w}\\b`, "i").test(m.description ?? "")));
    const byPrice = [...recent].sort((a, b) => a.price!.in - b.price!.in);
    const recommended = said(["workhorse", "everyday", "balanced", "versatile", "mid-tier", "mid-priced"])[0] ?? byPrice[Math.floor((byPrice.length - 1) / 2)];
    // The most thorough: of those its maker calls its best, the one that costs most ("most intelligent Flash" isn't the top).
    const best = said(["most capable", "most intelligent", "flagship", "frontier"]).filter((m) => m !== recommended);
    const thorough = [...best].sort((a, b) => b.price!.in - a.price!.in || best.indexOf(a) - best.indexOf(b))[0] ?? [...byPrice].reverse().find((m) => m !== recommended);
    const cheapest = byPrice.find((m) => m !== recommended && m !== thorough && m.price!.in < (recommended?.price?.in ?? Infinity));
    const picks: [AiModel | undefined, RankedModel["role"]][] = [[recommended, "Recommended"], [thorough, "Most thorough"], [cheapest, "Lowest cost"]];
    const top = picks.flatMap(([m, role]) => (m ? [ranked(m, role)] : []));
    const more = models.filter((m) => !top.some((x) => x.id === m.id))
      .sort((a, b) => Number(preview(a.id)) - Number(preview(b.id)) || (b.created ?? 0) - (a.created ?? 0))
      .map((m) => ranked(m));
    return { top, more };
  }
  return familyRank(provider, models, ranked);
}

/** Offline: the newest stable release of each provider's main model families first. */
function familyRank(provider: AiProvider, models: AiModel[], ranked: (m: AiModel) => RankedModel): { top: RankedModel[]; more: RankedModel[] } {
  const picks: RegExp[] =
    provider === "gemini" ? [/^gemini-(\d+(?:\.\d+)?)-flash(?:-preview[\w-]*)?$/, /^gemini-(\d+(?:\.\d+)?)-pro(?:-preview[\w-]*)?$/, /^gemini-(\d+(?:\.\d+)?)-flash-lite(?:-preview[\w-]*)?$/]
    : provider === "anthropic" ? [/^claude-sonnet-(\d+(?:-\d+)?)(?:-\d{8})?$/, /^claude-opus-(\d+(?:-\d+)?)(?:-\d{8})?$/, /^claude-haiku-(\d+(?:-\d+)?)(?:-\d{8})?$/]
    : [/^gpt-(\d+(?:\.\d+)?)$/, /^gpt-(\d+(?:\.\d+)?)-mini$/];
  const top: RankedModel[] = [];
  for (const re of picks) {
    const m = newest(models, re);
    if (m && !top.some((x) => x.id === m.id)) top.push(ranked(m));
  }
  const more = models.filter((m) => !top.some((x) => x.id === m.id))
    .sort((a, b) => Number(preview(a.id)) - Number(preview(b.id)) || (b.created ?? 0) - (a.created ?? 0))
    // (Each on its own: map's second argument, the place in the list, isn't a role.)
    .map((m) => ranked(m));
  return { top, more };
}

/** What listens to students' recordings (the sound itself, not a transcript): OpenAI's GPT-6.3 Astra, on the teacher's
 *  ChatGPT key. Without one, the AI that writes reads a transcript instead. */
export const AUDIO_MODEL = "gpt-6.3-astra";
