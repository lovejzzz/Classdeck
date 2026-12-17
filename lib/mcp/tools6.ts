// Olive v0.25's gaps, filled (olive-v025-gaps.html): what a teacher does on the site that their AI couldn't — post and
// reply in a discussion as the teacher; wire a card tree's lines one at a time (an answer to a card, a score band to a
// card, or cut); change or take back feedback already sent; make a lesson today's; a note at a moment of a student's
// recording; and the course as a file to keep or to take to Canvas or Moodle. What reaches students waits for the
// teacher's OK in a Questhand assistant (their annotations say so), as the other tools that do.
import { unitsIn } from "../branching";
import { db } from "../store";
import { anonFollowUps, ANON_CARD } from "../anonpoll";
import type { Lesson, Module, Question } from "../types";
import { COURSE_ID, ToolError, cardFor, cardsIn, change, courseFor, link, obj, op, reachesStudents, ro, saveLesson, studentName, type Tool } from "./tools";
import { call } from "./tools5";
import { POST as inboxPOST } from "@/app/api/inbox/route";
import { POST as templatesPOST } from "@/app/api/templates/route";
import { PUT as libraryPUT } from "@/app/api/library/route";

const lessonsOf = (weeks: { lessons: Lesson[] }[]) => weeks.flatMap((w) => w.lessons);

