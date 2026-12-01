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
export type LenderFigures = {
  kind: "bank" | "nbfc";
  interestIncome: number | null; interestExpense: number | null; netTotalIncome: number | null; operatingExpenses: number | null;
  pat: number | null; gnpaPct: number | null; nnpaPct: number | null; capitalPct: number | null; capitalLabel: string | null;
  loans: number | null; loansLabel: string | null;
};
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
  /** Lender figures (owner-approved financials method, 27 Nov 2026); null for other companies. Money in INR crore, ratios in percent. */
  lender: LenderFigures | null;
  /** Holding-company / conglomerate figures (owner-approved 30 Nov 2026), INR crore: share of associates' profit, total income. */
  holdco?: { associates: number | null; totalIncome: number | null };
  /** Insurer figures (owner-approved 30 Nov 2026): premium in INR crore, solvency in times. */
  insurer?: InsurerFigures | null;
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
    lender: lenderFigures(xml),
    holdco: {
      associates: crore(firstFact(xml, ["ShareOfProfitLossOfAssociatesAndJointVenturesAccountedForUsingEquityMethod"], "OneD")),
      totalIncome: crore(firstFact(xml, ["Income", "TotalIncome"], "OneD")),
    },
    insurer: insurerFigures(xml),
    ...nseSourceFromFileName(file),
  };
}

/** Ratios are tagged as fractions (0.0102 = 1.02%). */
const percent = (text: string | null) => (text === null || text === "" || !Number.isFinite(Number(text)) ? null : Number(text) * 100);
/**
 * Banks file the banking schedule (InterestEarned, InterestExpended, PercentageOfGrossNpa ...). Ratios are printed only in
 * standalone results, so banks are fetched standalone. NBFCs: see nbfcFigures.
 */
function lenderFigures(xml: string): LenderFigures | null {
  const sum = (...values: Array<number | null>) => (values.some((v) => v === null) ? null : values.reduce((a, b) => a! + b!, 0));
  const money = (local: string, context = "OneD") => crore(fact(xml, local, context));
  if (fact(xml, "InterestExpended", "OneD") !== null) {
    const gnpa = percent(firstFact(xml, ["PercentageOfGrossNpa"], "OneD")), nnpa = percent(firstFact(xml, ["PercentageOfNpa"], "OneD"));
    const cet1 = percent(firstFact(xml, ["CET1Ratio"], "OneD"));
    const earned = money("InterestEarned"), expended = money("InterestExpended");
    return { kind: "bank", interestIncome: earned, interestExpense: expended,
      netTotalIncome: sum(earned, expended === null ? null : -expended, money("OtherIncome")), operatingExpenses: money("OperatingExpenses"),
      pat: crore(firstFact(xml, ["ProfitLossForThePeriod", "ProfitLossForPeriod"], "OneD")),
      // A consolidated bank filing prints the ratios as 0; treat 0 as not printed.
      gnpaPct: gnpa || null, nnpaPct: nnpa === 0 && !gnpa ? null : nnpa, capitalPct: cet1 || null, capitalLabel: cet1 ? "XBRL CET1Ratio" : null,
      loans: money("Advances", "OneI"), loansLabel: "XBRL Advances" };
  }
  // NBFC / housing finance (Ind AS NBFC schedule): no NPA or capital ratios in the filing; those come from the company's presentation.
  if (fact(xml, "InterestEarned", "OneD") !== null && fact(xml, "FinanceCosts", "OneD") !== null) {
    const finance = money("FinanceCosts");
    return { kind: "nbfc", interestIncome: money("InterestEarned"), interestExpense: finance,
      netTotalIncome: sum(money("RevenueFromOperations"), money("OtherIncome"), finance === null ? null : -finance),
      operatingExpenses: sum(money("EmployeeBenefitExpense"), money("OtherExpenses"), money("DepreciationDepletionAndAmortisationExpense")),
      pat: crore(firstFact(xml, ["ProfitLossForPeriod"], "OneD")),
      gnpaPct: null, nnpaPct: null, capitalPct: null, capitalLabel: null,
      loans: money("Loans", "OneI"), loansLabel: "XBRL Loans" };
  }
  return null;
}

