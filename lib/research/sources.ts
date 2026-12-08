// Olive v0.2 (R1): where to look. Several scholarly services at once (OpenAlex, Crossref, ERIC, Unpaywall for open full
// text, Wikipedia for background), as one list of sources, the same work found twice kept once (by its DOI). Each
// source says what kind of work it is, where it appeared, how often it's cited, whether there's a legal open copy (and
// its licence), and whether it has been retracted. Citations can be followed both ways (follow).
import { CONTACT, getJson } from "./net";

export type SourceKind = "meta-analysis" | "review" | "article" | "preprint" | "book" | "chapter" | "report" | "thesis" | "encyclopedia" | "web" | "other";
export interface Source {
  /** Its DOI (lower case) when it has one, else its address. */
  id: string;
  doi?: string;
  url?: string;
  title: string;
  authors: string[];
  year?: number;
  venue?: string;
  kind: SourceKind;
  cited?: number;
  /** A legal open copy: where, a PDF if there is one, and its licence (cc-by…, or none known). */
  open?: { url: string; pdf?: string; license?: string };
  retracted?: boolean;
  abstract?: string;
  /** Peer reviewed, when the service says (ERIC does). */
  reviewed?: boolean;
  /** OpenAlex's id, to follow its citations. */
  openalex?: string;
  /** Which services found it. */
  from: string[];
}

