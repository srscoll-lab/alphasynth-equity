/**
 * NSE results XBRL files downloaded BY HAND by the owner (26 Nov 2026).
 *
 * NSE's Terms of Use bar automated collection, so this module never contacts NSE. The owner
 * downloads a company's results XBRL files from NSE's website ("available for download") and
 * saves them, with NSE's own file names, in data/nse-xbrl-manual/<SYMBOL>/. This module reads
 * those local files and turns tagged figures into FCS evidence rows. No AI reads these figures.
 *
 * One XBRL filing holds only its own period (the quarter "OneD", the year to date "FourD" and the
 * balance sheet "OneI"), so every comparison needs two files: the quarter and the same quarter a
 * year earlier, on the same basis (consolidated preferred, else standalone).
 *
 * Both formats are read: the older Ind AS results taxonomy (in-bse-fin) and the integrated filing
 * taxonomy used since 2025 (in-capmkt). Tags are matched by their local name.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type XbrlSegment = { name: string; revenue: number };
export type XbrlFiling = {
  file: string; path: string; sha256: string;
  symbol: string; companyName: string;
  basis: "consolidated" | "standalone" | null;
  periodStart: string | null; periodEnd: string | null;
  /** The filing's own statement: "Quarterly", "Half Yearly", "Yearly"... */
  periodType: string | null;
  /** Figures in INR crore (the files tag rupees). */
  quarter: { revenue: number | null; pat: number | null; expenses: number | null; financeCosts: number | null; depreciation: number | null };
  balanceSheetDate: string | null;
  balanceSheet: { equityOwners: number | null; equityTotal: number | null; borrowingsCurrent: number | null; borrowingsNoncurrent: number | null };
  segments: XbrlSegment[];
  /** NSE archive address and filing time, rebuilt from NSE's own file name; null when renamed. */
  sourceUrl: string | null; filedAt: string | null;
  /** Set when the quarter was back-calculated from two printed filings. */
  derivedFrom?: string[];
};

const CRORE = 1e7;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The text of the first fact with this local name and context, or null. */
function fact(xml: string, local: string, context: string): string | null {
  const match = new RegExp(`<[\\w-]+:${escape(local)}\\b[^>]*\\bcontextRef="${escape(context)}"[^>]*>([^<]*)<`).exec(xml);
  return match ? match[1].trim() : null;
}
function firstFact(xml: string, locals: string[], context: string): string | null {
  for (const local of locals) { const value = fact(xml, local, context); if (value !== null && value !== "") return value; }
  return null;
}
const crore = (text: string | null) => (text === null || text === "" || !Number.isFinite(Number(text)) ? null : Number(text) / CRORE);

/** Period of a context, from the context itself (dates in the facts are used first where present). */
function contextPeriod(xml: string, id: string): { start: string | null; end: string | null; instant: string | null } {
  const block = new RegExp(`<xbrli:context id="${escape(id)}">([\\s\\S]*?)</xbrli:context>`).exec(xml)?.[1] || "";
  const pick = (tag: string) => new RegExp(`<xbrli:${tag}>([^<]+)</xbrli:${tag}>`).exec(block)?.[1]?.trim().slice(0, 10) || null;
  return { start: pick("startDate"), end: pick("endDate"), instant: pick("instant") };
}

/** NSE names its XBRL files INTEGRATED_FILING_INDAS_<id>_<ddmmyyyyhhmmss>_WEB.xml (or similar). */
export function nseSourceFromFileName(file: string): { sourceUrl: string | null; filedAt: string | null } {
  const name = file.split(/[\\/]/).pop() || "";
  const stamp = /_(\d{2})(\d{2})(\d{4})(\d{2})(\d{2})(\d{2})_[A-Za-z]*\.xml$/i.exec(name);
  const filedAt = stamp ? `${stamp[3]}-${stamp[2]}-${stamp[1]}T${stamp[4]}:${stamp[5]}:${stamp[6]}+05:30` : null;
  const isNse = /^[A-Z0-9_]+_WEB\.xml$/i.test(name);
  return { sourceUrl: isNse ? `https://nsearchives.nseindia.com/corporate/xbrl/${name}` : null, filedAt };
}

