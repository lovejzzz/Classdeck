import { Anton, Arimo, Caladea, Carlito, Caveat, Comic_Neue, Cousine, EB_Garamond, Fira_Sans, Gelasio, Inter, Lato, Merriweather, Montserrat, Open_Sans, Playfair_Display, Poppins, Roboto, Tinos } from "next/font/google";

// Only fetched when a text on the page is in them. The familiar ones (Arial, Times New Roman…) are the computer's own,
// or a free one of the same widths where it hasn't got them.
const arimo = Arimo({ subsets: ["latin"], preload: false, display: "swap" });
const carlito = Carlito({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], preload: false, display: "swap" });
const caladea = Caladea({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], preload: false, display: "swap" });
const caveat = Caveat({ subsets: ["latin"], preload: false, display: "swap" });
const comic = Comic_Neue({ subsets: ["latin"], weight: ["400", "700"], preload: false, display: "swap" });
const cousine = Cousine({ subsets: ["latin"], weight: ["400", "700"], preload: false, display: "swap" });
const garamond = EB_Garamond({ subsets: ["latin"], preload: false, display: "swap" });
const gelasio = Gelasio({ subsets: ["latin"], preload: false, display: "swap" });
const anton = Anton({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const inter = Inter({ subsets: ["latin"], preload: false, display: "swap" });
const lato = Lato({ subsets: ["latin"], weight: ["400", "700"], preload: false, display: "swap" });
const merriweather = Merriweather({ subsets: ["latin"], preload: false, display: "swap" });
const montserrat = Montserrat({ subsets: ["latin"], preload: false, display: "swap" });
const openSans = Open_Sans({ subsets: ["latin"], preload: false, display: "swap" });
const playfair = Playfair_Display({ subsets: ["latin"], preload: false, display: "swap" });
const poppins = Poppins({ subsets: ["latin"], weight: ["400", "700"], preload: false, display: "swap" });
const roboto = Roboto({ subsets: ["latin"], preload: false, display: "swap" });
const tinos = Tinos({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], preload: false, display: "swap" });
const fira = Fira_Sans({ subsets: ["latin"], weight: ["400", "700"], preload: false, display: "swap" });

/** Each font's CSS family (lib/fonts has the list). */
export const FAMILY: Record<string, string> = {
  arial: `Arial, ${arimo.style.fontFamily}, sans-serif`,
  calibri: `Calibri, ${carlito.style.fontFamily}, sans-serif`,
  cambria: `Cambria, ${caladea.style.fontFamily}, serif`,
  caveat: `${caveat.style.fontFamily}, cursive`,
  comic: `"Comic Sans MS", ${comic.style.fontFamily}, cursive`,
  courier: `"Courier New", ${cousine.style.fontFamily}, monospace`,
  garamond: `${garamond.style.fontFamily}, Garamond, serif`,
  georgia: `Georgia, ${gelasio.style.fontFamily}, serif`,
  impact: `Impact, ${anton.style.fontFamily}, sans-serif`,
  inter: `${inter.style.fontFamily}, sans-serif`,
  lato: `${lato.style.fontFamily}, sans-serif`,
  merriweather: `${merriweather.style.fontFamily}, serif`,
  montserrat: `${montserrat.style.fontFamily}, sans-serif`,
  opensans: `${openSans.style.fontFamily}, sans-serif`,
  playfair: `${playfair.style.fontFamily}, serif`,
  poppins: `${poppins.style.fontFamily}, sans-serif`,
  roboto: `${roboto.style.fontFamily}, sans-serif`,
  times: `"Times New Roman", ${tinos.style.fontFamily}, serif`,
  trebuchet: `"Trebuchet MS", ${fira.style.fontFamily}, sans-serif`,
  verdana: `Verdana, "DejaVu Sans", ${openSans.style.fontFamily}, sans-serif`,
};
