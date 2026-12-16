/**
 * Owner's research batch (26 Nov 2026): four-factor FCS and three-quarter lifecycles for ~212 companies, read from
 * NSE results XBRL filings (website documents only where XBRL lacks a factor). Served as a static file
 * (public/data/fcs-research-batch-20261126.json, built by scripts/build-fcs-research-batch.ts) and merged into the
 * Fundamental Change Library on the client. Live server publications always take priority over the batch.
 */
import { useEffect, useState } from "react";

export const RESEARCH_BATCH_URL = "/data/fcs-research-batch-20261130.json";

export type ResearchBatchFactor = {
  factor: "earnings" | "economics" | "execution" | "balance_sheet"; metric: string; label: string; printed: string;
  previousPeriod: string; currentPeriod: string; previous: number; current: number; unit: string;
  source: string; url: string | null;
};
export type ResearchBatchCompany = {
  symbol: string; companyName: string; fcsScore: number; fcsPeriod: string; periodEnd: string;
  lifecycle: string | null; lifecycleReason: string | null; checkpoints: Array<{ period: string; fcs: number }>;
  alignment: string | null; websiteFilled: string[]; factors: ResearchBatchFactor[];
  /** Financials lane (owner, 27 Nov 2026): shown apart and never ranked against other companies. */
  /** Provisional three-factor FCS (Execution missing), single-segment companies (owner, 30 Nov 2026). */
  provisional?: boolean;
  lane?: "financials"; financialKind?: "bank" | "lender" | "fee_based" | "holdco" | "insurer";
};
export type ResearchBatch = { batch: string; generatedAt: string; informationCutoff: string; method: string; disclaimer: string; companies: ResearchBatchCompany[] };

let cached: Promise<ResearchBatch | null> | null = null;
export function loadResearchBatch(): Promise<ResearchBatch | null> {
  cached ??= fetch(RESEARCH_BATCH_URL, { cache: "no-cache" }) // revalidate: the file keeps its name when its content changes (16 Dec 2026)
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => (data && Array.isArray(data.companies) ? (data as ResearchBatch) : null))
    .catch(() => null);
  return cached;
}

export function useResearchBatch(): ResearchBatch | null {
  const [batch, setBatch] = useState<ResearchBatch | null>(null);
  useEffect(() => { let live = true; loadResearchBatch().then((b) => { if (live) setBatch(b); }); return () => { live = false; }; }, []);
  return batch;
}

type LibraryLike = { symbol: string; fcsAsOf: string; livePublication?: boolean; researchBatch?: boolean };

/**
 * Batch figures replace an older static library record and add companies the library lacks.
 * A live server publication (livePublication) is never replaced.
 */
export function mergeResearchBatch<T extends LibraryLike>(library: T[], batch: ResearchBatch | null,
  toRecord: (company: ResearchBatchCompany, informationCutoff: string, base?: T) => T): T[] {
  if (!batch) return library;
  const bySymbol = new Map(batch.companies.map((company) => [company.symbol, company]));
  const merged = library.map((record) => {
    const company = bySymbol.get(record.symbol);
    if (!company || record.livePublication || record.fcsAsOf.slice(0, 10) >= batch.informationCutoff) return record;
    return toRecord(company, batch.informationCutoff, record);
  });
  for (const company of batch.companies) if (!merged.some((record) => record.symbol === company.symbol)) merged.push(toRecord(company, batch.informationCutoff));
  return merged;
}
