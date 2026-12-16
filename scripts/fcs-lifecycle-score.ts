// Lifecycle from Phase A guidance-grade runs (owner, 19 Nov 2026). Scores each stored quarter with the
// app's authoritative FCS scorer, forms checkpoints and applies the app's own lifecycle rules.
// Diagnostic only: nothing is published, written to the app, beta or main.
//   npx tsx scripts/fcs-lifecycle-score.ts definitions <targets-in.json> <targets-out.json>
//   npx tsx scripts/fcs-lifecycle-score.ts lifecycle <dir-latest> <dir-back1> <dir-back2>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
// @ts-ignore The authoritative scorer is plain ESM in the sibling repository.
import { scoreFundamentalChangeReview as scorer } from "../../alphasynth-bms-v2/src/fcs-review-scorer.mjs";
import { guidanceBasisKey, guidanceCroresPerUnit, guidanceUnitKey } from "../src/fcs-guidance-grade.ts";
import { alignExecutionAcrossQuarters, type QuarterEvidence } from "../src/fcs-segment-alignment.ts";
import { balanceSheetPeriodAllowed } from "../src/fundamental-review-history.ts";
import { financialGroup, isApprovedLender, loadManualXbrl, type FinancialGroup, type XbrlFiling } from "../src/fcs-xbrl-local.ts";
import { assessLifecycle, checkpointFromScore, historyMetricDefinitions, mergeCheckpoint, type FcsCheckpoint } from "../src/fundamental-review-history.ts";

const score = scorer as unknown as (input: Record<string, unknown>) => Record<string, any>;
// @ts-ignore Same authoritative building blocks, used unchanged for the provisional score below.
import { calculateCandidateChangeStrength } from "../../alphasynth-bms-v2/src/change-strength-v2.mjs";
// @ts-ignore
import { buildQualifiedMetricImpact, calculateQualifiedFactorScore } from "../../alphasynth-bms-v2/src/factor-scoring.mjs";
// @ts-ignore
import { methodology } from "../../alphasynth-bms-v2/src/frozen-methodology.mjs";
// @ts-ignore
import { displayScoreV2 } from "../../alphasynth-bms-v2/src/v2-display.mjs";

/**
 * Provisional three-factor FCS (owner, 30 Nov 2026: micro caps; extended at 19:26 "Yes, extend it" to every size) for a
 * company whose only missing factor is Execution (single-segment company, no operating measure found). The authoritative scorer runs first and must refuse for that
 * reason alone; its accepted candidates are then scored with the scorer's own change-strength and factor functions, and
 * the three remaining factor weights are rescaled to sum to one. Never forms a lifecycle; always labelled provisional.
 */
export function provisionalScore(symbol: string, payload: any, result: Record<string, any>): number | null {
  if (result.score_publishable || JSON.stringify(result.reasons) !== JSON.stringify(["four_factor_gate_failed"])
    || JSON.stringify(result.missing_factors) !== JSON.stringify(["execution"])) return null;
  const rejected = new Set((result.rejected_candidates || []).map((r: any) => r.candidate_id));
  const confidence = new Map((payload.validations || []).map((v: any) => [v.candidate_id, v.confidence]));
  const accepted = payload.candidates.filter((c: any) => c.company_symbol === symbol && !rejected.has(c.candidate_id));
  const weights = methodology.factor_weights as Record<string, number>;
  let raw = 0, weight = 0;
  for (const factor of ["earnings", "economics", "balance_sheet"]) {
    const impacts = accepted.filter((c: any) => c.factor_id === factor).map((c: any) => {
      const strength = calculateCandidateChangeStrength({ metricId: c.canonical_metric_id, previousValue: c.previous_canonical_value, currentValue: c.current_canonical_value });
      return buildQualifiedMetricImpact({ impact_id: `impact-${c.candidate_id}`, direction: strength.direction, css_score: strength.css_score,
        evidence_confidence: Number(confidence.get(c.candidate_id) ?? 1) });
    });
    if (!impacts.length) return null;
    raw += calculateQualifiedFactorScore(impacts).score * weights[factor];
    weight += weights[factor];
  }
  return displayScoreV2(Number((raw / weight).toFixed(4)));
}

