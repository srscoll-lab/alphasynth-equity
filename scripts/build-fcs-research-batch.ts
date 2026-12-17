// Builds public/data/fcs-research-batch-20261130.json: the owner's 26 Nov 2026 research batch (four-factor FCS and lifecycles from
// NSE XBRL results filings, website figures only where XBRL lacks a factor). Static app data for review; nothing is deployed.
//   npx tsx scripts/build-fcs-research-batch.ts
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mergedPayload, normalisePayload } from "./fcs-lifecycle-score.ts";

const names = new Map<string, string>();
// Renamed since its filing (BAJAJNIV); the refreshed company list no longer holds the old symbol.
const FORMER_NAMES: Record<string, string> = { MAHSCOOTER: "Maharashtra Scooters Limited" };
for (const file of ["src/data/bmsMomentumRadarExpanded.json", "src/data/bmsMomentumRadar.json"])
  for (const c of JSON.parse(readFileSync(file, "utf8")).companies) names.set(c.symbol, c.company_name);
// 3 Dec 2026: names for the companies ranked 751–1,000 (AMFI list), which are not in the radar files.
for (const c of JSON.parse(readFileSync("data/pilot-1000/next250-20261203.json", "utf8")).companies) if (!names.has(c.symbol)) names.set(c.symbol, c.company_name);
// 16 Dec 2026: ranks 1,001-1,500.
for (const c of JSON.parse(readFileSync("data/pilot-1000/band1001-1500-20261214.json", "utf8")).companies) if (!names.has(c.symbol)) names.set(c.symbol, c.company_name || c.companyName);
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
  // 30 Nov 2026 (owner "Score as lenders"): AAVAS, CANFINHOME, CREDITACC moved from the 477 set to lender measures.
  { summary: "output/fcs-lifecycle-fin3-summary.json", scores: "output/fcs-xbrl-fin3/q0/scores.json", q0: "output/fcs-xbrl-fin3/q0", fill0: "output/fcs-nse-pres-finbs3-q0", latest: () => "2026-09-30" },
  // 30 Nov 2026 (owner "Approve, do all 25"): insurers, holding companies and financial conglomerates.
  { summary: "output/fcs-lifecycle-fin4-summary.json", scores: "output/fcs-xbrl-fin4/q0/scores.json", q0: "output/fcs-xbrl-fin4/q0", fill0: "output/fcs-nse-pres-fin4-q0", latest: () => "2026-09-30" },
  // 30 Nov 2026: micro caps (helper run); single-segment ones may carry a provisional three-factor FCS (owner-approved).
  { summary: "output/fcs-lifecycle-micro-summary.json", scores: "output/fcs-xbrl-micro/q0/scores.json", q0: "output/fcs-xbrl-micro/q0", fill0: "output/fcs-nse-pres-micro-q0", latest: () => "2026-09-30" },
  // 1 Dec 2026: companies whose XBRL was on disk but never built (old "parse failure" code 12); latest quarter only.
  // 1 Dec 2026: December year-end companies, balance sheet from their own June half-year (fcs-xbrl-local netWorthRow).
  { summary: "output/fcs-lifecycle-dec-summary.json", scores: "output/fcs-xbrl-dec/q0/scores.json", q0: "output/fcs-xbrl-dec/q0", fill0: "output/fcs-web-477-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-rc12-summary.json", scores: "output/fcs-xbrl-rc12/q0/scores.json", q0: "output/fcs-xbrl-rc12/q0", fill0: "output/fcs-web-477-q0", latest: () => "2026-09-30" },
  // 1 Dec 2026: Axis Bank and IDFC First (Sep 2025 file mis-tagged half-yearly, read as the quarter; banks standalone first).
  { summary: "output/fcs-lifecycle-bk-summary.json", scores: "output/fcs-xbrl-bk/q0/scores.json", q0: "output/fcs-xbrl-bk/q0", fill0: "output/fcs-web-fin-q0", latest: () => "2026-09-30" },
  // 1 Dec 2026: XBRL refetched for companies that had no dated files (HEGAM; HDBFS/ICICIAMC still short of a year-ago quarter).
  { summary: "output/fcs-lifecycle-gap3-summary.json", scores: "output/fcs-xbrl-gap3/q0/scores.json", q0: "output/fcs-xbrl-gap3/q0", fill0: "output/fcs-web-gap3-q0", latest: () => "2026-09-30" },
  // 1 Dec 2026: recent listings with no year-ago XBRL: all four factors read from the company's own Sep 2026 results
  // documents on NSE (the documents print the year-ago quarter); latest quarter only.
  { summary: "output/fcs-lifecycle-recent-summary.json", scores: "output/fcs-nse-pres-recent-q0/scores.json", q0: "output/fcs-nse-pres-recent-q0", fill0: "output/fcs-nse-pres-recent-q0", latest: () => "2026-09-30" },
  // 2 Dec 2026: MCX, ABBOTINDIA, BAYERCROP (NSE lists nothing recent): Sep 2026 results PDFs from the company's own investor
  // site; latest quarter only. BAYERCROP year-ago revenue/PAT corrected on manual check (original in output/quarantine-1202).
  { summary: "output/fcs-lifecycle-site-summary.json", scores: "output/fcs-web-site-q0/scores.json", q0: "output/fcs-web-site-q0", fill0: "output/fcs-web-site-q0", latest: () => "2026-09-30" },
  // 3 Dec 2026 (owner "Yes, guard then 200", "Yes, add to batch"): companies ranked 751–1,000 by AMFI average market cap
  // (docs/FCS_PILOT_1000_20261203.md s6). NSE XBRL first; Execution and gaps from the company's own results documents and
  // presentations on NSE; wrong-column guard on every document read. Financials first, in the lanes the owner set on 3 Dec.
  { summary: "output/fcs-lifecycle-fin250-summary.json", scores: "output/fcs-xbrl-fin250/q0/scores-rest.json", q0: "output/fcs-xbrl-fin250/q0", fill0: "output/fcs-web-rest200-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-fin250p-summary.json", scores: "output/fcs-xbrl-fin250/q0/scores-pilot.json", q0: "output/fcs-xbrl-fin250/q0", fill0: "output/fcs-web-pilot1000-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-rest200-summary.json", scores: "output/fcs-xbrl-rest200/q0/scores.json", q0: "output/fcs-xbrl-rest200/q0", fill0: "output/fcs-web-rest200-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-pilot1000-summary.json", scores: "output/fcs-xbrl-pilot1000/q0/scores.json", q0: "output/fcs-xbrl-pilot1000/q0", fill0: "output/fcs-web-pilot1000-q0", latest: () => "2026-09-30" },
  // Document-only (no usable XBRL for the quarter), each spot-checked against its PDF (BHARATCOAL removed, SHILCTECH corrected, AYE row dropped).
  { summary: "output/fcs-lifecycle-web250-none.json", scores: "output/fcs-web-rest200-q0/scores.json", q0: "output/fcs-web-rest200-q0", fill0: "output/fcs-web-rest200-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-web50-none.json", scores: "output/fcs-web-pilot1000-q0/scores.json", q0: "output/fcs-web-pilot1000-q0", fill0: "output/fcs-web-pilot1000-q0", latest: () => "2026-09-30" },
];
// Sets scored with the Financials-lane method; banks and lenders found in any other set are skipped there (30 Nov 2026).
const FIN_SETS = new Set(["output/fcs-lifecycle-fin-summary.json", "output/fcs-lifecycle-fin2-summary.json", "output/fcs-lifecycle-fin3-summary.json", "output/fcs-lifecycle-fin4-summary.json", "output/fcs-lifecycle-bk-summary.json", "output/fcs-lifecycle-gap3-summary.json",
  "output/fcs-lifecycle-fin250-summary.json", "output/fcs-lifecycle-fin250p-summary.json", "output/fcs-lifecycle-web250-none.json", "output/fcs-lifecycle-web50-none.json"]);
