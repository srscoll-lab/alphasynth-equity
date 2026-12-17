// 17 Dec 2026: what nine September scores become when a flow compared with the quarter or year before it is replaced by a year-ago
// figure printed in the same document, or left out. Reads stored evidence only; writes nothing.
import { mergedPayload, normalisePayload, provisionalScore } from "./fcs-lifecycle-score.ts";
// @ts-ignore authoritative scorer
import { scoreFundamentalChangeReview as score } from "../../alphasynth-bms-v2/src/fcs-review-scorer.mjs";
import { existsSync } from "node:fs";
const DIRS: Record<string, [string, string]> = { SIGMAADV: ["fcs-xbrl-rest200/q0", "fcs-web-rest200-q0"], FLAIR: ["fcs-xbrl-rest200/q0", "fcs-web-rest200-q0"], E2E: ["fcs-xbrl-rest200/q0", "fcs-web-rest200-q0"],
  SEJALLTD: ["fcs-xbrl-band1500/q0", "fcs-web-band1500-q0"], PRECAM: ["fcs-xbrl-band1500/q0", "fcs-web-band1500-q0"], REGAAL: ["fcs-web-band1500-q0", "fcs-web-band1500-q0"],
  AETHER: ["fcs-xbrl-watchlist/q0", "fcs-nse-pres-q0"], TENNIND: ["fcs-xbrl-477/q0", "fcs-nse-pres-477q0r"], DBL: ["fcs-xbrl-micro/q0", "fcs-nse-pres-micro-q0"] };
const run = (symbol: string, edit: (rows: any[]) => any[]) => {
  const merged = mergedPayload(...(DIRS[symbol].map((d) => `output/${d}`) as [string, string]), symbol)!;
  const { payload } = normalisePayload(merged.payload);
  payload.candidates = edit(payload.candidates);
  payload.validations = payload.candidates.flatMap((c: any) => payload.validations.filter((v: any) => v.candidate_id === (c.from ?? c.candidate_id)).map((v: any) => ({ ...v, candidate_id: c.candidate_id })));
  let r: any; try { r = (score as any)({ symbol, ...payload }); } catch (e) { return `error ${e}`; }
  if (r.score_publishable) return r.fcs_score;
  const p = provisionalScore(symbol, payload, r);
  return p !== null ? `${p} (three factors${r.rejected_candidates?.length ? "; rejected " + JSON.stringify(r.rejected_candidates.map((x: any) => x.reasons ?? x.reason)).slice(0, 160) : ""})` : `no score: ${JSON.stringify(r.missing_factors)} ${JSON.stringify(r.reasons)}`;
};
const same = (rows: any[]) => rows;
const drop = (metric: string) => (rows: any[]) => rows.filter((c) => c.canonical_metric_id !== metric);
const put = (metric: string, values: Record<string, [number, number]>) => (rows: any[]) => rows.map((c) => {
  const hit = c.canonical_metric_id === metric && Object.entries(values).find(([name]) => String(c.current_source_locator?.quoted_label).includes(name));
  if (!hit) return c;
  const [a, b] = hit[1], year = `${Number(c.current_period.end_date.slice(0, 4)) - 1}${c.current_period.end_date.slice(4)}`;
  return { ...c, previous_canonical_value: a, previous_raw_value: a, current_canonical_value: b, current_raw_value: b, comparison_basis: "same_quarter_prior_year", comparison_rule_id: "same-quarter-prior-year-v1",
    previous_period: { ...c.previous_period, label: "Q2 FY26", end_date: year } };
});
const show = (s: string, what: string, edit: (rows: any[]) => any[]) => console.log(`${s.padEnd(9)} now ${run(s, same)} -> ${run(s, edit)}  ${what}`);
for (const [s, [x]] of Object.entries(DIRS)) if (!existsSync(`output/${x}/raw`)) throw new Error(s);
show("DBL", "coal 5.59 -> 6.10 (both mines, year ago)", put("production_volume", { coal: [5.59, 6.1] }));
show("FLAIR", "half-year against half-year", put("segment_revenue", { Pens: [423, 451], Creative: [135, 168], Steel: [38, 35] }));
show("FLAIR", "segments left out", drop("segment_revenue"));
show("TENNIND", "market share left out", drop("market_share"));
show("REGAAL", "utilisation left out", drop("capacity_utilization"));
show("SIGMAADV", "quarter-on-quarter EBITDA left out", (r) => r.filter((c) => !/ebitda/.test(c.canonical_metric_id)));
for (const s of ["AETHER", "SEJALLTD"]) show(s, "utilisation left out", drop("capacity_utilization"));
show("PRECAM", "volume left out", drop("sales_volume"));
show("E2E", "GPUs left out", drop("production_volume"));
const lsm = (rows: any[]) => rows.flatMap((c) => c.canonical_metric_id !== "capacity_utilization" ? [c] : ([[ "CEM", 150.03], ["CRAMS", 123.91], ["LSM", 101.23]] as const).map(([n, v]) => ({ ...put("capacity_utilization", { "": [100, v] })([c])[0],
  from: c.candidate_id, candidate_id: `${c.candidate_id}-${n}`, canonical_metric_id: "segment_revenue", source_metric_label: n, canonical_unit: "INR crore", previous_raw_unit: "INR crore", current_raw_unit: "INR crore", n })));
show("AETHER", "printed growth of CEM, CRAMS and LSM (year ago = 100)", lsm);
