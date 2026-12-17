// Places on the site an assistant can point to when it teaches its teacher how Questhand works: each a name, what it
// is, which page it's on, and how the page finds it (by its role and accessible name, the way a person reads it).
// Shared by the server (told to the AI) and the page (the spotlight finds it).

/** tab: on a course page, the tab it's on (a show from elsewhere in the course goes there first). */
export type Spot = { id: string; what: string; page: "home" | "course" | "editor" | "settings" | "inbox" | "library" | "student" | "any"; role?: string; name: RegExp; tab?: "students" | "schedule" | "settings" };

export const SPOTS: Spot[] = [
  { id: "inbox", what: "the Inbox: messages, notifications and your teaching assistants", page: "any", role: "button", name: /^Inbox/ },
  { id: "account", what: "your account menu: Settings (AI, profile), sign out", page: "any", role: "button", name: /^Account/ },
  { id: "new-course", what: "make a new course", page: "home", role: "button", name: /^New course$/ },
  { id: "join-code", what: "join a class as a student with its class code", page: "home", role: "button", name: /class code/ },
  { id: "map-tab", what: "the Map: the course's weeks, lessons and cards", page: "course", role: "tab", name: /^Map$/ },
  { id: "students-tab", what: "Students: who's in the course, their work, inviting students, groups", page: "course", role: "tab", name: /^Students$/ },
  { id: "schedule-tab", what: "Schedule: dates for each week, meetings", page: "course", role: "tab", name: /^Schedule$/ },
  { id: "settings-tab", what: "the course's Settings: title, cover, AI feedback, certificate", page: "course", role: "tab", name: /^Settings$/ },
  { id: "student-view", what: "Student View: try the course as one of your students", page: "course", role: "button", name: /^Try the course as one of your students/ },
  { id: "add-card", what: "add a card (Content or Question) to the map", page: "course", role: "button", name: /^Card$/ },
  { id: "add-lesson", what: "add a lesson to a week", page: "course", role: "button", name: /^Add a lesson to/ },
  { id: "add-week", what: "add a week", page: "course", role: "button", name: /^Add a week after/ },
  { id: "zoom-in", what: "zoom the map in", page: "course", role: "button", name: /^Zoom in$/ },
  { id: "zoom-out", what: "zoom the map out", page: "course", role: "button", name: /^Zoom out$/ },
  { id: "fit-map", what: "fit the whole map on screen", page: "course", role: "button", name: /^Fit the map$/ },
  { id: "search-cards", what: "search the course's cards", page: "course", role: "button", name: /^Search cards$/ },
  { id: "trash", what: "the course's Trash: deleted cards, lessons and weeks, kept 30 days, to bring back", page: "course", role: "button", name: /^Trash/ },
  { id: "delete-course", tab: "settings", what: "Delete, in the course's Settings: opens the box where the teacher types the course's name to delete it; it then waits in their trash for 30 days", page: "course", role: "button", name: /^Delete this course$/ },
  { id: "deleted-courses", what: "Deleted courses (on the courses page, when there are some): each kept 30 days, to Restore or delete for good", page: "home", role: "button", name: /^Deleted courses/ },
  { id: "undo", what: "undo the last change", page: "course", role: "button", name: /^Undo$/ },
  { id: "history", what: "the history of changes, to go back to an earlier version", page: "course", role: "button", name: /^History of changes$/ },
  { id: "invite", what: "invite students (email, class link, QR code), on the Students tab", page: "course", tab: "students", role: "button", name: /^Invite students$/ },
  { id: "details-tab", what: "a card's Details: its title, text, pictures and video", page: "editor", role: "tab", name: /^Details$/ },
  { id: "answers-tab", what: "a card's Answers: Choices or a Page, and its questions (a bundle's Cards: the cards in it)", page: "editor", role: "tab", name: /^(Answers|Cards)/ },
  { id: "grade-tab", what: "a card's Grade (a bundle's Bundle grade): points or a percentage, and skills; it says how many wait for feedback", page: "editor", role: "tab", name: /^(Grade|Bundle grade)/ },
  { id: "card-look", what: "a card's picture and colour (the ⋮ in the corner of the card preview in its Details; it shows on hover): its colour, its picture, the word above its title", page: "editor", role: "button", name: /^Card picture and colour$/ },
  { id: "access-tab", what: "a card's Access: who gets it, due dates, who gives feedback (teachers, classmates, AI)", page: "editor", role: "tab", name: /^(Access|Bundle access)/ },
  { id: "who-gives-feedback", what: "on Access: teachers, classmates and AI giving feedback on the card", page: "editor", role: "group", name: /^Who gives feedback$/ },
  { id: "deal", what: "Deal: give the card to students", page: "editor", role: "button", name: /^Deal$/ },
  { id: "hold", what: "Hold: keep the card back from students for now", page: "editor", role: "button", name: /^(Hold|Holding)$/ },
  { id: "answer-dot", what: "an answer's dot on a question card: press it to deal a new card, or one already made, to students who pick that answer", page: "course", role: "button", name: /^(Deal a card for answer A|Answer A deals)/ },
  { id: "grade-weight", what: "on a card's Work tab: how much of the course grade the card counts for", page: "editor", role: "field", name: /^Percent of the course grade/ },
  { id: "export", what: "Export on the Students tab: opens a menu of spreadsheets (this lesson, or all weeks); the one picked downloads", page: "course", tab: "students", role: "button", name: /^Export$/ },
  { id: "inbox-talk", what: "your conversation with the teacher (it opens the Inbox at it, from any page): where anything waiting for their OK has its Do it button", page: "any", role: "tab", name: /^Talk$/ },
  { id: "inbox-keeps", what: "in the Inbox, with your assistant: their notebook (what they know about you, know-how, schedule, what they may do, files)", page: "inbox", role: "tab", name: /^Notebook$/ },
  { id: "new-assistant", what: "make another teaching assistant (in the Inbox)", page: "inbox", role: "button", name: /^New assistant$/ },
  { id: "ai-row", what: "Settings → AI: the row that opens their AI (it says which service is ready)", page: "settings", role: "button", name: /^AI (Not connected|.* · Ready)$|^AI$/ },
  { id: "ai-keys", what: "Settings → AI: Your AI keys, one per service (add, replace or remove a key; the teacher pastes it themselves)", page: "settings", role: "list", name: /^Your AI keys$/ },
  { id: "ai-how-much", what: "Settings → AI: How much to set (Simple: Questhand picks; Custom: a model for each job)", page: "settings", role: "group", name: /^How much to set$/ },
  { id: "ai-jobs", what: "Settings → AI, Custom: What your AI does, a model menu for each job (writing and feedback, talking, videos, recordings, pictures)", page: "settings", role: "list", name: /^What your AI does$/ },
  { id: "ai-model", what: "Settings → AI, Custom: the writing and feedback model's menu (Auto, or a service and one of its models; the one in use is ticked)", page: "settings", role: "button", name: /^Writing and feedback model/ },
  { id: "ai-thinking", what: "Settings → AI, Custom only, beside the writing model when it can think: how hard it thinks (Thinking: Auto, Low, Medium, High…)", page: "settings", role: "field", name: /^Thinking$/ },
  { id: "mcp", what: "Settings → MCP connector: using Questhand from Claude or ChatGPT (a personal link)", page: "settings", role: "button", name: /^MCP connector/ },
  { id: "profile-name", what: "Settings → their name (first and last), at the top with their photo", page: "settings", role: "field", name: /^First name$/ },
  { id: "accessibility", what: "Settings → Accessibility, on this device: theme, text size, motion, easier font, underlined links, contrast", page: "settings", role: "heading", name: /^Accessibility$/ },
  { id: "ai-video-thinking", what: "Settings → AI, Custom: how hard the AI that watches videos thinks", page: "settings", role: "field", name: /^Thinking for videos$/ },
  { id: "new-message", what: "write a new message to a student or a teacher (in the Inbox)", page: "inbox", role: "button", name: /^New message$/ },
  { id: "schedule-dates", what: "a week's dates on the map, next to the week's name (Set dates on the first week): opens the Schedule at it", page: "course", role: "button", name: /^(Set dates|Dates of)/ },
  { id: "redo", what: "redo what was undone", page: "course", role: "button", name: /^Redo$/ },
  { id: "update", what: "Update, on an open card students already have: they get it as it is now (until then they keep the old one)", page: "editor", role: "button", name: /^Update$/ },
  { id: "card-more", what: "a card's ⋮ More actions (top of its window): duplicate, save to the Library, delete", page: "editor", role: "button", name: /^More actions$/ },
  { id: "schedule-list", what: "the Schedule tab's list: each week, lesson and due date with its day (type a day, or drag it on the calendar)", page: "course", tab: "schedule", role: "area", name: /^Schedule$/ },
  { id: "schedule-calendar", what: "the Schedule tab's calendar: drag a week or a due date to another day", page: "course", tab: "schedule", role: "area", name: /^Calendar$/ },
  { id: "schedule-next-month", what: "on the Schedule's calendar, the next month", page: "course", tab: "schedule", role: "button", name: /^Next month$/ },
  { id: "students-list", what: "the Students tab's class list (each student, and under them work waiting for feedback)", page: "course", tab: "students", role: "area", name: /^Students$/ },
  { id: "choose-lesson", what: "on the Students tab, the lesson whose work is shown", page: "course", tab: "students", role: "field", name: /^Choose a lesson$/ },
  { id: "student-work", what: "Student work: a student's work on a card, and the teacher's feedback on it (opened from the class list)", page: "course", tab: "students", role: "area", name: /^Student work$/ },
  { id: "library-templates", what: "the Library's Templates: courses saved to start new ones from", page: "library", role: "heading", name: /^Templates/ },
  { id: "library-saved", what: "the Library's Saved cards (from which course, to put in a lesson)", page: "library", role: "heading", name: /^Saved cards/ },
  { id: "test-as", what: "Student View's bar: which student they're trying the course as", page: "student", role: "field", name: /^Test as which student$/ },
  { id: "inbox-all", what: "in the Inbox, All: everything new (messages and this course's notifications)", page: "inbox", role: "button", name: /^All\b/ },
  { id: "inbox-notify", what: "in the Inbox, Notify me about: which notifications they're told about", page: "inbox", role: "button", name: /^Notify me about/ },
];