// Latest-quarter-only rows (no lifecycle run yet) in the summary shape.
// 30 Nov 2026: a lifecycle summary covers only the companies with earlier-quarter reads, so the set's latest-quarter
// scores still supply (a) companies not in the summary and (b) the latest FCS for summary rows whose lifecycle did not form.
// Provisional three-factor rows (single-segment companies, owner 30 Nov 2026) are kept with their flag.
const scoresOf = (set: any): any[] => set.scores && existsSync(set.scores) ? JSON.parse(readFileSync(set.scores, "utf8"))
  .filter((r: any) => r.publishable || r.provisional).map((r: any) => r.publishable ? r : { ...r, fcs: r.provisional_fcs }) : [];
const rowsOf = (set: any): any[] => {
  const scores = scoresOf(set);
  const scoreRow = (r: any) => ({ symbol: r.symbol, quarters: [{ period_end: "2026-09-30", fcs: r.fcs }], ...(r.provisional ? { provisional: true } : {}) });
  if (!existsSync(set.summary)) return scores.map(scoreRow);
  const summary = JSON.parse(readFileSync(set.summary, "utf8"));
  const bySymbol = new Map(scores.map((r: any) => [r.symbol, r]));
  const rows = summary.map((row: any) => {
    const s: any = bySymbol.get(row.symbol);
    // No lifecycle: show the latest quarter scored on its own, not a failed alignment attempt's narrowed score.
    return !row.lifecycle && s ?{ ...row, quarters: [...(row.quarters || []).filter((q: any) => q.period_end !== "2026-09-30"), { period_end: "2026-09-30", fcs: s.fcs }],
      ...(s.provisional ? { provisional: true } : {}) } : row;
  });
  const inSummary = new Set(summary.map((r: any) => r.symbol));
  return [...rows, ...scores.filter((r: any) => !inSummary.has(r.symbol)).map(scoreRow)];
};
const universe = JSON.parse(readFileSync("data/fcs-financials-universe-20261127.json", "utf8"));
const financialKind = (s: string) => universe.banks.includes(s) ? "bank" : universe.lenders.includes(s) ? "lender" : universe.fee_based.includes(s) ? "fee_based"
  : [...(universe.holdco_investment || []), ...(universe.conglomerates || [])].includes(s) ? "holdco"
  : [...(universe.life_insurers || []), ...(universe.general_insurers || [])].includes(s) ? "insurer" : null;