/**
 * Presentation-only normalising before scoring (19 Nov 2026), applied the same way to every quarter:
 * 1. A quarter printed as "3 Months ended 30.09.2026", "Quarter ended 30 September 2026" or "Jul-Sep 2026-27"
 *    is named "Q2 FY27" (the app's checkpoint test reads the name; the dates are unchanged).
 * 2. Units that mean the same thing get one spelling (guidanceUnitKey: "Rs.Cr" = "INR crore", "%" = "percent",
 *    "k ton" = kilotonnes, "co-locations" = count, "million cases" = million units). Values are unchanged.
 *    Likewise "consolidated_ind_as" = "consolidated" (guidanceBasisKey).
 * 3. A figure whose earlier value is 0 cannot give a % change (the scorer stops); it is left out when the
 *    same factor has another figure (VBL net debt/equity 0 -> 0; net worth remains).
 */
// A bare date ("30 September 2026", "30.09.2026") counts only on a same-quarter or sequential comparison.
const QUARTER_WORDS = /quarter|3\s*months|three\s*months|^[A-Za-z]{3}\s*-\s*[A-Za-z]{3}\b|^\d{1,2}[\s.\/-]*(?:[A-Za-z]{3,9}|\d{2})[\s.\/,-]*\d{4}$|^[A-Za-z]{3,9}\.?\s*\d{1,2},?\s*\d{4}$/i;
export function fiscalLabel(end: string): string {
  const y = Number(end.slice(0, 4)), m = Number(end.slice(5, 7));
  const fy = (m === 3 ? y : y + 1) % 100;
  return `Q${m === 3 ? 4 : m / 3 - 1} FY${String(fy).padStart(2, "0")}`;
}
const LENDER_BALANCE = new Set(["gnpa", "nnpa", "capital_adequacy"]);
// Owner-approved 30 Nov 2026 (docs/FCS_INSURANCE_HOLDCO_METHOD_DRAFT_20261130.md): the measures each group may use, by factor.
const GROUP_MEASURES: Record<FinancialGroup, Record<string, Set<string>>> = {
  // Owner 30 Nov 2026 ("use the XBRL for the insurance companies"): product-line net premium from XBRL may stand in for APE.
  life: { earnings: new Set(["gross_written_premium", "pat"]), economics: new Set(["vnb_margin"]), execution: new Set(["ape", "segment_revenue"]), balance_sheet: new Set(["solvency_ratio", "net_worth"]) },
  general: { earnings: new Set(["gross_written_premium", "pat"]), economics: new Set(["combined_ratio"]), execution: new Set(["segment_revenue", "market_share"]), balance_sheet: new Set(["solvency_ratio", "net_worth"]) },
  holdco: { earnings: new Set(["revenue", "pat"]), economics: new Set(["pat_margin"]), execution: new Set(["share_of_associate_profit"]), balance_sheet: new Set(["net_worth"]) },
  conglomerate: { earnings: new Set(["revenue", "pat"]), economics: new Set(["pat_margin"]), execution: new Set(["segment_revenue", "assets_under_management", "loan_assets"]), balance_sheet: new Set(["net_worth"]) },
};
export function groupAllows(symbol: string, row: any): boolean {
  const group = financialGroup(symbol);
  return !group || GROUP_MEASURES[group][row.factor_id]?.has(row.canonical_metric_id) === true;
}
export function normalisePayload(payload: any) {
  const candidates = (payload?.candidates || []).map((c: any) => {
    const next = { ...c, previous_period: { ...c.previous_period }, current_period: { ...c.current_period } };
    if (c.comparison_basis !== "point_in_time_prior_period") for (const side of ["previous_period", "current_period"]) {
      const period = next[side];
      // 16 Dec 2026: "FY26 Q2", "2Q FY27" and "Q 2 FY2 7" are quarter names too. Half-year and full-year labels stay refused.
      if (/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(period?.end_date || "") && !/^Q[1-4](?!\d)/i.test(String(period.label || ""))
          && (QUARTER_WORDS.test(String(period.label || "")) || /^(?:FY\s*'?\d{2,4}\s*-?\s*Q[1-4]|[1-4]Q\s*-?\s*FY\s*'?\d{2,4}|Q\s[1-4]\s*FY\s*\d\s?\d)$/i.test(String(period.label || "").trim()))) period.label = fiscalLabel(period.end_date);
    }
    // 16 Dec 2026: document reads may carry the metric id as the row's name; the printed segment name is then in the locator. Without
    // this, identical segments never matched across quarters (ICRA, Viyash). Names only; no figure changes.
    if (c.canonical_metric_id === "segment_revenue" && c.source_metric_label === "segment_revenue" && String(c.current_source_locator?.quoted_label || "").trim())
      next.source_metric_label = String(c.current_source_locator.quoted_label).trim();
    for (const key of ["canonical_unit", "previous_raw_unit", "current_raw_unit"]) if (next[key]) next[key] = guidanceUnitKey(next[key]);
    // Rupee amounts are put in crore (1 crore = 10 million), so a quarter printed in another scale lines up.
    const perUnit = guidanceCroresPerUnit(String(c.canonical_unit || ""));
    if (perUnit !== null && perUnit !== 1) {
      for (const key of ["previous_canonical_value", "current_canonical_value", "previous_raw_value", "current_raw_value"])
        if (Number.isFinite(Number(next[key]))) next[key] = Number((Number(next[key]) * perUnit).toFixed(4));
      for (const key of ["canonical_unit", "previous_raw_unit", "current_raw_unit"]) if (next[key]) next[key] = "INR crore";
      next.conversion_rule_id = "identity-v1";
    }
    for (const key of ["previous_consolidation_basis", "current_consolidation_basis"]) if (next[key]) next[key] = guidanceBasisKey(next[key]);
    // Solvency is scored in times (1.96x); a presentation printing "196%" is converted (30 Nov 2026).
    if (c.canonical_metric_id === "solvency_ratio" && /%|percent/i.test(String(c.canonical_unit || ""))) {
      for (const key of ["previous_canonical_value", "current_canonical_value", "previous_raw_value", "current_raw_value"])
        if (Number.isFinite(Number(next[key]))) next[key] = Number((Number(next[key]) / 100).toFixed(4));
      for (const key of ["canonical_unit", "previous_raw_unit", "current_raw_unit"]) if (next[key]) next[key] = "times";
      next.conversion_rule_id = "percent-to-times-v1";
    }
    return next;
  });
  // Financials method (owner, 27 Nov 2026): for approved banks/NBFCs, Balance Sheet is asset quality and capital only;
  // borrowings and debt ratios are a lender's raw material, not a risk measure, so they are left out.
  const lender = isApprovedLender(String(candidates[0]?.company_symbol || payload?.symbol || ""));
  const symbol = String(candidates[0]?.company_symbol || payload?.symbol || "");
  const usable = (lender ? candidates.filter((c: any) => c.factor_id !== "balance_sheet" || LENDER_BALANCE.has(c.canonical_metric_id)) : candidates)
    .filter((c: any) => groupAllows(symbol, c));
  candidates.splice(0, candidates.length, ...usable);
  // A zero earlier value has no % change (the scorer stops). 1 Dec 2026: such a row is always left out; when it was a factor's
  // only row the factor is simply missing (e.g. Ather's new-store count 0 -> n), which can then give a provisional score.
  // No published score changes: a lone zero row always made the scorer stop before.
  // 3 Dec 2026 (owner): exception for lender NPA ratios printed as zero in both periods (0 -> 0 = no change, neutral);
  // the scorer's ZERO_TO_ZERO_NO_CHANGE_METRICS holds the same list. Other zero earlier values are still left out.
  const zeroToZeroOk = (c: any) => ["gnpa", "nnpa"].includes(c.canonical_metric_id) && Number(c.current_canonical_value) === 0;
  const kept = candidates.filter((c: any) => Number(c.previous_canonical_value) !== 0 || zeroToZeroOk(c));
  return { payload: { ...payload, candidates: kept } };
}
const LATEST = "output/fcs-phase-a-guidance-40";

