// The stand-in model for research tests: it tells what it's asked to do from its instructions, and answers the way a
// careless model might (a made-up quote, a number not in its quote, a wrong author, an unsupported claim).
/** A stand-in model that reads what it's asked to do from its instructions. */
export function answer(system: string, text: string): object {
  if (system.startsWith("You plan a literature search")) return { subquestions: ["Does quizzing help memory?"], queries: ["retrieval practice middle school science", "testing effect 7th grade science classroom"], counter: [], where: ["openalex", "crossref", "eric"], audience: "7th grade science" };
  if (system.startsWith("You screen search results")) {
    const ids = [...text.matchAll(/^(\S+) \|/gm)].map((m) => m[1]);
    return { read: ids.filter((id) => /s10648-021-09595-9|acp\.3710|a0021782/.test(id)).concat(ids).slice(0, 4) };
  }
  if (system.startsWith("You read one source")) {
    const body = text.split("<source_text>")[1] ?? "";
    const page = /\[page (\d+)\]/.exec(body)?.[1] ?? "1";
    // Two real sentences from it (long enough to be findable), and one it made up.
    const sentences = body.replace(/\[page \d+\]/g, " ").split(/(?<=[.!?])\s+/).map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length > 60 && x.length < 300 && !/source_text/.test(x));
    return { relevant: sentences.length > 0, design: "study", sample: "students", finding: "Quizzing helped.", fits: "middle school", quotes: [...sentences.slice(0, 2).map((t) => ({ text: t, page: Number(page) })), { text: "Retrieval practice raised scores by exactly 47 points in every classroom studied.", page: 1 }] };
  }
  if (system.startsWith("You write a research brief")) {
    const notes = [...text.matchAll(/^(S\d+): [\s\S]*?quotes:\n((?:\s+- “.*”\n?)+)/gm)].map((m) => ({ label: m[1], quotes: [...m[2].matchAll(/“(.*)”/g)].map((q) => q[1]) }));
    const [a, b] = notes;
    return {
      answer: "Quizzing helps students remember.",
      findings: [
        ...(a ? [{ text: "Students who practised retrieval remembered more.", who: "middle school", cites: [{ note: a.label, quote: a.quotes[0] }] }] : []),
        ...(b ? [{ text: "Another group of students did better after quizzing.", cites: [{ note: b.label, quote: b.quotes[0] }] }] : []),
        ...(a ? [{ text: "Quizzing raised scores by 47 points.", cites: [{ note: a.label, quote: a.quotes[0] }] }] : []),
        ...(a ? [{ text: "Quizzing works, as Smith et al. (2015) showed.", cites: [{ note: a.label, quote: a.quotes[0] }] }] : []),
        ...(a ? [{ text: "A made-up quote supports this.", cites: [{ note: a.label, quote: "This sentence is in no source anywhere at all, made up here." }] }] : []),
        { text: "A source she never read says so.", cites: [{ note: "S99", quote: "Anything." }] },
        ...(a ? [{ text: "Quizzing always works for everyone, everywhere.", cites: [{ note: a.label, quote: a.quotes[0] }] }] : []),
      ],
      disagreements: [], forClass: "Start lessons with three quick questions.", gaps: ["Few 7th-grade studies."],
    };
  }
  // Taken out, said again: the one with a number not in its quote comes back without it.
  if (system.startsWith("Some findings in a research brief were taken out")) {
    const m = /\d+\. Quizzing raised scores by 47 points\.[\s\S]*?its quotes: (S\d+): “(.*?)”/.exec(text);
    return { findings: m ? [{ text: "Students who were quizzed remembered more of what they learned.", cites: [{ note: m[1], quote: m[2] }] }] : [] };
  }
  if (system.startsWith("You check one claim")) return /always works for everyone/.test(text) ? { supported: false, why: "The quote doesn't say always, for everyone." } : { supported: true, why: "It says so." };
  return { reply: "(unexpected ask)" };
}
