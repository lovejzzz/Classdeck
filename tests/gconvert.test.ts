// Make it a card's reading of Google files (saved copies in tests/fixtures/gconvert), its formulas, and putting a file's
// parts into a card and taking them out again.
import { readFileSync } from "fs";
import { docToMarkdown, formFromApi, formToParts, sheetToParts, slidesFromApi, slidesToCards } from "../lib/gconvert";
import { evaluate, knownFormula, shiftFormula } from "../lib/formula";
import { applyConverted, undoConverted } from "../lib/gapply";
import { blocks, computed } from "../lib/markdown";
import { newCard } from "../lib/kinds";
export {};
let pass = 0, fail = 0;
const ok = (c: boolean, what: string, d?: unknown) => { if (c) pass++; else { fail++; console.log("✗", what, d === undefined ? "" : JSON.stringify(d).slice(0, 300)); } };
const F = new URL("./fixtures/gconvert/", import.meta.url).pathname;

// Formulas.
const g = evaluate([["A", "B", "C"], ["3", "7.5", "=B2-A2"], ["=AVERAGE(A2:B2)", '=IF(C2>4,"big","small")', "=1/0"], ["=A4", "=SUM(A2:B2)*2", "=ROUND(5.25,1)"]]);
ok(g[1][2] === "4.5" && g[2][0] === "5.25" && g[2][1] === "big" && g[2][2] === "#DIV/0!" && g[3][0] === "#CYCLE!" && g[3][1] === "21" && g[3][2] === "5.3", "formulas work out", g);
ok(shiftFormula("C3-B3+$A$1", 2, 1) === "D5-C5+$A$1", "a shared formula moves");
ok(knownFormula("=AVERAGE(B3:B5)") && !knownFormula("=VLOOKUP(A1,B:C,2)"), "knows which formulas it can work out");
const t = blocks("{table m=0.0.1.2 f=1.0.d9ecd4}\n| T | |\n|---|---|\n| 2 | =A2*3 |\n\nWords[^1].\n\n[^1]: A note.");
const tb = t.find((b) => b.k === "table") as Extract<ReturnType<typeof blocks>[number], { k: "table" }>;
ok(computed(tb).rows[0][1] === "6" && tb.shape?.m?.[0].cs === 2 && tb.shape?.f?.[0].color === "d9ecd4", "a table's formulas, merged cells, colours", tb.shape);
ok(t.at(-1)?.k === "notes", "footnotes at the end");

