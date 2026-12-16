/**
 * Guidance-grade acceptance for FCS rows read by AI from company filings
 * (owner decision, 18 Nov 2026). The app gives directional guidance, so a row is
 * accepted when it is broadly right, not only when every number, date line and
 * unit word matches the original exactly. Rows accepted this way are labelled
 * "approximate (company filing, AI-read)".
 *
 * Switched on with FCS_GUIDANCE_GRADE=true. It also limits sources to the
 * company's own website: NSE and BSE hosts are excluded because NSE's terms
 * prohibit automated collection.
 */

export const GUIDANCE_GRADE_LABEL = "approximate (company filing, AI-read)";

export function fcsGuidanceGradeEnabled(): boolean {
  return process.env.FCS_GUIDANCE_GRADE === "true";
}

/**
 * Owner decision (27 Nov 2026): company presentations filed on NSE may be read for Execution, only when the
 * local service is started with FCS_ALLOW_NSE_PRESENTATIONS=true (personal research; NSE terms risk accepted by
 * the owner). Only company filings under nsearchives.nseindia.{com,in}/corporate/ are let through.
 */
export function nsePresentationsAllowed(): boolean { return process.env.FCS_ALLOW_NSE_PRESENTATIONS === "true"; }
export function isNseCompanyFilingUrl(url: unknown): boolean {
  try {
    const parsed = new URL(String(url || ""));
    return /^nsearchives\.nseindia\.(com|in)$/i.test(parsed.hostname) && /^\/corporate\/[^/]+\.pdf$/i.test(parsed.pathname);
  } catch { return false; }
}
export function isExchangeHostUrl(url: unknown): boolean {
  try {
    const host = new URL(String(url || "")).hostname.toLowerCase();
    // .in added 26-27 Nov 2026: NSE now serves its archive from nseindia.in as well.
    const exchange = /(^|\.)nseindia\.(com|in)$/.test(host) || /(^|\.)bseindia\.com$/.test(host);
    return exchange && !(nsePresentationsAllowed() && isNseCompanyFilingUrl(url));
  } catch {
    return false;
  }
}

const NOT_COMPANY_SITES = /(^|\.)(nseindia|bseindia|sebi|moneycontrol|screener|economictimes|indiatimes|wikipedia|linkedin|trendlyne|tickertape|business-standard|livemint|reuters|bloomberg|marketscreener|financialexpress|thehindubusinessline|ndtv|zaubacorp|tofler|groww|zerodha|angelone|valuepickr|youtube|facebook|twitter|x|instagram|google|yahoo|investing|marketsmojo|stockanalysis|cnbctv18|justdial|glassdoor|ambitionbox|crunchbase|scribd|slideshare)\.[a-z.]+$/i;
const NAME_NOISE = new Set(["limited", "ltd", "india", "company", "corporation", "corp", "the", "and", "of", "industries", "special", "economic", "zone", "motor", "private"]);

/**
 * The company's own website from search-result URLs, when no domain is on record.
 * A domain is accepted only when its main label contains the NSE symbol or the
 * company's leading name word(s) (e.g. shreecement.com for SHREE CEMENT LIMITED).
 */
export function pickCompanyDomains(companyName: string, ticker: string, urls: string[]): string[] {
  const words = companyName.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !NAME_NOISE.has(w));
  const keys = [ticker.toLowerCase(), words.slice(0, 2).join(""), words[0]].filter(k => k && k.length >= 3);
  // A domain matching more of the name wins: "apollotyres" beats "apollohospitals" for
  // APOLLO TYRES (40-company run, 18 Nov 2026). Only the best-matching domains are kept.
  const scores = new Map<string, number>();
  for (const raw of urls) {
    try {
      const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
      if (NOT_COMPANY_SITES.test(host)) continue;
      const label = host.split(".").slice(0, -1).join("").replace(/-/g, "");
      if (!keys.some(key => label.includes(key))) continue;
      const matched = (label.includes(ticker.toLowerCase()) ? 2 : 0) + words.filter(word => label.includes(word)).length;
      scores.set(host, Math.max(scores.get(host) || 0, matched * 10) + 1);
    } catch { /* not a URL */ }
  }
  const best = Math.max(0, ...[...scores.values()].map(score => Math.floor(score / 10)));
  return [...scores.entries()].filter(([, score]) => Math.floor(score / 10) === best)
    .sort((a, b) => b[1] - a[1]).slice(0, 2).map(([host]) => host);
}

