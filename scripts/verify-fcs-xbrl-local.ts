// Offline checks for the owner-downloaded NSE XBRL reader (26 Nov 2026). Uses format samples already on disk.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { canonicalizeDynamicEvidence } from "../src/fundamental-review-dynamic-evidence.ts";
import { filesNeededFor, halfYearBalanceSheetEnd, nseSourceFromFileName, parseXbrlFiling, xbrlEvidenceRows } from "../src/fcs-xbrl-local.ts";

// 1. NSE file names give the archive address and filing time.
const named = nseSourceFromFileName("INTEGRATED_FILING_INDAS_1747256_27102026084426_WEB.xml");
assert.equal(named.sourceUrl, "https://nsearchives.nseindia.com/corporate/xbrl/INTEGRATED_FILING_INDAS_1747256_27102026084426_WEB.xml");
assert.equal(named.filedAt, "2026-10-27T08:44:26+05:30");
assert.equal(nseSourceFromFileName("my-renamed-file.xml").sourceUrl, null);
assert.deepEqual(filesNeededFor("2026-06-30"), ["2025-03-31", "2025-06-30", "2026-03-31", "2026-06-30"]);
assert.equal(halfYearBalanceSheetEnd("2025-12-31"), "2025-09-30");

// 2. Integrated filing format (2026): Gravita, March 2026 quarter.
const gravitaPath = "../research/xbrl_probe/integrated/gravita_mar2026.xml";
if (existsSync(gravitaPath)) {
  const g = parseXbrlFiling(readFileSync(gravitaPath, "utf8"), gravitaPath);
  assert.equal(g.symbol, "GRAVITA");
  assert.equal(g.basis, "consolidated");
  assert.equal(g.periodEnd, "2026-03-31");
  assert.equal(g.periodStart, "2026-01-01");
  assert.equal(g.quarter.revenue, 1172.76);
  assert.equal(g.quarter.pat, 91.81);
  assert.equal(g.balanceSheetDate, "2026-03-31");
  assert.equal(g.balanceSheet.equityOwners, 2451.63);
  assert.deepEqual(g.segments.map((s) => s.name), ["Lead", "Aluminium", "Plastics", "Copper", "Turnkey Projects", "Others"]);
  assert.equal(g.segments[0].revenue, 1000.36);
  console.log("integrated format (Gravita Mar 2026) passed");
} else console.log("Gravita sample not found; skipped");

// 3. Older results format, a year-on-year March quarter from two files.
const older = ["2023-03-31", "2024-03-31"].map((y) => `../research/micro/xbrl/20MICRONS/${y}.xml`);
if (older.every(existsSync)) {
  const filings = older.map((p, i) => ({ ...parseXbrlFiling(readFileSync(p, "utf8"), p),
    // Test files were renamed; give them NSE-style names so the provenance check passes.
    sourceUrl: `https://nsearchives.nseindia.com/corporate/xbrl/TEST_${i}_WEB.xml`, filedAt: `${2023 + i}-05-20T10:00:00+05:30` }));
  assert.ok(filings.every((f) => f.basis), "basis read");
  const { rows, missing, basis } = xbrlEvidenceRows("20MICRONS", "2024-03-31", filings);
  assert.ok(basis);
  const metrics = rows.map((r) => `${r.factor}:${r.metric_name}`);
  assert.ok(metrics.includes("earnings:revenue") && metrics.includes("earnings:pat") && metrics.includes("economics:ebitda_margin"), metrics.join(","));
  const revenue = rows.find((r) => r.metric_name === "revenue")!;
  assert.equal(revenue.previous_period_end_date, "2023-03-31");
  assert.equal(revenue.current_period, "Q4 FY24");
  const payload = canonicalizeDynamicEvidence({ ticker: "20MICRONS", company_name: "20 Microns", information_cutoff: "2026-11-26", rows });
  assert.equal(payload.candidates.length, rows.length, JSON.stringify(payload.diagnostics));
  console.log(`older format (20 Microns Q4 FY24 vs Q4 FY23) passed: ${metrics.join(", ")}; missing: ${missing.join("; ") || "none"}`);
  console.log(`  revenue ${revenue.previous_value} -> ${revenue.current_value} cr; margin ${rows.find((r) => r.metric_name === "ebitda_margin")?.previous_value?.toFixed?.(1)} -> ${rows.find((r) => r.metric_name === "ebitda_margin")?.current_value?.toFixed?.(1)}%`);
} else console.log("20 Microns samples not found; skipped");

// 4. A renamed file is refused (provenance), not silently used.
if (older.every(existsSync)) {
  const renamed = older.map((p) => parseXbrlFiling(readFileSync(p, "utf8"), p));
  const { rows, missing } = xbrlEvidenceRows("20MICRONS", "2024-03-31", renamed);
  assert.equal(rows.length, 0);
  assert.ok(missing.some((m) => m.includes("NSE file name")));
  console.log("renamed files refused passed");
}