/** A card on the map, by its title: "card:Quick check 1". */
export const cardSpot = (title: string): Spot => ({ id: `card:${title}`, what: `the card “${title}” on the map`, page: "course", role: "button", name: new RegExp(`^Edit ${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) });
export const spotOf = (id: string): Spot | undefined => (id.startsWith("card:") ? cardSpot(id.slice(5)) : SPOTS.find((s) => s.id === id));

const PLACE = (p: Spot["page"]) => (p === "any" ? "every page" : p === "editor" ? "in an open card" : p === "inbox" ? "in the Inbox, once it's open" : p === "student" ? "in Student View" : `on the ${p} page`);
/** Just their ids, by where they are: what an assistant is told every time (what each one is comes with the guide). */
export const SPOT_IDS = [...new Set(SPOTS.map((s) => s.page))].map((p) => `${PLACE(p)}: ${SPOTS.filter((s) => s.page === p).map((s) => s.id).join(", ")}`).join("; ");
/** The spots, as the AI is told about them (with the guide's answers: lib/assistantmind). */
export const SPOTS_PROMPT = SPOTS.map((s) => `- ${s.id} (${PLACE(s.page)}${s.tab ? `, ${s.tab} tab` : ""}): ${s.what}`).join("\n") + "\n- card:<exact card title> (on the course page): a card on the map";

/** Where an assistant can take its teacher first (then show a spot there). */
export type Go = { page: "home" } | { page: "library" } | { page: "settings"; section?: "ai" | "mcp" | "tools" } | { page: "course"; course: string; tab?: "map" | "students" | "schedule" | "settings" } | { page: "card"; course: string; card: string } | { page: "student"; course: string; student: string };
export function cleanGo(v: unknown): Go | undefined {
  if (!v || typeof v !== "object") return undefined;
  const g = v as Record<string, unknown>;
  const id = (x: unknown) => (typeof x === "string" && /^[\w-]{1,80}$/.test(x) ? x : undefined);
  if (g.page === "home") return { page: "home" };
  if (g.page === "library") return { page: "library" };
  if (g.page === "settings") return { page: "settings", ...(g.section === "ai" || g.section === "mcp" || g.section === "tools" ? { section: g.section } : {}) };
  if (g.page === "course" && id(g.course)) return { page: "course", course: id(g.course)!, ...(["map", "students", "schedule", "settings"].includes(String(g.tab)) ? { tab: g.tab as "map" } : {}) };
  if (g.page === "card" && id(g.course) && id(g.card)) return { page: "card", course: id(g.course)!, card: id(g.card)! };
  if (g.page === "student" && id(g.course) && id(g.student)) return { page: "student", course: id(g.course)!, student: id(g.student)! };
  return undefined;
}
/** Its address on the site. */
export const goUrl = (g: Go) => g.page === "home" ? "/" : g.page === "library" ? "/library" : g.page === "settings" ? `/settings${g.section ? `#${g.section}` : ""}` : g.page === "course" ? `/teach/${g.course}${g.tab && g.tab !== "map" ? `?tab=${g.tab}` : ""}` : g.page === "student" ? `/learn/${g.course}/${g.student}?preview=1` : `/teach/${g.course}?card=${g.card}`;

/** A thing's words as she presses or sets it by, without its state ("[on]") or what it's for ("(…)") after them: the
 *  same on the page and on the server, so a press is matched the same way on both. */
export function bareLabel(s: string): string {
  const x = s.trim(), st = x.search(/\s\[[^\]]*\](?:\s\(.*\))?$/);
  return (st >= 0 ? x.slice(0, st) : x.replace(/\s*\(.*\)\s*$/, "")).trim();
}
