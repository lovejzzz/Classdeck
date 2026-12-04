// Card text as Markdown, checked without a server: npx tsx tests/markdown.test.ts
import { unstyled } from "../lib/fonts";
import { writeShape } from "../lib/tableshape";
import { blocks, chartData, computed, inline, isRich, mentionsIn, plainText, hasTable } from "../lib/markdown";

const rows: [string, boolean][] = [];
const check = (name: string, ok: boolean) => rows.push([name, ok]);

// Plain text from before stays plain (and keeps its highlighting): nothing in it is Markdown.
check("plain text isn't rich", !isRich("Two lines\nof plain text.\n\nAnd a second paragraph."));
check("a list is rich", isRich("Steps:\n\n1. one\n2. two"));
check("an escape the editor wrote counts as rich", isRich("snake\\_case"));

// Math is kept whole: its _ and * are not italics.
const m = inline("Use $x_1 * y_2$ and _this_.");
check("math stays one piece", m.some((x) => x.t === "$x_1 * y_2$" && !x.i));
check("italics outside math", m.some((x) => x.t === "this" && x.i));
check("money isn't math or italics", inline("It costs $5 and $10.").map((x) => x.t).join("") === "It costs $5 and $10.");

// Links: only web and mail addresses become links.
check("a web link", inline("[site](https://example.com)").some((x) => x.href === "https://example.com"));
check("a javascript: link stays text", !inline("[bad](javascript:alert(1))").some((x) => x.href));
check("a bare address becomes a link", inline("see https://example.com.").some((x) => x.href === "https://example.com"));

// Escapes show as the character.
check("\\_ shows as _", inline("snake\\_case").map((x) => x.t).join("") === "snake_case");

// Tables.
const t = blocks("| A | B |\n|---|--:|\n| 1 | 2 |");
check("a table", t[0].k === "table" && t[0].head.join() === "A,B" && t[0].align[1] === "right");
const pasted = blocks("|  |  |\n| --- | --- |\n| Name | Score |\n| Ana | 9 |");
check("a pasted table's first row is its header", pasted[0].k === "table" && pasted[0].head.join() === "Name,Score" && pasted[0].rows.length === 1);
const inList = blocks("- a\n  \n  | x | y |\n  | --- | --- |\n  | 1 | 2 |");
check("a table inside a list item is still a table", inList.some((b) => b.k === "table"));

// Lists inside lists; numbering counts only the list's own items.
const ol = plainText("1. first\n   - inner\n2. second");
check("nested items don't take a number", ol.includes("2. second") && !ol.includes("3."));
check("quotes, headings and dividers", blocks("## H\n\n> tip\n\n---").map((b) => b.k).join() === "h,quote,hr");

// Tables that add up, and charts of tables.
const tb = blocks("| Trial | Time | Note |\n|---|---|---|\n| 1 | 4.2 s | ok |\n| 2 | 3.8 | |\n| 3 | | |\n| Total | =SUM | =COUNT |\n| Mean | =AVERAGE | |\n\n\\[chart: line\\]");
const tt = tb[0].k === "table" ? computed(tb[0]) : null;
check("=SUM adds the numbers above (units ignored)", tt?.rows[3][1] === "8");
check("=COUNT counts the numbers above", tt?.rows[3][2] === "0");
check("=AVERAGE skips the total row above it", tt?.rows[4][1] === "4");
check("an escaped [chart: line] after a table is a chart", tb[1]?.k === "chart" && tb[1].kind === "line");
const cd = tb[0].k === "table" ? chartData(tb[0]) : null;
check("a chart leaves out the total rows and empty columns", cd?.labels.join() === "1,2,3" && cd.series.length === 1 && cd.series[0].values.join() === "4.2,3.8,");
check("a [chart] line alone isn't a chart", blocks("[chart: bar]")[0].k === "p");
check("plain text shows the worked-out total", plainText("| a | b |\n|---|---|\n| x | 2 |\n| y | 3 |\n| t | =SUM |").includes("t · 5"));

// @mentions: a chip with the person's name, and who was mentioned.
const mi = inline("Hi @[Ana Li](@s-1), see [docs](https://x.y) and @[Teacher](@teacher)");
check("a mention is one run with its id", mi[1].t === "@Ana Li" && mi[1].mention === "s-1" && !mi[1].href);
check("links still work next to mentions", mi.some((x) => x.href === "https://x.y"));
check("plain text reads a mention as @Name", plainText("Ask @[Ana Li](@s-1)") === "Ask @Ana Li");
// The card editor writes < > & as entities: they read as the characters (once: &amp;lt; stays "&lt;").
check("entities show as characters", plainText("&lt;b&gt;hi&lt;/b&gt; &amp; 3 &lt; 4") === "<b>hi</b> & 3 < 4");
check("an escaped entity is decoded once", plainText("&amp;lt;") === "&lt;");
check("code keeps entities as written", inline("`&lt;`")[0].t === "&lt;");
check("who is mentioned (once each)", mentionsIn("@[A](@s-1) @[B](@teacher) @[A](@s-1)").join() === "s-1,teacher");
check("an email address isn't a mention", mentionsIn("write to a@b.c").length === 0 && !inline("a@b.c").some((x) => x.mention));
check("a preview can leave tables and charts out", plainText("Fill it in.\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n[chart: bar]", { tables: false }).trim() === "Fill it in." && plainText("| a |\n| --- |\n| 1 |").includes("1"));
check("hasTable finds a table", hasTable("x\n\n| a |\n| --- |\n| 1 |") && !hasTable("a | b"));