/** The newest raw payload in `dir` that has all four factors (the run the state kept). */
export function latestPayload(dir: string, symbol: string): any | null {
  let files: string[] = [];
  try { files = readdirSync(`${dir}/raw`).filter((f) => f.startsWith(`${symbol}-`)).sort().reverse(); } catch { return null; }
  for (const file of files) {
    const { payload } = JSON.parse(readFileSync(`${dir}/raw/${file}`, "utf8"));
    if (new Set((payload?.candidates || []).map((c: any) => c.factor_id)).size === 4) return payload;
  }
  return null;
}

function scored(symbol: string, raw: any) {
  const { payload } = normalisePayload(raw);
  let result: Record<string, any>;
  try { result = score({ symbol, ...payload }); }
  catch (error) { result = { score_publishable: false, reasons: [`scorer_error: ${error instanceof Error ? error.message : error}`] }; }
  const cutoff = String(payload?.information_cutoff || "").slice(0, 10) || "2026-11-19";
  const checkpoint = checkpointFromScore({ symbol, score: result, informationCutoff: cutoff,
    calculatedAt: new Date().toISOString(), sourceJobId: "phase-a-guidance", documents: payload.documents });
  return { result, checkpoint };
}

const argv = process.argv.slice(2);
const fillAt = argv.indexOf("--fill");
const fillDirs = fillAt >= 0 ? String(argv[fillAt + 1] || "").split(",") : null;
const [mode, a, b, c] = fillAt >= 0 ? argv.filter((_, i) => i !== fillAt && i !== fillAt + 1) : argv;

