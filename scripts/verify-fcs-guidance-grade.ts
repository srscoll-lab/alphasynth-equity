import assert from "node:assert/strict";
import {
  assessGuidanceRow, estimatedPublicationDate, guidancePeriodsSensible, guidancePlausibleChange,
  guidanceValuePresent, isExchangeHostUrl, printedNumbers,
} from "../src/fcs-guidance-grade.ts";

// Exchange hosts are excluded; company sites are not.
assert.equal(isExchangeHostUrl("https://nsearchives.nseindia.com/corporate/ixbrl/x.html"), true);
assert.equal(isExchangeHostUrl("https://www.bseindia.com/xml-data/corpfiling/x.pdf"), true);
assert.equal(isExchangeHostUrl("https://www.shreecement.com/uploads/results.pdf"), false);

// Numbers: Indian commas, brackets as negatives.
const numbers = printedNumbers("Revenue 5,896.5 4,78,912 (123.4) 18.2%");
assert.ok(numbers.includes(5896.5) && numbers.includes(478912) && numbers.includes(-123.4) && numbers.includes(18.2));

// ±2% with rounding and lakh/crore scaling.
assert.equal(guidanceValuePresent(numbers, 5897), true, "rounding");
assert.equal(guidanceValuePresent(numbers, 4789.12), true, "lakh to crore");
assert.equal(guidanceValuePresent(numbers, 6100), false, "more than 2% off");
assert.equal(guidanceValuePresent(numbers, 18.3, true), true, "margin within 0.15 points");
assert.equal(guidanceValuePresent(numbers, 19, true), false, "margin too far off");

// Periods.
assert.equal(guidancePeriodsSensible("same_quarter_prior_year", "2025-09-30", "2026-09-30"), true);
assert.equal(guidancePeriodsSensible("same_quarter_prior_year", "2026-06-30", "2026-09-30"), false);
assert.equal(guidancePeriodsSensible("point_in_time_prior_period", "2026-03-31", "2026-09-30"), true);

// Plausibility band.
assert.equal(guidancePlausibleChange(100, 350), true);
assert.equal(guidancePlausibleChange(100, 500), false);
assert.equal(guidancePlausibleChange(100, 5), false);

const base = { unit: "INR crore", comparisonBasis: "same_quarter_prior_year", previousPeriodEndDate: "2025-09-30", currentPeriodEndDate: "2026-09-30" };
// Results table prints both columns: accepted.
assert.equal(assessGuidanceRow({ ...base, currentText: "Revenue from operations 5,896.5 4,712.0", previousValue: 4712, currentValue: 5897 }).accept, true);
// Only one figure found, normal change: accepted (directional guidance).
assert.equal(assessGuidanceRow({ ...base, currentText: "Revenue 5,896.5", previousValue: 5000, currentValue: 5897 }).accept, true);
// Neither figure in the document: refused (guards against invented numbers).
assert.equal(assessGuidanceRow({ ...base, currentText: "Revenue 1,234", previousValue: 5000, currentValue: 5897 }).reason, "guidance_values_not_found");
// One figure found, huge jump: refused unless both are shown.
assert.equal(assessGuidanceRow({ ...base, currentText: "Revenue 5,896.5", previousValue: 500, currentValue: 5897 }).reason, "guidance_implausible_change_unconfirmed");
assert.equal(assessGuidanceRow({ ...base, currentText: "Revenue 5,896.5 500.0", previousValue: 500, currentValue: 5897 }).accept, true);
// Wrong periods: refused.
assert.equal(assessGuidanceRow({ ...base, previousPeriodEndDate: "2026-06-30", currentText: "5,896.5 4,712", previousValue: 4712, currentValue: 5897 }).reason, "guidance_periods_not_sensible");
// Margin outside -100..100: refused.
assert.equal(assessGuidanceRow({ ...base, unit: "%", currentText: "150 20", previousValue: 20, currentValue: 150 }).reason, "guidance_margin_out_of_range");
// Previous value from a separate document.
assert.equal(assessGuidanceRow({ ...base, currentText: "5,896.5", previousText: "4,712.0", previousValue: 4712, currentValue: 5897 }).accept, true);

