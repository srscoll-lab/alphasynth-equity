// Prepares one Execution-only stage (owner, 27 Nov 2026): output/fcs-nse-pres-<label>/state.json and targets for the
// companies that should be read for that quarter end. Companies: given --symbols, or (with --from-found <dir>) those whose
// latest-quarter read in <dir> found Execution, plus --add symbols. Only companies with a recorded NSE document for the
// quarter (site-profile known_documents) are included.
//   node scripts/prepare-nse-pres-stage.mjs --label q1 --end 2026-06-30 --from-found output/fcs-nse-pres-q0 --add A,B
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const value = (name, fallback = "") => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback; };
const label = value("label"), end = value("end"), fromFound = value("from-found");
const extra = value("add").split(",").filter(Boolean);
let symbols = value("symbols").split(",").filter(Boolean);
if (fromFound && existsSync(`${fromFound}/raw`)) {
  for (const file of readdirSync(`${fromFound}/raw`)) {
    const payload = JSON.parse(readFileSync(`${fromFound}/raw/${file}`, "utf8")).payload || {};
    if ((payload.candidates || []).some((c) => c.factor_id === "execution")) symbols.push(String(payload.symbol || file.split("-20")[0]));
  }
}
symbols = [...new Set([...symbols, ...extra])];
const profiles = JSON.parse(readFileSync("data/fcs-company-site-profiles.json", "utf8")).profiles;
const withDoc = symbols.filter((s) => (profiles[s]?.known_documents || []).some((d) => d.period_end === end && /nsearchives\.nseindia/.test(d.url)));
const names = new Map(JSON.parse(readFileSync("src/data/bmsMomentumRadarExpanded.json", "utf8")).companies.map((c) => [c.symbol, c.company_name]));
const dir = `output/fcs-nse-pres-${label}`;
mkdirSync(`${dir}/raw`, { recursive: true });
const statePath = `${dir}/state.json`;
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : { sample: { companies: [] }, results: {} };
for (const s of withDoc) if (!state.sample.companies.some((c) => c.symbol === s)) state.sample.companies.push({ symbol: s, company_name: names.get(s) || s });
writeFileSync(statePath, JSON.stringify(state, null, 2));
const targets = Object.fromEntries(withDoc.map((s) => [s, { target: end, cutoff: "2026-11-27" }]));
writeFileSync(`data/fcs-nse-pres-${label}-targets.json`, JSON.stringify(targets, null, 1));
console.log(`${label} ${end}: ${withDoc.length} of ${symbols.length} companies have an NSE document for the quarter`);
