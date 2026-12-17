/**
 * Build a newer Radar company list from official NSE files that are already on this PC. It downloads nothing.
 *   node scripts/update-radar-company-list.mjs --dir=<folder> --date=YYYY-MM-DD [--previous=<older EQUITY_L.csv>] [--write]
 * The folder must hold EQUITY_L.csv, ind_nifty100list.csv, ind_niftymidcap150list.csv, ind_niftysmallcap250list.csv and
 * ind_niftymicrocap250_list.csv. Without --write it only reports what would change. New companies carry no reading until
 * the daily job has fetched their prices. A company whose symbol changed is recognised by its ISIN (from the stored list, or
 * from --previous where the stored list has none) and keeps its history and place.
 */
import fs from "node:fs";
import path from "node:path";

const arg = (name) => process.argv.find((value) => value.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const dir = path.resolve(arg("dir") || "");
const date = arg("date");
const seedPath = path.resolve(arg("seed") || "src/data/bmsMomentumRadarExpanded.json");
if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) throw new Error("--date=YYYY-MM-DD is required.");

function parseCsv(file) {
  const rows = fs.readFileSync(path.resolve(dir, file), "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((line) => line.trim()).map((line) => {
    const fields = []; let field = ""; let quoted = false;
    for (const char of line) {
      if (char === '"') quoted = !quoted;
      else if (char === "," && !quoted) { fields.push(field.trim()); field = ""; }
      else field += char;
    }
    return [...fields, field.trim()];
  });
  const [header, ...data] = rows;
  return data.map((values) => Object.fromEntries(header.map((name, index) => [name, values[index] ?? ""])));
}

const sources = [
  { id: "LARGE_CAP", label: "Large cap", index: "NIFTY 100", file: "ind_nifty100list.csv", count: 100 },
  { id: "MID_CAP", label: "Mid cap", index: "NIFTY Midcap 150", file: "ind_niftymidcap150list.csv", count: 150 },
  { id: "SMALL_CAP", label: "Small cap", index: "NIFTY Smallcap 250", file: "ind_niftysmallcap250list.csv", count: 250 },
  { id: "MICRO_CAP", label: "Micro cap", index: "NIFTY Microcap 250", file: "ind_niftymicrocap250_list.csv", count: 250 },
];
const listed = parseCsv("EQUITY_L.csv").filter((row) => ["EQ", "BE"].includes(row.SERIES));
if (listed.length < 2000) throw new Error(`EQUITY_L.csv holds only ${listed.length} EQ/BE companies; refusing to shrink the list.`);

const membership = new Map();
const skippedTrusts = [];
for (const source of sources) {
  const all = parseCsv(source.file);
  // NSE adds temporary "Dummy ..." rows around a demerger; they are not tradable companies.
  const rows = all.filter((row) => !/^dummy\b/i.test(row["Company Name"]));
  if (Math.abs(rows.length - source.count) > 10) throw new Error(`${source.file} holds ${rows.length} companies, expected about ${source.count}.`);
  const url = `https://www.niftyindices.com/IndexConstituent/${source.file}`;
  for (const row of rows) {
    // Listed trusts (REIT units, series RR) can be index members but are not company shares, so the scan leaves them out.
    if (row.Series === "RR") { skippedTrusts.push(row.Symbol); continue; }
    membership.set(row.Symbol, { id: source.id, label: source.label, source_index: source.index, as_of_date: date, source_url: url, industry: row.Industry || null });
  }
}

const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
const previous = new Map(seed.companies.map((company) => [company.symbol, company]));
const extended = { id: "EXTENDED_NSE", label: "Extended NSE", source_index: null, as_of_date: date, source_url: null, industry: null };
const isinKey = "ISIN NUMBER";
const formerIsin = new Map((arg("previous") ? parseCsv(path.resolve(arg("previous"))) : []).map((row) => [row.SYMBOL, row[isinKey]]));
const listedSymbols = new Set(listed.map((row) => row.SYMBOL));
// Only a symbol that has left the list can have been renamed.
const byIsin = new Map(seed.companies.filter((company) => !listedSymbols.has(company.symbol))
  .map((company) => [company.isin ?? formerIsin.get(company.symbol), company]).filter(([isin]) => isin));