// Estimated publication date never passes the cutoff.
assert.equal(estimatedPublicationDate("2026-09-30", "2026-11-18"), "2026-11-18");
assert.equal(estimatedPublicationDate("2026-06-30", "2026-11-18"), "2026-08-29");

console.log("fcs guidance-grade checks passed");

// Company website finder: name or symbol must be in the domain; aggregators and exchanges never count.
import { pickCompanyDomains } from "../src/fcs-guidance-grade.ts";
assert.deepEqual(pickCompanyDomains("SHREE CEMENT LIMITED", "SHREECEM", ["https://www.shreecement.com/investors", "https://www.moneycontrol.com/shree", "https://www.nseindia.com/x", "https://www.shreecement.com/q2.pdf"]), ["shreecement.com"]);
assert.deepEqual(pickCompanyDomains("ITC LIMITED", "ITC", ["https://www.itcportal.com/investor", "https://en.wikipedia.org/wiki/ITC"]), ["itcportal.com"]);
assert.deepEqual(pickCompanyDomains("VARUN BEVERAGES LIMITED", "VBL", ["https://varunbeverages.com/investors/"]), ["varunbeverages.com"]);
assert.deepEqual(pickCompanyDomains("ADANI PORTS AND SPECIAL ECONOMIC ZONE LIMITED", "ADANIPORTS", ["https://www.adaniports.com/investors"]), ["adaniports.com"]);
assert.deepEqual(pickCompanyDomains("ASIAN PAINTS LIMITED", "ASIANPAINT", ["https://www.screener.in/company/ASIANPAINT/"]), []);
console.log("company website finder checks passed");

// Fallback quarter when the latest results are not on the company's site (SHREECEM, 18 Nov 2026).
import { latestHalfYearEnd, previousQuarterEnd, quarterMentioned } from "../src/fcs-guidance-grade.ts";
assert.equal(previousQuarterEnd("2026-09-30"), "2026-06-30");
assert.equal(previousQuarterEnd("2026-03-31"), "2025-12-31");
assert.equal(latestHalfYearEnd("2026-06-30"), "2026-03-31");
assert.equal(latestHalfYearEnd("2026-12-31"), "2026-09-30");
assert.equal(latestHalfYearEnd("2026-09-30"), "2026-09-30");
assert.ok(quarterMentioned("uploads/FinancialResultsJune 2026.pdf", "2026-06-30"));
assert.ok(quarterMentioned("for the quarter ended 30th June, 2026", "2026-06-30"));
assert.ok(quarterMentioned("Quarter ended 30.06.2026", "2026-06-30"));
assert.ok(!quarterMentioned("Quarter ended 30.06.2025", "2026-06-30"));
assert.ok(!quarterMentioned("FinancialResultSeptember 2025.pdf", "2026-09-30"));
console.log("fallback quarter checks passed");