/** Newest raw payload in a dir, whatever its factor count. */
export function newestPayload(dir: string, symbol: string): any | null {
  let files: string[] = [];
  try { files = readdirSync(`${dir}/raw`).filter((f) => f.startsWith(`${symbol}-`)).sort().reverse(); } catch { return null; }
  return files.length ? JSON.parse(readFileSync(`${dir}/raw/${files[0]}`, "utf8")).payload : null;
}
/**
 * Wrong-column guard (owner, 3 Dec 2026). Results tables print Sep-26 | Jun-26 | Sep-25; the reader has twice taken the
 * middle (previous-quarter) column as the year-ago figure (Bayer CropScience, CLEANMAX). For a website run, each year-ago
 * revenue/PAT figure is compared with the company's own NSE XBRL filing for the quarter just before the target quarter.
 * If it matches that quarter (within 0.1%) and does not match the true year-ago quarter's XBRL, the run read the wrong
 * column: all its same-quarter-prior-year rows are left out. No XBRL for the quarter before: no check (manual check stays).
 */
const xbrlCache = new Map<string, XbrlFiling[]>();
const quarterBefore = (end: string) => {
  const y = Number(end.slice(0, 4)), m = Number(end.slice(5, 7));
  return m === 3 ? `${y - 1}-12-31` : `${y}-${String(m - 3).padStart(2, "0")}-${m - 3 === 6 ? "30" : "31"}`;
};
const yearAgo = (end: string) => `${Number(end.slice(0, 4)) - 1}${end.slice(4)}`;
function xbrlQuarterFigures(symbol: string, end: string): { revenue: number; pat: number }[] {
  if (!xbrlCache.has(symbol)) { try { xbrlCache.set(symbol, loadManualXbrl(symbol)); } catch { xbrlCache.set(symbol, []); } }
  const filings = xbrlCache.get(symbol)!;
  const span = (f: XbrlFiling) => f.periodStart && f.periodEnd ? (Number(f.periodEnd.slice(0, 4)) - Number(f.periodStart.slice(0, 4))) * 12
    + Number(f.periodEnd.slice(5, 7)) - Number(f.periodStart.slice(5, 7)) + 1 : 0;
  const out = filings.filter((f) => f.periodEnd === end && span(f) === 3).map((f) => ({ revenue: Number(f.quarter.revenue), pat: Number(f.quarter.pat) }));
  // Also the back-calculated quarter (half-year minus the quarter before, same basis), as the XBRL build does (RAMKY Sep-25).
  for (const half of filings.filter((f) => f.periodEnd === end && span(f) === 6))
    for (const q of filings.filter((f) => f.periodEnd === quarterBefore(end) && span(f) === 3 && f.basis === half.basis))
      out.push({ revenue: Number(half.quarter.revenue) - Number(q.quarter.revenue), pat: Number(half.quarter.pat) - Number(q.quarter.pat) });
  return out;
}
export function wrongColumnReason(symbol: string, target: string, run: any): string | null {
  const before = xbrlQuarterFigures(symbol, quarterBefore(target));
  if (!before.length) return null;
  const truth = xbrlQuarterFigures(symbol, yearAgo(target));
  // Tight: printed figures carry at most rounding noise (CLEANMAX matched to the rupee lakh). RAMKY's Sep-25 revenue (471.64) is
  // 0.09% from its Jun-26 (471.23): a coincidence, so the tolerance is 0.02% (min 0.01 cr) and revenue AND PAT must both match.
  const near = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b) && b !== 0 && Math.abs(a - b) <= Math.max(Math.abs(b) * 0.0002, 0.01);
  const checked: string[] = [];
  for (const key of ["revenue", "pat"] as const) {
    const row = (run.candidates || []).find((r: any) => r.comparison_basis === "same_quarter_prior_year" && r.current_period?.end_date === target
      && r.canonical_metric_id === key && guidanceCroresPerUnit(String(r.canonical_unit || "")) !== null);
    if (!row) continue;
    const previous = Number(row.previous_canonical_value) * guidanceCroresPerUnit(String(row.canonical_unit || ""))!;
    if (!before.some((f) => near(previous, f[key])) || truth.some((f) => near(previous, f[key]))) return null;
    checked.push(`${key} year-ago ${previous.toFixed(2)} cr`);
  }
  return checked.length ? `${checked.join(" and ")} equal the ${quarterBefore(target)} quarter in NSE XBRL` : null;
}