/** Owner-approved lender list (27 Nov 2026): only these companies are scored with lender measures. */
let lenderSymbols: Set<string> | null = null;
export function isApprovedLender(symbol: string): boolean {
  if (!lenderSymbols) {
    const path = "data/fcs-financials-universe-20261127.json";
    const list = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
    lenderSymbols = new Set([...(list.banks || []), ...(list.lenders || [])]);
  }
  return lenderSymbols.has(symbol.toUpperCase());
}

let bankSymbols: Set<string> | null = null;
export function isBank(symbol: string): boolean {
  if (!bankSymbols) {
    const path = "data/fcs-financials-universe-20261127.json";
    bankSymbols = new Set(existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).banks || [] : []);
  }
  return bankSymbols.has(symbol.toUpperCase());
}

/** Owner-approved 30 Nov 2026 (docs/FCS_INSURANCE_HOLDCO_METHOD_DRAFT_20261130.md): measure group by symbol. */
export type FinancialGroup = "holdco" | "conglomerate" | "life" | "general";
let groupBySymbol: Map<string, FinancialGroup> | null = null;
export function financialGroup(symbol: string): FinancialGroup | null {
  if (!groupBySymbol) {
    const path = "data/fcs-financials-universe-20261127.json";
    const list = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
    groupBySymbol = new Map<string, FinancialGroup>([
      ...(list.holdco_investment || []).map((s: string) => [s, "holdco"] as const),
      ...(list.conglomerates || []).map((s: string) => [s, "conglomerate"] as const),
      ...(list.life_insurers || []).map((s: string) => [s, "life"] as const),
      ...(list.general_insurers || []).map((s: string) => [s, "general"] as const),
    ]);
  }
  return groupBySymbol.get(symbol.toUpperCase()) ?? null;
}

export type InsurerFigures = { premium: number | null; premiumLabel: string | null; solvency: number | null; solvencyLabel: string | null;
  pat: number | null; equity: number | null; combinedPct?: number | null; combinedLabel?: string; indAs?: boolean; segments?: XbrlSegment[] };
/**
 * Insurer schedules (30 Nov 2026). Life (INTEGRATED_FILING_LI): GrossPremiumIncome, ProfitLossAfterTaxAndExtraordinaryItems,
 * SolvencyRatio in times (1.97), equity = ShareCapital + ReservesAndSurplus. Consolidated LIC files carry no solvency ratio.
 */