const LABEL: Record<string, string> = { revenue: "Revenue from operations", pat: "Profit for the period", ebitda_margin: "EBITDA margin (computed)",
  net_worth: "Net worth (owners' equity)", segment_revenue: "Segment revenue",
  net_interest_income: "Net interest income (computed)", opex_to_net_total_income: "Cost-to-income (computed)", loan_assets: "Loan book / advances",
  gnpa: "Gross NPA %", nnpa: "Net NPA %", capital_adequacy: "Capital ratio",
  gross_written_premium: "Gross premium", pat_margin: "Profit margin (computed)", vnb_margin: "VNB margin", combined_ratio: "Combined ratio",
  ape: "APE (new business premium)", share_of_associate_profit: "Share of associates' profit", solvency_ratio: "Solvency ratio (times)" };

// Latest-quarter FCS scored on its own (used when a lifecycle attempt left no checkpoint, e.g. NMDC's mixed bases).
const standalone = new Map<string, number>();
for (const file of ["output/fcs-xbrl-widened/scores.json", "output/fcs-xbrl-phase-a/scores.json", "output/fcs-xbrl-watchlist/q0/scores.json", "output/fcs-xbrl-five/q0/scores.json"])
  for (const r of JSON.parse(readFileSync(file, "utf8"))) if (r.publishable) standalone.set(r.symbol, r.fcs);
