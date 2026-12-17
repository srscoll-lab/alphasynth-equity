/** The Radar, Sector Lens and watch list must show the same FCS and the same Radar reading as their source screens. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { currentSymbol } from "../src/data/fundamentalChangeLibrary";
import { buildFcsLibrary } from "../src/use-fcs-library";
import { buildRadarStates, radarReadingLabel, withRadarReadings } from "../src/radar-states";
import type { ResearchBatch } from "../src/fcs-research-batch";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const batchUrl = read("../src/fcs-research-batch.ts").match(/RESEARCH_BATCH_URL = "([^"]+)"/)![1];
const batch = JSON.parse(read(`../public${batchUrl}`)) as ResearchBatch;
const radar = JSON.parse(read("../src/data/bmsMomentumRadarExpanded.json"));

const library = new Map(buildFcsLibrary([], batch).map((record) => [record.symbol, record]));
for (const company of batch.companies) {
  const record = library.get(company.symbol);
  assert.ok(record, `${company.symbol} is in the batch but missing from the shared library.`);
  if (!record.researchBatch) continue;
  assert.equal(record.fcsScore, company.fcsScore, `${company.symbol} score differs from the batch.`);
  if (record.lifecycleReady) {
    const [before, latest] = company.checkpoints.slice(-2);
    assert.equal(record.fcsChange, latest.fcs - before.fcs, `${company.symbol} change must match its last two checkpoints.`);
  }
}

const states = buildRadarStates({ ...radar, runtime_source: "test" });
assert.equal(states.as_of_date, radar.market_data.as_of_date);
for (const company of radar.companies) if (company.radar_state) {
  assert.equal(states.states[company.symbol].state, company.radar_state);
  assert.equal(states.states[company.symbol].eligible, company.selection_gate.eligible);
}
// The Library's Radar columns follow the snapshot; its FCS fields never change, and without a snapshot nothing changes.
const libraryRecords = [...library.values()];
const updated = withRadarReadings(libraryRecords, states);
updated.forEach((record, index) => {
  const reading = states.states[record.symbol];
  assert.equal(record.fcsScore, libraryRecords[index].fcsScore);
  assert.equal(record.lifecycle, libraryRecords[index].lifecycle);
  if (reading) { assert.equal(record.momentumState, reading.state); assert.equal(record.momentumScore, reading.score); }
});
assert.equal(withRadarReadings(libraryRecords, null), libraryRecords);

// A report filed under an earlier symbol keeps its Radar reading and is found from the new symbol.
const listed = new Set(radar.companies.map((company: any) => company.symbol));
for (const company of radar.companies) if (company.former_symbol) {
  assert.ok(!listed.has(company.former_symbol), `${company.former_symbol} is listed and also marked as an earlier symbol.`);
  assert.deepEqual(states.states[company.former_symbol], states.states[company.symbol]);
  assert.equal(currentSymbol(company.former_symbol), company.symbol);
}

// Every actively traded company has a known sector, and an unexplained price break is never prioritised.
const officialIndustries = new Set(radar.companies.filter((company: any) => company.market_cap_segment.industry_source === "OFFICIAL_NSE_INDEX_LIST").map((company: any) => company.market_cap_segment.industry));
const assignments = JSON.parse(read("../config/radar-industry-assignments-v1.json"));
assert.equal(new Set(assignments.companies.map((company: any) => company.symbol)).size, assignments.companies.length, "A company is assigned twice.");
for (const company of assignments.companies) assert.ok(officialIndustries.has(company.industry), `${company.symbol}: ${company.industry} is not an industry used in the official lists.`);
for (const company of radar.companies) {
  if (company.liquidity_gate?.qualified) assert.ok(company.market_cap_segment.industry, `${company.symbol} is actively traded but has no sector.`);
  if (company.price_break) assert.equal(company.selection_gate.eligible, false, `${company.symbol} has a price break and must not be prioritised.`);
}

assert.equal(radarReadingLabel({ state: "CONFIRMED", eligible: true }), "Established Uptrend");
assert.equal(radarReadingLabel({ state: "CONFIRMED", eligible: false }), "Established Uptrend · held back");
assert.equal(radarReadingLabel({ state: "DETERIORATING", eligible: false }), "Negative Direction");
assert.equal(radarReadingLabel(null), "Not scored");

for (const file of ["MomentumRadar", "SectorLens"]) {
  const source = read(`../src/components/${file}.tsx`);
  assert.match(source, /useFcsLibrary\(\)/, `${file} must read the shared FCS library.`);
  assert.doesNotMatch(source, /import \{[^}]*\bfundamentalChangeLibrary\b[^}]*\}/, `${file} must not read the built-in records on their own.`);
}
assert.match(read("../src/use-radar-states.ts"), /\/api\/bms\/momentum-radar\/states/);
for (const file of ["WatchList", "FundamentalChangeLibrary"]) assert.match(read(`../src/components/${file}.tsx`), /useRadarStates\(\)/, `${file} must use the live Radar reading.`);
assert.match(read("../server.ts"), /app\.get\("\/api\/bms\/momentum-radar\/states"/, "The server must provide the live Radar reading.");
console.log(`Radar screens verified: ${library.size} library records, ${Object.keys(states.states).length} Radar readings.`);