function insurerFigures(xml: string): InsurerFigures | null {
  const money = (locals: string[], context = "OneD") => crore(firstFact(xml, locals, context));
  const premiumTags = ["GrossPremiumIncome", "GrossDirectPremium", "GrossDirectPremiumIncome", "GrossWrittenPremium", "GrossPremiumWritten", "GrossPremiumsWritten"];
  const premiumTag = premiumTags.find((t) => { const v = fact(xml, t, "OneD"); return v !== null && v !== ""; });
  if (!premiumTag) return null;
  // Ind AS 117 insurer filings (IF_INS_COM_IND_AS, Go Digit / Star Health from 2026): gross written premium sits in the
  // analytical-ratio block without a unit and in lakh (257145 = Rs 2,571 cr); claims and expense ratios are printed in percent.
  const indAs = fact(xml, "InsuranceRevenue", "OneD") !== null;
  const premiumElement = new RegExp(`<[\\w-]+:${premiumTag}\\b[^>]*\\bcontextRef="OneD"[^>]*>`).exec(xml)?.[0] || "";
  const lakh = !/unitRef=/.test(premiumElement);
  const claims = Number(firstFact(xml, ["ClaimsRatioForGeneralInsuranceBusinessAndClaimsExperienceRatioForLifeInsuranceBusiness"], "OneD"));
  const expense = Number(firstFact(xml, ["ExpenseRatio"], "OneD"));
  const solvencyText = firstFact(xml, ["SolvencyRatio"], "OneD") ?? firstFact(xml, ["SolvencyRatio"], "OneI");
  const solvency = solvencyText === null || !Number.isFinite(Number(solvencyText)) || Number(solvencyText) === 0 ? null : Number(solvencyText);
  // HDFC Life Sep 2025 tags balance-sheet ReservesAndSurplus as 68 cr; its analytical-ratio "ReservesAndSurplusExcludingRevaluationReserve"
  // (14,270 cr) agrees with the next year's balance sheet, so that line is read first.
  const shareCapital = money(["ShareCapital", "EquityShareCapital"], "OneI");
  const reserves = money(["ReservesAndSurplusExcludingRevaluationReserve"], "OneD") ?? money(["ReservesAndSurplus"], "OneI");
  const rawPremium = Number(firstFact(xml, [premiumTag], "OneD"));
  // Net premium by line (owner, 30 Nov 2026: "use the XBRL for the insurance companies"). Life: contexts named by
  // DescriptionOfReportableSegments (Participating Life, Linked Individual Life ...); general: SegmentRevenueAxis members
  // (Motor, Fire, HealthRetail ...). Only quarter contexts (start/end three months apart, ending at OneD's end).
  const oneEnd = contextPeriod(xml, "OneD").end;
  const segments: XbrlSegment[] = [];
  const addSegment = (name: string, context: string) => {
    const period = contextPeriod(xml, context);
    if (period.end !== oneEnd || months(period.start, period.end) !== 3) return;
    const value = crore(fact(xml, "NetPremium", context));
    if (name && value !== null && value !== 0 && !segments.some((s) => s.name.toLowerCase() === name.toLowerCase())) segments.push({ name, revenue: value });
  };
  for (const m of xml.matchAll(/<[\w-]+:DescriptionOfReportableSegments\b[^>]*\bcontextRef="([^"]+)"[^>]*>([^<]*)</g)) {
    const name = m[2].trim().replace(/&amp;/g, "&");
    if (!/total|eliminat|unallocat|shareholder/i.test(name)) addSegment(name, m[1]);
  }
  for (const m of xml.matchAll(/<xbrli:context id="([^"]+)">(?:(?!<\/xbrli:context>)[\s\S])*?SegmentRevenueAxis">in-capmkt:([A-Za-z0-9]+)Member</g)) {
    const name = m[2].replace(/([a-z])([A-Z])/g, "$1 $2").replace(/Including/g, "incl.");
    if (!/total|other reportable|eliminat/i.test(name)) addSegment(name, m[1]);
  }
  return { premium: lakh ? (Number.isFinite(rawPremium) ? rawPremium / 100 : null) : money([premiumTag]),
    premiumLabel: `XBRL ${premiumTag}${lakh ? " (printed in lakh, shown in crore)" : ""}`, indAs, segments,
    // Filings print solvency as 1.97 (times), 197 (percent) or 0.0197 (percent tagged as a fraction): all read as 1.97.
    solvency: solvency === null ? null : solvency > 20 ? solvency / 100 : solvency < 0.2 ? solvency * 100 : solvency,
    solvencyLabel: solvency === null ? null : "XBRL SolvencyRatio",
    pat: money(["ProfitLossAfterTaxAndExtraordinaryItems", "ProfitLossAfterTax", "ProfitLossForPeriod", "ProfitLossForThePeriod"]),
    // General insurers (INTEGRATED_FILING_GI) tag CombinedRatio as a fraction (1.0705 = 107.05%).
    combinedPct: percent(firstFact(xml, ["CombinedRatio"], "OneD")) || (indAs && claims > 0 && expense > 0 ? claims + expense : null),
    combinedLabel: fact(xml, "CombinedRatio", "OneD") ? "XBRL CombinedRatio" : "Computed from printed figures: XBRL claims ratio + expense ratio",
    equity: shareCapital !== null && reserves !== null ? shareCapital + reserves : null };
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
  // Sanity (27 Nov 2026): a six-month figure must be well above the first quarter's. IDFC First's Sep 2025 file is dated
  // six months but holds a quarter-sized figure; such a file is not back-calculated.
  const sixMonth = half.lender?.interestIncome ?? q.revenue, firstQuarter = first.lender?.interestIncome ?? p.revenue;
  if (sixMonth === null || firstQuarter === null || sixMonth < firstQuarter * 1.5) return null;
  const hl = half.lender, fl = first.lender;
  const lender = hl && fl ? { ...hl, interestIncome: minus(hl.interestIncome, fl.interestIncome), interestExpense: minus(hl.interestExpense, fl.interestExpense),
    netTotalIncome: minus(hl.netTotalIncome, fl.netTotalIncome), operatingExpenses: minus(hl.operatingExpenses, fl.operatingExpenses), pat: minus(hl.pat, fl.pat) } : null;
  return { ...half, periodType: "Quarterly (computed: half-year minus first quarter)",
    periodStart: new Date(Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 3, 1)).toISOString().slice(0, 10),
    quarter: { revenue: minus(q.revenue, p.revenue), pat: minus(q.pat, p.pat), expenses: minus(q.expenses, p.expenses),
      financeCosts: minus(q.financeCosts, p.financeCosts), depreciation: minus(q.depreciation, p.depreciation) },
    segments: half.segments.flatMap((s) => { const f = first.segments.find((x) => x.name.toLowerCase() === s.name.toLowerCase());
      return f ? [{ name: s.name, revenue: s.revenue - f.revenue }] : []; }),
    // Lender flows back-calculated the same way; ratios and the loan book are as at the half-year date (= the quarter end).
    lender,
    holdco: half.holdco && first.holdco ? { associates: minus(half.holdco.associates, first.holdco.associates),
      totalIncome: minus(half.holdco.totalIncome, first.holdco.totalIncome) } : undefined,
    insurer: half.insurer && first.insurer ? { ...half.insurer, premium: minus(half.insurer.premium, first.insurer.premium),
      pat: minus(half.insurer.pat, first.insurer.pat) } : null,
    derivedFrom: [half.file, first.file] } as XbrlFiling;
}
function quarterFiling(filings: XbrlFiling[], end: string, basis: string): XbrlFiling | null {
  // A quarter by its dates, or by the filing's own "Quarterly" when a start date is mis-tagged (Siemens Mar 2025);
  // "Half Yearly" files hold six-month figures and are never used as a quarter (Sky Gold Sep 2025).
  return filings.find((f) => f.basis === basis && f.periodEnd === end && !/half|year/i.test(f.periodType || "")
    && (months(f.periodStart, f.periodEnd) === 3 || /^quarterly$/i.test(f.periodType || ""))) || derivedQuarter(filings, end, basis)
    || misTaggedQuarter(filings, end, basis);
}
/**
 * 1 Dec 2026: some Sep 2025 bank filings (Axis Bank, IDFC First) are tagged "Half Yearly" with Apr-Sep dates but print
 * quarter-sized figures (Axis PAT 5,090 cr vs Q1 5,806 cr). When the six-month check fails because the figure is below
 * 1.5x the first quarter, the file is that quarter mis-tagged: used as the quarter, with the reason in its period type.
 */