// Wrong column (Adani Ports, 18 Nov 2026): table is Sep 2026 | Jun 2026 | Sep 2025.
{
  const adani = "Particulars September 30, June 30, September 30, 2026 2026 2025 Operating margin(%) 72% 71% 73% 72% 69% 65% Net profit margin(%) 41% 69% 28% 55% 30% 21% Revenue from Operations 11,340.40 10,820.80 9,167.46 22,161.20";
  const base2 = { currentText: adani, comparisonBasis: "same_quarter_prior_year", previousPeriodEndDate: "2025-09-30", currentPeriodEndDate: "2026-09-30" };
  const npm = assessGuidanceRow({ ...base2, unit: "%", previousValue: 69, currentValue: 41 });
  assert.equal(npm.accept, true); assert.equal(npm.correctedPreviousValue, 28, "net margin: 28% -> 41%, a rise");
  const opm = assessGuidanceRow({ ...base2, unit: "percent", previousValue: 71, currentValue: 72 });
  assert.equal(opm.correctedPreviousValue, 73);
  // Revenue read correctly from the third column: left alone.
  const rev = assessGuidanceRow({ ...base2, unit: "INR crore", previousValue: 9167.46, currentValue: 11340.4 });
  assert.equal(rev.accept, true); assert.equal(rev.correctedPreviousValue, undefined);
  // Wrong column in a scaled unit (INR million from INR crore) is corrected in the AI's scale.
  const revWrong = assessGuidanceRow({ ...base2, unit: "INR million", previousValue: 108208, currentValue: 113404 });
  assert.equal(revWrong.correctedPreviousValue, 91674.6);
  // Two-column table (no preceding-quarter date): never corrected.
  const two = assessGuidanceRow({ ...base2, currentText: "Quarter ended September 30, 2026 September 30, 2025 Revenue 11,340.40 9,167.46 8,000", unit: "INR crore", previousValue: 9167.46, currentValue: 11340.4 });
  assert.equal(two.correctedPreviousValue, undefined);
  console.log("same-quarter-last-year column checks passed");
}
// A "June 30" far away in the notes does not make a two-column table three-column.
{
  const far = "Quarter ended September 30, 2026 September 30, 2025 Revenue 11,340.40 9,167.46 8,000.00" + " x".repeat(2000) + " Note: as at June 30, 2026 the company ...";
  const r = assessGuidanceRow({ currentText: far, comparisonBasis: "same_quarter_prior_year", previousPeriodEndDate: "2025-09-30", currentPeriodEndDate: "2026-09-30", unit: "INR crore", previousValue: 9167.46, currentValue: 11340.4 });
  assert.equal(r.accept, true); assert.equal(r.correctedPreviousValue, undefined);
  console.log("far-away preceding-quarter date ignored");
}
// ITC prints Sep 2026 | Sep 2025 | Jun 2026: the 2nd column is last year.
{
  const itc = "Particulars 3 months ended 30.09.2026 30.09.2025 30.06.2026 6 months ended 30.09.2026 30.09.2025 Revenue from operations 28317.67 19441.50 26943.23 55260.90 40511.31";
  const base3 = { currentText: itc, comparisonBasis: "same_quarter_prior_year", previousPeriodEndDate: "2025-09-30", currentPeriodEndDate: "2026-09-30", unit: "INR crore" };
  const right = assessGuidanceRow({ ...base3, previousValue: 19441.5, currentValue: 28317.67 });
  assert.equal(right.accept, true); assert.equal(right.correctedPreviousValue, undefined, "ITC correct value left alone");
  const wrong = assessGuidanceRow({ ...base3, previousValue: 26943.23, currentValue: 28317.67 });
  assert.equal(wrong.correctedPreviousValue, 19441.5, "ITC preceding-quarter value corrected to last year");
  // Header that does not show the order clearly: never corrected.
  assert.equal(yearAgoColumnFromHeader("Revenue for the quarter", 9, 6), null);
  console.log("header-based column checks passed");
}
import { yearAgoColumnFromHeader } from "../src/fcs-guidance-grade.ts";
// Volumes in company units (VBL "million cases", BPCL/Adani "MMT"): accepted when both sides match.
{
  const { guidanceVolumeValues } = await import("../src/fcs-guidance-grade.ts");
  assert.equal(guidanceVolumeValues("sales_volume", "million cases", "million cases", 275.3, 354.4)?.unit, "million cases");
  assert.equal(guidanceVolumeValues("sales_volume", "MMT", "MMT", 12.67, 13.47)?.unit, "million tonnes");
  assert.equal(guidanceVolumeValues("sales_volume", "MMT", "million cases", 1, 2), null, "different units");
  assert.equal(guidanceVolumeValues("revenue", "million cases", "million cases", 1, 2), null, "not a volume metric");
  assert.equal(guidanceVolumeValues("order_book", "INR crore", "INR crore", 1, 2), null, "money is handled by the normal unit rules");
  console.log("volume unit checks passed");
}
// A correction must look like the same line item (BPCL, 18 Nov 2026: 6191 -> -54 refused).
{
  const t = "Quarter ended September 30, June 30, September 30, 2026 2026 2025 Profit 4,993.17 6,191.13 -54.33 Other";
  const r = assessGuidanceRow({ currentText: t, comparisonBasis: "same_quarter_prior_year", previousPeriodEndDate: "2025-09-30", currentPeriodEndDate: "2026-09-30", unit: "INR crore", previousValue: 6191.13, currentValue: 4993.17 });
  assert.equal(r.correctedPreviousValue, undefined);
  console.log("implausible corrections refused");
}
// Best name match wins (APOLLOTYRE matched apollohospitals.com in the 40-company run).
assert.deepEqual(pickCompanyDomains("APOLLO TYRES LIMITED", "APOLLOTYRE", ["https://www.apollohospitals.com/x", "https://corporate.apollotyres.com/investors"]), ["corporate.apollotyres.com"]);
assert.deepEqual(pickCompanyDomains("ASTER DM HEALTHCARE LIMITED", "ASTERDM", ["https://asterqualitycare.com/", "https://www.asterdmhealthcare.com/investors"]), ["asterdmhealthcare.com"]);
console.log("best name match checks passed");