/**
 * XBRL first; each factor XBRL lacks is filled from the website reading of the SAME quarter (26 Nov 2026):
 * the newest website run whose rows for that factor end on that quarter (Balance Sheet: its allowed dates).
 * Every filled row keeps its own source document; nothing from another quarter is ever used.
 */
export function mergedPayload(xbrlDir: string, webDir: string, symbol: string): { payload: any; filled: string[] } | null {
  const base = newestPayload(xbrlDir, symbol);
  // Wrong-column guard on the base run too, only when the base IS a website run (documents-only scoring: xbrlDir === webDir).
  // An XBRL base is never checked (RAMKY: its true year-ago is back-calculated and sits 0.09% from Jun-26 by coincidence).
  const baseEnd = [...new Set((base?.candidates || []).filter((x: any) => x.factor_id !== "balance_sheet").map((x: any) => x.current_period?.end_date))].sort().at(-1) as string | undefined;
  const baseReason = base && baseEnd && xbrlDir === webDir ? wrongColumnReason(symbol, baseEnd, base) : null;
  if (baseReason) {
    console.log(`${symbol}: wrong-column guard: ${baseReason}; this run's year-ago rows left out`);
    base.candidates = base.candidates.filter((x: any) => x.comparison_basis !== "same_quarter_prior_year");
  }
  const quarterEnd = (p: any) => [...new Set((p?.candidates || []).filter((x: any) => x.factor_id !== "balance_sheet").map((x: any) => x.current_period?.end_date))].sort().at(-1) as string | undefined;
  let files: string[] = [];
  try { files = readdirSync(`${webDir}/raw`).filter((f) => f.startsWith(`${symbol}-`)).sort().reverse(); } catch { /* none */ }
  const webRuns = files.map((f) => JSON.parse(readFileSync(`${webDir}/raw/${f}`, "utf8")).payload).filter(Boolean);
  const target = quarterEnd(base) || webRuns.map(quarterEnd).find(Boolean);
  if (!target) return null;
  for (const run of webRuns) {
    const reason = wrongColumnReason(symbol, target, run);
    if (!reason) continue;
    console.log(`${symbol}: wrong-column guard: ${reason}; this run's year-ago rows left out`);
    run.candidates = (run.candidates || []).filter((x: any) => x.comparison_basis !== "same_quarter_prior_year");
  }
  // 3 Dec 2026: a factor counts as present only through rows the company's lane allows (normalisePayload drops the rest),
  // so a lender whose XBRL balance sheet is debt ratios only is filled with its printed NPA/capital rows.
  const have = new Set((base?.candidates || []).filter((x: any) => groupAllows(symbol, x)
    && !(x.factor_id === "balance_sheet" && isApprovedLender(symbol) && !LENDER_BALANCE.has(x.canonical_metric_id))).map((x: any) => x.factor_id));
  const out = { candidates: [...(base?.candidates || [])], validations: [...(base?.validations || [])], documents: [...(base?.documents || [])] };
  const filled: string[] = [];
  for (const factor of ["earnings", "economics", "execution", "balance_sheet"].filter((f) => !have.has(f))) {
    for (const run of webRuns) {
      // Same guard as the reader (19 Nov 2026): a "segment" labelled as a total (Nelco "Revenue from operations")
      // is not a segment; runs made before that guard may still hold such rows.
      const totalLabel = /^(?:segment revenue[:\s-]*)?(?:total|revenue from operations|income from operations|total (?:revenue|income)|net sales)/i;
      const rows = (run.candidates || []).filter((x: any) => x.factor_id === factor
        && !(factor === "balance_sheet" && isApprovedLender(symbol) && !LENDER_BALANCE.has(x.canonical_metric_id))
        && groupAllows(symbol, x)
        && !(x.canonical_metric_id === "segment_revenue" && totalLabel.test(String(x.current_source_locator?.quoted_label || "").trim()))
        && (factor === "balance_sheet" ? balanceSheetPeriodAllowed(target, String(x.current_period?.end_date || "")) : x.current_period?.end_date === target));
      if (!rows.length) continue;
      const ids = new Set(rows.map((x: any) => x.candidate_id));
      const docs = new Set(rows.flatMap((x: any) => [x.previous_document_id, x.current_document_id]));
      out.candidates.push(...rows);
      out.validations.push(...(run.validations || []).filter((v: any) => ids.has(v.candidate_id)));
      out.documents.push(...(run.documents || []).filter((d: any) => docs.has(d.document_id) && !out.documents.some((e: any) => e.document_id === d.document_id)));
      filled.push(factor);
      break;
    }
  }
  return { payload: out, filled };
}
if (mode === "definitions") {
  const targets = JSON.parse(readFileSync(a, "utf8"));
  for (const symbol of Object.keys(targets)) {
    const payload = latestPayload(LATEST, symbol);
    if (!payload) { console.log(`${symbol}: no four-factor payload`); continue; }
    const { result, checkpoint } = scored(symbol, payload);
    // The reader matches units by guidanceUnitKey, so "INR crore" here also accepts "Rs.Cr" there.
    targets[symbol].definitions = result.score_publishable ? historyMetricDefinitions(result) : [];
    console.log(`${symbol}: FCS ${result.fcs_score ?? "-"} publishable=${result.score_publishable} checkpoint=${checkpoint ? checkpoint.periodEnd : "none"} defs=${targets[symbol].definitions.length}`
      + (result.score_publishable ? "" : ` reasons=${JSON.stringify(result.reasons ?? result.rejected_candidates ?? "").slice(0, 300)}`));
  }
  writeFileSync(b, JSON.stringify(targets, null, 1));
} else if (mode === "score") {
  // score <xbrlDir> <webDir>: one quarter per company, XBRL first, missing factors from the same quarter's website run.
  const symbols = Object.keys(JSON.parse(readFileSync(`${a}/state.json`, "utf8")).results).sort();
  const out: any[] = [];
  for (const symbol of symbols) {
    const merged = mergedPayload(a, b, symbol);
    if (!merged) { console.log(`${symbol.padEnd(11)} no evidence`); continue; }
    const { payload } = normalisePayload(merged.payload);
    const factors = [...new Set(payload.candidates.map((x: any) => x.factor_id))].sort();
    let result: Record<string, any>;
    try { result = score({ symbol, ...payload }); } catch (error) { result = { score_publishable: false, reasons: [String(error)] }; }
    let provisional: number | null = null;
    try { provisional = provisionalScore(symbol, payload, result); } catch { provisional = null; }
    out.push({ symbol, factors, filled: merged.filled, fcs: result.fcs_score ?? null, publishable: result.score_publishable === true,
      ...(provisional !== null ? { provisional_fcs: provisional, provisional: true } : {}) });
    console.log(`${symbol.padEnd(11)} ${factors.length}/4 ${result.score_publishable ? `FCS ${result.fcs_score}` : provisional !== null ? `PROVISIONAL FCS ${provisional} (3 of 4, Execution missing)` : `not scored (${JSON.stringify(result.reasons ?? "").slice(0, 120)})`}${merged.filled.length ? `  [website: ${merged.filled.join("+")}]` : "  [XBRL]"}`);
  }
  writeFileSync(`${a}/scores.json`, JSON.stringify(out, null, 2));
} else if (mode === "lifecycle") {
  // Dirs: latest quarter, one quarter back, two back. Same steps as the app's worker: score each quarter;
  // if no lifecycle forms, line Execution up across the three (alignExecutionAcrossQuarters) and keep, in the
  // other factors, only the measures all three quarters have; rescore all three; apply assessLifecycle.
  const dirs = [a, b, c];
  const symbols = [...new Set([...Object.keys(JSON.parse(readFileSync(`${b}/state.json`, "utf8")).results),
    ...(fillDirs ? Object.keys(JSON.parse(readFileSync(`${fillDirs[1]}/state.json`, "utf8")).results) : [])])].sort();
  const rows: any[] = [];
  const identity = (x: any) => [x.factor_id, x.canonical_metric_id, x.comparison_basis, x.current_consolidation_basis, x.canonical_unit].join("|");
  for (const symbol of symbols) {
    const quarters: QuarterEvidence[] = [];
    const notes: string[] = [];
    const sources: string[] = [];
    for (const [index, dir] of dirs.entries()) {
      let raw: any;
      if (fillDirs) {
        const merged = mergedPayload(dir, fillDirs[index], symbol);
        raw = merged && new Set(merged.payload.candidates.map((x: any) => x.factor_id)).size === 4 ? merged.payload : null;
        if (merged) sources.push(merged.filled.length ? `q${index}: XBRL + website ${merged.filled.join("+")}` : `q${index}: XBRL`);
        if (!raw) { notes.push(`q${index}: fewer than four factors even with website fill`); continue; }
      } else raw = latestPayload(dir, symbol);
      if (!raw) { notes.push(`${dir.split("/").pop()}: no four-factor run`); continue; }
      const { payload } = normalisePayload(raw);
      const ends = new Set(payload.candidates.filter((x: any) => x.factor_id !== "balance_sheet").map((x: any) => x.current_period?.end_date));
      quarters.push({ periodEnd: [...ends].sort().at(-1) as string, candidates: payload.candidates, validations: payload.validations || [], documents: payload.documents || [] });
    }
    const scoreAll = (qs: QuarterEvidence[]) => qs.map((q) => {
      let result: Record<string, any>;
      try { result = score({ symbol, candidates: q.candidates, validations: q.validations, documents: q.documents }); }
      catch (error) { result = { score_publishable: false, reasons: [`scorer_error: ${error instanceof Error ? error.message : error}`] }; }
      const checkpoint = checkpointFromScore({ symbol, score: result, informationCutoff: "2026-11-19", calculatedAt: new Date().toISOString(), sourceJobId: "phase-a-guidance", documents: q.documents });
      return { periodEnd: q.periodEnd, result, checkpoint };
    });
    const assess = (scored: ReturnType<typeof scoreAll>) => {
      let history: FcsCheckpoint[] = [];
      for (const item of scored) if (item.checkpoint) history = mergeCheckpoint(history, item.checkpoint);
      return assessLifecycle(history, "2026-11-19", new Date().toISOString());
    };
    let used = quarters;
    let scored = scoreAll(quarters), method = "as measured", life = quarters.length === 3 ? assess(scored) : null;
    if (!life && quarters.length === 3 && scored.every((x) => x.checkpoint)) {
      const alignment = alignExecutionAcrossQuarters(quarters);
      if (!alignment.aligned) notes.push(`Execution not comparable: ${alignment.reason}`);
      else {
        const common = (qs: QuarterEvidence[]) => qs.map((q) => {
          const keep = q.candidates.filter((x) => x.factor_id === "execution" || qs.every((other) => other.candidates.some((y) => identity(y) === identity(x))));
          const ids = new Set(keep.map((x) => x.candidate_id));
          return { ...q, candidates: keep, validations: q.validations.filter((v) => ids.has(v.candidate_id)) };
        });
        used = common(alignment.quarters);
        scored = scoreAll(used); method = `aligned (Execution: ${alignment.measure}${alignment.segments.length ? `, segments ${alignment.segments.join(" / ")}` : ""})`;
        life = assess(scored);
        if (!life) notes.push(scored.every((x) => x.checkpoint) ? "measures still differ after aligning" : "a quarter lost a factor after aligning");
      }
    }
    // 16 Dec 2026: a balance used as Execution (order book, loans, stores) must be compared over the same span in all three quarters.
    // Dilip Buildcon's order book was against a year earlier in March but the previous quarter in June, so the trend was not like-for-like.
    if (life) {
      const months = (x: string, y: string) => (Number(y.slice(0, 4)) - Number(x.slice(0, 4))) * 12 + Number(y.slice(5, 7)) - Number(x.slice(5, 7));
      const spans = used.map((q) => [...new Set(q.candidates.filter((x: any) => x.factor_id === "execution" && x.comparison_basis === "point_in_time_prior_period")
        .map((x: any) => `${x.canonical_metric_id} ${months(String(x.previous_period?.end_date), String(x.current_period?.end_date))}m`))].sort().join(","));
      if (new Set(spans).size > 1) { notes.push(`Execution balances compared over different spans: ${spans.join(" | ")}`); life = null; }
    }
    const order = [...scored].sort((x, y) => x.periodEnd.localeCompare(y.periodEnd));
    const text = order.map((x) => `${x.checkpoint?.periodLabel ?? x.periodEnd} ${x.checkpoint ? `FCS ${x.checkpoint.fcsScore}` : `no checkpoint (${x.result.score_publishable ? "period/label" : (x.result.reasons || []).join(",")})`}`).join(" -> ");
    rows.push({ symbol, sources, quarters: order.map((x) => ({ period_end: x.periodEnd, fcs: x.checkpoint?.fcsScore ?? null, raw: x.checkpoint?.rawScore ?? null })),
      lifecycle: life?.classification ?? null, reason: life?.reason ?? null, method, notes });
    console.log(`${symbol.padEnd(11)} ${text}  =>  ${life ? `${life.classification} [${method}]` : `pending: ${notes.join("; ") || (quarters.length < 3 ? "fewer than three quarters" : "measures differ")}`}`);
  }
  writeFileSync("output/fcs-lifecycle-summary.json", JSON.stringify(rows, null, 2));
}