export const GAP_TOOLS: Tool[] = [
  {
    name: "post_to_discussion", title: "Post in a discussion", annotations: { ...reachesStudents, title: "Post in a discussion" },
    description: "Post on a discussion card as the teacher, reply under a post (reply_to_post; reply_to for a reply to a reply), change or take back a post of yours (edit_post_id with text, or remove_post_id), or take back a reply (remove_reply_id). The class sees it. get_discussion gives post_id and reply_id. For feedback on one student's page in a discussion, give_feedback puts it in their thread.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string" }, text: { type: "string" }, reply_to_post: { type: "string" }, reply_to: { type: "string" }, edit_post_id: { type: "string" }, remove_post_id: { type: "string" }, remove_reply_id: { type: "string" }, section: { type: "string", description: "the topic (column) to post under, if the discussion has topics" }, group_id: { type: "string", description: "a discussion by groups: the group's feed to post in (left out: every group)" } }, ["course_id", "card_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { m } = cardFor(c, a.card_id);
      const posts = (db().posts[c.id] ?? []).filter((p) => p.moduleId === m.id);
      const text = typeof a.text === "string" ? a.text.trim() : "";
      const postOf = (id: unknown) => { const p = posts.find((x) => x.id === id); if (!p) throw new ToolError("No such post on this card (get_discussion gives each post_id). Nothing was changed."); return p; };
      if (typeof a.remove_reply_id === "string") {
        const p = posts.find((x) => (x.comments ?? []).some((r) => r.id === a.remove_reply_id));
        if (!p) throw new ToolError("No such reply on this card (get_discussion gives each reply_id). Nothing was changed.");
        await op(ctx, c.id, { op: "comment", postId: p.id, who: "teacher", remove: String(a.remove_reply_id) });
        return `Took back the reply. ${link(ctx, c)}`;
      }
      if (typeof a.remove_post_id === "string") {
        const p = postOf(a.remove_post_id);
        if (p.studentId !== "teacher") throw new ToolError("That's a student's post: to take it off, use moderate_post (remove). Nothing was changed.");
        await op(ctx, c.id, { op: "editPost", postId: p.id, studentId: "teacher", remove: true });
        return `Took back your post. ${link(ctx, c)}`;
      }
      if (!text) throw new ToolError("Write what to post (text). Nothing was posted.");
      if (typeof a.edit_post_id === "string") {
        const p = postOf(a.edit_post_id);
        if (p.studentId !== "teacher") throw new ToolError("Only the teacher's own posts can be changed: that one is a student's. Nothing was changed.");
        await op(ctx, c.id, { op: "editPost", postId: p.id, studentId: "teacher", text });
        return `Changed your post. ${link(ctx, c)}`;
      }
      if (m.type !== "wall") throw new ToolError(`“${m.title}” isn't a discussion with posts: on a page classmates give feedback on, answer a student in their thread with give_feedback. Nothing was posted.`);
      if (typeof a.reply_to_post === "string") {
        const p = postOf(a.reply_to_post);
        if (a.reply_to && !(p.comments ?? []).some((r) => r.id === a.reply_to)) throw new ToolError("No such reply under that post (get_discussion gives reply_id). Nothing was posted.");
        await op(ctx, c.id, { op: "comment", postId: p.id, who: "teacher", text, ...(typeof a.reply_to === "string" ? { replyTo: a.reply_to } : {}) });
        return `Replied under ${p.studentId === "teacher" ? "your post" : `${studentName(c, p.studentId)}'s post`} on “${m.title}”. ${link(ctx, c)}`;
      }
      await op(ctx, c.id, { op: "addPost", moduleId: m.id, studentId: "teacher", text, ...(typeof a.section === "string" ? { section: a.section } : {}), ...(typeof a.group_id === "string" ? { groupId: a.group_id } : {}) });
      const mine = (db().posts[c.id] ?? []).filter((p) => p.moduleId === m.id && p.studentId === "teacher").at(-1);
      return `Posted on “${m.title}” as the teacher${mine ? ` (post_id ${mine.id})` : ""}. ${link(ctx, c)}`;
    },
  },
  {
    name: "wire_cards", title: "Draw or cut a line between cards", annotations: { ...change, title: "Draw or cut a line between cards" },
    description: "A card tree's lines, one at a time, as a teacher drags them on the map: an answer of a quiz or poll deals a card (a card later in the same lesson, or a later lesson or week by its id), several cards, or none (to: [] cuts the line); a bundle's score band deals a card (band_min: the band's lowest score, 0–100). Only that line changes: the card's questions and its other lines stay as they are. Students who already answered keep what they were dealt.",
    inputSchema: obj({ ...COURSE_ID, card_id: { type: "string", description: "the quiz, poll or bundle the line starts from" }, question: { type: "integer", description: "which question (from 1; left out: the first with options)" }, option: { type: "integer", description: "which answer (from 1)" }, band_min: { type: "integer", description: "a bundle: the score band's lowest score (0–100); a new band is made if there's none from there" }, to: { type: "array", items: { type: "string" }, description: "card, lesson or week ids the line goes to; [] cuts it" } }, ["course_id", "card_id", "to"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { l, m } = cardFor(c, a.card_id);
      const to = (Array.isArray(a.to) ? a.to : []).filter((x): x is string => typeof x === "string" && !!x);
      const units = unitsIn(c.weeks);
      const where = lessonsOf(c.weeks);
      const li = where.findIndex((x) => x.id === l.id);
      const title = (id: string) => l.modules.find((x) => x.id === id)?.title ?? units.get(id)?.title ?? id;
      for (const id of to) {
        if (id === m.id) throw new ToolError("A card can't deal itself. Nothing was changed.");
        const card = l.modules.find((x) => x.id === id);
        const unit = units.get(id);
        if (!card && !unit) throw new ToolError(`“${id}” isn't a card in this lesson (“${l.title}”) or a lesson or week of this course. Nothing was changed.`);
        if (unit?.kind === "lesson" && where.findIndex((x) => x.id === id) <= li) throw new ToolError(`“${unit.title}” isn't later than this lesson: a line goes on to a later lesson or week. Nothing was changed.`);
      }
      let next: Module;
      let said: string;
      if (m.type === "group" || a.band_min !== undefined) {
        if (m.type !== "group") throw new ToolError(`“${m.title}” isn't a bundle: score bands are a bundle's. For a quiz, give question and option. Nothing was changed.`);
        if (to.length > 1) throw new ToolError("A score band deals one card (or none). Nothing was changed.");
        const min = Math.max(0, Math.min(100, Math.round(Number(a.band_min ?? 0))));
        const bands = [...(m.bands ?? [])];
        const at = bands.findIndex((b) => b.min === min);
        if (at >= 0) bands[at] = { min, next: to[0] ?? null };
        else bands.push({ min, next: to[0] ?? null });
        bands.sort((x, y) => x.min - y.min);
        next = { ...m, bands };
        said = to.length ? `scoring ${min}+ on “${m.title}” now deals “${title(to[0])}”` : `scoring ${min}+ on “${m.title}” now deals nothing`;
      } else {
        const qs = m.questions ?? [];
        const qi = a.question !== undefined ? Number(a.question) - 1 : qs.findIndex((q) => (q.options ?? []).length > 0);
        const q = qs[qi];
        if (!q || !(q.options ?? []).length) throw new ToolError(`“${m.title}” has no question ${a.question ?? ""} with answers to deal from (its questions: ${qs.length}). Nothing was changed.`);
        const oi = Number(a.option) - 1;
        if (!(oi >= 0 && oi < q.options.length)) throw new ToolError(`Question ${qi + 1} has answers 1 to ${q.options.length}: give option. Nothing was changed.`);
        const deals = q.options.map((_, i) => q.next?.[i] ?? null);
        deals[oi] = to.length === 0 ? null : to.length === 1 ? to[0] : to;
        next = { ...m, questions: qs.map((x, k): Question => (k === qi ? { ...x, next: deals } : x)) };
        said = to.length ? `answering “${q.options[oi]}” on “${m.title}” now deals ${to.map((id) => `“${title(id)}”`).join(", ")}` : `answering “${q.options[oi]}” on “${m.title}” now deals nothing (the line is cut)`;
      }
      await saveLesson(ctx, c, { ...l, modules: l.modules.map((x) => (x.id === m.id ? next : x)) }, l);
      return `Done: ${said}. ${link(ctx, c)}`;
    },
  },
  {
    name: "edit_feedback", title: "Change or take back feedback", annotations: { ...reachesStudents, title: "Change or take back feedback" },
    description: "Change feedback already sent to a student on a card: its words (text), its verdict (good or revise: revise puts the card back in their hand, good finishes it again) or its grade; or take it back (remove: true: the latest feedback goes, with its grade, and a request to revise is undone). round: \"current\" (the latest) or an earlier round's number (get_work gives each; an earlier round's words can be changed or taken back). The student sees the change; a reply in a discussion thread changes with it. To send new feedback, use give_feedback.",
    inputSchema: obj({ ...COURSE_ID, student_id: { type: "string" }, card_id: { type: "string" }, round: { type: "string", description: "\"current\", or an earlier round's number" }, text: { type: "string" }, verdict: { type: "string", enum: ["good", "revise"] }, grade: { type: ["number", "null"], description: "The latest feedback's grade, in the card's terms (null: none)" }, remove: { type: "boolean" } }, ["course_id", "student_id", "card_id", "round"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const { m } = cardFor(c, a.card_id);
      if (!c.students.some((s) => s.id === a.student_id)) throw new ToolError("No such student in this course (list_students).");
      if (anonFollowUps(c).has(m.id)) throw new ToolError(ANON_CARD);
      const p = db().progress[c.id]?.[String(a.student_id)]?.[m.id];
      const text = typeof a.text === "string" ? a.text.trim() : "";
      const name = studentName(c, String(a.student_id));
      if (String(a.round) === "current") {
        if (!p?.review) throw new ToolError(`${name} has no feedback on “${m.title}” yet: send it with give_feedback.`);
        const was = p.review;
        if (a.remove === true) {
          // (The Students tab's Delete on the latest feedback: it goes, for everyone it was sent to on a group's page.)
          await op(ctx, c.id, { op: "review", studentId: a.student_id, moduleId: m.id, clear: true });
          return `Took back your feedback to ${name} on “${m.title}”${was.grade !== undefined ? " (and its grade)" : ""}${was.verdict === "revise" ? "; the request to revise is undone, so the card is finished again for them" : ""}. ${link(ctx, c)}`;
        }
        const verdict = a.verdict === "good" || a.verdict === "revise" ? a.verdict : was.verdict;
        if (!text && verdict === was.verdict && a.grade === undefined) throw new ToolError("Give what changes: text, verdict or grade. Nothing was changed.");
        if (a.grade !== undefined && a.grade !== null && !m.grade) throw new ToolError("That card isn't graded: leave out grade. Nothing was changed.");
        // (The site rebuilds the feedback from what's sent: its grade, levels and links go along unless changed, so a
        // change of words never drops them.)
        const grade = a.grade === null ? undefined : a.grade !== undefined ? a.grade : was.grade;
        await op(ctx, c.id, { op: "review", studentId: a.student_id, moduleId: m.id, verdict, text: text || was.text, edit: was.at, ...(grade !== undefined ? { grade } : {}), ...(was.levels ? { levels: was.levels } : {}), ...(was.attachments?.length ? { attachments: was.attachments } : {}) });
        const flip = verdict !== was.verdict ? (verdict === "revise" ? " It now asks them to revise: the card is back in their hand." : " It now approves the work: the card is finished again for them.") : "";
        return `Changed your feedback to ${name} on “${m.title}”${a.grade !== undefined ? ` (grade ${grade ?? "taken off"})` : ""}.${flip} ${link(ctx, c)}`;
      }
      const at = Number(a.round);
      if (!p?.earlier?.some((r) => r.at === at)) throw new ToolError(`No earlier round ${String(a.round)} for ${name} on “${m.title}” (get_work gives each round). Nothing was changed.`);
      if (a.remove !== true && !text) throw new ToolError("Give the new words (text), or remove: true. Nothing was changed.");
      await op(ctx, c.id, { op: "editEarlier", studentId: a.student_id, moduleId: m.id, at, ...(a.remove === true ? { remove: true } : { text }) });
      return `${a.remove === true ? "Took back" : "Changed"} the earlier feedback to ${name} on “${m.title}”. ${link(ctx, c)}`;
    },
  },
  {
    name: "set_todays_lesson", title: "Make a lesson today's", annotations: { ...change, title: "Make a lesson today's" },
    description: "Make a lesson the class's lesson for today (Make it today's lesson on the map): it's what students see first on their board.",
    inputSchema: obj({ ...COURSE_ID, lesson_id: { type: "string" } }, ["course_id", "lesson_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      const l = lessonsOf(c.weeks).find((x) => x.id === a.lesson_id);
      if (!l) throw new ToolError("No such lesson in this course (get_course gives lesson ids).");
      await op(ctx, c.id, { op: "setCurrentLesson", lessonId: l.id });
      return `“${l.title}” is today's lesson. ${link(ctx, c)}`;
    },
  },
  {
    name: "note_on_recording", title: "A note at a moment of a recording", annotations: { ...reachesStudents, title: "A note at a moment of a recording" },
    description: "A note pinned to a moment of a student's audio or video (attachment_id from get_work; at: seconds from the start), as the teacher, shown on the recording's timeline; or take one of yours back (remove_note_id).",
    inputSchema: obj({ ...COURSE_ID, attachment_id: { type: "string" }, at: { type: "number" }, text: { type: "string" }, remove_note_id: { type: "string" } }, ["course_id", "attachment_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id, true);
      if (typeof a.remove_note_id === "string") { await op(ctx, c.id, { op: "removeMark", id: a.remove_note_id }); return `Took the note back. ${link(ctx, c)}`; }
      const text = typeof a.text === "string" ? a.text.trim() : "";
      const sec = Number(a.at);
      if (!text || !(sec >= 0)) throw new ToolError("Give at (seconds from the start) and text. Nothing was added.");
      const r = await op(ctx, c.id, { op: "addMark", attachmentId: String(a.attachment_id), sec, text });
      const id = (r.mark as { id?: string } | undefined)?.id;
      return `Added a note at ${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}${id ? ` (note id ${id})` : ""}. ${link(ctx, c)}`;
    },
  },
  {
    name: "course_file", title: "The course as a file", annotations: { ...ro, title: "The course as a file" },
    description: "The course as a file, to take to Canvas, Moodle, Blackboard, Brightspace or Schoology (an IMS Common Cartridge) or to keep as a Questhand course file (to start another course from: New course → From a course file): download links. Nothing about students goes in either. Give the teacher the link. A small course's Common Cartridge downloads at once; a big one packs in the background (the link says so) and its download link comes to the teacher's Inbox when it's ready; over 2 GB of video the link asks whether to pack the videos in or link to them.",
    inputSchema: obj({ ...COURSE_ID }, ["course_id"]),
    async run(a, ctx) {
      const c = courseFor(ctx, a.course_id);
      return `Questhand course file: ${ctx.origin}/api/course/${c.id}/file\nCommon Cartridge (Canvas, Moodle…): ${ctx.origin}/api/course/${c.id}/export`;
    },
  },
  {
    name: "send_to_person", title: "Send to someone on Questhand", annotations: { ...reachesStudents, title: "Send to someone on Questhand" },
    description: "Write to someone on Questhand who isn't in one of the teacher's classes (a colleague), by their email: a message, a saved card from the Library sealed in a pack for them to open and keep (library_card_id), or a template as a gift box (template_id; list_library gives both ids). It arrives in their Inbox. For a course's students use message_students; for a co-teacher on a course, share_course.",
    inputSchema: obj({ to: { type: "string", description: "their email" }, text: { type: "string" }, library_card_id: { type: "string" }, template_id: { type: "string" } }, ["to"]),
    async run(a, ctx) {
      const email = String(a.to ?? "").trim().toLowerCase();
      const them = Object.values(db().users).find((u) => (u as { email?: string }).email?.toLowerCase() === email) as { id: string; name?: string } | undefined;
      if (!them) throw new ToolError(`No one on Questhand has the email ${email}. (Someone new joins a course with invite_students, or a course with share_course.)`);
      const text = typeof a.text === "string" ? a.text.trim() : "";
      if (typeof a.library_card_id === "string") {
        await call(ctx, inboxPOST, "/api/inbox", "POST", { person: them.id, action: "pack", card: a.library_card_id, text });
        return `Sent ${them.name ?? email} a card in a pack${text ? " with your note" : ""}. It's in their Inbox.`;
      }
      if (typeof a.template_id === "string") {
        const sh = await call(ctx, templatesPOST, "/api/templates", "POST", { action: "share", id: a.template_id });
        await call(ctx, inboxPOST, "/api/inbox", "POST", { person: them.id, action: "send", share: sh.share, text });
        return `Sent ${them.name ?? email} the template as a gift box. It's in their Inbox.`;
      }
      if (!text) throw new ToolError("Write the message (text), or give a library_card_id or template_id to send. Nothing was sent.");
      await call(ctx, inboxPOST, "/api/inbox", "POST", { person: them.id, action: "send", text });
      return `Sent ${them.name ?? email} your message. It's in their Inbox.`;
    },
  },
  {
    name: "edit_library_card", title: "Change a card in the Library", annotations: { ...change, title: "Change a card in the Library" },
    description: "Change a single saved card in the teacher's Library (list_library gives its id): give the whole card as it should be now, as add_cards takes one. Copies already put in courses stay as they are.",
    inputSchema: obj({ library_card_id: { type: "string" }, card: { type: "object", description: "the whole card, as add_cards takes" }, name: { type: "string" } }, ["library_card_id", "card"]),
    async run(a, ctx) {
      const saved = (ctx.user.cards ?? []).find((x) => x.id === a.library_card_id);
      if (!saved) throw new ToolError("No such card in the Library (list_library gives ids).");
      if (saved.set) throw new ToolError(`“${saved.name}” is a set of cards: change it in a course and save it again (save_to_library). Nothing was changed.`);
      const [m] = cardsIn([a.card], "card");
      if (!m) throw new ToolError("Give the card as add_cards takes one.");
      await call(ctx, libraryPUT, "/api/library", "PUT", { id: saved.id, module: m, ...(typeof a.name === "string" && a.name.trim() ? { name: a.name.trim() } : {}) });
      return `Changed “${saved.name}” in the Library. ${ctx.origin}/library`;
    },
  },
];
