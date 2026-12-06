// Olive v0.2 (S4): checking a student's references, never wrongly. Plays back tests/research/refs (recorded once with
// --record, real Crossref and OpenAlex). Accepted: made-up references all "not found"; real but hard-to-find ones (a
// Chinese journal, a book chapter, before 1980, a government report) never said to be false; none of the words
// "fabricated", "fake", "cheat" anywhere.
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/research-refs.test.ts [--record])
import path from "node:path";
const rec = path.join(path.dirname(new URL(import.meta.url).pathname), "research", "refs");
if (process.argv.includes("--record")) process.env.QH_RESEARCH_RECORD = rec; else process.env.QH_RESEARCH_REPLAY = rec;

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 900)}`); };

const work = `My essay about memory.

Quizzing helps people remember things better than reading again.

References
Roediger, H. L., & Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. Psychological Science, 17(3), 249–255.
Agarwal, P. K., Nunes, L. D., & Blunt, J. R. (2021). Retrieval practice consistently benefits student learning: A systematic review of applied research in schools and classrooms. Educational Psychology Review, 33, 1409–1453.
Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2012). Improving students' learning with effective learning techniques. Psychological Science in the Public Interest, 14(1), 4–58.
Hartwell, M. & Okonkwo, B. (2019). Quantum spelling: How magnetic fields in classrooms boost vocabulary retention. Journal of Advanced Pedagogical Physics, 12(4), 88–104.
Lindqvist, S. (2021). The seven-minute memory palace for grade four learners. International Review of Rapid Cognition, 3, 1–19.
Okafor, T., Bellweather, R., & Stone, J. (2017). Chewing gum and arithmetic fluency: A randomized trial in 300 schools. Childhood Learning Letters, 9, 214–230.
Ebbinghaus, H. (1885). Über das Gedächtnis: Untersuchungen zur experimentellen Psychologie. Duncker & Humblot.
National Reading Panel. (2000). Teaching children to read: An evidence-based assessment of the scientific research literature on reading and its implications for reading instruction. National Institute of Child Health and Human Development.
王小明. (2015). 小学数学课堂中的提问策略研究. 课程·教材·教法, 35(4), 45–50.
Bjork, R. A. (1994). Memory and metamemory considerations in the training of human beings. In J. Metcalfe & A. Shimamura (Eds.), Metacognition: Knowing about knowing (pp. 185–205). MIT Press.
Bloom, B. S. (1956). Taxonomy of educational objectives: The classification of educational goals. Longmans, Green.
`;

async function main() {
  const { checkReferences, referencesIn } = await import("../lib/research/refs");
  const lines = referencesIn(work);
  check("the reference lines are found (under References, the essay left out)", lines.length === 11 && !lines.some((l) => /essay|Quizzing helps/.test(l)), lines);
  const got = await checkReferences(work);
  const by = (k: string) => got.find((g) => g.line.includes(k))!;
  check("a well-known paper: found", by("Roediger").outcome === "found" && !!by("Roediger").link, by("Roediger"));
  check("the year off by one is let pass; a wrong year is a difference, said", by("Dunlosky").outcome === "found" || /year/.test(by("Dunlosky").note), by("Dunlosky"));
  for (const k of ["Hartwell", "Lindqvist", "Okafor"]) check(`made up: “${k}…” not found`, by(k).outcome === "not_found", by(k));
  for (const k of ["Ebbinghaus", "National Reading Panel", "王小明", "Bjork", "Bloom"]) check(`real but hard to find (${k}): never said to be false`, by(k).outcome !== "not_found" || /doesn't mean it isn't real/.test(by(k).note), by(k));
  check("a near title with another first author and year isn't called a difference (it's another work)", !got.some((g) => g.outcome === "differs" && /year/.test(g.note) && /first author/.test(g.note)), got.filter((g) => g.outcome === "differs"));
  check("no word of blame, anywhere", !/fabricat|fake|cheat|forg(?:ed|ery)|made[- ]up|plagiar/i.test(JSON.stringify(got)), got.map((g) => g.note));
  console.log(got.map((g) => `    ${g.outcome.padEnd(9)} ${g.line.slice(0, 50)} — ${g.note.slice(0, 90)}`).join("\n"));
  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n  ✗ ${failures.join("\n  ✗ ")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
