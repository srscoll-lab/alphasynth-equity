// FCS evidence from NSE XBRL files the OWNER downloaded by hand (26 Nov 2026). Never contacts NSE.
// Files go in data/nse-xbrl-manual/<SYMBOL>/ with NSE's own file names.
//   npx tsx scripts/fcs-xbrl-local.ts status            which files each company has / still needs
//   npx tsx scripts/fcs-xbrl-local.ts build             evidence for the latest and two earlier quarters
//   npx tsx scripts/fcs-xbrl-local.ts show SYMBOL       every file read, with its tagged figures
// Quarters per company come from data/fcs-lifecycle-targets-back1.json / -back2.json (latest = back1 + 1 quarter).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { canonicalizeDynamicEvidence } from "../src/fundamental-review-dynamic-evidence.ts";
import { filesNeededFor, fiscalQuarterLabel, loadManualXbrl, manualXbrlFolder, xbrlEvidenceRows } from "../src/fcs-xbrl-local.ts";

const argv = process.argv.slice(2);
const opt = (name: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : ""; };
const [mode = "status", arg] = argv.filter((x, i) => !x.startsWith("--") && !argv[i - 1]?.startsWith("--"));
// build --quarter 2026-09-30 --symbols A,B --out output/fcs-xbrl-phase-a : one quarter for any companies (Phase A).
// --quarters 2026-09-30,2026-06-30,2026-03-31 --out base : several quarters, written to base/q0, base/q1, ...
const QUARTERS = opt("quarters") ? opt("quarters").split(",") : null;
const ONE_QUARTER = opt("quarter"), ONLY = opt("symbols") ? opt("symbols").split(",") : null, OUT = opt("out");
const back1 = JSON.parse(readFileSync("data/fcs-lifecycle-targets-back1.json", "utf8"));
const back2 = JSON.parse(readFileSync("data/fcs-lifecycle-targets-back2.json", "utf8"));
const nextQuarter = (end: string) => {
  const d = new Date(`${end}T00:00:00Z`); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 4, 0)).toISOString().slice(0, 10);
};
const quartersFor = (symbol: string): string[] => QUARTERS ?? (ONE_QUARTER ? [ONE_QUARTER]
  : back1[symbol] ? [nextQuarter(back1[symbol].target), back1[symbol].target, back2[symbol].target] : []);
const root = manualXbrlFolder();
const symbols = () => ONLY ?? [...new Set([...Object.keys(back1), ...(existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [])])].sort();

if (mode === "show") {
  for (const f of loadManualXbrl(String(arg || ""))) console.log(JSON.stringify({ file: f.file, basis: f.basis, period: `${f.periodStart}..${f.periodEnd}`,
    quarter: f.quarter, balanceSheetDate: f.balanceSheetDate, balanceSheet: f.balanceSheet, segments: f.segments, filedAt: f.filedAt }, null, 1));
} else if (mode === "status") {
  const lines: string[] = [];
  for (const symbol of symbols()) {
    const quarters = quartersFor(symbol);
    if (!quarters.length) continue;
    const have = loadManualXbrl(symbol);
    const needed = [...new Set(quarters.flatMap(filesNeededFor))].sort();
    const status = needed.map((end) => {
      const got = have.filter((f) => f.periodEnd === end || f.balanceSheetDate === end).map((f) => f.basis?.[0].toUpperCase() ?? "?");
      return `${fiscalQuarterLabel(end)}${got.length ? `[${[...new Set(got)].join("")}]` : "[ ]"}`;
    });
    const done = needed.filter((end) => have.some((f) => f.periodEnd === end)).length;
    lines.push(`${symbol.padEnd(11)} ${String(done).padStart(2)}/${needed.length} periods  ${status.join(" ")}`);
  }
  console.log("C = consolidated file saved, S = standalone, [ ] = still needed (one basis per company is enough; consolidated preferred)");
  console.log(lines.join("\n"));
} else if (mode === "build") {
  const today = new Date().toISOString().slice(0, 10);
  for (const symbol of symbols()) {
    const filings = loadManualXbrl(symbol);
    if (!filings.length) continue;
    quartersFor(symbol).forEach((quarter, offset) => {
      const { rows, missing, basis } = xbrlEvidenceRows(symbol, quarter, filings);
      const name = filings[0].companyName;
      const payload = canonicalizeDynamicEvidence({ ticker: symbol, company_name: name, information_cutoff: today, rows });
      // Candidate ids are made unique per quarter: the app's Execution alignment tracks rows by id across quarters.
      const rename = (id: string) => `${id}-${quarter}`;
      for (const c of payload.candidates as any[]) c.candidate_id = rename(c.candidate_id);
      for (const v of payload.validations as any[]) if (v.candidate_id) v.candidate_id = rename(v.candidate_id);
      const factors = [...new Set(payload.candidates.map((c: any) => c.factor_id))].sort();
      const dir = QUARTERS ? `${OUT || "output/fcs-xbrl-multi"}/q${offset}` : OUT || `output/fcs-xbrl-local/q${offset}`;
      mkdirSync(`${dir}/raw`, { recursive: true });
      writeFileSync(`${dir}/raw/${symbol}-${new Date().toISOString().replace(/[:.]/g, "")}.json`, JSON.stringify({ status: 200, payload }, null, 2));
      const statePath = `${dir}/state.json`;
      const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { results: {} };
      state.results[symbol] = { quarter, basis, factors, complete: factors.length === 4, missing };
      writeFileSync(statePath, JSON.stringify(state, null, 2));
      const dropped = payload.diagnostics.filter((d: any) => d.outcome === "dynamic_row_not_canonical");
      console.log(`${symbol.padEnd(11)} ${fiscalQuarterLabel(quarter)} ${basis ?? "-"}: ${factors.length}/4 ${factors.join(",")}${missing.length ? `  | missing: ${missing.join("; ")}` : ""}${dropped.length ? `  | rows not usable: ${JSON.stringify(dropped).slice(0, 200)}` : ""}`);
    });
  }
}