// 19 Nov 2026: unit aliases, balance periods and computed margins (guidance grade only).
{
  const { guidanceUnitAlias, guidanceBalancePeriodsSensible, computedMargin } = await import("../src/fcs-guidance-grade.ts");
  const money = ["INR crore", "INR million", "INR billion"];
  const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) throw new Error(`${m}: ${a} !== ${b}`); };
  eq(guidanceUnitAlias("Rs.in Lakhs", money), "INR lakh", "lakhs");
  eq(guidanceUnitAlias("INR Crs", money), "INR crore", "crs");
  eq(guidanceUnitAlias("", ["ratio", "times"]), "ratio", "blank ratio");
  eq(guidanceUnitAlias("New releases", ["count"]), "count", "count noun");
  eq(guidanceUnitAlias("lakh tonnes", ["tonnes", "million tonnes"]), "lakh tonnes", "volumes untouched");
  eq(guidanceUnitAlias("USD million", money), "USD million", "other currency untouched");
  eq(guidanceBalancePeriodsSensible("2025-03-31", "2026-06-30"), true, "15 months");
  eq(guidanceBalancePeriodsSensible("2024-03-31", "2026-06-30"), false, "27 months");
  const r = { previous: 1000, current: 1200, doc: "a.pdf", prevEnd: "2025-09-30", curEnd: "2026-09-30", unit: "INR crore" };
  const m = computedMargin(r, { ...r, previous: 100, current: 150 });
  eq(m?.previous, 10, "margin prev"); eq(m?.current, 12.5, "margin cur");
  eq(computedMargin(r, { ...r, doc: "b.pdf", previous: 100, current: 150 }), null, "different documents refused");
  console.log("guidance unit aliases, balance periods and computed margins passed");
}

// 19 Nov 2026: same-row check (Tips PAT 23.5 from a chart vs "PAT 65.5 53.2 23%").
{
  const { labelRowContradicts, assessGuidanceRow } = await import("../src/fcs-guidance-grade.ts");
  const eq = (a: unknown, b: unknown, m: string) => { if (a !== b) throw new Error(`${m}: ${a} !== ${b}`); };
  const tips = "Revenue PAT Content Cost\n43.9\n65.5\n12.7 13.8 14.6\n29.9\n23.5\nPBT 88.0 71.7 23% 58.3 51%\nPAT 65.5 53.2 23% 43.9 49% 109.4 98.9 11%\nPAT % 54.6% 59.6% 41.2%";
  eq(labelRowContradicts(tips, "pat", 65.5, 23.5), true, "chart value refused");
  eq(labelRowContradicts(tips, "pat", 65.5, 53.2), false, "table value accepted");
  eq(labelRowContradicts("Total equity\n17,373.29 15,506.61", "net_worth", 17373.29, 15506.61), false, "metrics without labels untouched");
  eq(labelRowContradicts("Equity\nPAT\n65.5\n53.2", "pat", 65.5, 53.2), false, "split layout untouched");
  eq(labelRowContradicts("PAT 65.5 53.2 23%\nPAT 65.5 23.5 (chart)", "pat", 65.5, 23.5), false, "a line with both values wins");
  const r = assessGuidanceRow({ currentText: tips, previousValue: 23.5, currentValue: 65.5, unit: "INR crore", comparisonBasis: "same_quarter_prior_year",
    previousPeriodEndDate: "2025-09-30", currentPeriodEndDate: "2026-09-30", metric: "pat" });
  eq(r.accept, false, "assessment refuses"); eq(r.reason, "guidance_label_row_contradicts", "reason");
  console.log("same-row check passed");
}
