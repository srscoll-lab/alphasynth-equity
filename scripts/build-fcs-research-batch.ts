// Builds public/data/fcs-research-batch-20261128.json: the owner's 26 Nov 2026 research batch (four-factor FCS and lifecycles from
// NSE XBRL results filings, website figures only where XBRL lacks a factor). Static app data for review; nothing is deployed.
//   npx tsx scripts/build-fcs-research-batch.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mergedPayload, normalisePayload } from "./fcs-lifecycle-score.ts";

const names = new Map<string, string>();
for (const file of ["src/data/bmsMomentumRadarExpanded.json", "src/data/bmsMomentumRadar.json"])
  for (const c of JSON.parse(readFileSync(file, "utf8")).companies) names.set(c.symbol, c.company_name);
const back1 = JSON.parse(readFileSync("data/fcs-lifecycle-targets-back1.json", "utf8"));
const nextQuarter = (end: string) => { const d = new Date(`${end}T00:00:00Z`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 4, 0)).toISOString().slice(0, 10); };
const label = (end: string) => { const y = Number(end.slice(0, 4)), m = Number(end.slice(5, 7)); return `Q${m === 3 ? 4 : m / 3 - 1} FY${String((m === 3 ? y : y + 1) % 100).padStart(2, "0")}`; };

const sets = [
  { summary: "output/fcs-lifecycle-28-summary.json", q0: "output/fcs-xbrl-local/q0", fill0: "output/fcs-phase-a-guidance-40", latest: (s: string) => nextQuarter(back1[s].target) },
  { summary: "output/fcs-lifecycle-widened-summary.json", q0: "output/fcs-xbrl-multi/q0", fill0: "output/fcs-phase-a-guidance-40", latest: () => "2026-09-30" },
  // 27 Nov 2026 watch-list additions: XBRL + Execution from company presentations filed on NSE.
  { summary: "output/fcs-lifecycle-watch-ext-summary.json", q0: "output/fcs-xbrl-watchlist/q0", fill0: "output/fcs-nse-pres-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-watch-five-summary.json", q0: "output/fcs-xbrl-five/q0", fill0: "output/fcs-nse-pres-q0", latest: () => "2026-09-30" },
  // 28 Nov 2026 Financials lane (owner approved 27 Nov): lender measures for banks/NBFCs, standard method for fee-based.
  // Lifecycle summary when built; otherwise the latest-quarter scores only.
  // 28 Nov 2026: rest of the 477 with Execution from NSE presentations (latest quarter; lifecycles in a later batch).
  { summary: "output/fcs-lifecycle-477-summary.json", scores: "output/tmp-477-q0/scores.json", q0: "output/tmp-477-q0", fill0: "output/fcs-web-477-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-fin-summary.json", scores: "output/tmp-fin-q0/scores.json", q0: "output/tmp-fin-q0", fill0: "output/fcs-web-fin-q0", latest: () => "2026-09-30" },
  // 28 Nov 2026: gap companies whose quarter is back-calculated from six-month and Q1 files.
  { summary: "output/fcs-lifecycle-gap10-summary.json", scores: "output/fcs-xbrl-gap10/scores.json", q0: "output/fcs-xbrl-gap10", fill0: "output/fcs-web-477-q0", latest: () => "2026-09-30" },
  // 28 Nov 2026: 35 more financials found by the gap list (owner approved); latest quarter.
  { summary: "output/fcs-lifecycle-fin2-summary.json", scores: "output/tmp-fin2-q0/scores.json", q0: "output/tmp-fin2-q0", fill0: "output/fcs-web-fin2-q0", latest: () => "2026-09-30" },
];
// Latest-quarter-only rows (no lifecycle run yet) in the summary shape.
const rowsOf = (set: any): any[] => existsSync(set.summary) ? JSON.parse(readFileSync(set.summary, "utf8"))
  : set.scores && existsSync(set.scores) ? JSON.parse(readFileSync(set.scores, "utf8")).filter((r: any) => r.publishable)
    .map((r: any) => ({ symbol: r.symbol, quarters: [{ period_end: "2026-09-30", fcs: r.fcs }] })) : [];
const universe = JSON.parse(readFileSync("data/fcs-financials-universe-20261127.json", "utf8"));
const financialKind = (s: string) => universe.banks.includes(s) ? "bank" : universe.lenders.includes(s) ? "lender" : universe.fee_based.includes(s) ? "fee_based" : null;
const LABEL: Record<string, string> = { revenue: "Revenue from operations", pat: "Profit for the period", ebitda_margin: "EBITDA margin (computed)",
  net_worth: "Net worth (owners' equity)", segment_revenue: "Segment revenue",
  net_interest_income: "Net interest income (computed)", opex_to_net_total_income: "Cost-to-income (computed)", loan_assets: "Loan book / advances",
  gnpa: "Gross NPA %", nnpa: "Net NPA %", capital_adequacy: "Capital ratio" };

