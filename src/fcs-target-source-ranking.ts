// Indian listed companies must publish quarterly results within 45 days and
// annual (March) results within 60 days of the period end (SEBI LODR Reg. 33).
// A 100-day window also covers board-meeting slippage and later presentations.
import { isNseNonResultsFiling, isNseResultsFiling, latestNseResultsQuarter, parseNseStructuredFilingUrl, sameQuarterPriorYear } from "./fcs-nse-structured-filings.ts";

const RESULT_WINDOW_DAYS = 100;
const DAY_MS = 86_400_000;

const structuredExchangeUrl = (url: string) =>
  /^https:\/\/nsearchives\.nseindia\.com\/corporate\/ixbrl\/[^?#]+\.html(?:[?#]|$)/i.test(url);

/**
 * Order discovered sources for a requested reporting period. NSE results filings
 * for the current quarter lead, then those for the same quarter a year earlier
 * (each NSE filing prints one period, so a year-on-year pair needs both), and NSE
 * governance filings, which hold no results, go last. Otherwise documents
 * published in that period's results window come first, undated discovery
 * hints next, and documents dated outside the window last. Within each group
 * NSE structured iXBRL filings lead, then the original order is kept.
 * Without a target, the current quarter is the latest NSE results quarter filed by the cutoff.
 */
export function rankSourcesForTargetPeriod<T extends { url: string; published_at?: string | null }>(
  sources: readonly T[], targetPeriodEnd?: string, cutoff?: string,
): T[] {
  const filings = sources.map((source) => parseNseStructuredFilingUrl(source.url));
  const current = targetPeriodEnd || latestNseResultsQuarter(sources.map((source) => source.url), cutoff);
  const yearAgo = current ? sameQuarterPriorYear(current) : null;
  const pairRank = (index: number) => {
    const filing = filings[index];
    if (isNseNonResultsFiling(filing)) return 3;
    if (!isNseResultsFiling(filing)) return 2;
    return filing!.quarterEnd === current ? 0 : filing!.quarterEnd === yearAgo ? 1 : 2;
  };
  const target = targetPeriodEnd && /^\d{4}-\d{2}-\d{2}$/.test(targetPeriodEnd) ? Date.parse(`${targetPeriodEnd}T00:00:00Z`) : NaN;
  const windowRank = (source: T) => {
    if (!Number.isFinite(target)) return 0;
    const published = source.published_at ? Date.parse(String(source.published_at).slice(0, 10) + "T00:00:00Z") : NaN;
    if (!Number.isFinite(published)) return 1;
    return published > target && published <= target + RESULT_WINDOW_DAYS * DAY_MS ? 0 : 2;
  };
  return sources
    .map((source, index) => ({ source, index, pair: pairRank(index), window: windowRank(source), structured: structuredExchangeUrl(source.url) ? 0 : 1 }))
    .sort((a, b) => a.pair - b.pair || a.window - b.window || a.structured - b.structured || a.index - b.index)
    .map((item) => item.source);
}
