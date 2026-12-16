// 16 Dec 2026 (owner "Yes, test 30"): companies with a September four-factor score but no lifecycle. Reads June and March
// Execution in the SAME measures as September (required_metric_definitions), from documents the company filed on NSE.
//   pick N      random sample of N, half from each cause group -> data/fcs-life-reread-symbols.json
//   build DIR   three-quarter evidence in DIR/{t0,t1,t2}: September as published; June/March earnings, economics and balance sheet as
//               already read, Execution from the new reads (old reads stay when the new read found nothing). Then run:
//               npx tsx scripts/fcs-lifecycle-score.ts lifecycle DIR/t0 DIR/t1 DIR/t2
//   targets     adds September's Execution definitions to output/fcs-nse-pres-life-{jun,mar} targets
import { sameSegment } from "../src/fcs-segment-alignment.ts";
import { conformRow } from "../src/fcs-history-match.ts";
import fs from "node:fs";
import { respell } from "./fcs-unit-respell.ts";
import { mergedPayload, normalisePayload } from "./fcs-lifecycle-score.ts";
// @ts-ignore plain ESM in the sibling repository
import { scoreFundamentalChangeReview as scorer } from "../../alphasynth-bms-v2/src/fcs-review-scorer.mjs";
import { historyMetricDefinitions } from "../src/fundamental-review-history.ts";
const R = (f: string) => JSON.parse(fs.readFileSync(f, "utf8")), arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; },
  // --list and --stage let the full run (16 Dec, owner "Yes, run the 343") keep its own files: stage "life2" -> output/fcs-nse-pres-life2-{jun,mar}
  LIST = arg("list", "data/fcs-life-reread-symbols.json"), STAGE = arg("stage", "life");