export function parseXbrlFiling(xml: string, path: string): XbrlFiling {
  const file = path.split(/[\\/]/).pop() || path;
  const symbol = firstFact(xml, ["Symbol"], "OneD")
    || /<xbrli:identifier scheme="[^"]*NSESymbol">([^<]+)</.exec(xml)?.[1]?.trim() || "";
  const basisText = (firstFact(xml, ["NatureOfReportStandaloneConsolidated"], "OneD") || "").toLowerCase();
  const period = contextPeriod(xml, "OneD");
  const instant = contextPeriod(xml, "OneI").instant;
  const segments: XbrlSegment[] = [];
  // Segment facts sit in contexts "One...D" on the ReportableSegmentsAxis; pair each name with its revenue.
  const described = new RegExp(`<[\\w-]+:DescriptionOfReportableSegment\\b[^>]*\\bcontextRef="(One[^"]*D)"[^>]*>([^<]*)<`, "g");
  for (const match of xml.matchAll(described)) {
    const revenue = crore(fact(xml, "SegmentRevenue", match[1]));
    const name = match[2].trim().replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
    // Accounting lines are not businesses: "Less: Inter segment" (Lupin), eliminations, unallocated items (26 Nov 2026).
    if (/inter[\s-]*segment|eliminat|unallocat|reconcil|^less|^total/i.test(name)) continue;
    if (name && revenue !== null && !segments.some((segment) => segment.name.toLowerCase() === name.toLowerCase())) segments.push({ name, revenue });
  }
  return {
    file, path, sha256: createHash("sha256").update(xml).digest("hex"),
    symbol: symbol.toUpperCase(), companyName: firstFact(xml, ["NameOfTheCompany", "NameOfCompany"], "OneD") || symbol,
    basis: basisText.startsWith("consolidated") ? "consolidated" : basisText.startsWith("standalone") ? "standalone" : null,
    // The OneD context's own dates first: Siemens' Mar 2025 file tags DateOfStartOfReportingPeriod 2024-01-01 (26 Nov 2026).
    periodStart: period.start || firstFact(xml, ["DateOfStartOfReportingPeriod"], "OneD")?.slice(0, 10) || null,
    periodEnd: period.end || firstFact(xml, ["DateOfEndOfReportingPeriod"], "OneD")?.slice(0, 10) || null,
    periodType: firstFact(xml, ["TypeOfReportingPeriod"], "OneD"),
    quarter: {
      revenue: crore(firstFact(xml, ["RevenueFromOperations"], "OneD")),
      pat: crore(firstFact(xml, ["ProfitLossForPeriod"], "OneD")),
      expenses: crore(firstFact(xml, ["Expenses"], "OneD")),
      financeCosts: crore(firstFact(xml, ["FinanceCosts"], "OneD")),
      depreciation: crore(firstFact(xml, ["DepreciationDepletionAndAmortisationExpense", "DepreciationAndAmortisationExpense"], "OneD")),
    },
    balanceSheetDate: instant,
    balanceSheet: {
      equityOwners: crore(firstFact(xml, ["EquityAttributableToOwnersOfParent"], "OneI")),
      equityTotal: crore(firstFact(xml, ["Equity"], "OneI")),
      borrowingsCurrent: crore(firstFact(xml, ["BorrowingsCurrent"], "OneI")),
      borrowingsNoncurrent: crore(firstFact(xml, ["BorrowingsNoncurrent"], "OneI")),
    },
    segments,
    ...nseSourceFromFileName(file),
  };
}

export function manualXbrlFolder(root = "data/nse-xbrl-manual"): string { return root; }

