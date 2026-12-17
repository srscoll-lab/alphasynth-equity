/**
 * What an operating measure from a company document is called on screen (17 Dec 2026). The stored label is only a group name
 * ("store count" also held beds, dealers and phone towers), so the name shown follows the company's printed wording.
 * Labels: src/data/measureLabels.json, made by scripts/build-measure-labels.py. Scores do not use them.
 */
import labels from "./data/measureLabels.json" with { type: "json" };

type Row = { metric: string; label: string; printed?: string; source: string; previousPeriod?: string; currentPeriod?: string };
const known = labels as Record<string, string>;
const first = (text: string) => text.replace(/^./, (letter) => letter.toUpperCase());

export function measureLabel(symbol: string, row: Row): string {
  const label = known[`${symbol}|${row.metric}|${row.printed ?? ""}`];
  if (label) return label;
  // Wording nobody has reviewed yet: these two group names are the ones that mislead, so show the company's words instead.
  if (["store_count", "customer_franchise"].includes(row.metric) && row.printed) return first(row.printed.length > 90 ? `${row.printed.slice(0, 87).trimEnd()}…` : row.printed);
  return first(row.label);
}

/** "Execution: store_count+sales_volume" -> "Execution: Shops supplied directly, Sales volume", in the company's own measure names. */
export function alignmentText(symbol: string, text: string, rows: Row[]): string {
  return text.replace(/[a-z]+(?:_[a-z]+)+(?:\+[a-z]+(?:_[a-z]+)+)*/g, (names) => names.split("+").map((metric) => {
    const row = metric === "segment_revenue" ? undefined : rows.find((item) => item.metric === metric);
    return row ? measureLabel(symbol, row) : metric.replace(/_/g, " ");
  }).join(", "));
}

/** The unit to print after a figure. The label already says what is counted, so "units" and "customers" are left out. */
export function unitText(unit: string): string {
  if (/^(count|#|no\.?|units|no\. of services|treatments|beds|gpus|channel deliveries)$/i.test(unit)) return "";
  return unit.replace(/^(?:mn|million|in million)(?: (?:units|customers|pcs|sheets|trips|reports))?$/i, "million").replace(/^(thousand|k) (?:units|patients|desks)$/i, "thousand").replace(/^(?:k|'000)$/i, "thousand");
}

/** Months since year 0 at the end of a printed period ("Q2 FY27", "30.09.2026", "Sep'26", "FY26"); null when it cannot be read. */
export function periodEnd(text = ""): number | null {
  const full = (year: string) => Number(year.length === 2 ? `20${year}` : year);
  const iso = text.match(/(20\d{2})-(\d{2})-\d{2}/);
  if (iso) return Number(iso[1]) * 12 + Number(iso[2]);
  const numbers = text.match(/\b\d{1,2}[./-](\d{1,2})[./-](20\d{2}|\d{2})\b/);
  if (numbers) return full(numbers[2]) * 12 + Number(numbers[1]);
  const rest = text.replace(/\(.*?\)/g, "");
  const month = [...rest.matchAll(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/gi)].at(-1)?.[1].toLowerCase();
  const printed = rest.match(/20\d{2}/)?.[0] ?? rest.match(/(\d{2})(?!.*\d)/)?.[1];
  if (month && printed) return full(printed) * 12 + "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(month) / 3 + 1;
  const part = rest.match(/([QH])['\s]?([1-4])|([1-4])\s?([QH])/i), year = rest.replace(/([QH])['\s]?[1-4]|[1-4]\s?[QH]/gi, " ").match(/(20\d{2}|\d{2})(?!.*\d)/);
  if (!year || (!part && !/FY|year/i.test(rest))) return null;
  const quarter = !part ? 4 : /h/i.test(part[1] ?? part[4]) ? Number(part[2] ?? part[3]) * 2 : Number(part[2] ?? part[3]);
  return (full(year[1]) - 1) * 12 + 3 + quarter * 3; // the financial year ends in March
}

/** The earlier period, as printed, when it is not a year before the latest one ("Q1 FY27"); otherwise null. */
export function unusualEarlierPeriod(row: Row): string | null {
  const before = periodEnd(row.previousPeriod), now = periodEnd(row.currentPeriod);
  return before !== null && now !== null && now - before === 12 ? null : row.previousPeriod ?? null;
}
