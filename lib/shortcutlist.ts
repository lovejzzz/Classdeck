/**
 * Every keyboard shortcut on the site, in words, by where it works: what Settings → Keyboard shortcuts lists, and what
 * a course page's "?" sheet shows. (The shortcuts themselves live with what they do: lib/shortcuts' useShortcuts and the
 * components named beside each group.) A shortcut added anywhere goes here too.
 *
 * Keys: "mod" is ⌘ on a Mac and Ctrl elsewhere; "ctrl" is the Control key itself; a list is ways to press it ("or").
 */
export type KeyRow = { keys: string | string[]; label: string };
export type KeyGroup = { title: string; rows: KeyRow[] };

/** On every page. */
const ANYWHERE: KeyGroup = { title: "Anywhere", rows: [
  { keys: "ctrl+alt+shift+`", label: "Record your screen, to show something that went wrong (opens a small recorder; nothing leaves your computer)" }, // components/DebugRecorder
  { keys: "?", label: "Show the shortcuts for the page you’re on (in a course)" }, // components/ShortcutHelp
] };

/** A teacher's course and the rest of their pages. */
export const TEACHER_KEYS: KeyGroup[] = [
  { title: "In a course", rows: [ // app/teach/[courseId]/page
    { keys: "1", label: "Map" }, { keys: "2", label: "Students" }, { keys: "3", label: "Schedule" }, { keys: "4", label: "Settings" },
  ] },
  { title: "Course map", rows: [ // components/teacher/Deck, CourseMap
    { keys: "n", label: "New card in today’s lesson" },
    { keys: "/", label: "Find a card" },
    { keys: "arrows", label: "Go to the nearest card that way" },
    { keys: "enter", label: "Open that card" },
    { keys: "mod+a", label: "Pick every card on the map" },
    { keys: "space+drag", label: "Move around the map" },
    { keys: "mod+scroll", label: "Zoom in and out" },
    { keys: ["alt+up", "alt+down"], label: "Move a lesson up or down (its sign picked)" },
    { keys: "mod+z", label: "Undo" },
    { keys: "shift+mod+z", label: "Redo" },
  ] },
  { title: "Card editor", rows: [ // components/teacher/CardEditor, RichBodyEditor, TableTools, BundlePreview
    { keys: "mod+d", label: "Duplicate the card (one that leads to other cards asks: just it, or with them)" },
    { keys: ["[", "]"], label: "Previous or next card" },
    { keys: "mod+\\", label: "Clear the formatting of what’s picked" },
    { keys: "delete", label: "Delete the picked table rows or columns" },
    { keys: ["left", "right"], label: "Turn the pages of a bundle’s preview" },
  ] },
  { title: "Students", rows: [ // components/teacher/Classroom, DocReview, Present
    { keys: ["left", "right"], label: "Previous or next student’s work" },
    { keys: "mod+enter", label: "Send the feedback you wrote" },
    { keys: "mod+enter", label: "Keep a comment on highlighted words" },
    { keys: ["right", "space"], label: "Presenting: next" },
    { keys: "left", label: "Presenting: back" },
    { keys: ["home", "end"], label: "Presenting: first or last" },
  ] },
  { title: "Schedule", rows: [ // components/teacher/Schedule
    { keys: ["left", "right"], label: "A day earlier or later" },
    { keys: ["up", "down"], label: "A week earlier or later" },
    { keys: ["pgup", "pgdn"], label: "Four weeks earlier or later" },
    { keys: ["enter", "space"], label: "Put the lesson on that day, or open it" },
    { keys: "mod+z", label: "Undo" },
    { keys: "shift+mod+z", label: "Redo" },
  ] },
  { title: "Olive", rows: [ // components/teacher/AiAssistant, research/Brief
    { keys: ["1", "2", "3"], label: "Send the reply she suggests (with nothing typed)" },
    { keys: "enter", label: "Send what you wrote (Shift+Enter: a new line)" },
    { keys: ["left", "right"], label: "Turn the pages of her slides or a brief" },
  ] },
  { title: "Pictures", rows: [ // components/ImageEditor
    { keys: "mod+z", label: "Undo" },
    { keys: "delete", label: "Delete the picked layer" },
  ] },
  { title: "Your courses and Library", rows: [ // components/CourseGrid, app/library
    { keys: ["alt+left", "alt+right", "alt+up", "alt+down"], label: "Move a course (its tile picked)" },
    { keys: "mod+z", label: "Library: undo" },
    { keys: "shift+mod+z", label: "Library: redo" },
  ] },
  ANYWHERE,
];

/** A student, in a class. */
export const STUDENT_KEYS: KeyGroup[] = [
  { title: "In a class", rows: [ // app/learn/[courseId]/[studentId]/page, student/CardDetail, cards/PhysicsCard
    { keys: "n", label: "Open the next card" },
    { keys: "t", label: "Today" },
    { keys: "a", label: "All cards" },
    { keys: "b", label: "My board" },
    { keys: ["[", "]"], label: "Previous or next week (All cards)" },
    { keys: ["left", "right"], label: "Move between cards, or turn the pages of a bundle" },
    { keys: "mod+enter", label: "Mark the open card done, or hand it in" },
    { keys: "mod+enter", label: "Post on a wall, or run a tool" },
    { keys: "mod+\\", label: "Clear the formatting of what’s picked" },
    { keys: "escape", label: "Close a card" },
  ] },
  ANYWHERE,
];