/** Every readable XBRL file in data/nse-xbrl-manual/<SYMBOL>/. */
export function loadManualXbrl(symbol: string, root = manualXbrlFolder()): XbrlFiling[] {
  const dir = join(root, symbol.toUpperCase());
  if (!existsSync(dir)) return [];
  // _sources.json (written by scripts/fetch-nse-xbrl.mjs) holds each file's exact NSE address and broadcast time.
  const sourcesPath = join(dir, "_sources.json");
  const sources: Record<string, { url?: string; broadcast?: string }> = existsSync(sourcesPath) ? JSON.parse(readFileSync(sourcesPath, "utf8")) : {};
  return readdirSync(dir).filter((name) => /\.xml$/i.test(name)).map((name) => {
    const path = join(dir, name);
    const filing = parseXbrlFiling(readFileSync(path, "utf8"), path);
    const known = sources[name];
    if (known?.url && /^https:\/\/nsearchives\.nseindia\.(?:com|in)\//.test(known.url)) filing.sourceUrl = known.url;
    if (known?.broadcast && /^\d{4}-\d{2}-\d{2}T/.test(known.broadcast)) filing.filedAt = `${known.broadcast}+05:30`;
    return filing;
  });
}

const yearBefore = (iso: string) => `${Number(iso.slice(0, 4)) - 1}${iso.slice(4)}`;
const months = (start: string | null, end: string | null) => start && end
  ? (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(end.slice(5, 7)) - Number(start.slice(5, 7)) + 1 : 0;
/** June and December quarters print no balance sheet; use the latest half-year one (Mar / Sep). */
export function halfYearBalanceSheetEnd(quarterEnd: string): string {
  const year = quarterEnd.slice(0, 4);
  if (quarterEnd.endsWith("-06-30")) return `${year}-03-31`;
  if (quarterEnd.endsWith("-12-31")) return `${year}-09-30`;
  return quarterEnd;
}
export function fiscalQuarterLabel(end: string): string {
  const y = Number(end.slice(0, 4)), m = Number(end.slice(5, 7));
  return `Q${m === 3 ? 4 : m / 3 - 1} FY${String((m === 3 ? y : y + 1) % 100).padStart(2, "0")}`;
}

/** Which files a quarter needs, for the owner's download list. */
export function filesNeededFor(quarterEnd: string): string[] {
  const balance = halfYearBalanceSheetEnd(quarterEnd);
  return [...new Set([quarterEnd, yearBefore(quarterEnd), balance, yearBefore(balance)])].sort();
}

/**
 * Back-calculation (owner, 19 Nov 2026): when a company filed six-month figures instead of the quarter
 * (Sky Gold, Sep 2025), quarter = half-year (printed) minus the first quarter (printed), same basis.
 */
function derivedQuarter(filings: XbrlFiling[], end: string, basis: string): XbrlFiling | null {
  const half = filings.find((f) => f.basis === basis && f.periodEnd === end && /half/i.test(f.periodType || ""));
  if (!half || !half.periodStart) return null;
  const firstEnd = new Date(Date.UTC(Number(half.periodStart.slice(0, 4)), Number(half.periodStart.slice(5, 7)) + 2, 0)).toISOString().slice(0, 10);
  const first = filings.find((f) => f.basis === basis && f.periodEnd === firstEnd && /^quarterly$/i.test(f.periodType || ""));
  if (!first) return null;
  const minus = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
  const q = half.quarter, p = first.quarter;
  return { ...half, periodType: "Quarterly (computed: half-year minus first quarter)",
    periodStart: new Date(Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 3, 1)).toISOString().slice(0, 10),
    quarter: { revenue: minus(q.revenue, p.revenue), pat: minus(q.pat, p.pat), expenses: minus(q.expenses, p.expenses),
      financeCosts: minus(q.financeCosts, p.financeCosts), depreciation: minus(q.depreciation, p.depreciation) },
    segments: half.segments.flatMap((s) => { const f = first.segments.find((x) => x.name.toLowerCase() === s.name.toLowerCase());
      return f ? [{ name: s.name, revenue: s.revenue - f.revenue }] : []; }),
    derivedFrom: [half.file, first.file] } as XbrlFiling;
}
function quarterFiling(filings: XbrlFiling[], end: string, basis: string): XbrlFiling | null {
  // A quarter by its dates, or by the filing's own "Quarterly" when a start date is mis-tagged (Siemens Mar 2025);
  // "Half Yearly" files hold six-month figures and are never used as a quarter (Sky Gold Sep 2025).
  return filings.find((f) => f.basis === basis && f.periodEnd === end && !/half|year/i.test(f.periodType || "")
    && (months(f.periodStart, f.periodEnd) === 3 || /^quarterly$/i.test(f.periodType || ""))) || derivedQuarter(filings, end, basis);
}

/**
 * Evidence rows (the app's dynamic-evidence row shape) for one quarter, from the owner's files.
 * Returns the rows plus a plain list of what was missing.
 */
export function xbrlEvidenceRows(symbol: string, quarterEnd: string, filings: XbrlFiling[]) {
  const missing: string[] = [];
  const rows: Record<string, any>[] = [];
  const basis = (["consolidated", "standalone"] as const).find((b) => quarterFiling(filings, quarterEnd, b) && quarterFiling(filings, yearBefore(quarterEnd), b));
  if (!basis) {
    missing.push(`quarter files: ${fiscalQuarterLabel(quarterEnd)} and ${fiscalQuarterLabel(yearBefore(quarterEnd))} on the same basis`);
    return { rows, missing, basis: null };
  }
  const current = quarterFiling(filings, quarterEnd, basis)!;
  const previous = quarterFiling(filings, yearBefore(quarterEnd), basis)!;
  const doc = (f: XbrlFiling) => ({
    source_ref: f.sourceUrl, source_date: f.filedAt?.slice(0, 10) || null, document_sha256: f.sha256,
    archived_document_uri: `local-archive://data/nse-xbrl-manual/${symbol}/${f.file}`, source_type: "nse_xbrl_owner_download",
    media_type: "application/xml",
  });
  const pair = (prev: XbrlFiling, cur: XbrlFiling, extra: Record<string, any>) => {
    if (!cur.sourceUrl || !prev.sourceUrl) { missing.push(`NSE file name kept (renamed file: ${!cur.sourceUrl ? cur.file : prev.file})`); return; }
    rows.push({ ...doc(cur), previous_document: doc(prev), consolidation_basis: basis, ...extra });
  };
  const quarterRow = (factor: string, metric: string, label: string, prevValue: number | null, curValue: number | null, unit = "INR crore") => {
    if (prevValue === null || curValue === null) { missing.push(`${metric} not tagged`); return; }
    const derived = [current, previous].filter((f) => f.derivedFrom);
    if (derived.length) label = `${label} (computed: half-year minus first quarter for ${derived.map((f) => fiscalQuarterLabel(f.periodEnd!)).join(", ")})`;
    pair(previous, current, { factor, metric_name: metric, comparison_basis: "same_quarter_prior_year",
      previous_period: fiscalQuarterLabel(previous.periodEnd!), current_period: fiscalQuarterLabel(current.periodEnd!),
      previous_period_end_date: previous.periodEnd, current_period_end_date: current.periodEnd,
      previous_value: Number(prevValue.toFixed(4)), current_value: Number(curValue.toFixed(4)), unit, quoted_label: label });
  };
  quarterRow("earnings", "revenue", "XBRL RevenueFromOperations", previous.quarter.revenue, current.quarter.revenue);
  quarterRow("earnings", "pat", "XBRL ProfitLossForPeriod", previous.quarter.pat, current.quarter.pat);
  // Back-calculated from printed figures (owner, 19 Nov 2026): EBITDA = revenue - (expenses - finance costs - depreciation).
  const margin = (f: XbrlFiling) => {
    const q = f.quarter;
    if ([q.revenue, q.expenses, q.financeCosts, q.depreciation].some((v) => v === null) || !q.revenue) return null;
    return ((q.revenue! - (q.expenses! - q.financeCosts! - q.depreciation!)) / q.revenue!) * 100;
  };
  quarterRow("economics", "ebitda_margin", "Computed from printed figures: XBRL (RevenueFromOperations - (Expenses - FinanceCosts - Depreciation)) / RevenueFromOperations",
    margin(previous), margin(current), "percent");
  // Execution: segments named in both years.
  const common = current.segments.filter((s) => previous.segments.some((p) => p.name.toLowerCase() === s.name.toLowerCase()));
  if (current.segments.length < 2) missing.push("execution: single-segment company (no segment table in XBRL)");
  else if (!common.length) missing.push("execution: no segment named in both years");
  else for (const segment of common) {
    const before = previous.segments.find((p) => p.name.toLowerCase() === segment.name.toLowerCase())!;
    quarterRow("execution", "segment_revenue", segment.name, before.revenue, segment.revenue);
    // The segment's printed name identifies the series across quarters (fcs-segment-alignment reads source_metric_label).
    rows[rows.length - 1].source_metric_label = segment.name;
  }
  // Balance Sheet: owners' equity at the (half-year) balance sheet date against a year earlier.
  const bsEnd = halfYearBalanceSheetEnd(quarterEnd);
  const bsFile = (end: string) => filings.find((f) => f.basis === basis && f.balanceSheetDate === end
    && (f.balanceSheet.equityOwners !== null || f.balanceSheet.equityTotal !== null)) || null;
  const bsCurrent = bsFile(bsEnd), bsPrevious = bsFile(yearBefore(bsEnd));
  if (!bsCurrent || !bsPrevious) missing.push(`balance sheet files: ${bsEnd} and ${yearBefore(bsEnd)}`);
  else {
    const equity = (f: XbrlFiling) => f.balanceSheet.equityOwners ?? f.balanceSheet.equityTotal;
    const label = bsCurrent.balanceSheet.equityOwners !== null ? "XBRL EquityAttributableToOwnersOfParent" : "XBRL Equity";
    pair(bsPrevious, bsCurrent, { factor: "balance_sheet", metric_name: "net_worth", comparison_basis: "point_in_time_prior_period",
      previous_period: `As at ${yearBefore(bsEnd)}`, current_period: `As at ${bsEnd}`,
      previous_period_end_date: yearBefore(bsEnd), current_period_end_date: bsEnd,
      previous_value: Number(equity(bsPrevious)!.toFixed(4)), current_value: Number(equity(bsCurrent)!.toFixed(4)), unit: "INR crore", quoted_label: label });
  }
  return { rows, missing, basis };
}