// Owner exclusions. 1 Dec 2026: MEESHO left out — its only balance-sheet row compared free cash flow with the
// previous quarter, not the year-ago quarter (owner: "Drop MEESHO first"). Re-admit once a year-ago figure is read.
// 17 Dec 2026: SIGMAADV left out (owner "Yes, correct them"): its margin compared two neighbouring quarters and no year-ago margin exists
// (consolidated revenue a year earlier is zero). Re-admit from the Sep 2027 quarter.
const OWNER_EXCLUDED = new Set(["MEESHO", "SIGMAADV"]);
// 17 Dec 2026: Execution rows that compared a period flow with the quarter or year before it (scripts/build-flowfix-1217.ts). Read first.
const FLOWFIX = { summary: "output/fcs-flowfix-1217/none.json", scores: "output/fcs-flowfix-1217/x0/scores.json", q0: "output/fcs-flowfix-1217/x0", fill0: "output/fcs-flowfix-1217/w0", latest: () => "2026-09-30" };
// 3 Dec 2026: document-only reads that could not be checked against the PDF stay out until checked (KSHINTL: unreadable scan).
const UNCHECKED = new Set(["KSHINTL"]); // SEDEMAC checked against its results PDF and presentation 3 Dec 2026: all 8 rows match
// 15 Dec 2026: corrected evidence (scripts/build-livefix-1215.mjs) for 9 companies whose Execution came from another company's NSE
// filing, NEPHROPLUS/AEQUS margins, and LUMAXTECH/QPOWER earlier quarters. Read first, so it wins over the older sets.
const LIVEFIX = { summary: "output/fcs-lifecycle-livefix-summary.json", scores: "output/fcs-livefix-1215/x0/scores.json", q0: "output/fcs-livefix-1215/x0", fill0: "output/fcs-livefix-1215/w0", latest: () => "2026-09-30" };
FIN_SETS.add(LIVEFIX.summary); // BSE (fee-based) is the only financial in it
// 16 Dec 2026: provisional companies whose Execution was read from product/region/channel splits, volumes and counts in their own
// Sep 2026 documents (owner 15-16 Dec), every figure checked on its PDF page (scripts/build-wide376-1216.ts); lifecycles where earlier quarters compare.
const WIDE376 = { summary: "output/fcs-lifecycle-wide376-summary.json", scores: "output/fcs-wide376-1216/x0/scores.json", q0: "output/fcs-wide376-1216/x0", fill0: "output/fcs-wide376-1216/w0", latest: () => "2026-09-30" };
FIN_SETS.add(WIDE376.summary);
// 16 Dec 2026 (owner "Yes, add the 487"): companies ranked 1,001-1,500 by AMFI average market cap. Read last, so the 13 that were
// already in the batch keep their rows. Same method and order as above: checked wider Execution reads, XBRL first, then document-only.
const BAND = [
  { summary: "output/fcs-lifecycle-wide376-band-summary.json", scores: "output/fcs-wide376-1216/bx0/scores.json", q0: "output/fcs-wide376-1216/bx0", fill0: "output/fcs-wide376-1216/bw0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-band1500-summary.json", scores: "output/fcs-xbrl-band1500/q0/scores.json", q0: "output/fcs-xbrl-band1500/q0", fill0: "output/fcs-web-band1500-q0", latest: () => "2026-09-30" },
  { summary: "output/fcs-lifecycle-band1500web-none.json", scores: "output/fcs-web-band1500-q0/scores.json", q0: "output/fcs-web-band1500-q0", fill0: "output/fcs-web-band1500-q0", latest: () => "2026-09-30" },
];
for (const set of BAND) FIN_SETS.add(set.summary);
// 16 Dec 2026 (owner "Yes, run the 343"): lifecycles for companies already in the batch, from re-reading their Mar and Jun 2026 documents for the
// September measures; every figure checked on its PDF page or NSE results filing (Trading-Strategy/reports/PDF_check_lifecycle_343.csv). Applies only where no lifecycle exists yet.
const LIFE373 = new Map<string, any>(JSON.parse(readFileSync("output/fcs-lifecycle-life373-summary.json", "utf8")).map((r: any) => [r.symbol, r]));
// 16 Dec 2026: these compared Execution balances over different spans (year-ago in one quarter, previous quarter in another); pending until re-read. Their September score is unchanged.
const UNEQUAL_SPAN = new Set(["ASTRAMICRO", "CENTUM", "DIFFNKG", "JNKINDIA", "TRANSRAILL"]);
const companies: any[] = [];
for (const set of [FLOWFIX, WIDE376, LIVEFIX, ...sets, ...BAND] as any[]) {
  for (const found of rowsOf(set)) {
    const life = !found.lifecycle && !found.provisional && LIFE373.get(found.symbol);
    const row = life ? { ...found, quarters: life.quarters, lifecycle: life.lifecycle, reason: life.reason, method: life.method }
      : UNEQUAL_SPAN.has(found.symbol) ? { ...found, quarters: (found.quarters || []).filter((q: any) => q.period_end === "2026-09-30"), lifecycle: null, reason: null, method: "pending" } : found;
    if (OWNER_EXCLUDED.has(row.symbol) || UNCHECKED.has(row.symbol)) continue;
    if (companies.some((c) => c.symbol === row.symbol)) continue; // the 28-company run comes first and wins
    if (set === sets[1] && back1[row.symbol]) continue;
    if (!FIN_SETS.has(set.summary) && ["bank", "lender", "holdco", "insurer"].includes(financialKind(row.symbol) || "")) continue;
    const latest = set.latest(row.symbol);
    const current = (row.quarters || []).find((q: any) => q.period_end === latest && Number.isFinite(q.fcs))
      ?? (latest === "2026-09-30" && standalone.has(row.symbol) ? { period_end: latest, fcs: standalone.get(row.symbol) } : null);
    if (!current) continue; // no four-factor FCS for the latest quarter
    const merged = mergedPayload(set.q0, set.fill0, row.symbol);
    if (!merged) continue;
    const { payload } = normalisePayload(merged.payload);
    // 16 Dec 2026: a set that holds only part of a company's evidence gives way to the next one (NAVINFLUOR, TEJASNET and JSL showed Execution only).
    if (new Set(payload.candidates.map((c: any) => c.factor_id)).size < (row.provisional ? 3 : 4)) continue;
    const docs = new Map((payload.documents || []).map((d: any) => [d.document_id, d]));
    const factors = payload.candidates.map((c: any) => {
      const doc: any = docs.get(c.current_document_id) || {};
      const fromXbrl = String(doc.source_type || "").includes("xbrl");
      return { factor: c.factor_id, metric: c.canonical_metric_id,
        label: c.canonical_metric_id === "segment_revenue" ? `Segment revenue: ${(c.source_metric_label === "segment_revenue" && c.current_source_locator?.quoted_label?.trim().slice(0, 120)) || c.source_metric_label}` : (LABEL[c.canonical_metric_id] || c.canonical_metric_id.replace(/_/g, " ")),
        printed: String(c.current_source_locator?.quoted_label || "").slice(0, 160),
        previousPeriod: c.previous_period?.label, currentPeriod: c.current_period?.label,
        previous: Number(c.previous_canonical_value), current: Number(c.current_canonical_value), unit: c.canonical_unit,
        source: fromXbrl ? "NSE XBRL filing" : /nsearchives\.nseindia\./.test(String(doc.source_url || "")) ? "Company presentation (NSE filing)" : "Company website document",
        url: doc.source_url || null };
    }).sort((a: any, b: any) => ["earnings", "economics", "execution", "balance_sheet"].indexOf(a.factor) - ["earnings", "economics", "execution", "balance_sheet"].indexOf(b.factor));
    const kind = financialKind(row.symbol);
    companies.push({
      symbol: row.symbol, companyName: names.get(row.symbol) || FORMER_NAMES[row.symbol] || row.symbol,
      ...(kind ? { lane: "financials", financialKind: kind } : {}),
      fcsScore: current.fcs, fcsPeriod: label(latest), periodEnd: latest,
      ...(row.provisional ? { provisional: true } : {}),
      lifecycle: row.provisional ? null : row.lifecycle || null, lifecycleReason: row.provisional ? null : row.reason || null,
      checkpoints: (row.quarters || []).map((q: any) => ({ period: label(q.period_end), fcs: q.fcs })),
      alignment: String(row.method || "").startsWith("aligned") ? row.method : null,
      websiteFilled: merged.filled, factors,
    });
  }
}
companies.sort((a, b) => b.fcsScore - a.fcsScore || a.symbol.localeCompare(b.symbol));
const out = {
  batch: "research-batch-2026-11-30", generatedAt: new Date().toISOString(), informationCutoff: "2026-11-27",
  method: "Four-factor Fundamental Change Score (BMS V2 scorer; insurer and holding-company measures added to its registry 30 Nov 2026, formula unchanged) and three-quarter lifecycle (V2.1 rules, unchanged). "
    + "Figures are read from each company's NSE results XBRL filing by tag, without AI; where a factor is not in XBRL (usually Execution "
    + "for single-segment companies) it comes from the company's own presentation or results documents for the same quarter, from its website or as "
    + "filed on NSE. EBITDA margin and some quarters "
    + "(half-year minus first quarter) are computed from printed figures. Profit is as reported and includes one-off items. "
    + "Financials lane: banks and NBFCs are scored on lender measures (net interest income and cost-to-income computed from printed figures, "
    + "profit, loan book, gross and net NPA %, capital ratio; standalone results for banks); exchanges, depositories, asset managers and brokers "
    + "use the standard measures. Insurers (30 Nov 2026) use gross premium, profit, VNB margin and APE (life) or combined ratio and premium by line (general), solvency ratio and net worth; holding companies and conglomerates use total income, profit, profit margin, share of associates' profit or segment revenue, and net worth. Financials are shown in their own lane and are not ranked against other companies. Single-segment companies with no comparable operating measure carry a provisional FCS from the other three factors (weights rescaled), labelled provisional, with no lifecycle (owner, 30 Nov 2026).",
  disclaimer: "Personal research output. Not investment advice. Figures may contain errors; check the linked filings before relying on them.",
  companies,
};
mkdirSync("public/data", { recursive: true });
writeFileSync("public/data/fcs-research-batch-20261130.json", JSON.stringify(out));
const life = companies.filter((c) => c.lifecycle).length;
const fin = companies.filter((c) => c.lane === "financials");
console.log(`${companies.length} companies (${fin.length} in the Financials lane), ${life} with a lifecycle, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
