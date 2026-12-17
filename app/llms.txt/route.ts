// /llms.txt: a plain guide to Questhand for an AI that operates the site for a teacher (a computer-use agent like
// ChatGPT's Skydive, or an AI browser): where things are, how common jobs are done, and the faster ways in (site tools,
// the MCP connector, Olive). Public: it says nothing about anyone's courses.
export const dynamic = "force-static";

const GUIDE = `# Questhand

> A course builder for teachers: a course is a map of weeks and lessons, each lesson a row of cards (a Page to write on, or Choices with questions). Students open cards, hand in work, and get feedback (from the teacher, classmates, and an AI assistant).

## Faster than clicking
- Site tools (WebMCP): on a teacher's page, if your browser supports page tools (document.modelContext), Questhand registers tools named questhand_* (read courses, students' work and grades; build cards and lessons). Use them instead of clicking. Anything that reaches students or deletes is not offered: the teacher does it on the page.
- MCP connector: Settings → MCP connector gives the teacher a link for ChatGPT, Claude or Gemini to use Questhand's tools directly.
- Olive: the teacher's built-in assistant (the owl at the top right; Inbox → Teaching assistants). She can do almost everything below, asking the teacher before anything that reaches students.

## Pages (teacher)
- / — the teacher's courses. "New course" makes one.
- /teach/{course}?tab=map — the course map: weeks → lessons → cards. Click a card to edit it (?card={id} opens it). Each lesson and week has a ⋯ menu.
- /teach/{course}?tab=students — work waiting for feedback, each student's work, the class list ("Class list and groups"), demo students, groups, grades export.
- /teach/{course}?tab=schedule — dates: type a date into a row's date box (left list), or move bars on the calendar.
- /teach/{course}?tab=settings — joining (class code, passcode), sharing with co-teachers, certificate, course file export/import, deleting the course.
- /settings — the teacher's account: AI keys and models (Settings → AI; Simple or Custom view), MCP connector, look and accessibility.
- /library — cards and templates the teacher saved.
- Student View (button at the top of a course) — the course as a student sees it.

## Doing common jobs
- Add a card: on the map, the + at the end of a lesson row, or a card's ⋯ menu → Duplicate.
- Edit a card: click it; tabs Details · Answers · Work · Access (a text card has no Answers; a bundle: Details · Cards · Work · Bundle access). Changes to a dealt card wait for "Update"; new cards wait on Hold until "Deal".
- Move a card to another lesson: the card's ⋯ menu → Move to (pick the week, then the lesson), or drag it on the map.
- See what the class did on a card: its Work tab. A Page lists each student; click one to review. A quiz shows each question's right rate, and open answers are marked there (✓ / ✗). A poll shows its counts. A short answer lists everyone's answer. A sign-up shows its groups.
- Give feedback: the card's Work tab or the Students tab → pick the work → write → Good or Revise.
- Short answers: "Count as right" counts the student's FIRST answer (the one their score goes by; a later one shows as "later: …"). Pressing it a second time on the same question asks whether to count those words as right for everyone.
- Polls (Work tab): Anonymous hides who voted what from everyone, the teacher too. Once anyone has voted anonymously it can't be turned off. Cards its choices open still go out; the teacher sees only how many students got each, not who, and doesn't grade or review work on them. "Students see results": after voting (default), after the due date, or never.
- Sign-ups (Work tab): drag a name to a group, or use a group's + (and a name's × to take them out). The student is told. "Lock groups" stops students changing; the teacher still can. Students on another path who don't have the card aren't counted, but can still be put in a group with +.
- Dates: Schedule tab; type into the date box. Clear a date with the × in its box.
- Export to Canvas / Moodle: Settings → Files → Canvas / Moodle. A small course downloads at once. A big one packs in the background; the link arrives in the teacher's Inbox (it works for 7 days). Over 2 GB of video, it asks whether to pack the videos in or link to them.
- Change the AI model: Settings → AI → Custom; each job's model name is a menu (services on the left, models on the right).

## Things to know
- Esc closes a card or window; unsaved writing is saved first, or the card stays open and says why.
- Confirmation boxes ("Are you sure?") appear before deleting; Olive's own proposals show a Do it box on the card — only the teacher answers those.
- Students' hand-ins can be taken back with Undo until the teacher opens them; a group page is handed in by one student for the whole group ("Handed in by …").
- Students are reminded by themselves about due dates (due tomorrow, due today, overdue for a week); there is no Remind button.
- A comment on a passage of a student's work stays on the version handed in when it was made, even as the student keeps editing.
- When AI feedback fails (a key out of credit), students see no AI box; the teacher gets an email, and once the key works, Olive offers in the Inbox to redo what was missed.
- Don't type passwords or API keys for the teacher; Settings → AI keys are the teacher's to paste.
`;

export function GET() {
  return new Response(GUIDE, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
