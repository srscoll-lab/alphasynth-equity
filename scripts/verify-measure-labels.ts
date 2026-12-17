import assert from "node:assert/strict";
import fs from "node:fs";
import { measureLabel, unitText, unusualEarlierPeriod } from "../src/measure-labels.ts";
const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const batch = read("public/data/fcs-research-batch-20261130.json").companies, known = read("src/data/measureLabels.json"), used = new Set<string>();
let shown = 0;
for (const company of batch) for (const row of company.factors) {
  const key = `${company.symbol}|${row.metric}|${row.printed}`;
  if (key in known) used.add(key);
  const label = measureLabel(company.symbol, row);
  assert.ok(label.length > 1 && !/^(store count|customer franchise)$/i.test(label), `${company.symbol}: ${label}`);
  if (["store_count", "customer_franchise"].includes(row.metric)) { assert.ok(key in known, `no reviewed label: ${key}`); shown++; }
}
assert.equal(used.size, Object.keys(known).length, "a label matches no stored row");
const trent = batch.find((c: any) => c.symbol === "TRENT").factors.find((f: any) => f.metric === "store_count");
assert.equal(measureLabel("TRENT", trent), "Westside stores only");
assert.equal(measureLabel("TRENT", { ...trent, printed: "ZUDIO - Store Count" }), "ZUDIO - Store Count", "new wording is shown, not the old label");
assert.equal(unitText("million units"), "million"); assert.equal(unitText("million tonnes"), "million tonnes"); assert.equal(unitText("mn sq. ft."), "mn sq. ft.");
const period = (previousPeriod: string, currentPeriod: string) => unusualEarlierPeriod({ metric: "", label: "", source: "", previousPeriod, currentPeriod });
assert.equal(period("Q1 FY27", "Q2 FY27"), "Q1 FY27"); assert.equal(period("Q2 FY26", "Q2 FY27"), null); assert.equal(period("Sep'25", "Sep'26"), null);
for (const [before, now] of [["September 30, 2025", "Sept 30,2026"], ["30th Sep 25", "September 30, 2026"], ["As at 2025-09-30", "As at 2026-09-30"], ["Q'2 25-26", "Q'2 26-27"], ["Sept'25 (3m)", "Sept'26 (3m)"], ["H1 FY26", "H1 FY27"], ["H1 FY26", "Q2 FY27"], ["30th September 2025", "30.09.2026"]])
  assert.equal(period(before, now), null, `${before} -> ${now}`);
for (const [before, now] of [["31-Mar-26", "30-Sep-26"], ["31.03.2026", "30.09.2026"], ["As at March '31 2026", "As at September 30, 2026"], ["H2 FY26", "H1 FY27"], ["N/A", "Q2FY27"]]) assert.equal(period(before, now), before);
assert.equal(period("FY26 end", "H1FY27 end"), "FY26 end"); assert.equal(period("Q2 FY 25-26", "Q2 FY 26-27"), null);
const landing = read("public/data/business-change-landing.json").companies.flatMap((c: any) => c.evidence.filter((e: any) => e.earlier).map((e: any) => c.symbol));
assert.deepEqual(landing, ["IDEAFORGE"]);
console.log(`measure labels: ${used.size} reviewed, ${shown} store and customer rows all named`);
