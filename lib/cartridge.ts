// A course as an IMS Common Cartridge 1.3 package, for Canvas, Moodle, Blackboard, Brightspace and Schoology.
// Each week is a module; inside it each lesson is a heading, and each card is the thing it is in an LMS:
//   a Content card → a page (or a web link, when it's only a link)
//   a Page students make → an assignment (Instructure's assignment extension, which Canvas and Brightspace read)
//   a discussion (a Page classmates post on, or an old wall) → a discussion topic
//   a Choices card → a quiz (QTI 1.2, as Common Cartridge has it): one answer, several, a typed answer, an essay
// Uploaded files go into the package (nothing points back to Questhand), and the Questhand course file goes in too,
// to bring the course back into Questhand whole. What an LMS has no place for is said on a page at the start.
// The plan (what goes in, and which uploads) is worked out first, all at once; the uploads' bytes are streamed into
// the zip afterwards (lib/cartridgejobs.ts), so a course full of video never sits in memory.
import { blocks, inline, type Inline } from "./markdown";
import { unstyled } from "./fonts";
import { marked } from "./numbers";
import { faceMeta, isPoll, kindOf, openPage, sharedDoc, unfinished } from "./kinds";
import { asked } from "./grading";
import type { Attachment, Course, Lesson, Module, Question, Week } from "./types";

// (Control characters, as in text pasted from Word, aren't allowed in XML: dropped.)
// eslint-disable-next-line no-control-regex
const esc = (s: string) => String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A file uploaded to Questhand (its address is /api/upload/<name>): its name, else null. */
const uploadName = (url: string) => url.match(/^(?:https?:\/\/[^/]+)?\/api\/upload\/([a-z0-9]+\.[a-z0-9]{1,5})(?:\?.*)?$/)?.[1] ?? null;