const batch = new Map<string, any>(R("public/data/fcs-research-batch-20261130.json").companies.map((c: any) => [c.symbol, c]));
const src = fs.readFileSync("scripts/build-fcs-research-batch.ts", "utf8");
const all = [...src.matchAll(/summary: "([^"]+)"(?:, scores: "([^"]+)")?, q0: "([^"]+)", fill0: "([^"]+)"/g)].map((m) => ({ q0: m[3], fill: m[4] }));
const rank = (q: string) => q.includes("wide376-1216/x0") ? 0 : q.includes("livefix") ? 1 : /band1500|wide376/.test(q) ? 3 : 2;
export const SETS = all.map((s, i) => ({ ...s, i })).sort((a, b) => rank(a.q0) - rank(b.q0) || a.i - b.i);
const tryScore = (symbol: string, payload: any) => { try { return (scorer as any)({ symbol, ...payload }); } catch { return { score_publishable: false }; } };
/** September evidence behind the figure shown in the batch: the set whose rows carry the same Execution values as the batch record. */
export function september(symbol: string) {
  const want = (batch.get(symbol)?.factors || []).map((f: any) => `${f.metric}|${f.previous}|${f.current}`).sort().join(";");
  for (const s of SETS) { const m = mergedPayload(s.q0, s.fill, symbol); if (!m) continue; const { payload } = normalisePayload(m.payload);
    if (payload.candidates.map((c: any) => `${c.canonical_metric_id}|${Number(c.previous_canonical_value)}|${Number(c.current_canonical_value)}`).sort().join(";") !== want) continue;
    return { payload, result: tryScore(symbol, payload), set: s }; }
  return null;
}
const mode = process.argv[1]?.includes("lifecycle-reread") ? process.argv[2] : "";
if (mode === "pick") {
  const { T } = R("output/life-diag.json"); let seed = 1216; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const take = (k: string, n: number) => { const a = Object.entries<any>(T).filter(([x]) => x[0] === k).flatMap((x) => x[1]).sort(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
  const n = Number(process.argv[3] || 30); const out = { differ: take("1", n / 2), missing: take("2", n / 2) }; fs.writeFileSync(LIST, JSON.stringify(out, null, 1));
  console.log([...out.differ, ...out.missing].join(",")); console.log("differ:", out.differ.join(" ")); console.log("missing:", out.missing.join(" "));
} else if (mode === "targets") {
  const P = R(LIST);
  const defs: Record<string, any[]> = {};
  for (const s of [...P.differ, ...P.missing]) { const sep = september(s); if (!sep) { console.log(s, "September evidence not matched"); continue; }
    const d = historyMetricDefinitions(sep.result).filter((x: any) => x.factor === "execution");
    // The reader matches units by spelling: also offer the unit September's own document printed.
    for (const c of sep.payload.candidates.filter((c: any) => c.factor_id === "execution" && c.unit_note)) { const printed = /printed unit "([^"]+)"/.exec(c.unit_note)?.[1];
      for (const x of d.filter((x: any) => x.metric === c.canonical_metric_id && x.unit === c.canonical_unit)) if (printed && !d.some((y: any) => y.metric === x.metric && y.unit === printed)) d.push({ ...x, unit: printed }); }
    const mon = (x: string, y: string) => (Number(y.slice(0, 4)) - Number(x.slice(0, 4))) * 12 + Number(y.slice(5, 7)) - Number(x.slice(5, 7));
    for (const x of d.filter((x: any) => x.comparison_basis === "point_in_time_prior_period")) { const c = sep.payload.candidates.find((c: any) => c.factor_id === "execution" && c.canonical_metric_id === x.metric);
      if (c) x.compare_with_balance_this_many_months_earlier = mon(String(c.previous_period?.end_date), String(c.current_period?.end_date)); }
    defs[s] = d; console.log(s.padEnd(11), sep.set.q0.replace("output/", ""), d.map((x: any) => `${x.metric}[${x.unit}|${x.comparison_basis}${x.source_label ? "|" + x.source_label : ""}${x.label_hint ? "|~" + x.label_hint : ""}]`).join(" ").slice(0, 330)); }
  for (const l of [`${STAGE}-jun`, `${STAGE}-mar`]) { const f = `data/fcs-nse-pres-${l}-targets.json`; if (!fs.existsSync(f)) continue; const t = R(f);
    for (const s of Object.keys(t)) if (defs[s]?.length) t[s].definitions = defs[s]; else { delete t[s]; console.log(l, s, "left out: no definition"); }
    fs.writeFileSync(f, JSON.stringify(t, null, 1)); console.log(l, Object.keys(t).length, "companies"); }
} else if (mode === "lender-targets") {
  // Lenders whose June or March evidence lacks September's balance measure (bad loans, capital): asks for that measure only.
  const O = process.argv[3], P = R(LIST), out: any = { jun: {}, mar: {} };
  for (const s of [...P.differ, ...P.missing]) { const sep = september(s); if (!sep) continue; const d = historyMetricDefinitions(sep.result).filter((x: any) => x.factor === "balance_sheet" && ["gnpa", "nnpa", "capital_adequacy"].includes(x.metric)); if (!d.length) continue;
    for (const [t, q] of [["t1", "jun"], ["t2", "mar"]]) { const p = R(`${O}/${t}/raw/${s}-2026-12-16T000000000Z.json`).payload; if (!p.candidates.some((c: any) => c.factor_id === "balance_sheet" && d.some((x: any) => x.metric === c.canonical_metric_id))) out[q][s] = { target: q === "jun" ? "2026-06-30" : "2026-03-31", cutoff: "2026-11-27", definitions: d }; } }
  for (const q of ["jun", "mar"]) { fs.writeFileSync(`data/fcs-nse-pres-lifebs-${q}-targets.json`, JSON.stringify(out[q], null, 1)); console.log(q, Object.keys(out[q]).length, Object.keys(out[q]).join(" ")); }
} else if (mode === "build") {
  const O = process.argv[3], P = R(LIST), symbols = [...P.differ, ...P.missing]; fs.rmSync(O, { recursive: true, force: true });
  const dirs = fs.readdirSync("output").filter((d) => /^fcs-xbrl-/.test(d) && !/test|regress|prelane|check|bak/.test(d));
  const filesOf = (d: string, s: string) => fs.existsSync(`${d}/raw`) ? fs.readdirSync(`${d}/raw`).filter((f) => f.startsWith(`${s}-20`)).sort().reverse() : [];
  const rowsFor = (p: any, f: string, end: string) => (p?.candidates || []).filter((c: any) => c.factor_id === f && (c.current_period?.end_date === end || (f === "balance_sheet" && end === "2026-06-30" && c.current_period?.end_date === "2026-03-31")));
  for (const t of ["t0", "t1", "t2"]) fs.mkdirSync(`${O}/${t}/raw`, { recursive: true });
  const state: any = {}, report: any[] = [];
  for (const s of symbols) {
    state[s] = {}; const sep = september(s); if (!sep) continue;
    fs.writeFileSync(`${O}/t0/raw/${s}-2026-12-16T000000000Z.json`, JSON.stringify({ payload: sep.payload }));
    for (const [t, q, end, l] of [["t1", "q1", "2026-06-30", `${STAGE}-jun`], ["t2", "q2", "2026-03-31", `${STAGE}-mar`]]) {
      const out: any = { schema_version: "2.0.0", symbol: s, candidates: [], validations: [], documents: [] }; const from: any = {}; let n = 0;
      const add = (p: any, rows: any[], f: string, d: string) => { const k = `${t}${n++}-`, ids = new Set(rows.map((c) => c.candidate_id)), docs = new Set(rows.flatMap((c) => [c.previous_document_id, c.current_document_id]));
        out.candidates.push(...rows.map((c) => ({ ...c, candidate_id: k + c.candidate_id }))); out.validations.push(...(p.validations || []).filter((v: any) => ids.has(v.candidate_id)).map((v: any) => ({ ...v, candidate_id: k + v.candidate_id })));
        for (const x of p.documents || []) if (docs.has(x.document_id) && !out.documents.some((e: any) => e.document_id === x.document_id)) out.documents.push(x); from[f] = d; };
      const fresh = `output/fcs-nse-pres-${l}`, other = `output/fcs-nse-pres-life-${q === "q1" ? "jun" : "mar"}`, web = [...(other === fresh ? [] : [other]), ...fs.readdirSync("output").filter((d) => new RegExp(`^fcs-(nse-pres|web)-.*${q}$`).test(d)).map((d) => `output/${d}`)];
      // September's own XBRL folder first, so the accounting basis stays the same.
      const home = sep.set.q0.replace(/q0$/, q).replace("output/tmp-477-", "output/fcs-xbrl-477/").replace("output/tmp-fin-", "output/fcs-xbrl-fin/");
      const xb = [home, ...dirs.map((d) => `output/${d}/${q}`)].filter((d, i, a) => a.indexOf(d) === i);
      // Among the reads in hand, take the one that best matches September's own measures (same metric, comparison, span and, for a
      // segment, name); the first in order wins a tie. Earnings and Economics keep the plain order.
      const want = sep.payload.candidates, months = (c: any) => { const a = String(c.previous_period?.end_date), b = String(c.current_period?.end_date); return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)); };
      const lab = (c: any) => String(c.source_metric_label || c.current_source_locator?.quoted_label || "").split(" — ")[0];
      const matched = (rows: any[], f: string) => rows.filter((c) => want.some((w: any) => w.factor_id === f && w.canonical_metric_id === c.canonical_metric_id && w.comparison_basis === c.comparison_basis
        && (f !== "execution" || w.canonical_unit === c.canonical_unit && (c.comparison_basis !== "point_in_time_prior_period" || months(w) === months(c)) && (c.canonical_metric_id !== "segment_revenue" || sameSegment(lab(w), lab(c)))))).length;
      for (const f of ["earnings", "economics", "balance_sheet", "execution"]) { let best: any = null;
        for (const d of f === "execution" ? [fresh, ...web, ...xb] : [...xb, ...web, ...(f === "balance_sheet" ? [`output/fcs-nse-pres-lifebs-${q === "q1" ? "jun" : "mar"}`] : [])]) for (const file of filesOf(d, s)) {
          const p = R(`${d}/raw/${file}`).payload, rows = rowsFor(p, f, end); if (!rows.length) continue;
          if (f === "execution") { rows.filter((c: any) => !c.unit_note).forEach(respell); rows.forEach((c: any) => conformRow(c, want.filter((x: any) => x.factor_id === "execution"))); }
          const n = matched(rows, f); if (!best || n > best.n) best = { n, p, rows, d }; if (f === "earnings" || f === "economics") break; }
        if (best) add(best.p, best.rows, f, best.d); }
      fs.writeFileSync(`${O}/${t}/raw/${s}-2026-12-16T000000000Z.json`, JSON.stringify({ payload: out })); state[s][t] = from;
    }
    report.push({ s, ...state[s] });
  }
  for (const t of ["t0", "t1", "t2"]) fs.writeFileSync(`${O}/${t}/state.json`, JSON.stringify({ results: state })); fs.writeFileSync(`${O}/report.json`, JSON.stringify(report, null, 1));
  console.log(report.length, "companies; new Execution read in June", report.filter((r) => /life\d*-jun/.test(r.t1?.execution || "")).length, "March", report.filter((r) => /life\d*-mar/.test(r.t2?.execution || "")).length);
}
