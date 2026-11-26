import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rankSourcesForTargetPeriod } from "../src/fcs-target-source-ranking.ts";
import { retrieveGroundedFcsDocuments } from "../src/fcs-grounded-document-retrieval.ts";
import { latestNseResultsQuarter, nseStructuredFilingContextLine, parseNseStructuredFilingUrl, quarterEndBeforeFiling,
  readNseStructuredFilingHeader, sameQuarterPriorYear } from "../src/fcs-nse-structured-filings.ts";

// Shaped like the 19 Oct Solar Industries source list (Tapetide-dated links,
// undated Firecrawl hints). Order is the provider's newest-first order.
const sources = [
  { url: "https://www.bseindia.com/xml-data/corpfiling/AttachHis/jun-presentation.pdf", published_at: "2026-08-14" },
  { url: "https://nsearchives.nseindia.com/corporate/ixbrl/INTEGRATED_FILING_INDAS_186457_13082026161339_iXBRL_WEB.html", published_at: "2026-08-13" },
  { url: "https://www.bseindia.com/xml-data/corpfiling/AttachHis/jun-results.pdf", published_at: "2026-08-13" },
  { url: "https://www.bseindia.com/xml-data/corpfiling/AttachHis/a8bee741-mar-results.pdf", published_at: "2026-05-15" },
  { url: "https://www.bseindia.com/xml-data/corpfiling/AttachHis/421138f2-mar-results.pdf", published_at: "2026-05-15" },
  { url: "https://nsearchives.nseindia.com/corporate/SOLARINDS_29012022162434_presentation.pdf", published_at: "2022-01-29" },
  { url: "https://www.solargroup.com/investors/undated-hint.pdf", published_at: null },
];
const order = (target?: string) => rankSourcesForTargetPeriod(sources, target).map((source) => source.url.split("/").pop());

// March balance-sheet target: the two 15 May March results lead; June filings fall behind.
assert.deepEqual(order("2026-03-31").slice(0, 3), ["a8bee741-mar-results.pdf", "421138f2-mar-results.pdf", "undated-hint.pdf"]);
assert.ok(order("2026-03-31").indexOf("jun-results.pdf") > order("2026-03-31").indexOf("undated-hint.pdf"));
// June quarter target: iXBRL first within the August window, then the other June filings.
assert.deepEqual(order("2026-06-30").slice(0, 3),
  ["INTEGRATED_FILING_INDAS_186457_13082026161339_iXBRL_WEB.html", "jun-presentation.pdf", "jun-results.pdf"]);
assert.equal(order("2026-06-30").at(-1), "SOLARINDS_29012022162434_presentation.pdf");
// No target: previous behaviour (iXBRL first, otherwise unchanged order).
assert.deepEqual(order(), ["INTEGRATED_FILING_INDAS_186457_13082026161339_iXBRL_WEB.html", "jun-presentation.pdf", "jun-results.pdf",
  "a8bee741-mar-results.pdf", "421138f2-mar-results.pdf", "SOLARINDS_29012022162434_presentation.pdf", "undated-hint.pdf"]);
// A document published on the period end itself is not in the results window.
assert.equal(rankSourcesForTargetPeriod([{ url: "https://x/a", published_at: "2026-03-31" }, { url: "https://x/b", published_at: "2026-04-20" }],
  "2026-03-31")[0].url, "https://x/b");