/** Questhand's card text (markdown with fonts and tables) as HTML for an LMS page. */
export function textHtml(src: string, link: (url: string) => string = (u) => u): string {
  const span = (list: Inline[]) => list.map((x) => {
    let h = esc(x.t);
    if (x.code) h = `<code>${h}</code>`;
    if (x.b) h = `<strong>${h}</strong>`;
    if (x.i) h = `<em>${h}</em>`;
    if (x.s) h = `<s>${h}</s>`;
    if (x.href) h = `<a href="${esc(link(x.href))}">${h}</a>`;
    return h;
  }).join("");
  const line = (s: string) => span(inline(s));
  return blocks(unstyled(src ?? "")).map((b) => {
    switch (b.k) {
      case "p": return `<p>${b.lines.map(line).join("<br>")}</p>`;
      case "h": return `<h${b.level + 1}>${line(b.text)}</h${b.level + 1}>`;
      case "ul": case "ol": return `<${b.k}>${b.items.map((i) => `<li>${line(i.t)}</li>`).join("")}</${b.k}>`;
      case "quote": return `<blockquote>${b.lines.map(line).join("<br>")}</blockquote>`;
      case "hr": return "<hr>";
      case "notes": return `<ol>${b.items.map((i) => `<li>${line(i.text)}</li>`).join("")}</ol>`;
      case "code": return `<pre><code>${esc(b.text)}</code></pre>`;
      case "table": return `<table border="1" cellpadding="6" style="border-collapse:collapse"><thead><tr>${b.head.map((c) => `<th>${line(c)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${line(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      case "chart": return `<table border="1" cellpadding="6" style="border-collapse:collapse"><tr>${b.table.head.map((c) => `<th>${line(c)}</th>`).join("")}</tr>${b.table.rows.map((r) => `<tr>${r.map((c) => `<td>${line(c)}</td>`).join("")}</tr>`).join("")}</table>`;
    }
  }).join("\n");
}

type Out = { name: string; data: Buffer | string };
type Res = { id: string; xml: string };

/** What happens to a card in an LMS. */
export type CardRole = "page" | "link" | "assignment" | "discussion" | "quiz" | "skip";
export function roleOf(m: Module): CardRole {
  if (unfinished(m)) return "skip";
  const k = kindOf(m);
  if (k === "group") return "skip";
  if (k === "content") {
    const att = m.attachments ?? [];
    return !(m.body ?? "").trim() && att.length === 1 && att[0].kind === "link" ? "link" : "page";
  }
  if (k === "discussion" || m.type === "wall" || openPage(m)) return "discussion";
  if (k === "choice") return asked(m).length ? "quiz" : "page";
  return "assignment";
}

const QTI_NS = "http://www.imsglobal.org/xsd/ims_qtiasiv1p2";
const meta = (pairs: [string, string][]) => `<itemmetadata><qtimetadata>${pairs.map(([k, v]) => `<qtimetadatafield><fieldlabel>${k}</fieldlabel><fieldentry>${esc(v)}</fieldentry></qtimetadatafield>`).join("")}</qtimetadata></itemmetadata>`;
const mat = (html: string) => `<material><mattext texttype="text/html">${esc(html)}</mattext></material>`;

/** One question as a QTI item. A question an LMS has no kind for (put in order) is an essay saying so. */
function qtiItem(q: Question, n: number, poll: boolean): string {
  const id = `q_${n}_${q.id.replace(/[^\w-]/g, "")}`;
  const text = textHtml(q.text || `Question ${n}`);
  const fb = q.explain ? `<itemfeedback ident="general_fb"><flow_mat>${mat(textHtml(q.explain))}</flow_mat></itemfeedback>` : "";
  const general = q.explain ? `<respcondition continue="Yes"><conditionvar><other/></conditionvar><displayfeedback feedbacktype="Response" linkrefid="general_fb"/></respcondition>` : "";
  const essay = (extra = "") => `<item ident="${id}" title="Question ${n}">${meta([["cc_profile", "cc.essay.v0p1"], ["qmd_computerscored", "No"]])}<presentation>${mat(text + extra)}<response_str ident="r_${id}" rcardinality="Single"><render_fib><response_label ident="answer"/></render_fib></response_str></presentation>${fb}</item>`;
  const options = q.options.map((o, i) => `<response_label ident="o${i}">${mat(textHtml(o))}</response_label>`).join("");
  if (q.kind === "open" || q.input) return essay();
  if (q.kind === "order") return essay(`<p><em>Put these in order:</em></p><ol>${q.options.map((o) => `<li>${esc(o)}</li>`).join("")}</ol><p><em>(Write the order. In Questhand this was a “put in order” question.)</em></p>`);
  if (q.kind === "short") {
    const ok = (q.accept ?? []).map((a) => `<varequal respident="r_${id}" case="No">${esc(a)}</varequal>`).join("");
    return `<item ident="${id}" title="Question ${n}">${meta([["cc_profile", "cc.fib.v0p1"], ["qmd_computerscored", "Yes"]])}<presentation>${mat(text)}<response_str ident="r_${id}" rcardinality="Single"><render_fib><response_label ident="answer"/></render_fib></response_str></presentation>
<resprocessing><outcomes><decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/></outcomes>${general}${ok ? `<respcondition continue="No"><conditionvar>${ok.includes("</varequal><varequal") ? `<or>${ok}</or>` : ok}</conditionvar><setvar action="Set" varname="SCORE">100</setvar></respcondition>` : ""}</resprocessing>${fb}</item>`;
  }
  const multi = q.kind === "multi";
  const right = poll || q.poll ? [] : multi ? q.answerSet ?? [] : q.answer !== undefined ? [q.answer] : [];
  const cond = multi
    ? `<and>${q.options.map((_, i) => (right.includes(i) ? `<varequal respident="r_${id}">o${i}</varequal>` : `<not><varequal respident="r_${id}">o${i}</varequal></not>`)).join("")}</and>`
    : `<varequal respident="r_${id}">o${right[0]}</varequal>`;
  return `<item ident="${id}" title="Question ${n}">${meta([["cc_profile", multi ? "cc.multiple_response.v0p1" : "cc.multiple_choice.v0p1"], ["cc_weighting", "1"]])}<presentation>${mat(text)}<response_lid ident="r_${id}" rcardinality="${multi ? "Multiple" : "Single"}"><render_choice>${options}</render_choice></response_lid></presentation>
<resprocessing><outcomes><decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/></outcomes>${general}${right.length ? `<respcondition continue="No"><conditionvar>${cond}</conditionvar><setvar action="Set" varname="SCORE">100</setvar></respcondition>` : ""}</resprocessing>${fb}</item>`;
}

export type CartridgeReport = { cards: Record<CardRole, number>; files: number; missingFiles: string[]; /** Uploads left on Questhand on purpose (videos, when the teacher chose to link them). */ linked?: number; notes: string[] };

/** What becomes of an uploaded file: packed in, linked back to Questhand on purpose, or linked because it can't be had. */
export type Fate = "pack" | "link" | "missing";
export type CartridgePlan = { entries: Out[]; /** Uploads to pack, in order (each goes in as web_resources/files/<name>). */ files: string[]; report: CartridgeReport };

/** The uploads a course's package would hold (before anything is read). */
export function uploadsIn(course: Course): string[] {
  const names: string[] = [];
  planCartridge(course, "", (n) => { names.push(n); return "pack"; });
  return names;
}

/**
 * Plan the package. `fate` says what becomes of each uploaded file (missing: then the page links to it on Questhand
 * instead). `courseFile` is the Questhand course file put in alongside. (All at once, nothing awaited: the course as it
 * is this moment, even if the teacher changes it while the files are packed.)
 */
export function planCartridge(course: Course, origin: string, fate: (name: string) => Fate, courseFile?: unknown): CartridgePlan {
  const out: Out[] = [];
  const res: Res[] = [];
  const report: CartridgeReport = { cards: { page: 0, link: 0, assignment: 0, discussion: 0, quiz: 0, skip: 0 }, files: 0, missingFiles: [], notes: [] };
  const lost = new Set<string>();
  // Files uploaded to Questhand, packed once each.
  const packed = new Map<string, string | null>();
  const files: string[] = [];
  function pack(url: string): string {
    const name = uploadName(url);
    if (!name) return url.startsWith("/") ? origin + url : url;
    if (!packed.has(name)) {
      const f = fate(name);
      if (f === "pack") { files.push(name); report.files++; packed.set(name, `$IMS-CC-FILEBASE$/files/${name}`); }
      else if (f === "link") { report.linked = (report.linked ?? 0) + 1; packed.set(name, null); lost.add("Videos and recordings stay on Questhand, to keep the package small: they play from there."); }
      else { report.missingFiles.push(name); packed.set(name, null); }
    }
    return packed.get(name) ?? origin + `/api/upload/${name}`;
  }
  function mediaHtml(a: Attachment): string {
    const url = esc(pack(a.url)), label = esc(a.name || a.kind);
    if (a.kind === "image") return `<p><img src="${url}" alt="${label}" style="max-width:100%"></p>`;
    if (a.kind === "video" && uploadName(a.url)) return `<p><video controls src="${url}" style="max-width:100%"></video></p><p><a href="${url}">${label}</a></p>`;
    if (a.kind === "audio") return `<p><audio controls src="${url}"></audio></p><p><a href="${url}">${label}</a></p>`;
    return `<p><a href="${url}">${label}</a></p>`;
  }
  /** The card's words, its media, and notes on what Questhand did that the LMS won't. */
  function cardBody(m: Module, extra = ""): string {
    const parts: string[] = [];
    if (m.body?.trim()) parts.push(textHtml(m.body));
    for (const a of m.attachments ?? []) parts.push(mediaHtml(a));
    if (m.start?.trim()) parts.push(`<p><strong>Start from this:</strong></p><div style="border:1px solid #ddd;padding:8px 12px">${textHtml(m.start)}</div>`);
    if (m.due) parts.push(`<p><strong>Due:</strong> ${esc(new Date(m.due + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }))}</p>`);
    if (m.minutes) parts.push(`<p><em>About ${m.minutes} minutes.</em></p>`);
    if (m.audience.kind !== "all") { parts.push(`<p><em>In Questhand this card was for some students only.</em></p>`); lost.add("Cards given to some students only (paths, and cards an answer or a score deals) are in the course for everyone."); }
    if (m.aiFeedback) lost.add("AI feedback on hand-in (Olive): set up feedback in the new LMS.");
    return parts.join("\n") + extra;
  }
  const page = (title: string, html: string) => `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${esc(title)}</title></head><body>\n${html}\n</body></html>`;

  /** One card's resource; returns its id (null when it's left out). */
  function cardResource(m: Module, key: string): string | null {
    const role = roleOf(m);
    report.cards[role]++;
    if (role === "skip") return null;
    const id = `r_${key}`;
    const dir = `cards/${key}`;
    if (role === "link") {
      const a = m.attachments![0];
      const href = `${dir}/link.xml`;
      out.push({ name: href, data: `<?xml version="1.0" encoding="UTF-8"?>\n<webLink xmlns="http://www.imsglobal.org/xsd/imsccv1p3/imswl_v1p3"><title>${esc(m.title)}</title><url href="${esc(pack(a.url))}" target="_blank" windowFeatures=""/></webLink>` });
      res.push({ id, xml: `<resource identifier="${id}" type="imswl_xmlv1p3"><file href="${href}"/></resource>` });
      return id;
    }
    if (role === "page") {
      const href = `web_resources/pages/${key}.html`;
      out.push({ name: href, data: page(m.title, `<h1>${esc(m.title)}</h1>\n${cardBody(m)}`) });
      res.push({ id, xml: `<resource identifier="${id}" type="webcontent" href="${href}"><file href="${href}"/></resource>` });
      return id;
    }
    if (role === "discussion") {
      const href = `${dir}/topic.xml`;
      if (m.peersIn === "group" || m.wall?.byGroup) lost.add("Discussions in groups: turn on group discussions in the new LMS.");
      out.push({ name: href, data: `<?xml version="1.0" encoding="UTF-8"?>\n<topic xmlns="http://www.imsglobal.org/xsd/imsccv1p3/imsdt_v1p3"><title>${esc(m.title)}</title><text texttype="text/html">${esc(cardBody(m))}</text></topic>` });
      res.push({ id, xml: `<resource identifier="${id}" type="imsdt_xmlv1p3"><file href="${href}"/></resource>` });
      return id;
    }
    if (role === "quiz") {
      const poll = isPoll(m);
      if (poll) lost.add(m.signup ? "Sign-ups (a poll that makes groups): it comes as an ungraded quiz; make the groups in the new LMS." : "Polls come as ungraded quizzes; how the class voted isn't shown to students.");
      if (asked(m).some((q) => q.kind === "order")) lost.add("“Put in order” questions come as essay questions (Common Cartridge has no ordering question).");
      if (m.showAt !== "end" && asked(m).length > 1) lost.add("Questions answered one at a time (seeing what's right after each) come as ordinary quizzes.");
      const href = `${dir}/assessment.xml`;
      const items = asked(m).map((q, i) => qtiItem(q, i + 1, poll)).join("\n");
      const intro = cardBody(m);
      out.push({ name: href, data: `<?xml version="1.0" encoding="UTF-8"?>
<questestinterop xmlns="${QTI_NS}"><assessment ident="a_${key}" title="${esc(m.title)}"><qtimetadata>
<qtimetadatafield><fieldlabel>cc_profile</fieldlabel><fieldentry>cc.exam.v0p1</fieldentry></qtimetadatafield>
<qtimetadatafield><fieldlabel>qmd_assessmenttype</fieldlabel><fieldentry>${poll ? "Survey" : "Examination"}</fieldentry></qtimetadatafield>
<qtimetadatafield><fieldlabel>qmd_scoretype</fieldlabel><fieldentry>Percentage</fieldentry></qtimetadatafield>
<qtimetadatafield><fieldlabel>cc_maxattempts</fieldlabel><fieldentry>${m.attempts && m.attempts > 1 ? (m.attempts >= 99 ? "unlimited" : m.attempts) : 1}</fieldentry></qtimetadatafield>
</qtimetadata>${intro.trim() ? `<rubric>${mat(intro)}</rubric>` : ""}<section ident="root_section">
${items}
</section></assessment></questestinterop>` });
      res.push({ id, xml: `<resource identifier="${id}" type="imsqti_xmlv1p2/imscc_xmlv1p3/assessment"><file href="${href}"/></resource>` });
      return id;
    }
    // A Page students make: an assignment. (A page a group or the class writes together is handed in by one of them.)
    const href = `${dir}/assignment.xml`;
    const notes: string[] = [];
    if (sharedDoc(m)) { notes.push(m.writers === "group" ? "Written by each group together: make this a group assignment." : "Written by the whole class together."); lost.add("Pages written together live (by a group or the class) come as ordinary assignments."); }
    if (m.peers === "comment") { notes.push("Classmates give each other feedback: turn on peer review."); lost.add("Feedback from classmates (peer review): turn on peer reviews in the new LMS."); }
    if (m.attempts && m.attempts > 1) notes.push(`Students could hand it in ${m.attempts >= 99 ? "as often as they liked" : `up to ${m.attempts} times`}.`);
    const body = cardBody(m, notes.length ? `<p><em>${notes.map(esc).join(" ")}</em></p>` : "");
    const points = m.grade?.by === "points" ? m.grade.out : m.grade?.by === "percent" ? 100 : undefined;
    out.push({ name: href, data: `<?xml version="1.0" encoding="UTF-8"?>
<assignment xmlns="http://www.imsglobal.org/xsd/imscc_extensions/assignment" identifier="a_${key}">
<title>${esc(m.title)}</title>
<text texttype="text/html">${esc(body)}</text>
<gradable${points !== undefined ? ` points_possible="${points}"` : ""}>${points !== undefined ? "true" : "false"}</gradable>
<submission_formats><format type="text"/><format type="file"/><format type="url"/></submission_formats>
</assignment>` });
    res.push({ id, xml: `<resource identifier="${id}" type="assignment_xmlv1p0"><file href="${href}"/></resource>` });
    return id;
  }

  // The course, in order: weeks → lessons → cards (a bundle's cards together, under its name).
  const org: string[] = [];
  // (The Shelf is the teacher's own, not the course.)
  const weeks: Week[] = marked(course.weeks.filter((w) => !w.shelf));
  let n = 0;
  for (const [wi, w] of weeks.entries()) {
    const lessonItems: string[] = [];
    for (const [li, l] of w.lessons.entries()) {
      const cardItems = lessonItems_(l, `${wi}_${li}`);
      if (cardItems.length) lessonItems.push(`<item identifier="l_${wi}_${li}"><title>${esc(l.title)}</title>${cardItems.join("")}</item>`);
    }
    if (lessonItems.length) org.push(`<item identifier="w_${wi}"><title>${esc(w.title)}</title>${lessonItems.join("")}</item>`);
  }
  function lessonItems_(l: Lesson, key: string): string[] {
    const inBundle = new Set(l.modules.filter((x) => x.type === "group").flatMap((g) => g.members ?? []));
    const items: string[] = [];
    const one = (m: Module): string | null => {
      if (m.type === "group") {
        lost.add("Bundles (cards handed in together, with one score): their cards come one after another.");
        const inner = (m.members ?? []).map((id) => l.modules.find((x) => x.id === id)).filter((x): x is Module => !!x).map(one).filter((x): x is string => !!x);
        return inner.length ? `<item identifier="g_${key}_${++n}"><title>${esc(m.title)}</title>${inner.join("")}</item>` : null;
      }
      const id = cardResource(m, `${key}_${++n}`);
      return id ? `<item identifier="i_${id}" identifierref="${id}"><title>${esc(m.title)}</title></item>` : null;
    };
    for (const m of l.modules) {
      if (inBundle.has(m.id)) continue;
      const x = one(m);
      if (x) items.push(x);
    }
    return items;
  }
  if (course.weeks.some((w) => w.lessons.some((l) => l.modules.some((m) => (m.questions ?? []).some((q) => (q.next ?? []).some(Boolean)) || (m.bands ?? []).some((b) => b.next)))))
    lost.add("Card trees (an answer or a score giving a student their next card): every card is in the course for everyone, in order.");
  if (course.weeks.some((w) => w.lessons.some((l) => l.modules.some((m) => kindOf(m) === "answer"))))
    lost.add("Recording and drawing right on the card: students upload their recording or drawing as a file instead.");
  lost.add("Due dates are written on each card; set them in the new LMS too.");

  // A page at the start: what this is, and what didn't come over.
  const about = `<h1>About this export</h1>
<p>“${esc(course.title)}” from Questhand, as a Common Cartridge: each week is a module, each lesson a heading, and each card a page, an assignment, a discussion or a quiz.</p>
<h2>What works differently here</h2>
<ul>${[...lost].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<p>The whole course, as Questhand keeps it, is in this package too (questhand-course.json): open it in Questhand with New course → From a course file.</p>`;
  out.push({ name: "web_resources/pages/about.html", data: page("About this export", about) });
  res.unshift({ id: "r_about", xml: `<resource identifier="r_about" type="webcontent" href="web_resources/pages/about.html"><file href="web_resources/pages/about.html"/></resource>` });
  org.unshift(`<item identifier="w_about"><title>Start here</title><item identifier="i_about" identifierref="r_about"><title>About this export</title></item></item>`);
  if (courseFile) {
    out.push({ name: "web_resources/questhand-course.json", data: JSON.stringify(courseFile, null, 2) });
    res.push({ id: "r_questhand", xml: `<resource identifier="r_questhand" type="webcontent" href="web_resources/questhand-course.json"><file href="web_resources/questhand-course.json"/></resource>` });
  }
  // Packed files belong to a resource of their own, so the LMS keeps them.
  if (files.length) res.push({ id: "r_files", xml: `<resource identifier="r_files" type="webcontent">${files.map((f) => `<file href="web_resources/files/${f}"/>`).join("")}</resource>` });
  report.notes = [...lost];

  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="questhand_${esc(course.id)}" xmlns="http://www.imsglobal.org/xsd/imsccv1p3/imscp_v1p1" xmlns:lomimscc="http://ltsc.ieee.org/xsd/imsccv1p3/LOM/manifest" xmlns:lom="http://ltsc.ieee.org/xsd/imsccv1p3/LOM/resource" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<metadata><schema>IMS Common Cartridge</schema><schemaversion>1.3.0</schemaversion>
<lomimscc:lom><lomimscc:general><lomimscc:title><lomimscc:string>${esc(course.title)}</lomimscc:string></lomimscc:title></lomimscc:general></lomimscc:lom></metadata>
<organizations><organization identifier="org_1" structure="rooted-hierarchy"><item identifier="root">${org.join("")}</item></organization></organizations>
<resources>${res.map((r) => r.xml).join("")}</resources>
</manifest>`;
  out.unshift({ name: "imsmanifest.xml", data: manifest });
  return { entries: out, files, report };
}

/** (For the export's name in the Settings list.) */
export const cardRoleName = (m: Module) => ({ page: "Page", link: "Link", assignment: "Assignment", discussion: "Discussion", quiz: "Quiz", skip: "Left out" })[roleOf(m)] ?? faceMeta(m).name;