function misTaggedQuarter(filings: XbrlFiling[], end: string, basis: string): XbrlFiling | null {
  const half = filings.find((f) => f.basis === basis && f.periodEnd === end && /half/i.test(f.periodType || ""));
  if (!half || !half.periodStart) return null;
  const firstEnd = new Date(Date.UTC(Number(half.periodStart.slice(0, 4)), Number(half.periodStart.slice(5, 7)) + 2, 0)).toISOString().slice(0, 10);
  const first = filings.find((f) => f.basis === basis && f.periodEnd === firstEnd && /^quarterly$/i.test(f.periodType || ""));
  const size = (f: XbrlFiling) => f.lender?.interestIncome ?? f.quarter.revenue;
  const h = half ? size(half) : null, q = first ? size(first) : null;
  if (h === null || q === null || q <= 0 || h >= q * 1.5 || h < q * 0.6) return null;
  return { ...half, periodType: "Quarterly (file tagged half-yearly; figures are quarter-sized, read as the quarter)",
    periodStart: new Date(Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 3, 1)).toISOString().slice(0, 10) } as XbrlFiling;
}

/**
 * Evidence rows (the app's dynamic-evidence row shape) for one quarter, from the owner's files.
 * Returns the rows plus a plain list of what was missing.
 */
export function xbrlEvidenceRows(symbol: string, quarterEnd: string, filings: XbrlFiling[]) {
  const missing: string[] = [];
  const rows: Record<string, any>[] = [];
  // Banks print NPA and capital ratios only in standalone results (27 Nov 2026), so they try standalone first (1 Dec 2026).
  const order = isBank(symbol) ? (["standalone", "consolidated"] as const) : (["consolidated", "standalone"] as const);
  const basis = order.find((b) => quarterFiling(filings, quarterEnd, b) && quarterFiling(filings, yearBefore(quarterEnd), b));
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
  if (current.lender && previous.lender && isApprovedLender(symbol)) {
    lenderRows(current.lender, previous.lender);
    return { rows, missing, basis };
  }
  const group = financialGroup(symbol);
  if (group === "life" || group === "general") {
    insurerRows(group);
    return { rows, missing, basis };
  }
  quarterRow("earnings", "revenue", "XBRL RevenueFromOperations", previous.quarter.revenue, current.quarter.revenue);
  quarterRow("earnings", "pat", "XBRL ProfitLossForPeriod", previous.quarter.pat, current.quarter.pat);
  // Financials method (owner-approved 27 Nov 2026, docs/FCS_FINANCIALS_METHOD_DRAFT_20261127.md): same four factors, lender measures.
  function lenderRows(cur: LenderFigures, prev: LenderFigures) {
    const nii = (l: LenderFigures) => (l.interestIncome === null || l.interestExpense === null ? null : l.interestIncome - l.interestExpense);
    const income = cur.kind === "bank" ? "InterestEarned - InterestExpended" : "InterestEarned - FinanceCosts";
    quarterRow("earnings", "net_interest_income", `Computed from printed figures: XBRL ${income}`, nii(prev), nii(cur));
    quarterRow("earnings", "pat", "XBRL profit for the period", prev.pat, cur.pat);
    const costRatio = (l: LenderFigures) => (l.netTotalIncome && l.operatingExpenses !== null ? (l.operatingExpenses / l.netTotalIncome) * 100 : null);
    quarterRow("economics", "opex_to_net_total_income", cur.kind === "bank"
      ? "Computed from printed figures: XBRL OperatingExpenses / (InterestEarned - InterestExpended + OtherIncome)"
      : "Computed from printed figures: XBRL (EmployeeBenefitExpense + OtherExpenses + Depreciation) / (RevenueFromOperations + OtherIncome - FinanceCosts)",
      costRatio(prev), costRatio(cur), "percent");
    // Point-in-time measures, compared with the same date a year earlier.
    const asAt = (factor: string, metric: string, label: string, p: number | null, c: number | null, unit: string, prevFile = previous, curFile = current) => {
      if (p === null || c === null) { missing.push(`${metric} not tagged`); return; }
      pair(prevFile, curFile, { factor, metric_name: metric, comparison_basis: "point_in_time_prior_period",
        previous_period: `As at ${prevFile.balanceSheetDate || prevFile.periodEnd}`, current_period: `As at ${curFile.balanceSheetDate || curFile.periodEnd}`,
        previous_period_end_date: prevFile.balanceSheetDate || prevFile.periodEnd, current_period_end_date: curFile.balanceSheetDate || curFile.periodEnd,
        previous_value: Number(p.toFixed(4)), current_value: Number(c.toFixed(4)), unit, quoted_label: label });
    };
    // Execution: the loan book at the half-year balance sheet (June / December results print none).
    const bsEnd = halfYearBalanceSheetEnd(quarterEnd);
    const loanFile = (end: string) => filings.find((f) => f.basis === basis && f.balanceSheetDate === end && f.lender?.loans != null) || null;
    const lc = loanFile(bsEnd), lp = loanFile(yearBefore(bsEnd));
    // The checkpoint quarter must match Execution's date, so June / December quarters take the loan book from the presentation.
    if (bsEnd !== quarterEnd) missing.push("execution: loan book for this quarter comes from the company's presentation");
    else if (lc && lp) asAt("execution", "loan_assets", lc.lender!.loansLabel || "XBRL loans", lp.lender!.loans, lc.lender!.loans, "INR crore", lp, lc);
    else missing.push(`execution: loan book at ${bsEnd} and ${yearBefore(bsEnd)}`);
    const quarterAsAt = (metric: string, label: string, p: number | null, c: number | null) => {
      if (p === null || c === null) { missing.push(`${metric} not tagged`); return; }
      pair(previous, current, { factor: "balance_sheet", metric_name: metric, comparison_basis: "point_in_time_prior_period",
        previous_period: `As at ${previous.periodEnd}`, current_period: `As at ${current.periodEnd}`,
        previous_period_end_date: previous.periodEnd, current_period_end_date: current.periodEnd,
        previous_value: Number(p.toFixed(4)), current_value: Number(c.toFixed(4)), unit: "percent", quoted_label: label });
    };
    if (cur.kind === "nbfc") { missing.push("balance_sheet: NBFC asset quality comes from the company's presentation"); return; }
    quarterAsAt("gnpa", "XBRL gross NPA %", prev.gnpaPct, cur.gnpaPct);
    quarterAsAt("nnpa", "XBRL net NPA %", prev.nnpaPct, cur.nnpaPct);
    if (cur.capitalLabel) quarterAsAt("capital_adequacy", cur.capitalLabel, prev.capitalPct, cur.capitalPct);
  }
  // Back-calculated from printed figures (owner, 19 Nov 2026): EBITDA = revenue - (expenses - finance costs - depreciation).
  const margin = (f: XbrlFiling) => {
    const q = f.quarter;
    if ([q.revenue, q.expenses, q.financeCosts, q.depreciation].some((v) => v === null) || !q.revenue) return null;
    return ((q.revenue! - (q.expenses! - q.financeCosts! - q.depreciation!)) / q.revenue!) * 100;
  };
  if (group === "holdco" || group === "conglomerate") {
    // Owner-approved 30 Nov 2026: EBITDA margin means nothing where interest is a cost of business; PAT margin on total income instead.
    // Holding companies: profit is mostly the share of associates, which sits outside total income, so the margin is taken on
    // look-through income (total income + share of associates' profit), else it reads 400-1,100% (Bajaj Holdings).
    const patMargin = (f: XbrlFiling) => {
      const base = f.holdco?.totalIncome ?? f.quarter.revenue;
      const income = base === null ? null : group === "holdco" ? base + (f.holdco?.associates ?? 0) : base;
      return f.quarter.pat === null || !income ? null : (f.quarter.pat / income) * 100;
    };
    quarterRow("economics", "pat_margin", group === "holdco"
      ? "Computed from printed figures: XBRL ProfitLossForPeriod / (Income + ShareOfProfitLossOfAssociatesAndJointVentures)"
      : "Computed from printed figures: XBRL ProfitLossForPeriod / Income (total income)",
      patMargin(previous), patMargin(current), "percent");
  } else quarterRow("economics", "ebitda_margin", "Computed from printed figures: XBRL (RevenueFromOperations - (Expenses - FinanceCosts - Depreciation)) / RevenueFromOperations",
    margin(previous), margin(current), "percent");
  // Execution: segments named in both years; investment holding companies use the look-through share of associates' profit.
  const common = current.segments.filter((s) => previous.segments.some((p) => p.name.toLowerCase() === s.name.toLowerCase()));
  if (group === "holdco") {
    const p = previous.holdco?.associates ?? null, c = current.holdco?.associates ?? null;
    if (p === null || c === null) missing.push("execution: share of associates' profit not tagged");
    else if (p === 0) missing.push("execution: no share of associates' profit a year earlier (holds stakes as investments, not associates)");
    else quarterRow("execution", "share_of_associate_profit", "XBRL ShareOfProfitLossOfAssociatesAndJointVenturesAccountedForUsingEquityMethod", p, c);
  } else if (current.segments.length < 2) missing.push("execution: single-segment company (no segment table in XBRL)");
  else if (!common.length) missing.push("execution: no segment named in both years");
  else for (const segment of common) {
    const before = previous.segments.find((p) => p.name.toLowerCase() === segment.name.toLowerCase())!;
    quarterRow("execution", "segment_revenue", segment.name, before.revenue, segment.revenue);
    // The segment's printed name identifies the series across quarters (fcs-segment-alignment reads source_metric_label).
    rows[rows.length - 1].source_metric_label = segment.name;
  }
  netWorthRow();
  return { rows, missing, basis };

  // Insurers (owner-approved 30 Nov 2026): premium and PAT; solvency ratio (times) and net worth. Economics (VNB margin /
  // combined ratio) and Execution (APE / segment premium) come from the company's presentation unless the filing tags them.
  function insurerRows(kind: "life" | "general") {
    const ci = current.insurer, pi = previous.insurer;
    // Go Digit / Star Health moved to Ind AS 117 in 2026 (IF_INS_COM_IND_AS: insurance revenue, no gross premium, solvency or
    // combined ratio). A year-ago file on the IRDAI basis is not comparable, so every factor comes from the presentation.
    if (!ci || !pi) { missing.push("insurer schedule missing in one year: all factors from the presentation"); return; }
    // Premium, solvency and the claims/expense ratios are regulatory measures on both bases; profit and net worth change
    // with Ind AS 117, so they are compared only when both years are on the same accounting basis.
    const sameBasis = Boolean(ci.indAs) === Boolean(pi.indAs);
    quarterRow("earnings", "gross_written_premium", ci.premiumLabel || "XBRL gross premium", pi.premium, ci.premium);
    if (sameBasis) quarterRow("earnings", "pat", "XBRL profit for the period", pi.pat ?? previous.quarter.pat, ci.pat ?? current.quarter.pat);
    else missing.push("pat: Ind AS 117 this year vs IRDAI basis a year earlier (not comparable)");
    // A combined ratio computed from the Ind AS claims + expense ratios is not assumed equal to the IRDAI CombinedRatio a year
    // earlier (Go Digit 111% -> 96%); across a basis change it comes from the presentation, which prints both years one way.
    if (kind === "general" && sameBasis && ci.combinedPct != null && pi.combinedPct != null)
      quarterRow("economics", "combined_ratio", ci.combinedLabel || "XBRL CombinedRatio", pi.combinedPct, ci.combinedPct, "percent");
    else missing.push(kind === "life" ? "economics: VNB margin comes from the company's presentation" : "economics: combined ratio comes from the company's presentation");
    // Execution: net premium by product line (life) or line of business (general), named in both years.
    const lines = (ci.segments || []).filter((s) => (pi.segments || []).some((p) => p.name.toLowerCase() === s.name.toLowerCase()));
    if (lines.length >= 2 && sameBasis) for (const line of lines) {
      const before = pi.segments!.find((p) => p.name.toLowerCase() === line.name.toLowerCase())!;
      quarterRow("execution", "segment_revenue", `XBRL NetPremium: ${line.name}`, before.revenue, line.revenue);
      rows[rows.length - 1].source_metric_label = line.name;
    }
    else missing.push(kind === "life" ? "execution: no product-line premium in both years (APE from the presentation)" : "execution: no line-of-business premium in both years");
    if (ci?.solvency != null && pi?.solvency != null) pair(previous, current, { factor: "balance_sheet", metric_name: "solvency_ratio",
      comparison_basis: "point_in_time_prior_period", previous_period: `As at ${previous.periodEnd}`, current_period: `As at ${current.periodEnd}`,
      previous_period_end_date: previous.periodEnd, current_period_end_date: current.periodEnd,
      previous_value: Number(pi.solvency.toFixed(4)), current_value: Number(ci.solvency.toFixed(4)), unit: "times", quoted_label: ci.solvencyLabel || "XBRL solvency ratio" });
    else missing.push("balance_sheet: solvency ratio not tagged (presentation)");
    if (sameBasis) netWorthRow();
    else missing.push("net_worth: Ind AS 117 this year vs IRDAI basis a year earlier (not comparable)");
  }

  // Balance Sheet: owners' equity at the (half-year) balance sheet date against a year earlier.
  function netWorthRow() {
  let bsEnd = halfYearBalanceSheetEnd(quarterEnd);
  // Insurer schedules have no Equity tag: share capital + reserves and surplus (30 Nov 2026).
  const equity = (f: XbrlFiling) => f.balanceSheet.equityOwners ?? f.balanceSheet.equityTotal ?? f.insurer?.equity ?? null;
  const bsFile = (end: string) => filings.find((f) => f.basis === basis && f.balanceSheetDate === end && equity(f) !== null) || null;
  let bsCurrent = bsFile(bsEnd), bsPrevious = bsFile(yearBefore(bsEnd));
  // December year-end companies (ABB, Castrol, CRISIL ...) print balance sheets at June and December, not March and
  // September (1 Dec 2026): use their own latest half-year balance sheet on or before the quarter end, against a year earlier.
  if (!bsCurrent || !bsPrevious) {
    const y = Number(quarterEnd.slice(0, 4)), m = Number(quarterEnd.slice(5, 7));
    const calendarHalf = m >= 12 ? `${y}-12-31` : m >= 6 ? `${y}-06-30` : `${y - 1}-12-31`;
    const c = bsFile(calendarHalf), p = bsFile(yearBefore(calendarHalf));
    if (c && p) { bsEnd = calendarHalf; bsCurrent = c; bsPrevious = p; }
  }
  if (!bsCurrent || !bsPrevious) missing.push(`balance sheet files: ${bsEnd} and ${yearBefore(bsEnd)}`);
  else {
    const label = bsCurrent.balanceSheet.equityOwners !== null ? "XBRL EquityAttributableToOwnersOfParent"
      : bsCurrent.balanceSheet.equityTotal !== null ? "XBRL Equity" : "Computed from printed figures: XBRL ShareCapital + ReservesAndSurplus";
    pair(bsPrevious, bsCurrent, { factor: "balance_sheet", metric_name: "net_worth", comparison_basis: "point_in_time_prior_period",
      previous_period: `As at ${yearBefore(bsEnd)}`, current_period: `As at ${bsEnd}`,
      previous_period_end_date: yearBefore(bsEnd), current_period_end_date: bsEnd,
      previous_value: Number(equity(bsPrevious)!.toFixed(4)), current_value: Number(equity(bsCurrent)!.toFixed(4)), unit: "INR crore", quoted_label: label });
  }
  }
}
