// NSE "Integrated Filing" iXBRL pages print one reporting period each (the quarter and
// year to date, no prior-year column), so a year-on-year comparison needs two filings a
// year apart. Their file names carry the filing kind and date, e.g.
// INTEGRATED_FILING_INDAS_203666_23102026185843_iXBRL_WEB.html (results, filed 23 Oct 2026)
// INTEGRATED_FILING_GOVERNANCE_201109_14102026160346_iXBRL_WEB.html (no financial results).

const FILE = /^https:\/\/nsearchives\.nseindia\.com\/corporate\/ixbrl\/INTEGRATED_FILING_([A-Z]+(?:_[A-Z]+)*?)_\d+_(\d{2})(\d{2})(\d{4})\d{6}_iXBRL_WEB\.html(?:[?#]|$)/i;

export type NseStructuredFiling = { kind: string; filedOn: string; quarterEnd: string };

const QUARTER_ENDS = ["03-31", "06-30", "09-30", "12-31"];

/** The latest quarter end strictly before the filing date: the quarter the results cover. */
export function quarterEndBeforeFiling(filedOn: string): string {
  const year = Number(filedOn.slice(0, 4));
  const ends = [year - 1, year].flatMap((y) => QUARTER_ENDS.map((md) => `${y}-${md}`));
  return ends.filter((end) => end < filedOn).at(-1)!;
}

export function parseNseStructuredFilingUrl(url: string): NseStructuredFiling | null {
  const match = String(url).match(FILE);
  if (!match) return null;
  const [, kind, day, month, year] = match;
  const filedOn = `${year}-${month}-${day}`;
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(filedOn)) return null;
  return { kind: kind.toUpperCase(), filedOn, quarterEnd: quarterEndBeforeFiling(filedOn) };
}

/** Results filings; governance and other kinds hold no quarterly financial results. */
export const isNseResultsFiling = (filing: NseStructuredFiling | null) => filing?.kind === "INDAS";
export const isNseNonResultsFiling = (filing: NseStructuredFiling | null) => filing?.kind === "GOVERNANCE";

export const sameQuarterPriorYear = (quarterEnd: string) => `${Number(quarterEnd.slice(0, 4)) - 1}${quarterEnd.slice(4)}`;

/** Latest results quarter among the filings filed on or before the cutoff. */
export function latestNseResultsQuarter(urls: readonly string[], cutoff?: string | null): string | null {
  const quarters = urls.map(parseNseStructuredFilingUrl)
    .filter((filing): filing is NseStructuredFiling => isNseResultsFiling(filing) && (!cutoff || filing!.filedOn <= cutoff))
    .map((filing) => filing.quarterEnd).sort();
  return quarters.at(-1) ?? null;
}

/** Reads the period and basis that each NSE results filing declares about itself. */
export function readNseStructuredFilingHeader(text: string): { periodEnd: string | null; basis: "Standalone" | "Consolidated" | null } {
  const end = text.match(/Date of end of reporting period\s*\|\s*(\d{2})-(\d{2})-(\d{4})/i);
  const nature = text.match(/Nature of report standalone or consolidated\s*\|\s*(Standalone|Consolidated)/i);
  return {
    periodEnd: end ? `${end[3]}-${end[2]}-${end[1]}` : null,
    basis: nature ? (nature[1].toLowerCase() === "consolidated" ? "Consolidated" : "Standalone") : null,
  };
}

/** One leading line telling the extractor which period and basis a structured filing covers.
 * Deliberately free of unit words so it can never satisfy a unit check. */
export function nseStructuredFilingContextLine(url: string, text: string): string | null {
  if (!parseNseStructuredFilingUrl(url)) return null;
  const { periodEnd, basis } = readNseStructuredFilingHeader(text);
  if (!periodEnd || !basis) return null;
  return `[NSE structured results filing: ${basis}, quarter ending ${periodEnd}. It prints only this quarter and the year to date; the same quarter a year earlier is in its own separate filing. Pair only filings with the same basis.]`;
}