// A Doc.
const d = docToMarkdown(readFileSync(F + "doc.html", "utf8"));
ok(/^# Photosynthesis/.test(d.md) && /\*\*light\*\*/.test(d.md) && /\*water\*/.test(d.md) && /\[more here\]\(https:\/\/en\.wikipedia/.test(d.md), "doc: headings, bold, italic, real links", d.md.slice(0, 200));
ok(/- Water, from the roots\n {2}- through the xylem/.test(d.md) && /1\. Look at the leaf\./.test(d.md), "doc: lists, nested", d.md);
ok(d.images.length === 1, "doc: its picture");
// A Form.
const f = formToParts(readFileSync(F + "form.html", "utf8"));
ok(f.questions?.length === 10 && f.cards?.length === 1 && f.cards[0].questions?.length === 2, "form: questions and its second section", f.questions?.length);
ok(f.questions!.some((q) => q.scale?.low === "Not sure") && f.questions!.filter((q) => q.grid).length === 4 && f.questions!.some((q) => q.input === undefined && q.collect), "form: scale, grids, open ones collected");
// A Sheet.
const s = sheetToParts(readFileSync(F + "sheet.xlsx"));
ok(/=C4-B4/.test(s.body) && /=ROUND\(AVERAGE\(C3:C5\),1\)/.test(s.body) && /m=0\.0\.1\.4/.test(s.body) && /\[chart: bar\]/.test(s.body) && /### Notes/.test(s.body), "sheet: formulas (shared ones too), merge, chart, tabs", s.body.slice(0, 300));
// Slides.
const sl = slidesToCards(readFileSync(F + "slides-embed.html", "utf8"), readFileSync(F + "slides.pptx"));
ok(sl.cards.length === 4 && sl.cards[1].notes === "Ask two students to read theirs out." && /youtube/.test(sl.cards[2].videos[0] ?? "") && /- Keep it short\./.test(sl.cards[1].body), "slides: cards, notes, video, words", sl.cards.map((c) => c.title));

// Into a card, and out again.
const card = { ...newCard("content"), title: "New Content card", body: "Mine.", attachments: [{ id: "a-1", kind: "link" as const, url: "https://docs.google.com/forms/d/e/x/viewform", name: "Quiz" }] };
const a = applyConverted(card, card.attachments[0], { kind: "form", title: "T", body: "From the form.", images: [], questions: f.questions, cards: f.cards!.map((c) => ({ ...c, images: [] })), lost: ["x"] });
ok(a.card.kind === "choice" && a.card.questions?.length === 10 && a.card.body === "Mine.\n\nFrom the form." && a.card.title === "Quiz" && a.add.length === 1, "applied: a Choices card, its words after mine, a card beside it");
const u = undoConverted({ ...a.card, title: "Quiz" }, "a-1");
ok(u.card.kind === "content" && !u.card.questions?.length && u.card.body === "Mine." && u.remove.length === 1 && !u.card.madeFrom, "undone: back as it was", u.card);
const page = { ...newCard("answer"), title: "P", attachments: [{ id: "a-2", kind: "link" as const, url: "x" }] };
const pa = applyConverted(page, page.attachments[0], { kind: "form", title: "F", body: "", images: [], questions: f.questions, lost: [] });
ok(pa.card.kind === "answer" && pa.add.length === 1 && pa.add[0].kind === "choice", "a Page given a Form: the Form is a card beside it");
// Through Google's APIs (a private file): a quiz's right answers come too.
const fa = formFromApi({ info: { title: "Quiz", description: "Go." }, settings: { quizSettings: { isQuiz: true } }, items: [
  { title: "Which gas?", questionItem: { question: { required: true, choiceQuestion: { type: "RADIO", options: [{ value: "O2" }, { value: "CO2" }] }, grading: { pointValue: 1, correctAnswers: { answers: [{ value: "CO2" }] }, whenRight: { text: "Plants take it in." } } } } },
  { title: "Which need?", questionItem: { question: { choiceQuestion: { type: "CHECKBOX", options: [{ value: "Light" }, { value: "Sugar" }, { value: "Water" }] }, grading: { correctAnswers: { answers: [{ value: "Light" }, { value: "Water" }] } } } } },
  { title: "Capital of France?", questionItem: { question: { textQuestion: {}, grading: { correctAnswers: { answers: [{ value: "Paris" }] } } } } },
  { title: "Why?", questionItem: { question: { textQuestion: { paragraph: true } } } },
  { title: "Sure?", questionItem: { question: { scaleQuestion: { low: 1, high: 4, lowLabel: "No", highLabel: "Yes" } } } },
  { title: "Rate", questionGroupItem: { questions: [{ rowQuestion: { title: "A" } }, { required: true, rowQuestion: { title: "B" } }], grid: { columns: { type: "CHECKBOX", options: [{ value: "x" }, { value: "y" }] } } } },
  { title: "Part 2", pageBreakItem: {} },
  { title: "When?", questionItem: { question: { dateQuestion: {} } } },
] });
const fq = fa.questions ?? [];
ok(fq[0].answer === 1 && fq[0].explain === "Plants take it in." && !fq[0].optional, "api form: one right answer, why, required");
ok(JSON.stringify(fq[1].answerSet) === "[0,2]" && fq[1].kind === "multi", "api form: several right answers");
ok(fq[2].kind === "short" && fq[2].accept?.[0] === "Paris" && fq[3].kind === "open" && fq[3].collect === true, "api form: a short answer that marks itself; a paragraph collected");
ok(fq[4].options.join() === "1,2,3,4" && fq[4].scale?.low === "No" && fq.filter((q) => q.grid === "Rate").length === 2 && fq[6]?.optional === undefined, "api form: scale, grid rows");
ok(fa.cards?.[0].title === "Part 2" && fa.cards[0].questions?.[0].input === "date", "api form: its second part");
const sa = slidesFromApi({ slides: [{ objectId: "p1", pageElements: [{ objectId: "t", shape: { placeholder: { type: "TITLE" }, text: { textElements: [{ paragraphMarker: {} }, { textRun: { content: "Claim\n" } }] } } }, { objectId: "b", shape: { placeholder: { type: "BODY" }, text: { textElements: [{ paragraphMarker: { bullet: {} } }, { textRun: { content: "One\n" } }, { paragraphMarker: { bullet: { nestingLevel: 1 } } }, { textRun: { content: "Two\n" } }] } } }, { video: { source: "YOUTUBE", id: "abcdefghijk" } }], slideProperties: { notesPage: { notesProperties: { speakerNotesObjectId: "n" }, pageElements: [{ objectId: "n", shape: { text: { textElements: [{ paragraphMarker: {} }, { textRun: { content: "Say hi\n" } }] } } }] } } }] });
ok(sa.cards[0].title === "Claim" && sa.cards[0].body === "- One\n  - Two" && sa.cards[0].notes === "Say hi" && /abcdefghijk/.test(sa.cards[0].videos[0]), "api slides: title, bullets, notes, video", sa.cards[0]);
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