/** Every number printed in the text, once (commas removed, brackets = negative). */
export function printedNumbers(text: string): number[] {
  const out = new Set<number>();
  for (const match of String(text || "").matchAll(/\(?-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?\)?|\(?-?\d+(?:\.\d+)?\)?/g)) {
    const raw = match[0];
    const negative = raw.startsWith("(") && raw.endsWith(")");
    const value = Number(raw.replace(/[(),]/g, ""));
    if (Number.isFinite(value)) out.add(negative ? -Math.abs(value) : value);
  }
  return [...out];
}

// Lakh/crore/million/thousand scaling between the AI's unit and the printed figure.
const SCALES = [1, 10, 0.1, 100, 0.01, 1000, 0.001, 1e5, 1e-5, 1e7, 1e-7, 1e6, 1e-6];

/**
 * The value appears in the text within ±2% (after allowing for scaling and
 * rounding). Percentages must be within 0.15 points instead, since a ±2% band
 * around a small number is too loose.
 */
export function guidanceValuePresent(numbers: number[], value: number, isPercent = false): boolean {
  if (!Number.isFinite(value)) return false;
  if (value === 0) return numbers.some(n => n === 0);
  const target = Math.abs(value);
  return numbers.some(printed => {
    const p = Math.abs(printed);
    if (!p) return false;
    if (isPercent) return Math.abs(p - target) <= 0.15;
    return SCALES.some(scale => Math.abs(p * scale - target) <= target * 0.02);
  });
}

