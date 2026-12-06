// Olive v0.2 (T1, T5): taste, written down as rules she can follow and a program can check. She reads DESIGN_HOW when
// she's about to make something people will look at (a page of her own, a slide, a handout); designFlags checks a page
// she wrote against the rules that can be checked by program, and she's asked once to fix what it finds.

export const DESIGN_HOW = `How to make something look considered, not generated (Questhand's design guide).

Do:
- One thing stands out on each screen: decide first, in one sentence, what the teacher (or student) should remember, and make that the biggest thing. Everything else is clearly smaller (the biggest text at least 1.6 times the next).
- Greys and one accent colour. Take the accent from the course or card's own colour, or from its picture. Black text on white or a warm off-white.
- A number is a big, light numeral with one short line under it saying what it means. Not a number in a coloured box with an icon.
- Plenty of empty space. Fewer things, bigger.
- Words have limits: a finding is one sentence; a slide or story card at most 40 words; a heading at most 8 words. If it doesn't fit, it's two screens, not smaller text.
- Pictures are real and specific to the content: the actual object, place, document or data, with where it's from. If there's no real picture, none: a drawn chart from the data is better than a decorative image.
- Charts start at zero (or say they don't), are grey with the one thing that matters in the accent, and every number in them is from the source.

Don't (each one marks a page as machine-made):
- A small coloured all-caps label above a heading ("KEY INSIGHT", "STEP 1").
  Instead: the heading alone, or a plain small grey line under it.
- Changing the colour of a few words inside a heading.
  Instead: one colour for the heading; let its size do the work.
- Gradients, glows, or dark backgrounds behind content.
  Instead: white or warm off-white; one flat accent.
- Rounded squares with an icon and a number ("📈 87%") in a row of three or four.
  Instead: the one number that matters, big and light, with its line under it.
- Every block in its own tinted card with a shadow.
  Instead: space between blocks, a hairline if they need separating.
- Emoji as icons or bullets.
  Instead: plain bullets, numbers, or nothing.
- Two pill buttons side by side ("Learn more" / "Get started").
  Instead: one clear action, or none: it's a page to read.
- Stock-style pictures: handshakes, light bulbs, gears, rockets, brains, people pointing at screens.
  Instead: the real thing the page is about, or no picture.
- A drawn illustration passed off as a real scene or a real person; never a realistic picture of a child.
- Filler words: "dive into", "unlock", "journey", "empower", "seamless", "in today's fast-paced world".
  Instead: say the thing.

Before you hand it over: read it as the teacher will. Is there one thing that stands out? Would you cut a third of the words? Is every number from a source? Then send.`;

export type DesignFlag = { rule: string; found: string };

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
const FILLER = /\b(dive into|deep dive|unlock(?:ing)?|empower(?:ing)?|seamless(?:ly)?|game[- ]changer|in today's fast-paced world|embark on|journey of|elevate your|supercharge)\b/i;
const STOCK = /\b(handshake|light ?bulb|lightbulb|gears?|rocket|brain|stock photo)\b/i;

/** What a page of hers (HTML) does that the design guide says not to: the rules a program can see. */
export function designFlags(html: string): DesignFlag[] {
  const out: DesignFlag[] = [];
  const h = html.replace(/<script[\s\S]*?<\/script>/gi, "");
  const css = [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n") + "\n" + [...h.matchAll(/style="([^"]*)"/gi)].map((m) => m[1]).join(";\n");
  const text = h.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const grad = /(linear|radial|conic)-gradient\(/i.exec(css);
  if (grad) out.push({ rule: "no gradients", found: css.slice(Math.max(0, grad.index - 20), grad.index + 40).trim() });
  if (/text-transform\s*:\s*uppercase/i.test(css) && /letter-spacing\s*:\s*0?\.\d+em|letter-spacing\s*:\s*[1-9]px/i.test(css)) out.push({ rule: "no small all-caps labels above headings", found: "text-transform: uppercase with letter-spacing" });
  const emoji = EMOJI.exec(text);
  if (emoji) out.push({ rule: "no emoji as icons", found: text.slice(Math.max(0, emoji.index - 20), emoji.index + 20).trim() });
  const fill = FILLER.exec(text);
  if (fill) out.push({ rule: "no filler words", found: fill[0] });
  // Dark backgrounds: a background colour that's dark on the page or its main blocks.
  for (const m of css.matchAll(/background(?:-color)?\s*:\s*(#[0-9a-f]{3,8}|rgb\([^)]*\))/gi)) {
    const l = lightness(m[1]);
    if (l !== null && l < 0.25) { out.push({ rule: "no dark backgrounds behind content", found: m[0] }); break; }
  }
  // A heading with some of its words in another colour.
  if (/<h[1-3][^>]*>[^<]*<span[^>]*style="[^"]*color/i.test(h)) out.push({ rule: "one colour in a heading", found: "a coloured span inside a heading" });
  const stock = /<img[^>]*(?:alt|src)="([^"]*)"/gi;
  for (const m of h.matchAll(stock)) if (STOCK.test(m[1])) { out.push({ rule: "real pictures, not stock symbols", found: m[1].slice(0, 80) }); break; }
  // More than one accent: distinct saturated colours in the CSS.
  const sat = new Set([...css.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase()).filter((c) => saturation(c) > 0.35));
  if (sat.size > 2) out.push({ rule: "greys and one accent colour", found: [...sat].slice(0, 5).join(", ") });
  return out;
}

function rgbOf(c: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})/i.exec(c);
  if (hex) { const x = hex[1].length === 3 ? hex[1].split("").map((d) => d + d).join("") : hex[1]; return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255) as [number, number, number]; }
  const rgb = /rgb\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(c);
  return rgb ? [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255] : null;
}
function lightness(c: string): number | null { const r = rgbOf(c); return r ? (Math.max(...r) + Math.min(...r)) / 2 : null; }
function saturation(c: string): number {
  const r = rgbOf(c); if (!r) return 0;
  const mx = Math.max(...r), mn = Math.min(...r), l = (mx + mn) / 2;
  return mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
}