// NSE structured filings (Phase A, 18 Nov): each prints one period, so the year-ago filing must be read too,
// and governance filings (no results) must not take the six document slots.
const nse = (name: string) => `https://nsearchives.nseindia.com/corporate/ixbrl/INTEGRATED_FILING_${name}_iXBRL_WEB.html`;
assert.deepEqual(parseNseStructuredFilingUrl(nse("INDAS_203666_23102026185843")), { kind: "INDAS", filedOn: "2026-10-23", quarterEnd: "2026-09-30" });
assert.equal(parseNseStructuredFilingUrl(nse("GOVERNANCE_201109_14102026160346"))?.kind, "GOVERNANCE");
assert.equal(parseNseStructuredFilingUrl(nse("INDAS_140870_06022026181116"))?.quarterEnd, "2025-12-31");
assert.equal(parseNseStructuredFilingUrl(nse("INDAS_155877_06052026195527"))?.quarterEnd, "2026-03-31");
assert.equal(parseNseStructuredFilingUrl("https://www.bseindia.com/x.pdf"), null);
assert.equal(quarterEndBeforeFiling("2026-01-02"), "2025-12-31");
// SHREECEM-shaped list: two governance filings first, no year-ago filing in the search results.
const shree = [
  nse("GOVERNANCE_151514_20042026131018"), nse("INDAS_155877_06052026195527"), nse("INDAS_181278_31072026183412"),
  nse("GOVERNANCE_201109_14102026160346"), nse("INDAS_140870_06022026181116"), nse("INDAS_203666_23102026185843"),
  nse("INDAS_122630_29102025143014"), "https://www.shreecement.com/q2-results.pdf",
].map((url) => ({ url, published_at: null }));
const shreeOrder = rankSourcesForTargetPeriod(shree, undefined, "2026-11-18").map((s) => s.url.split("/").pop()!.replace("INTEGRATED_FILING_", "").replace("_iXBRL_WEB.html", ""));
assert.deepEqual(shreeOrder.slice(0, 2), ["INDAS_203666_23102026185843", "INDAS_122630_29102025143014"], "current quarter, then the same quarter a year earlier");
assert.deepEqual(shreeOrder.slice(-2), ["GOVERNANCE_151514_20042026131018", "GOVERNANCE_201109_14102026160346"], "governance filings last");
// A cutoff before the October filing makes June 2026 the current quarter.
assert.equal(latestNseResultsQuarter(shree.map((s) => s.url), "2026-10-01"), "2026-06-30");
assert.equal(sameQuarterPriorYear("2026-09-30"), "2025-09-30");
// The filing's own header gives its period and basis; the context line has no unit words.
const header = "Financial Results Ind-AS\nAmount in (Lakhs)\nA | Date of start of reporting period | 01-07-2026 | 01-04-2026 |\nB | Date of end of reporting period | 30-09-2026 | 30-09-2026 |\nD | Nature of report standalone or consolidated | Standalone |";
assert.deepEqual(readNseStructuredFilingHeader(header), { periodEnd: "2026-09-30", basis: "Standalone" });
const line = nseStructuredFilingContextLine(nse("INDAS_203666_23102026185843"), header)!;
assert.ok(line.includes("Standalone, quarter ending 2026-09-30"));
assert.ok(!/lakh|crore|million|INR|Rs\b|₹/i.test(line));
assert.equal(nseStructuredFilingContextLine("https://www.bseindia.com/x.pdf", header), null);

// Byte limit through the real retrieval module, with no network.
const bigPdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(Math.round(15.8 * 1024 * 1024), 32)]);
const fakeFetch = (async () => new Response(bigPdf, { status: 200, headers: {
  "content-type": "application/pdf", "content-length": String(bigPdf.length) } })) as unknown as typeof fetch;
const candidate = [{ uri: "https://www.bseindia.com/xml-data/corpfiling/AttachHis/a8bee741-mar-results.pdf", title: "Q4 FY26 results" }];
const extractText = async () => "Statement of Assets and Liabilities as at 31.03.2026 Total Equity 9259.10 4800.88 Financial Results quarter ended revenue";
const defaults = await retrieveGroundedFcsDocuments(candidate, { trustedIssuerDomains: [], fetchImpl: fakeFetch, extractText });
assert.equal(defaults.documents.length, 0, "old 8 MB default skips a 15.8 MB results filing");
assert.ok(defaults.diagnostics.some((d) => /bytes_exceeded/.test(d.code)), JSON.stringify(defaults.diagnostics));
const raised = await retrieveGroundedFcsDocuments(candidate, { trustedIssuerDomains: [], fetchImpl: fakeFetch, extractText,
  maxDocumentBytes: 20 * 1024 * 1024, maxTotalBytes: 64 * 1024 * 1024 });
assert.equal(raised.documents.length, 1, JSON.stringify(raised.diagnostics));

// The server passes the raised limits to both retrieval calls and carries the segment rule.
const server = readFileSync(new URL("../server.ts", import.meta.url), "utf8");
// 18 Nov 2026: three calls now (main, issuer-hint top-up and the other-issuer refill).
assert.equal((server.match(/maxDocumentBytes:20\*1024\*1024,maxTotalBytes:64\*1024\*1024/g) || []).length, 3);
assert.ok(server.includes("never use a Total, consolidated or company-wide revenue row as segment_revenue"));
assert.ok(server.includes("rankSourcesForTargetPeriod(groundedSources, targetPeriodEnd, cutoff)"));
assert.ok(server.includes("nseStructuredFilingContextLine(doc.sourceUrl,doc.text)"));

console.log("FCS target-period source ranking, 20 MB results filings and segment-row rule verified offline.");
