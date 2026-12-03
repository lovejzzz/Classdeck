// Places on the site an assistant can point to when it teaches its teacher how Questhand works: each a name, what it
// is, which page it's on, and how the page finds it (by its role and accessible name, the way a person reads it).
// Shared by the server (told to the AI) and the page (the spotlight finds it).

export type Spot = { id: string; what: string; page: "home" | "course" | "editor" | "any"; role?: string; name: RegExp };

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
  { id: "trash", what: "the course's Trash: deleted cards, to bring back", page: "course", role: "button", name: /^Trash$/ },
  { id: "undo", what: "undo the last change", page: "course", role: "button", name: /^Undo$/ },
  { id: "history", what: "the history of changes, to go back to an earlier version", page: "course", role: "button", name: /^History of changes$/ },
  { id: "invite", what: "invite students (email, class link, QR code)", page: "course", role: "button", name: /^Invite students$/ },
  { id: "details-tab", what: "a card's Details: its title, text, pictures and video", page: "editor", role: "tab", name: /^Details$/ },
  { id: "answers-tab", what: "a card's Answers: Choices or a Page, and its questions", page: "editor", role: "tab", name: /^Answers$/ },
  { id: "grade-tab", what: "a card's Grade: points or a percentage, and skills", page: "editor", role: "tab", name: /^Grade$/ },
  { id: "access-tab", what: "a card's Access: who gets it, due dates, who gives feedback (teachers, classmates, AI)", page: "editor", role: "tab", name: /^Access$/ },
  { id: "who-gives-feedback", what: "on Access: teachers, classmates and AI giving feedback on the card", page: "editor", role: "group", name: /^Who gives feedback$/ },
  { id: "deal", what: "Deal: give the card to students", page: "editor", role: "button", name: /^Deal$/ },
  { id: "hold", what: "Hold: keep the card back from students for now", page: "editor", role: "button", name: /^(Hold|Holding)$/ },
];

/** A card on the map, by its title: "card:Quick check 1". */
export const cardSpot = (title: string): Spot => ({ id: `card:${title}`, what: `the card “${title}” on the map`, page: "course", role: "button", name: new RegExp(`^Edit ${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) });
export const spotOf = (id: string): Spot | undefined => (id.startsWith("card:") ? cardSpot(id.slice(5)) : SPOTS.find((s) => s.id === id));

/** The spots, as the AI is told about them. */
export const SPOTS_PROMPT = SPOTS.map((s) => `- ${s.id} (${s.page === "any" ? "every page" : s.page === "editor" ? "in an open card" : `on the ${s.page} page`}): ${s.what}`).join("\n") + "\n- card:<exact card title> (on the course page): a card on the map";
