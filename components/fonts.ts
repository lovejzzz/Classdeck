import { Abril_Fatface, Anton, Archivo_Black, Arimo, Bebas_Neue, Bodoni_Moda, Bungee, Caladea, Carlito, Caveat, Comic_Neue, Cormorant_Garamond, Cousine, Crimson_Text, DM_Sans, DM_Serif_Display, Dancing_Script, EB_Garamond, Fira_Sans, Fraunces, Gelasio, IBM_Plex_Sans, Instrument_Serif, Inter, JetBrains_Mono, Lato, Libre_Baskerville, Lora, Manrope, Merriweather, Montserrat, Nunito, Open_Sans, Oswald, Outfit, Pacifico, Patrick_Hand, Permanent_Marker, Playfair_Display, Poppins, Press_Start_2P, Raleway, Roboto, Rubik, Space_Grotesk, Space_Mono, Tinos, VT323, Work_Sans } from "next/font/google";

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

// 30 more (December 2026): display faces, serifs, scripts and monos for cards with a look of their own.
const f_abril = Abril_Fatface({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_archivo = Archivo_Black({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_baskerville = Libre_Baskerville({ subsets: ["latin"], preload: false, display: "swap" });
const f_bebas = Bebas_Neue({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_bodoni = Bodoni_Moda({ subsets: ["latin"], style: ["normal", "italic"], preload: false, display: "swap" });
const f_bungee = Bungee({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_cormorant = Cormorant_Garamond({ subsets: ["latin"], weight: ["300", "400", "600", "700"], style: ["normal", "italic"], preload: false, display: "swap" });
const f_crimson = Crimson_Text({ subsets: ["latin"], weight: ["400", "600", "700"], style: ["normal", "italic"], preload: false, display: "swap" });
const f_dancing = Dancing_Script({ subsets: ["latin"], preload: false, display: "swap" });
const f_dmsans = DM_Sans({ subsets: ["latin"], preload: false, display: "swap" });
const f_dmserif = DM_Serif_Display({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], preload: false, display: "swap" });
const f_fraunces = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], axes: ["SOFT", "WONK", "opsz"], preload: false, display: "swap" });
const f_plexsans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], style: ["normal", "italic"], preload: false, display: "swap" });
const f_instrument = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], preload: false, display: "swap" });
const f_jetbrains = JetBrains_Mono({ subsets: ["latin"], preload: false, display: "swap" });
const f_lora = Lora({ subsets: ["latin"], style: ["normal", "italic"], preload: false, display: "swap" });
const f_manrope = Manrope({ subsets: ["latin"], preload: false, display: "swap" });
const f_nunito = Nunito({ subsets: ["latin"], preload: false, display: "swap" });
const f_oswald = Oswald({ subsets: ["latin"], preload: false, display: "swap" });
const f_outfit = Outfit({ subsets: ["latin"], preload: false, display: "swap" });
const f_pacifico = Pacifico({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_patrick = Patrick_Hand({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_marker = Permanent_Marker({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_pressstart = Press_Start_2P({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_raleway = Raleway({ subsets: ["latin"], preload: false, display: "swap" });
const f_rubik = Rubik({ subsets: ["latin"], preload: false, display: "swap" });
const f_spacegrotesk = Space_Grotesk({ subsets: ["latin"], preload: false, display: "swap" });
const f_spacemono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], preload: false, display: "swap" });
const f_vt323 = VT323({ subsets: ["latin"], weight: "400", preload: false, display: "swap" });
const f_worksans = Work_Sans({ subsets: ["latin"], preload: false, display: "swap" });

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
  abril: `${f_abril.style.fontFamily}, serif`,
  archivo: `${f_archivo.style.fontFamily}, sans-serif`,
  baskerville: `${f_baskerville.style.fontFamily}, serif`,
  bebas: `${f_bebas.style.fontFamily}, sans-serif`,
  bodoni: `${f_bodoni.style.fontFamily}, serif`,
  bungee: `${f_bungee.style.fontFamily}, sans-serif`,
  cormorant: `${f_cormorant.style.fontFamily}, serif`,
  crimson: `${f_crimson.style.fontFamily}, serif`,
  dancing: `${f_dancing.style.fontFamily}, cursive`,
  dmsans: `${f_dmsans.style.fontFamily}, sans-serif`,
  dmserif: `${f_dmserif.style.fontFamily}, serif`,
  fraunces: `${f_fraunces.style.fontFamily}, serif`,
  plexsans: `${f_plexsans.style.fontFamily}, sans-serif`,
  instrument: `${f_instrument.style.fontFamily}, serif`,
  jetbrains: `${f_jetbrains.style.fontFamily}, monospace`,
  lora: `${f_lora.style.fontFamily}, serif`,
  manrope: `${f_manrope.style.fontFamily}, sans-serif`,
  nunito: `${f_nunito.style.fontFamily}, sans-serif`,
  oswald: `${f_oswald.style.fontFamily}, sans-serif`,
  outfit: `${f_outfit.style.fontFamily}, sans-serif`,
  pacifico: `${f_pacifico.style.fontFamily}, cursive`,
  patrick: `${f_patrick.style.fontFamily}, cursive`,
  marker: `${f_marker.style.fontFamily}, cursive`,
  pressstart: `${f_pressstart.style.fontFamily}, monospace`,
  raleway: `${f_raleway.style.fontFamily}, sans-serif`,
  rubik: `${f_rubik.style.fontFamily}, sans-serif`,
  spacegrotesk: `${f_spacegrotesk.style.fontFamily}, sans-serif`,
  spacemono: `${f_spacemono.style.fontFamily}, monospace`,
  vt323: `${f_vt323.style.fontFamily}, monospace`,
  worksans: `${f_worksans.style.fontFamily}, sans-serif`,
};