// Fonts and sizes: {:georgia 18}…{:}.
const st = (src: string) => inline(src).map((x) => `${x.t}${x.b ? "*" : ""}${x.style ? `<${x.style.font ?? ""}${x.style.size ?? ""}>` : ""}${x.href ? `@${x.href}` : ""}`).join("|");
check("a size inside bold", st("**x {:georgia 18}y{:} z**") === "x *|y*<georgia18>| z*");
check("math in a size stays one piece", st("{:20}a $x^2_1$ b{:} c") === "a <20>|$x^2_1$<20>| b<20>| c");
check("a bare address in a font is just the address", st("{:lato}https://b.co{:}") === "https://b.co<lato>@https://b.co");
check("a font over a line break is on both lines", JSON.stringify(blocks("{:24}one\ntwo{:} three")) === '[{"k":"p","lines":["{:24}one{:}","{:24}two{:} three"]}]');
check("a size in a list, a callout and a table", st(blocks("- {:20}a{:}")[0].k === "ul" ? "{:20}a{:}" : "") === "a<20>" && (blocks("> {:20}q\n> r{:}")[0] as { lines: string[] }).lines.join() === "{:20}q{:},{:20}r{:}" && blocks("| a | {:20}b{:} |\n| --- | --- |\n| 1 | 2 |")[0].k === "table");
check("it never shows in plain words", plainText("{:georgia 20}x{:} **{:12}y{:}**") === "x y" && isRich("{:20}x{:}"));
check("what isn't a font stays text", st("{:hello} {:99} \ue000") === "{:hello} {:99} \ue000");

// How a table is laid out: the {table …} line above it.
const shaped = "Hi\n{table w=20,80 h=,60 c=,Price%20%2A r=,Green%20tea}\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nafter";
const laid = blocks(shaped)[1] as Extract<ReturnType<typeof blocks>[number], { k: "table" }>;
check("a table's widths, heights and names", blocks(shaped).map((b) => b.k).join() === "p,table,p" && JSON.stringify(laid.shape) === '{"w":[20,80],"h":[null,60],"c":["","Price *"],"r":["","Green tea"]}');
check("its line never shows", !plainText(shaped).includes("{table") && !unstyled(shaped).includes("{table"));
check("written back the same", writeShape(laid.shape!) === "{table w=20,80 h=,60 c=,Price%20%2A r=,Green%20tea}" && writeShape({}) === "");
check("widths for other columns are left", (blocks("{table w=20,30,50}\n| A | B |\n| --- | --- |\n| 1 | 2 |")[0] as typeof laid).shape?.w === undefined);
check("a line that isn't over a table is text", blocks("{table w=1,2}\nwords")[0].k === "p" && plainText("{table w=1,2}\nwords").startsWith("{table"));

// Alignment: {center}, {right} or {justify} on its own line above a paragraph or a heading.
const al = blocks("{center}\nHello\nthere\n\n{right}\n## Title\n\nplain\n\n{center}\n- a list");
check("a centred paragraph", al[0].k === "p" && al[0].align === "center" && al[0].lines.length === 2);
check("a heading set right", al[1].k === "h" && al[1].align === "right");
check("the next paragraph isn't aligned", al[2].k === "p" && !al[2].align);
check("over a list the line is left out", al[3].k === "ul" && !plainText("{center}\n- a list").includes("{center}"));
check("alignment isn't in the plain words", unstyled("{center}\nHello") === "Hello" && isRich("{center}\nHello"));
check("{center} in a sentence is just words", blocks("say {center} here")[0].k === "p" && plainText("say {center} here") === "say {center} here");

// An address kept as plain words (Backspace after it became a link): an unseen word joiner after "https:".
const pu = inline("see https:\u2060//x.com/a and https://y.com.");
check("a kept-plain address isn't a link", pu[0].t === "see https:\u2060//x.com/a and " && !pu[0].href);
check("an address is still a link", pu.some((x) => x.href === "https://y.com"));

// Colours: {:red}…{:}, with a font and a size too.
const red = inline("a {:red}warm{:} and {:georgia 18 blue}cool{:} day");
check("a coloured word", red.some((x) => x.t === "warm" && x.style?.color === "red"));
check("font, size and colour together", red.some((x) => x.t === "cool" && x.style?.font === "georgia" && x.style?.size === 18 && x.style?.color === "blue"));
check("colours aren't in the plain words", unstyled("a {:red}warm{:} day") === "a warm day");
check("an unknown colour is just words", inline("{:mauve}x{:}").map((x) => x.t).join("") === "{:mauve}x{:}");

// A web page made with code is left out of the plain words (a card's preview); Python stays.
check("a web page isn't in the preview", plainText("Try it:\n\n```python\n<button>Hi</button>\n```") === "Try it:");
check("Python is", plainText("```python\nprint(1)\n```") === "print(1)");

for (const [name, ok] of rows) console.log(`${ok ? "✓" : "✗"} ${name}`);
const failed = rows.filter(([, ok]) => !ok).length;
console.log(`\n${rows.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
