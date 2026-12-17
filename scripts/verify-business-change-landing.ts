/** The start page must show exactly what the score library shows, with prices that can be recomputed, and stay linked to every other screen. */
import assert from "node:assert/strict";
import fs from "node:fs";
import { changeKind, profitText, revenueText, scoreChange, type LandingData } from "../src/components/BusinessChangeLanding";
import { buildFcsLibrary } from "../src/use-fcs-library";

const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const data: LandingData = read("public/data/business-change-landing.json");
const batch = read("public/data/fcs-research-batch-20261130.json");
const radar = new Map<string, any>(read("src/data/bmsMomentumRadarExpanded.json").companies.map((company: any) => [company.symbol, company]));
const library = new Map(buildFcsLibrary([], batch).map((record) => [record.symbol, record]));

assert.ok(data.companies.length > 200);
assert.equal(new Set(data.companies.map((company) => company.symbol)).size, data.companies.length, "no company appears twice");
for (const company of data.companies) {
  const record = library.get(company.symbol);
  assert.ok(record, `${company.symbol} opens a report in the library`);
  assert.equal(record.fcsScore, company.scores[2], `${company.symbol}: same score as the library`);
  assert.equal(record.fcsChange, scoreChange(company), `${company.symbol}: same change as the library`);
  assert.equal(radar.get(company.symbol)?.market_cap_segment.id, "EXTENDED_NSE", `${company.symbol} is outside NSE's top 750`);
  assert.equal(company.financial, record.lane === "financials");
  assert.ok(company.evidence.length >= 4 && company.evidence.every((item) => item.url.startsWith("https://nsearchives.nseindia.")));
}
const names = data.companies.map((company) => company.name);
assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })), "the list is alphabetical, not ranked");

// Either prices are complete and consistent, or the file carries none at all.
for (const company of data.companies) {
  if (!data.nifty500) { assert.equal(company.price, null); assert.equal(company.priceQuarters, null); continue; }
  if (company.price === null) { assert.ok(company.priceNote); continue; }
  const compounded = (company.priceQuarters!.reduce((value, move) => value * (1 + move / 100), 1) - 1) * 100;
  assert.ok(Math.abs(compounded - company.price) < 0.6, `${company.symbol}: quarters ${compounded.toFixed(1)} and total ${company.price} agree`);
}

const sample = { ...data.companies[0], scores: [50, 50, 55], revenue: [100, 113], profit: [-5, 5] } as any;
assert.equal(changeKind(sample), "up"); assert.equal(revenueText(sample), "up 13%"); assert.equal(profitText(sample), "loss turned into profit");
assert.equal(changeKind({ ...sample, scores: [50, 54, 50] }), "same");
assert.equal(revenueText({ ...sample, revenue: [100, 750] }), "7.5 times last year’s");
assert.equal(profitText({ ...sample, profit: [-5, -9] }), "loss widened");

const app = fs.readFileSync("src/App.tsx", "utf8");
for (const mode of ["home", "watchlist", "watchtrack", "momentum", "library"]) assert.ok(app.includes(`openSignalTracker('${mode}')`), `the menu opens ${mode}`);
assert.ok(app.includes("requestedView === 'watchlist' ? 'watchlist' : 'home'"), "the plain address opens the start page and ?view=watchlist the watch list");
console.log(`Start page verified: ${data.companies.length} companies match the library; prices ${data.nifty500 ? "included" : "left out"}.`);
