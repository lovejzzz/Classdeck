// Olive's changelog: the site's changelog entries about her, by her version (lib/olivelog), newest first.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { CHANGELOG } from "@/lib/version";
import { OLIVE_VERSIONS, oliveVersion } from "@/lib/olivelog";

const num = (v: string) => [0, 1, 2, 3].reduce((n, i) => n * 1000 + Number(v.split(".")[i] ?? 0), 0); // (0.7 is after 0.6.99.99, however many parts each has.)

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const versions = OLIVE_VERSIONS.map((x, i) => {
    const lo = num(x.from), hi = i ? num(OLIVE_VERSIONS[i - 1].from) : Infinity;
    const changes = CHANGELOG.filter((e) => num(e.version) >= lo && num(e.version) < hi).flatMap((e) => e.changes
      .filter((c) => /\bOlive\b/.test(c))
      // ("Olive v0.2 (Labs): …" says its version; under its version's heading that's said already.)
      .map((c) => { const s = c.replace(/^Olive v0\.\d+(?: \(Labs\))?[:,]\s*/, ""); return { date: e.date, text: s[0].toUpperCase() + s.slice(1) }; }));
    return { v: x.v, what: x.what, changes };
  });
  return Response.json({ mine: oliveVersion(t.labs), versions });
}