function daysBetween(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

/** The previous period is the right distance before the current one for the basis used. */
export function guidancePeriodsSensible(basis: string, previousEnd: string, currentEnd: string): boolean {
  const days = daysBetween(previousEnd, currentEnd);
  if (!Number.isFinite(days) || days <= 0) return false;
  if (basis === "sequential_quarter") return days >= 80 && days <= 100;
  // Balances "as at": up to ~15 months back (Chalet compared Jun 2026 with Mar 2025: 19 Nov 2026).
  if (basis === "point_in_time_prior_period") return days >= 80 && days <= 460;
  // "same_quarter_prior_year_checked" (column already corrected) falls through to the one-year rule.
  return days >= 350 && days <= 380; // same quarter / year-to-date / annual, a year apart
}

/** Change between -90% and +300%; outside that band both figures must be found. */
export function guidancePlausibleChange(previousValue: number, currentValue: number): boolean {
  if (previousValue === 0) return false;
  const change = (currentValue - previousValue) / Math.abs(previousValue);
  return change >= -0.9 && change <= 3;
}

export type GuidanceAssessment = {
  accept: boolean;
  reason: string;
  currentFound: boolean;
  previousFound: boolean;
  /** Set when the AI read the preceding-quarter column; this is the same quarter last year instead. */
  correctedPreviousValue?: number;
};

/** Numbers in printed order (for column position), brackets = negative, % kept as the number. */
export function orderedNumbers(text: string): number[] {
  return orderedNumberPositions(text).map(p => p.value);
}

function orderedNumberPositions(text: string): Array<{ value: number; index: number }> {
  const out: Array<{ value: number; index: number }> = [];
  for (const match of String(text || "").matchAll(/\(?-?\d{1,3}(?:,\d{2,3})+(?:\.\d+)?\)?|\(?-?\d+(?:\.\d+)?\)?/g)) {
    const raw = match[0];
    const negative = raw.startsWith("(") && raw.endsWith(")");
    const value = Number(raw.replace(/[(),]/g, ""));
    if (Number.isFinite(value)) out.push({ value: negative ? -Math.abs(value) : value, index: match.index ?? 0 });
  }
  return out;
}

/**
 * Indian results tables print: this quarter | preceding quarter | same quarter last year | ...
 * When the document shows that three-column layout and the AI's "previous" value is the number
 * right after the current value (the preceding quarter), return the next number instead
 * (the same quarter last year), scaled like the AI's figures. Owner: direction must be right.
 */
export function sameQuarterLastYearCorrection(input: {
  text: string; previousValue: number; currentValue: number; isPercent: boolean;
  currentPeriodEndDate: string; previousPeriodEndDate: string;
}): number | null {
  const currentMonth = Number(input.currentPeriodEndDate.slice(5, 7));
  const precedingMonth = Number(previousQuarterEnd(input.currentPeriodEndDate).slice(5, 7));
  const positioned = orderedNumberPositions(input.text);
  const numbers = positioned.map(p => p.value);
  const near = (printed: number, value: number) => input.isPercent
    ? Math.abs(Math.abs(printed) - Math.abs(value)) <= 0.15
    : [1, 10, 0.1, 100, 0.01, 1000, 0.001, 1e5, 1e-5, 1e7, 1e-7, 1e6, 1e-6].some(s => Math.abs(Math.abs(printed) * s - Math.abs(value)) <= Math.abs(value) * 0.02);
  for (let i = 0; i + 2 < numbers.length; i++) {
    if (!numbers[i] || !near(numbers[i], input.currentValue)) continue;
    // Which column holds the same quarter last year? Only the table header's dates can say:
    // Adani prints Sep | Jun | Sep (2nd column = preceding quarter), ITC prints Sep | Sep | Jun.
    const yearAgoColumn = yearAgoColumnFromHeader(input.text.slice(Math.max(0, positioned[i].index - 3000), positioned[i].index), currentMonth, precedingMonth);
    if (!yearAgoColumn) continue;
    const otherColumn = yearAgoColumn === 1 ? 2 : 1;
    if (near(numbers[i + yearAgoColumn], input.previousValue)) return null; // the AI was right
    if (!near(numbers[i + otherColumn], input.previousValue)) continue; // not this row
    const scale = input.isPercent ? 1 : input.currentValue / numbers[i];
    const corrected = numbers[i + yearAgoColumn] * scale;
    // Sanity limit (BPCL, 18 Nov): a correction must look like the same line item, i.e. the same
    // sign as the current figure and within 5x of it. Otherwise keep the AI's value.
    if (!Number.isFinite(corrected) || !corrected || Math.sign(corrected) !== Math.sign(input.currentValue)) continue;
    const ratio = Math.abs(corrected / input.currentValue);
    if (ratio < 0.2 || ratio > 5) continue;
    return Number(corrected.toPrecision(10));
  }
  return null;
}

const MONTH_TOKEN = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";

/**
 * Reads the last run of column-header dates before a figure ("September 30, June 30, September 30",
 * "30.09.2026 30.09.2025 30.06.2026") and returns which column (1 or 2 after the current one) is
 * the same quarter last year. Returns null when the header does not show it clearly.
 */
export function yearAgoColumnFromHeader(window: string, currentMonth: number, precedingMonth: number): 1 | 2 | null {
  const lower = window.toLowerCase();
  const re = new RegExp(`(\\d{1,2})[./-](\\d{1,2})[./-](\\d{2,4})|${MONTH_TOKEN}\\s*(\\d{1,2})(?!\\d)|(\\d{1,2})(?:st|nd|rd|th)?\\s*${MONTH_TOKEN}`, "g");
  const tokens: Array<{ month: number; start: number; end: number }> = [];
  for (const m of lower.matchAll(re)) {
    const name = m[4] || m[7];
    const month = m[2] ? Number(m[2]) : name ? MONTH_NAMES.findIndex(n => n.startsWith(name)) + 1 : 0;
    if (month >= 1 && month <= 12) tokens.push({ month, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  // Group header dates that sit close together; use the last group of three or more.
  const groups: Array<typeof tokens> = [];
  for (const token of tokens) {
    const group = groups[groups.length - 1];
    if (group && token.start - group[group.length - 1].end <= 60) group.push(token);
    else groups.push([token]);
  }
  const header = [...groups].reverse().find(group => group.length >= 3);
  if (!header || header[0].month !== currentMonth) return null;
  const [second, third] = [header[1].month, header[2].month];
  if (second === currentMonth && third === precedingMonth) return 1;
  if (second === precedingMonth && third === currentMonth) return 2;
  return null;
}

export function assessGuidanceRow(input: {
  currentText: string;
  previousText?: string | null;
  previousValue: number;
  currentValue: number;
  unit: string;
  comparisonBasis: string;
  previousPeriodEndDate: string;
  currentPeriodEndDate: string;
  /** Registered metric id, for the same-row check. */
  metric?: string;
}): GuidanceAssessment {
  const isPercent = /%|percent/i.test(input.unit);
  const no = (reason: string, currentFound = false, previousFound = false) => ({ accept: false, reason, currentFound, previousFound });
  if (!Number.isFinite(input.previousValue) || !Number.isFinite(input.currentValue)) return no("guidance_invalid_values");
  if (!guidancePeriodsSensible(input.comparisonBasis, input.previousPeriodEndDate, input.currentPeriodEndDate)) return no("guidance_periods_not_sensible");
  // Ratios that legitimately exceed 100% (1 Dec 2026): an insurer's combined ratio (>100 = underwriting loss) and
  // solvency ratio (e.g. 190%) are not margins. They still must be below 1,000 and printed beside their label.
  const over100 = ["combined_ratio", "solvency_ratio"].includes(String(input.metric || ""));
  const ceiling = over100 ? 1000 : 100;
  if (isPercent && (Math.abs(input.previousValue) > ceiling || Math.abs(input.currentValue) > ceiling)) return no("guidance_margin_out_of_range");
  // Wrong column (preceding quarter taken as last year): correct it, then check as normal.
  let correctedPreviousValue: number | undefined;
  if (input.comparisonBasis === "same_quarter_prior_year" && !input.previousText) {
    const corrected = sameQuarterLastYearCorrection({ text: input.currentText, previousValue: input.previousValue,
      currentValue: input.currentValue, isPercent, currentPeriodEndDate: input.currentPeriodEndDate,
      previousPeriodEndDate: input.previousPeriodEndDate });
    if (corrected !== null) {
      correctedPreviousValue = corrected;
      const result = assessGuidanceRow({ ...input, previousValue: corrected, comparisonBasis: "same_quarter_prior_year_checked" });
      return { ...result, reason: result.accept ? "accepted_guidance_grade_column_corrected" : result.reason, correctedPreviousValue };
    }
  }
  const currentNumbers = printedNumbers(input.currentText);
  const previousNumbers = input.previousText ? printedNumbers(input.previousText) : currentNumbers;
  const currentFound = guidanceValuePresent(currentNumbers, input.currentValue, isPercent);
  const previousFound = guidanceValuePresent(previousNumbers, input.previousValue, isPercent)
    // The company's own results table usually prints both columns side by side.
    || (input.previousText ? guidanceValuePresent(currentNumbers, input.previousValue, isPercent) : false);
  // At least one figure must be in the cited document, so an invented pair cannot pass.
  if (!currentFound && !previousFound) return no("guidance_values_not_found", currentFound, previousFound);
  if (!(currentFound && previousFound) && !guidancePlausibleChange(input.previousValue, input.currentValue)) {
    return no("guidance_implausible_change_unconfirmed", currentFound, previousFound);
  }
  // Both values from one document: a labelled table line with the current value must also hold the previous one.
  if (!input.previousText && input.metric && labelRowContradicts(input.currentText, input.metric, input.currentValue, input.previousValue, isPercent)) {
    return no("guidance_label_row_contradicts", currentFound, previousFound);
  }
  return { accept: true, reason: "accepted_guidance_grade", currentFound, previousFound };
}

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** The quarter end three months earlier (2026-09-30 -> 2026-06-30). */
export function previousQuarterEnd(quarterEnd: string): string {
  let year = Number(quarterEnd.slice(0, 4));
  let month = Number(quarterEnd.slice(5, 7)) - 3;
  if (month <= 0) { month += 12; year -= 1; }
  return `${year}-${String(month).padStart(2, "0")}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
}

/** Latest half-year balance-sheet date on or before the quarter end (Sep or Mar; owner rule of 19 Oct). */
export function latestHalfYearEnd(quarterEnd: string): string {
  const month = Number(quarterEnd.slice(5, 7));
  const year = Number(quarterEnd.slice(0, 4));
  if (month === 3 || month === 9) return quarterEnd;
  return month === 6 ? `${year}-03-31` : `${year}-09-30`;
}

/** The text (file name or the document's opening) names this quarter end, e.g. "30th June 2026", "30.06.2026", "June 2026". */
export function quarterMentioned(text: string, quarterEnd: string): boolean {
  const lower = String(text || "").toLowerCase();
  const year = quarterEnd.slice(0, 4);
  const mm = quarterEnd.slice(5, 7);
  const dd = quarterEnd.slice(8, 10);
  const month = MONTH_NAMES[Number(mm) - 1];
  return new RegExp(`${month.slice(0, 3)}[a-z]*[\\s,._-]*(?:${dd}(?:st|th)?[\\s,._-]*)?${year}|${dd}(?:st|th)?[\\s,._-]*${month.slice(0, 3)}[a-z]*[\\s,._-]*${year}|${dd}[./-]${mm}[./-](?:${year}|${year.slice(2)})(?!\\d)`).test(lower);
}

/** Operating volumes and order measures: any unit is fine for direction if both sides use the same one. */
const VOLUME_METRICS = new Set(["sales_volume", "production_volume", "order_book", "order_inflow", "aluminium_upstream_shipments_india", "store_count", "customer_franchise"]);

const VOLUME_UNIT_ALIASES: Array<[RegExp, string]> = [
  [/^(mmt|million metric tonnes?|million tonnes?|mn\s*t|mt\s*mn|mtpa)$/i, "million tonnes"],
  [/^(kt|kilo\s*tonnes?|'?000\s*tonnes?|thousand tonnes?)$/i, "kilotonnes"],
  [/^(tonnes?|mt)$/i, "tonnes"],
  [/^(nos\.?|numbers?|units?)$/i, "units"],
];

/**
 * Guidance grade (owner, 18 Nov 2026): a volume printed as "MMT" or "million cases" is still a
 * valid direction signal when both periods use the same unit. Returns the values unconverted,
 * with a tidied unit name, or null when the metric or units do not qualify.
 */
export function guidanceVolumeValues(metric: string, previousUnit: string, currentUnit: string, previousValue: number, currentValue: number) {
  if (!VOLUME_METRICS.has(metric)) return null;
  const tidy = (unit: string) => {
    const trimmed = String(unit || "").trim().replace(/\s+/g, " ");
    return VOLUME_UNIT_ALIASES.find(([pattern]) => pattern.test(trimmed))?.[1] ?? trimmed.toLowerCase();
  };
  const unit = tidy(currentUnit);
  if (!unit || unit !== tidy(previousUnit || currentUnit) || /inr|rs\.?|₹|crore|lakh|usd|\$|%|percent/i.test(unit)) return null;
  if (!Number.isFinite(previousValue) || !Number.isFinite(currentValue)) return null;
  return { unit, previousValue, currentValue, previousSourceUnit: String(previousUnit || currentUnit), currentSourceUnit: String(currentUnit),
    previousConversion: "none", currentConversion: "none" };
}

/** A publication date when the document gives none: about 60 days after period end, never after the cutoff. */
export function estimatedPublicationDate(periodEnd: string, cutoff: string): string | null {
  const time = Date.parse(`${periodEnd}T00:00:00Z`);
  if (!Number.isFinite(time)) return null;
  const estimate = new Date(time + 60 * 86_400_000).toISOString().slice(0, 10);
  const result = estimate > cutoff ? cutoff : estimate;
  return result >= periodEnd ? result : null;
}

/**
 * Guidance grade: unit spellings the converter does not know, mapped to ones it does
 * (19 Nov 2026: "Rs.in Lakhs" at Carborundum, "INR Crs" at Tips, a blank unit beside a
 * printed debt-to-equity ratio). Money units only for money metrics; volumes are left alone.
 */
export function guidanceUnitAlias(unit: string, allowedUnits: readonly string[]): string {
  const raw = String(unit || "").trim();
  const text = raw.toLowerCase().replace(/[.\s]+/g, " ").trim();
  const ratioMetric = allowedUnits.includes("ratio") || allowedUnits.includes("times");
  if (!text) return ratioMetric ? "ratio" : raw;
  if (ratioMetric && /^(x|times|ratio|:1|\(x\))$/.test(text)) return "ratio";
  // Counted things ("New releases" at Tips, "stores", "hotels"): a plain count (19 Nov 2026).
  if (allowedUnits.includes("count") && /^[a-z][a-z\s-]*$/.test(text) && !/lakh|crore|million|billion|thousand|percent|%/.test(text)) return "count";
  const moneyMetric = allowedUnits.some(u => /INR|Rs\.|USD/.test(u));
  if (!moneyMetric) return raw;
  const rupee = /(₹|\brs\b|\binr\b|rupees?)/.test(text) || /^(crs?|crores?|lakhs?|lacs?)$/.test(text);
  if (!rupee) return raw;
  if (/\blakhs?\b|\blacs?\b/.test(text)) return "INR lakh";
  if (/\bcrs?\b|\bcrores?\b/.test(text)) return "INR crore";
  // "₹ M" / "Rs M" (Persistent, 26 Nov 2026) is rupees in millions.
  if (/\b(mn|mio|millions?)\b/.test(text) || /(?:₹|\brs|\binr)\s*m$/.test(text)) return "INR million";
  if (/\b(bn|billions?)\b/.test(text)) return "INR billion";
  return raw;
}

/** Guidance grade: a balance "as at" compared with an earlier balance up to ~15 months back. */
export function guidanceBalancePeriodsSensible(previousEnd: string, currentEnd: string): boolean {
  const days = (Date.parse(`${currentEnd}T00:00:00Z`) - Date.parse(`${previousEnd}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(days) && days >= 80 && days <= 460;
}

/**
 * Economics from two printed figures (19 Nov 2026): when no margin line is printed but the
 * same table prints revenue and profit (PAT or EBITDA) for both periods, margin = profit / revenue.
 * Returns null unless both rows share one document, periods and unit.
 */
export function computedMargin(revenue: { previous: number; current: number; doc: string; prevEnd: string; curEnd: string; unit: string },
  profit: { previous: number; current: number; doc: string; prevEnd: string; curEnd: string; unit: string }) {
  if (revenue.doc !== profit.doc || revenue.prevEnd !== profit.prevEnd || revenue.curEnd !== profit.curEnd || revenue.unit !== profit.unit) return null;
  if (!(revenue.previous > 0) || !(revenue.current > 0) || !Number.isFinite(profit.previous) || !Number.isFinite(profit.current)) return null;
  const previous = Math.round(profit.previous / revenue.previous * 10000) / 100;
  const current = Math.round(profit.current / revenue.current * 10000) / 100;
  if (Math.abs(previous) > 100 || Math.abs(current) > 100) return null;
  return { previous, current };
}

/** Line-start labels for the same-row check, by metric. */
const ROW_LABELS: Record<string, RegExp> = {
  pat: /^(?:pat|profit after tax|net profit|profit for the (?:period|quarter))\b/i,
  revenue: /^(?:revenue from operations|revenue|total income|net sales|sales)\b/i,
  ebitda: /^(?:ebitda|op\.? ebitda|operating ebitda)\b/i,
  ebitda_margin: /^(?:ebitda margin|op\.? ebitda margin)/i,
  pat_margin: /^(?:pat %|pat margin|net profit margin)/i,
};

/**
 * Same-row check (owner approved 19 Nov 2026). Tips: the table line "PAT 65.5 53.2 23%" printed
 * last year's PAT as 53.2, but 23.5 was admitted from a chart elsewhere in the document. When a
 * line starting with the metric's own label carries the current value and other numbers, the
 * previous value must be on that line too. Lines with both values win; layouts that print labels
 * apart from numbers have no such line and are left alone.
 */
export function labelRowContradicts(text: string, metric: string, currentValue: number, previousValue: number, isPercent = false): boolean {
  const label = ROW_LABELS[metric];
  if (!label) return false;
  let contradicting = 0;
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!label.test(line)) continue;
    const numbers = printedNumbers(line.replace(label, " "));
    if (numbers.length < 2 || !guidanceValuePresent(numbers, currentValue, isPercent)) continue;
    if (guidanceValuePresent(numbers, previousValue, isPercent)) return false;
    contradicting++;
  }
  return contradicting > 0;
}

/**
 * Guidance grade (19 Nov 2026): one spelling for units that mean the same thing, so quarters compare
 * ("Rs.Cr" = "INR crore", "%" = "percent", "times" = "ratio", "k ton" = "kilotonnes",
 * "co-locations" = "count", "million cases" = "million units"). Values are never changed.
 */
const UNIT_KEYS: Record<string, string> = {
  "rs.cr": "INR crore", "rs cr": "INR crore", "inr crore": "INR crore", "crore": "INR crore", "rs.bn": "INR billion", "inr billion": "INR billion",
  "inr million": "INR million", "%": "percent", "percent": "percent", "pct": "percent",
  "times": "ratio", "x": "ratio", "ratio": "ratio", "k ton": "kilotonnes", "kt": "kilotonnes", "kilotonnes": "kilotonnes",
  "co-locations": "count", "count": "count", "million cases": "million units", "million units": "million units",
  "mn unit cases": "million units", "inr lakh": "INR lakh", "rs.lakh": "INR lakh", "rs lakh": "INR lakh",
};
export function guidanceUnitKey(unit: string): string {
  const raw = String(unit || "").trim();
  return UNIT_KEYS[raw.toLowerCase().replace(/\s+/g, " ")] ?? raw;
}

/** Guidance grade (19 Nov 2026): "consolidated_ind_as" and "consolidated" are the same basis (likewise standalone). */
export function guidanceBasisKey(basis: string): string {
  return String(basis || "").trim().toLowerCase().replace(/_ind_as$/, "");
}

/**
 * Guidance grade (26 Nov 2026): rupee amounts printed in another scale are the same measure
 * (VBL prints Rs crore in June and INR million in September). Crores per unit, or null for
 * anything that is not a rupee amount. Used to match and to convert to crore (1 crore = 10 million).
 */
export function guidanceCroresPerUnit(unit: string): number | null {
  return ({ "INR crore": 1, "INR lakh": 0.01, "INR million": 0.1, "INR billion": 100 } as Record<string, number>)[guidanceUnitKey(unit)] ?? null;
}

/**
 * PDF-page reads (test, 15 Dec 2026). The ±2% presence check let through values that were never printed
 * (EBGNG 5,500 beside 5,542; Electronics Mart 678.9). Here both values must be printed exactly (any scale),
 * or the earlier one must follow from a growth rate printed beside the latest value (Page Industries:
 * "59.7 million pieces growing by 5.5%"), which the owner allows when it is labelled as computed.
 */
export function printedValueStatus(input: { currentText: string; previousText?: string | null; previousValue: number; currentValue: number; isPercent: boolean; isRupees: boolean }):
  "printed" | "computed_from_growth" | "not_printed" {
  // Only rupee amounts are restated by 10 or 100 (crore, million, lakh); for a count that would let "55" stand for 5,500.
  const scales = input.isPercent ? [1] : [1, 1000, 0.001, 1e5, 1e-5, 1e6, 1e-6, 1e7, 1e-7, ...(input.isRupees ? [10, 0.1, 100, 0.01] : [])];
  const same = (printed: number, value: number) => scales.some(s => Math.abs(Math.abs(printed) * s - Math.abs(value)) <= Math.max(1e-9, Math.abs(value) * 1e-6));
  const current = orderedNumberPositions(input.currentText);
  const hits = current.filter(p => same(p.value, input.currentValue));
  if (!hits.length) return "not_printed";
  if ([...current, ...orderedNumberPositions(input.previousText || "")].some(p => same(p.value, input.previousValue))) return "printed";
  if (input.isPercent) return "not_printed";
  for (const hit of hits) {
    const after = input.currentText.slice(hit.index, hit.index + 140);
    for (const match of after.matchAll(/(-|\()?\s*(\d{1,3}(?:\.\d+)?)\s*%/g)) {
      const down = Boolean(match[1]) || /\b(?:down|declin\w*|decreas\w*|fell|lower|de-?grew)\b/i.test(after.slice(0, match.index));
      const implied = input.currentValue / (1 + (down ? -1 : 1) * Number(match[2]) / 100);
      if (Number.isFinite(implied) && Math.abs(implied - input.previousValue) <= Math.abs(implied) * 0.0005) return "computed_from_growth";
    }
  }
  return "not_printed";
}

/** PDF-page reads: rows that are printed correctly but are not a fair Execution comparison. Null means fine. */
export function pdfPageRowProblem(input: { metric: string; comparisonBasis: string; previousPeriod: string; currentPeriod: string; quotedLabel: string; previousValue: number; currentValue: number }): string | null {
  const balance = ["order_book", "store_count", "customer_franchise", "loan_assets", "assets_under_management"].includes(input.metric);
  if (!balance && [input.previousPeriod, input.currentPeriod].some(p => /\b(?:[HS]1|[HS]2|9M)|half|six months|nine months/i.test(p))) return "pdf_pages_part_year_flow";
  if (!balance && input.comparisonBasis === "sequential_quarter") return "pdf_pages_flow_against_previous_quarter";
  if (input.metric === "segment_revenue" && /^(?:total\s+)?(?:net\s+)?(?:(?:revenue|income|sales)\s*\/?\s*)+(?:from operations?\b.*)?(?:\([^)]*\)\s*)*$/i.test(input.quotedLabel.trim())) return "pdf_pages_whole_company_revenue";
  // A capacity is not a quantity sold (Jupiter Hospitals "Bed Capacity").
  if (["sales_volume", "production_volume"].includes(input.metric) && /\bcapacity\b/i.test(input.quotedLabel)) return "pdf_pages_capacity_is_not_volume";
  if (["order_book", "segment_revenue"].includes(input.metric) && input.previousValue === input.currentValue) return "pdf_pages_same_value_twice";
  return null;
}