const renamed = [];
const isOfficial = (segment) => Boolean(segment?.industry) && segment.industry_source !== "ALPHASYNTH_ASSIGNED";
let nextOrder = Math.max(-1, ...seed.companies.map((company) => company.scan_order ?? -1)) + 1;
const companies = listed.map((row) => {
  const former = previous.has(row.SYMBOL) ? null : byIsin.get(row[isinKey]) ?? null;
  const known = previous.get(row.SYMBOL) ?? former;
  let market_cap_segment = membership.get(row.SYMBOL) ?? extended;
  // A company that has left the index lists keeps the last industry NSE gave it.
  if (!market_cap_segment.industry && isOfficial(known?.market_cap_segment)) {
    market_cap_segment = { ...market_cap_segment, industry: known.market_cap_segment.industry, industry_source: "OFFICIAL_NSE_INDEX_LIST_EARLIER" };
  }
  if (former) renamed.push(`${former.symbol} -> ${row.SYMBOL}`);
  if (known) return {
    ...known, symbol: row.SYMBOL, company_name: row["NAME OF COMPANY"] || known.company_name, isin: row[isinKey],
    ...(former ? { former_symbol: former.symbol } : {}), market_cap_segment,
  };
  return {
    symbol: row.SYMBOL, company_name: row["NAME OF COMPANY"], isin: row[isinKey], yahoo_symbol: `${row.SYMBOL}.NS`, observations: 0, data_status: "insufficient_history",
    experimental_rank_score: null, radar_state: "INSUFFICIENT_HISTORY", downside_phase: null, downside_pressure_score: null, potentially_oversold: false,
    recovery_trigger: "NOT_APPLICABLE", quality_flags: ["partial_history"], price_break: null, scan_order: nextOrder++, market_cap_segment,
  };
});
const current = new Set(companies.map((company) => company.symbol));
const renamedFrom = new Set(companies.map((company) => company.former_symbol).filter(Boolean));
const missing = [...membership.keys()].filter((symbol) => !current.has(symbol));
if (missing.length) throw new Error(`Index members missing from EQUITY_L.csv: ${missing.join(", ")}`);
console.log(JSON.stringify({
  write: process.argv.includes("--write"), skipped_trusts: skippedTrusts, before: previous.size, after: companies.length,
  renamed,
  added: companies.filter((company) => !previous.has(company.symbol) && !company.former_symbol).map((company) => `${company.symbol} (${company.company_name})`),
  removed: [...previous.keys()].filter((symbol) => !current.has(symbol) && !renamedFrom.has(symbol)),
  segment_changes: companies.filter((company) => previous.has(company.symbol) && previous.get(company.symbol).market_cap_segment.id !== company.market_cap_segment.id)
    .map((company) => `${company.symbol}: ${previous.get(company.symbol).market_cap_segment.id} -> ${company.market_cap_segment.id}`),
}, null, 2));
if (process.argv.includes("--write")) {
  // finalize recomputes gates, peers, industries and totals from this list, so the bundled snapshot stays self-consistent.
  const count = (key, value) => companies.filter((company) => company[key] === value).length;
  const summary = {
    ...seed.summary, full_history: count("data_status", "full_history"), partial_history: count("data_status", "partial_history"),
    insufficient_history: count("data_status", "insufficient_history"), provider_unavailable: count("data_status", "provider_unavailable"),
    state_counts: Object.fromEntries(Object.keys(seed.summary.state_counts).map((state) => [state, count("radar_state", state)])),
  };
  const next = { ...seed, summary, companies, segment_registry: { ...seed.segment_registry, as_of_date: date } };
  const output = path.resolve(arg("output") || "output/radar-company-list-next.json");
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`Wrote ${output}. Next: node scripts/finalize-expanded-momentum-radar.mjs --input=${output} --seed=${output} --output=${seedPath}`);
}