const enc = encodeURIComponent;
const doiOf = (x?: string | null) => (x ? x.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").trim().toLowerCase() : undefined) || undefined;
const OA_KEY = process.env.OPENALEX_API_KEY ? `&api_key=${enc(process.env.OPENALEX_API_KEY)}` : "";

/** What kind of work: a meta-analysis or review by its type or its title, else the service's type. */
/** A title as words: services send some with markup (<i>, MathML) and entities (&amp;, &apos;, even twice over). */
export function plain(t: string): string {
  let x = t.replace(/<[^>]{0,200}>/g, "");
  for (let i = 0; i < 2; i++) x = x.replace(/&(amp|lt|gt|quot|apos|#39|#x27|nbsp);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'", "#x27": "'", nbsp: " " })[e] ?? "").replace(/&#(\d{1,6});/g, (_, n: string) => String.fromCodePoint(Number(n)));
  return x.replace(/\s+/g, " ").trim();
}

function kindOf(type: string | undefined, title: string): SourceKind {
  const t = title.toLowerCase(), y = (type ?? "").toLowerCase();
  if (/meta-?analy/.test(t)) return "meta-analysis";
  if (/systematic review|\breview of\b|a review\b|literature review|scoping review/.test(t) || y === "review") return "review";
  if (y.includes("preprint") || y === "posted-content") return "preprint";
  if (y.includes("chapter")) return "chapter";
  if (y === "book" || y.includes("monograph")) return "book";
  if (y.includes("report")) return "report";
  if (y.includes("dissertation") || y.includes("thesis")) return "thesis";
  if (y.includes("article") || y === "journal-article") return "article";
  return "other";
}

/** OpenAlex keeps abstracts as word → places: put back in order. */
function unInvert(ix?: Record<string, number[]> | null): string | undefined {
  if (!ix) return undefined;
  const words: string[] = [];
  for (const [w, at] of Object.entries(ix)) for (const i of at) words[i] = w;
  return words.filter(Boolean).join(" ").slice(0, 4000) || undefined;
}

type OAWork = { id: string; doi?: string; display_name?: string; title?: string; publication_year?: number; type?: string; cited_by_count?: number; is_retracted?: boolean; authorships?: { author?: { display_name?: string } }[]; primary_location?: { source?: { display_name?: string } | null; landing_page_url?: string } | null; best_oa_location?: { pdf_url?: string | null; landing_page_url?: string | null; license?: string | null } | null; open_access?: { oa_url?: string | null } | null; abstract_inverted_index?: Record<string, number[]> | null; referenced_works?: string[] };
const OA_FIELDS = "id,doi,display_name,publication_year,type,cited_by_count,is_retracted,authorships,primary_location,best_oa_location,open_access,abstract_inverted_index";

function fromOpenAlex(w: OAWork): Source {
  const title = plain(w.display_name ?? w.title ?? "");
  const doi = doiOf(w.doi);
  const oa = w.best_oa_location, oaUrl = oa?.pdf_url || oa?.landing_page_url || w.open_access?.oa_url;
  return {
    id: doi ?? w.id, doi, url: doi ? `https://doi.org/${doi}` : w.primary_location?.landing_page_url ?? undefined, title,
    authors: (w.authorships ?? []).map((a) => a.author?.display_name ?? "").filter(Boolean).slice(0, 12),
    year: w.publication_year, venue: w.primary_location?.source?.display_name ?? undefined, kind: kindOf(w.type, title),
    cited: w.cited_by_count, retracted: w.is_retracted || undefined, abstract: unInvert(w.abstract_inverted_index), openalex: w.id,
    ...(oaUrl ? { open: { url: oaUrl, ...(oa?.pdf_url ? { pdf: oa.pdf_url } : {}), ...(oa?.license ? { license: oa.license } : {}) } } : {}),
    from: ["OpenAlex"],
  };
}

async function openAlex(q: string, n: number, since?: number): Promise<Source[]> {
  const filter = since ? `&filter=from_publication_date:${since}-01-01` : "";
  const r = await getJson<{ results?: OAWork[] }>(`https://api.openalex.org/works?search=${enc(q)}&per-page=${n}&select=${OA_FIELDS}${filter}&mailto=${enc(CONTACT)}${OA_KEY}`);
  return (r?.results ?? []).map(fromOpenAlex).filter((s) => s.title);
}

type CRWork = { DOI: string; title?: string[]; author?: { given?: string; family?: string; name?: string }[]; issued?: { "date-parts"?: number[][] }; "container-title"?: string[]; type?: string; "is-referenced-by-count"?: number; abstract?: string; license?: { URL?: string }[]; link?: { URL?: string; "content-type"?: string }[] };
const CR_FIELDS = "DOI,title,author,issued,container-title,type,is-referenced-by-count,abstract,license";
function fromCrossref(w: CRWork): Source {
  const title = plain(w.title?.[0] ?? ""), doi = doiOf(w.DOI)!;
  return {
    id: doi, doi, url: `https://doi.org/${doi}`, title, authors: (w.author ?? []).map((a) => a.name ?? [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean).slice(0, 12),
    year: w.issued?.["date-parts"]?.[0]?.[0], venue: w["container-title"]?.[0], kind: kindOf(w.type, title), cited: w["is-referenced-by-count"],
    abstract: w.abstract ? plain(w.abstract.replace(/<[^>]+>/g, " ")).slice(0, 4000) : undefined, from: ["Crossref"],
  };
}
async function crossref(q: string, n: number): Promise<Source[]> {
  const r = await getJson<{ message?: { items?: CRWork[] } }>(`https://api.crossref.org/works?query=${enc(q)}&rows=${n}&select=${CR_FIELDS}&mailto=${enc(CONTACT)}`);
  return (r?.message?.items ?? []).map(fromCrossref).filter((s) => s.title);
}

/** "Agarwal, Pooja K." as "Pooja K. Agarwal" (as the other services give names). */
export const firstLast = (n: string) => { const m = /^([^,]+),\s*(.+)$/.exec(n.trim()); return m ? `${m[2]} ${m[1]}` : n.trim(); };
type ERICDoc = { id: string; title?: string; author?: string[]; publicationdateyear?: number; source?: string; peerreviewed?: string; url?: string; e_fulltextauth?: number | string; description?: string; publicationtype?: string[] };
async function eric(q: string, n: number): Promise<Source[]> {
  const r = await getJson<{ response?: { docs?: ERICDoc[] } }>(`https://api.ies.ed.gov/eric/?search=${enc(q)}&rows=${n}&format=json&fields=id,title,author,publicationdateyear,source,peerreviewed,url,e_fulltextauth,description,publicationtype`);
  return (r?.response?.docs ?? []).filter((d) => d.title).map((d) => {
    const title = plain(d.title!);
    const full = String(d.e_fulltextauth) === "1" && /^ED/.test(d.id) ? `https://files.eric.ed.gov/fulltext/${d.id}.pdf` : undefined;
    const doi = d.url && /doi\.org\//i.test(d.url) ? doiOf(d.url) : undefined;
    return {
      id: doi ?? `eric:${d.id}`, doi, url: doi ? `https://doi.org/${doi}` : d.url ?? `https://eric.ed.gov/?id=${d.id}`, title, authors: (d.author ?? []).slice(0, 12).map(firstLast),
      // (ERIC calls most journal papers "Journal Articles; Reports - Research": a paper in a journal is a study.)
      year: d.publicationdateyear, venue: d.source, kind: kindOf(/journal articles/i.test((d.publicationtype ?? []).join(" ")) || !/report/i.test((d.publicationtype ?? []).join(" ")) ? "article" : "report", title),
      reviewed: d.peerreviewed === "T" ? true : d.peerreviewed === "F" ? false : undefined, abstract: d.description?.slice(0, 4000),
      ...(full ? { open: { url: full, pdf: full } } : {}), from: ["ERIC"],
    } satisfies Source;
  });
}

async function wikipedia(q: string, n: number): Promise<Source[]> {
  const r = await getJson<{ pages?: { key: string; title: string; excerpt?: string; description?: string }[] }>(`https://en.wikipedia.org/w/rest.php/v1/search/page?q=${enc(q)}&limit=${n}`);
  return (r?.pages ?? []).map((p) => ({ id: `https://en.wikipedia.org/wiki/${p.key}`, url: `https://en.wikipedia.org/wiki/${p.key}`, title: p.title, authors: [], kind: "encyclopedia" as const, abstract: p.description, open: { url: `https://en.wikipedia.org/wiki/${p.key}`, license: "cc-by-sa" }, from: ["Wikipedia"] }));
}

/** A DOI's legal open copy (Unpaywall). */
export async function openCopy(doi: string): Promise<Source["open"] | undefined> {
  const r = await getJson<{ best_oa_location?: { url?: string; url_for_pdf?: string | null; license?: string | null } | null }>(`https://api.unpaywall.org/v2/${enc(doi)}?email=${enc(CONTACT)}`);
  const b = r?.best_oa_location;
  return b?.url ? { url: b.url, ...(b.url_for_pdf ? { pdf: b.url_for_pdf } : {}), ...(b.license ? { license: b.license } : {}) } : undefined;
}

/** Whether Crossref has a retraction notice for this DOI (its Retraction Watch data). */
export async function retracted(doi: string): Promise<boolean> {
  const r = await getJson<{ message?: { items?: { "update-to"?: { DOI?: string; type?: string }[] }[] } }>(`https://api.crossref.org/works?filter=updates:${enc(doi)}&rows=5&mailto=${enc(CONTACT)}`);
  return (r?.message?.items ?? []).some((x) => (x["update-to"] ?? []).some((u) => doiOf(u.DOI) === doi && /retract/i.test(u.type ?? "")));
}

export type Where = "openalex" | "crossref" | "eric" | "wikipedia";
/** Look in several places at once; one list, each work once (the most complete record of it, with every service named). */
export async function findSources(q: string, opts: { where?: Where[]; n?: number; since?: number } = {}): Promise<{ sources: Source[]; failed: string[] }> {
  const where = opts.where ?? ["openalex", "crossref", "eric"];
  const n = Math.min(opts.n ?? 10, 25);
  const runs: [string, Promise<Source[]>][] = where.map((w) => [w, w === "openalex" ? openAlex(q, n, opts.since) : w === "crossref" ? crossref(q, n) : w === "eric" ? eric(q, n) : wikipedia(q, Math.min(n, 5))]);
  const failed: string[] = [];
  const all: Source[] = [];
  for (const [w, p] of runs) { const got = await p.catch(() => null); if (got === null) failed.push(w); else all.push(...got); }
  const byId = new Map<string, Source>();
  const titleKey = (s: Source) => s.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);
  const byTitle = new Map<string, string>();
  for (const s of all) {
    const key = s.doi ?? byTitle.get(titleKey(s)) ?? s.id;
    const was = byId.get(key);
    if (!was) { byId.set(key, s); byTitle.set(titleKey(s), key); continue; }
    // The same work again: keep what each knows (OpenAlex's citations and open copy, ERIC's peer review…).
    byId.set(key, { ...s, ...was, abstract: was.abstract ?? s.abstract, open: was.open ?? s.open, reviewed: was.reviewed ?? s.reviewed, retracted: was.retracted || s.retracted, cited: Math.max(was.cited ?? 0, s.cited ?? 0) || undefined, openalex: was.openalex ?? s.openalex, from: [...new Set([...was.from, ...s.from])] });
  }
  return { sources: [...byId.values()], failed };
}

/** Follow a work's citations: what it cites (back) or what cites it (forward), most cited first. By OpenAlex. */
export async function follow(source: Pick<Source, "openalex" | "doi">, way: "back" | "forward", n = 15): Promise<Source[]> {
  let id = source.openalex?.replace("https://openalex.org/", "");
  if (!id && source.doi) id = (await getJson<{ id?: string }>(`https://api.openalex.org/works/doi:${enc(source.doi)}?select=id&mailto=${enc(CONTACT)}${OA_KEY}`))?.id?.replace("https://openalex.org/", "");
  if (!id) return [];
  const filter = way === "back" ? `cited_by:${id}` : `cites:${id}`;
  const r = await getJson<{ results?: OAWork[] }>(`https://api.openalex.org/works?filter=${filter}&sort=cited_by_count:desc&per-page=${Math.min(n, 25)}&select=${OA_FIELDS}&mailto=${enc(CONTACT)}${OA_KEY}`);
  return (r?.results ?? []).map(fromOpenAlex).filter((s) => s.title);
}

/** A reference as someone wrote it (a student's reference list), matched by Crossref's bibliographic search and
 *  OpenAlex's title search: the closest records. Only the reference's own words are sent. */
export async function lookupReference(line: string, n = 3): Promise<Source[]> {
  const q = line.replace(/\s+/g, " ").slice(0, 300);
  const [cr, oa] = await Promise.all([
    getJson<{ message?: { items?: CRWork[] } }>(`https://api.crossref.org/works?query.bibliographic=${enc(q)}&rows=${n}&select=${CR_FIELDS}&mailto=${enc(CONTACT)}`),
    getJson<{ results?: OAWork[] }>(`https://api.openalex.org/works?search=${enc(q.replace(/https?:\S+/g, "").slice(0, 200))}&per-page=${n}&select=${OA_FIELDS}&mailto=${enc(CONTACT)}${OA_KEY}`),
  ]);
  return [...(cr?.message?.items ?? []).map(fromCrossref), ...(oa?.results ?? []).map(fromOpenAlex)].filter((x) => x.title);
}

/** A work by its title alone (as a reference line gives it): OpenAlex's title search and Crossref's, the closest records.
 *  A whole reference line can bury the title under names and a journal; its title alone finds older papers and law
 *  reviews that have no DOI. */
export async function lookupTitle(title: string, n = 3): Promise<Source[]> {
  const t = title.replace(/[^\p{L}\p{N}\s'-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  if (t.split(" ").length < 2) return [];
  const [oa, cr] = await Promise.all([
    getJson<{ results?: OAWork[] }>(`https://api.openalex.org/works?filter=title.search:${enc(t.replace(/,/g, " "))}&per-page=${n}&select=${OA_FIELDS}&mailto=${enc(CONTACT)}${OA_KEY}`),
    getJson<{ message?: { items?: CRWork[] } }>(`https://api.crossref.org/works?query.title=${enc(t)}&rows=${n}&select=${CR_FIELDS}&mailto=${enc(CONTACT)}`),
  ]);
  return [...(oa?.results ?? []).map(fromOpenAlex), ...(cr?.message?.items ?? []).map(fromCrossref)].filter((x) => x.title);
}

/** A source's record by its DOI, for checking what's said about it (authors, year, title, venue) against the record. */
export async function recordOf(doi: string): Promise<Source | null> {
  const r = await getJson<{ message?: CRWork }>(`https://api.crossref.org/works/${enc(doi)}?mailto=${enc(CONTACT)}`);
  if (r?.message?.DOI) return fromCrossref(r.message);
  const o = await getJson<OAWork>(`https://api.openalex.org/works/doi:${enc(doi)}?select=${OA_FIELDS}&mailto=${enc(CONTACT)}${OA_KEY}`);
  return o?.id ? fromOpenAlex(o) : null;
}