// Latest-quarter FCS scored on its own (used when a lifecycle attempt left no checkpoint, e.g. NMDC's mixed bases).
const standalone = new Map<string, number>();
for (const file of ["output/fcs-xbrl-widened/scores.json", "output/fcs-xbrl-phase-a/scores.json", "output/fcs-xbrl-watchlist/q0/scores.json", "output/fcs-xbrl-five/q0/scores.json"])
  for (const r of JSON.parse(readFileSync(file, "utf8"))) if (r.publishable) standalone.set(r.symbol, r.fcs);
const companies: any[] = [];
for (const set of sets) {
  for (const row of rowsOf(set)) {
    if (companies.some((c) => c.symbol === row.symbol)) continue; // the 28-company run comes first and wins
    if (set === sets[1] && back1[row.symbol]) continue;
    const latest = set.latest(row.symbol);
    const current = (row.quarters || []).find((q: any) => q.period_end === latest && Number.isFinite(q.fcs))
      ?? (latest === "2026-09-30" && standalone.has(row.symbol) ? { period_end: latest, fcs: standalone.get(row.symbol) } : null);
    if (!current) continue; // no four-factor FCS for the latest quarter
    const merged = mergedPayload(set.q0, set.fill0, row.symbol);
    if (!merged) continue;
    const { payload } = normalisePayload(merged.payload);
    const docs = new Map((payload.documents || []).map((d: any) => [d.document_id, d]));
    const factors = payload.candidates.map((c: any) => {
      const doc: any = docs.get(c.current_document_id) || {};
      const fromXbrl = String(doc.source_type || "").includes("xbrl");
      return { factor: c.factor_id, metric: c.canonical_metric_id,
        label: c.canonical_metric_id === "segment_revenue" ? `Segment revenue: ${c.source_metric_label}` : (LABEL[c.canonical_metric_id] || c.canonical_metric_id.replace(/_/g, " ")),
        printed: String(c.current_source_locator?.quoted_label || "").slice(0, 160),
        previousPeriod: c.previous_period?.label, currentPeriod: c.current_period?.label,
        previous: Number(c.previous_canonical_value), current: Number(c.current_canonical_value), unit: c.canonical_unit,
        source: fromXbrl ? "NSE XBRL filing" : /nsearchives\.nseindia\./.test(String(doc.source_url || "")) ? "Company presentation (NSE filing)" : "Company website document",
        url: doc.source_url || null };
    }).sort((a: any, b: any) => ["earnings", "economics", "execution", "balance_sheet"].indexOf(a.factor) - ["earnings", "economics", "execution", "balance_sheet"].indexOf(b.factor));
    const kind = financialKind(row.symbol);
    companies.push({
      symbol: row.symbol, companyName: names.get(row.symbol) || row.symbol,
      ...(kind ? { lane: "financials", financialKind: kind } : {}),
      fcsScore: current.fcs, fcsPeriod: label(latest), periodEnd: latest,
      lifecycle: row.lifecycle || null, lifecycleReason: row.reason || null,
      checkpoints: (row.quarters || []).map((q: any) => ({ period: label(q.period_end), fcs: q.fcs })),
      alignment: String(row.method || "").startsWith("aligned") ? row.method : null,
      websiteFilled: merged.filled, factors,
    });
  }
}
companies.sort((a, b) => b.fcsScore - a.fcsScore || a.symbol.localeCompare(b.symbol));
const out = {
  batch: "research-batch-2026-11-28", generatedAt: new Date().toISOString(), informationCutoff: "2026-11-27",
  method: "Four-factor Fundamental Change Score (BMS V2 scorer, unchanged) and three-quarter lifecycle (V2.1 rules, unchanged). "
    + "Figures are read from each company's NSE results XBRL filing by tag, without AI; where a factor is not in XBRL (usually Execution "
    + "for single-segment companies) it comes from the company's own presentation or results documents for the same quarter, from its website or as "
    + "filed on NSE. EBITDA margin and some quarters "
    + "(half-year minus first quarter) are computed from printed figures. Profit is as reported and includes one-off items. "
    + "Financials lane: banks and NBFCs are scored on lender measures (net interest income and cost-to-income computed from printed figures, "
    + "profit, loan book, gross and net NPA %, capital ratio; standalone results for banks); exchanges, depositories, asset managers and brokers "
    + "use the standard measures. Financials are shown in their own lane and are not ranked against other companies.",
  disclaimer: "Personal research output. Not investment advice. Figures may contain errors; check the linked filings before relying on them.",
  companies,
};
mkdirSync("public/data", { recursive: true });
writeFileSync("public/data/fcs-research-batch-20261128.json", JSON.stringify(out));
const life = companies.filter((c) => c.lifecycle).length;
const fin = companies.filter((c) => c.lane === "financials");
console.log(`${companies.length} companies (${fin.length} in the Financials lane), ${life} with a lifecycle, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
