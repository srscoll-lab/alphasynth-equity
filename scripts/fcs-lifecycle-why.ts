import { readdirSync, readFileSync } from "node:fs";
// @ts-ignore
import { scoreFundamentalChangeReview as scorer } from "../../alphasynth-bms-v2/src/fcs-review-scorer.mjs";
import { balanceSheetPeriodAllowed, ACCOUNTING_BASES } from "../src/fundamental-review-history.ts";
const dir = process.argv[2] || "output/fcs-phase-a-guidance-40";
for (const symbol of process.argv.slice(3)) {
  const files = readdirSync(`${dir}/raw`).filter((f) => f.startsWith(`${symbol}-`)).sort().reverse();
  let payload: any = null;
  for (const f of files) { const p = JSON.parse(readFileSync(`${dir}/raw/${f}`, "utf8")).payload; if (new Set((p?.candidates || []).map((c: any) => c.factor_id)).size === 4) { payload = p; break; } }
  const r: any = (scorer as any)({ symbol, ...payload });
  console.log(`## ${symbol} publishable=${r.score_publishable} ${JSON.stringify(r.reasons || "").slice(0, 200)}`);
  if (!r.score_publishable) { console.log("  rejected:", JSON.stringify(r.rejected_candidates || []).slice(0, 700)); continue; }
  for (const f of r.factors) for (const i of f.impacts) {
    const issues = [];
    if (f.factor_id !== "balance_sheet") issues.push(`end=${i.current_period?.end_date}`);
    else issues.push(`bs_end=${i.current_period?.end_date}`);
    if (!ACCOUNTING_BASES.has(i.consolidation_basis)) issues.push(`BASIS ${i.consolidation_basis}`);
    if (!["same_quarter_prior_year", "sequential_quarter", "point_in_time_prior_period"].includes(i.comparison_basis)) issues.push(`CMP ${i.comparison_basis}`);
    if (i.comparison_basis !== "point_in_time_prior_period" && i.current_period?.duration_months !== 3 && !/^Q[1-4](?!\d)/i.test(String(i.current_period?.label || ""))) issues.push(`LABEL "${i.current_period?.label}" dur=${i.current_period?.duration_months}`);
    if (!i.previous_document_id || !i.current_document_id || !i.canonical_unit || !i.previous_period?.end_date) issues.push("MISSING ids/unit/prevEnd");
    console.log(`  ${f.factor_id.padEnd(13)} ${String(i.metric_id).padEnd(20)} ${issues.join(" ")}`);
  }
}
