// How a card's text can look, for an AI writing it (Olive's text_guide, an outside AI's guide "text"): told only when
// it's about to use more than plain words, so it isn't paid for on every step.
import { COLORS, FONTS } from "./fonts";

export const TEXT_HOW = `A card's text (its body; a page's task) is Markdown: ## headings, **bold**, _italic_, ~~struck~~, lists, [links](https://…), --- for a divider, $math$ in LaTeX, and tables (| a | b | rows; a cell that is just =SUM, =AVERAGE, =COUNT, =MIN or =MAX works out the column above it; a line [chart: bar] (or line, pie) right under a table draws it). A web address on its own becomes a link.
Extras, only where they help a student read (one or two per card, never a rainbow):
- Colour, font and size of some words: {:red}words{:}, {:georgia 18}words{:}, {:georgia 18 red}words{:} (font, then size, then colour). Colours: ${COLORS.map((c) => c.id).join(", ")}. Fonts: ${FONTS.map((f) => f.id).join(", ")}. Sizes 8 to 72; 16 is the text's own.
- Alignment: {center}, {right} or {justify} on a line of its own right above a paragraph or a heading (not lists or tables).
- Code: a \`\`\`python block gets a Run button (print and input work). A code block that is a web page (it starts with <: HTML with its own <style> and <script>) runs right in the card: a calculator, an animation, a small game. It's sealed: nothing loads from the web (no libraries from a CDN, no fetch), so write everything in it; draw on a <canvas> with requestAnimationFrame for movement; the kit a page of your own has is there too. Students can open its code ("See the code"), so write it clearly, with short comments. Say in the card's words what to do with it ("Click above the fire to drip water").
- A page in the text or a page of your own (show)? The card's main interactive thing goes in show (a page of your own, or a ready picture): it's checked before it's kept. Use a web-page code block when the teacher asks for code in the text, or when students should see how it's made.
Before saving one, read it through as the browser would: every id the script uses is in the HTML, every function is defined, brackets close.`;
