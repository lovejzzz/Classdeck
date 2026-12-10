// Google files in a card (lib/media.ts googleEmbed), checked without a server: npx tsx tests/google-embed.test.ts
// Which links count, what goes in the frame, what opens in Google, the copy and full-editor links; the "each student
// their own copy" flag kept by cleaning and set by Olive's each_copy.

export {};

async function main() {
  const { googleEmbed } = await import("../lib/media");
  const { cleanAttachment } = await import("../lib/cleancard");
  const { applyExtras } = await import("../lib/mcp/tools");
  const rows: [string, boolean, unknown?][] = [];
  const check = (name: string, ok: boolean, extra?: unknown) => rows.push([name, ok, extra]);
  const S = "1H6zOSUcLozvzyWA_BzGqT72pWhAbHngILtosRRukyTg";

  // Sheets
  const a = googleEmbed(`https://docs.google.com/spreadsheets/d/${S}/edit?gid=634347005#gid=634347005`);
  check("a sheet is a sheet", a?.kind === "sheet" && a.editable, a);
  check("…in the card: its cells only (rm=minimal), on its tab", a?.src === `https://docs.google.com/spreadsheets/d/${S}/edit?rm=minimal#gid=634347005`, a?.src);
  check("…full screen: Google's whole editor, same tab", a?.full === `https://docs.google.com/spreadsheets/d/${S}/edit#gid=634347005`, a?.full);
  check("…its copy link", a?.copy === `https://docs.google.com/spreadsheets/d/${S}/copy`, a?.copy);
  const b = googleEmbed(`https://docs.google.com/spreadsheets/d/${S}`);
  check("a sheet with no /edit and no tab", b?.src === `https://docs.google.com/spreadsheets/d/${S}/edit?rm=minimal` && b.open === `https://docs.google.com/spreadsheets/d/${S}/edit`, b);
  check("a school's own Google (/a/school.org/)", googleEmbed(`https://docs.google.com/a/school.org/spreadsheets/d/${S}/edit`)?.kind === "sheet");
  const pub = googleEmbed("https://docs.google.com/spreadsheets/d/e/2PACX-1vQabcdefghijklmnopqrstuvwxyz0123456789/pubhtml");
  check("a sheet published to the web: read only, no copy, no full editor", pub?.kind === "sheet" && !pub.editable && !pub.copy && !pub.full && pub.src.includes("/pubhtml?widget=true"), pub);

  // Forms
  const f = googleEmbed("https://docs.google.com/forms/d/e/1FAIpQLSduBnP218wAY46r7u-5dnRprFkRnYQjEhdvzo0oFbyap_YcBw/viewform?usp=publish-editor");
  check("a form: embedded=true", f?.kind === "form" && f.src === "https://docs.google.com/forms/d/e/1FAIpQLSduBnP218wAY46r7u-5dnRprFkRnYQjEhdvzo0oFbyap_YcBw/viewform?embedded=true", f);
  check("…no copy, no full editor", !f?.copy && !f?.full);
  const fe = googleEmbed("https://docs.google.com/forms/d/1ah3jOyNli93rODToTWRF4ntl8DoyR4fsTjjXYFUedYs/edit");
  check("a form's editing link shows the form to fill in", fe?.src === "https://docs.google.com/forms/d/1ah3jOyNli93rODToTWRF4ntl8DoyR4fsTjjXYFUedYs/viewform?embedded=true", fe);

  // Docs, Slides, Drive
  const d = googleEmbed("https://docs.google.com/document/d/1gxRLDOEOXWa3uPYwMlUzFq8Mg5qMy3-VsYbaY-ssObE/edit?tab=t.0");
  check("a document: preview, with a copy link, no full editor", d?.kind === "doc" && d.src.endsWith("/preview") && !!d.copy && !d.full && !d.editable, d);
  const sl = googleEmbed("https://docs.google.com/presentation/d/1tXAiJQledk2SNVlc-agxpXXYYHhyz2ncj8OGTqSz7wg/edit?slide=id.p#slide=id.p");
  check("slides: the embed player", sl?.kind === "slides" && sl.src === "https://docs.google.com/presentation/d/1tXAiJQledk2SNVlc-agxpXXYYHhyz2ncj8OGTqSz7wg/embed?start=false&loop=false" && !sl.copy, sl);
  const dr = googleEmbed("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view?usp=sharing");
  check("a Drive file: preview", dr?.kind === "drive" && dr.src === "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/preview", dr);
  check("a Drive open?id= link", googleEmbed("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz012345")?.kind === "drive");

  // Not these
  for (const [what, u] of [
    ["a Drive folder", "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345"],
    ["http, not https", `http://docs.google.com/spreadsheets/d/${S}/edit`],
    ["another site", `https://docs.google.evil.com/spreadsheets/d/${S}/edit`],
    ["a YouTube video", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["Google's home page", "https://docs.google.com/"],
    ["a forms.gle short link (followed when it's added)", "https://forms.gle/AbCdEf123"],
    ["not a URL", "docs.google.com/spreadsheets/d/x"],
  ] as const) check(`not embedded: ${what}`, googleEmbed(u) === null, googleEmbed(u));

  // Cleaning keeps "each student their own copy" on a link only
  const kept = cleanAttachment({ id: "a", kind: "link", url: `https://docs.google.com/spreadsheets/d/${S}/edit`, each: true });
  check("cleaning keeps each on a link", kept?.each === true, kept);
  const notTrue = cleanAttachment({ id: "a", kind: "link", url: `https://docs.google.com/spreadsheets/d/${S}/edit`, each: "yes" as unknown as boolean });
  check("…only when it's true", notTrue?.each === undefined, notTrue);
  const onFile = cleanAttachment({ id: "a", kind: "file", url: "https://example.com/a.pdf", each: true });
  check("…not on a file", onFile?.each === undefined, onFile);

  const acc = cleanAttachment({ id: "a", kind: "link", url: `https://docs.google.com/spreadsheets/d/${S}/edit`, access: "view" });
  check("cleaning keeps a Google file's access", acc?.access === "view", acc);
  const badAcc = cleanAttachment({ id: "a", kind: "link", url: `https://docs.google.com/spreadsheets/d/${S}/edit`, access: "owner" as never });
  check("…only edit, view or signin", badAcc?.access === undefined, badAcc);

  // Olive: link + each_copy
  const m1: Record<string, unknown> = {};
  applyExtras(m1, { link: `https://docs.google.com/spreadsheets/d/${S}/edit`, each_copy: true }, "content", "card");
  check("Olive's each_copy on a sheet sets each", (m1.attachments as { each?: boolean }[])?.[0]?.each === true, m1.attachments);
  const m2: Record<string, unknown> = {};
  applyExtras(m2, { link: "https://docs.google.com/forms/d/e/1FAIpQLSduBnP218wAY46r7u-5dnRprFkRnYQjEhdvzo0oFbyap_YcBw/viewform", each_copy: true }, "content", "card");
  check("…not on a form (it has no copy)", (m2.attachments as { each?: boolean }[])?.[0]?.each === undefined, m2.attachments);
  const m3: Record<string, unknown> = {};
  applyExtras(m3, { link: `https://docs.google.com/spreadsheets/d/${S}/edit` }, "content", "card");
  check("…and not unless asked", (m3.attachments as { each?: boolean }[])?.[0]?.each === undefined, m3.attachments);

  let failed = 0;
  for (const [n, ok, extra] of rows) {
    if (!ok) failed++;
    console.log(`${ok ? "  ✓" : "  ✗"} ${n}${ok || extra === undefined ? "" : ` — ${JSON.stringify(extra).slice(0, 300)}`}`);
  }
  console.log(`\n${rows.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main();
