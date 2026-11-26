// Tests for the per-company website-quirks store, the investor-page scanner upgrades and
// the fiscal-label ranking fix (19 Nov 2026). Offline: fetch and rendering are faked.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeCodedLinkName, executionHintText, fillUrlTemplate, loadSiteProfiles, profileCandidateUrls, profileSeedPages, profileTrustedDomains, siteProfileFor } from "../src/fcs-site-profiles.ts";
import { discoverIssuerIndexLinks } from "../src/fcs-issuer-index-discovery.ts";
import { rankCompanyCandidates } from "../src/fcs-firecrawl-discovery.ts";
// @ts-ignore plain JS module
import { applyManual, learnFromPayload, templateFromUrl } from "./fcs-site-profiles-learn.mjs";

// 1. Templates fill for a quarter.
assert.equal(fillUrlTemplate("https://x.com/q{q}-fy{fy}.pdf", "2026-09-30"), "https://x.com/q2-fy27.pdf");
assert.equal(fillUrlTemplate("https://x.com/FY-{fystart}-{fy}/ufr-{month}{yyyy}.pdf", "2026-09-30"), "https://x.com/FY-2026-27/ufr-september2026.pdf");
assert.equal(fillUrlTemplate("https://x.com/Q{q}FY{fy}.pdf", "2027-03-31"), "https://x.com/Q4FY27.pdf");
assert.equal(fillUrlTemplate("https://x.com/{Month}%20{yyyy}.pdf", "2026-06-30"), "https://x.com/June%202026.pdf");

// 2. Learned templates come back for the same quarter and are refused when unpredictable.
assert.equal(templateFromUrl("https://www.adaniports.com/inv/quarterly-results/q2-fy27.pdf", "2026-09-30"), "https://www.adaniports.com/inv/quarterly-results/q{q}-fy{fy}.pdf");
assert.equal(templateFromUrl("https://www.nelco.in/pdf/FY-2026-27/ufr-september2026.pdf", "2026-09-30"), "https://www.nelco.in/pdf/FY-{fystart}-{fy}/ufr-{month}{yyyy}.pdf");
assert.equal(templateFromUrl("https://apar.com/wp-content/uploads/2026/10/Outcome-Q2FY27.pdf", "2026-09-30"), null, "upload folders change with publication date");
assert.equal(templateFromUrl("https://website-cms.tips.in/assets/af753426-bacb-495a-bfe0-a58de84c6ab3.pdf", "2026-09-30"), null);
for (const url of ["https://www.adaniports.com/inv/quarterly-results/q2-fy27.pdf", "https://www.nelco.in/pdf/FY-2026-27/ufr-september2026.pdf"])
  assert.equal(fillUrlTemplate(templateFromUrl(url, "2026-09-30")!, "2026-09-30"), url, "template round-trips");

// 3. Coded links: RailTel-style base64 file names are decoded for ranking only.
const coded = `https://www.railtel.in/download.php?f=${Buffer.from("uploads/Financial_Results_Q2_FY27.pdf").toString("base64")}`;
assert.equal(decodeCodedLinkName(coded), "uploads/Financial_Results_Q2_FY27.pdf");
assert.equal(decodeCodedLinkName("https://x.com/page?id=12345678"), null);

// 4. Store reading, trusted domains, seed pages, candidates, hint.
const dir = mkdtempSync(join(tmpdir(), "fcs-profiles-"));
const path = join(dir, "profiles.json");
writeFileSync(path, JSON.stringify({ schema_version: "1.0.0", profiles: { ANURAS: {
  symbol: "ANURAS", domains: ["www.anupamrasayan.com", "nseindia.com"], document_hosts: ["anupamcms.tinglabs.in"],
  results_pages: ["https://www.anupamrasayan.com/investors/results-reports", "https://evil.example/x"],
  url_templates: ["https://www.anupamrasayan.com/r/Q{q}FY{fy}.pdf", "https://evil.example/Q{q}.pdf"],
  known_documents: [{ url: "https://anupamcms.tinglabs.in/uploads/Q2_FY_2026_27.pdf", period_end: "2026-09-30", factors: ["earnings"], seen_on: "2026-11-19" }],
  broken: [{ url: "https://www.anupamrasayan.com/r/Q1FY27.pdf", problem: "HTTP 404", seen_on: "2026-11-19" }],
  execution_hint: { metric: "order_book", where: "the investor presentation" } } } }));
const store = loadSiteProfiles(path);
const anuras = siteProfileFor("anuras", store);
assert.deepEqual(profileTrustedDomains(anuras), ["anupamrasayan.com", "anupamcms.tinglabs.in"], "www removed, exchanges dropped");
assert.deepEqual(profileSeedPages(anuras), ["https://www.anupamrasayan.com/investors/results-reports"], "off-site pages dropped");
assert.deepEqual(profileCandidateUrls(anuras, "2026-09-30").map(c => c.uri), ["https://www.anupamrasayan.com/r/Q2FY27.pdf", "https://anupamcms.tinglabs.in/uploads/Q2_FY_2026_27.pdf"]);
assert.deepEqual(profileCandidateUrls(anuras, "2026-06-30").map(c => c.uri), [], "broken template skipped, known doc is another quarter");
assert.match(executionHintText(anuras), /order_book.*investor presentation/);
assert.equal(siteProfileFor("NONE", store), null);
assert.equal(executionHintText(null), "");

// 5. Learning: admitted documents, domains (latest run wins), templates, broken links; manual fields kept.
const payload = (docUrl: string, domains: string[], extra: any[] = []) => ({
  candidates: [{ candidate_id: "c1", factor_id: "earnings", current_document_id: "d1", current_period: { end_date: "2026-09-30" } },
    { candidate_id: "c2", factor_id: "execution", current_document_id: "d1", current_period: { end_date: "2026-09-30" } }],
  validations: [{ candidate_id: "c1", status: "qualified" }, { candidate_id: "c2", status: "rejected" }],
  documents: [{ document_id: "d1", source_url: docUrl }],
  diagnostics: [{ outcome: "company_website_domain_search", domains }, { outcome: "issuer_index_scanned", url: "https://corporate.apollotyres.com/investors/financial-results/" },
    { outcome: "issuer_index_scanned", url: "https://corporate.apollotyres.com/investors/agm-notice/" }, ...extra],
});
const learned: any = { profiles: {} };
learnFromPayload(learned, { symbol: "APOLLOTYRE", payload: { ...payload("https://www.apollohospitals.com/x.pdf", ["apollohospitals.com"]), validations: [] }, today: "2026-11-18" });
assert.deepEqual(learned.profiles.APOLLOTYRE.domains, ["apollohospitals.com"]);
learnFromPayload(learned, { symbol: "APOLLOTYRE", payload: payload("https://corporate.apollotyres.com/results/q2-fy27.pdf", ["corporate.apollotyres.com"],
  [{ outcome: "http_error", sourceUrl: "https://corporate.apollotyres.com/results/q1-fy27.pdf", detail: "404" }]), today: "2026-11-19" });
const apollo = learned.profiles.APOLLOTYRE;
assert.deepEqual(apollo.domains, ["corporate.apollotyres.com"], "a later run that admitted figures replaces a wrong first guess");
assert.deepEqual(apollo.known_documents, [{ url: "https://corporate.apollotyres.com/results/q2-fy27.pdf", period_end: "2026-09-30", factors: ["earnings"], seen_on: "2026-11-19" }], "only qualified rows count");
assert.deepEqual(apollo.url_templates, ["https://corporate.apollotyres.com/results/q{q}-fy{fy}.pdf"]);
assert.deepEqual(apollo.results_pages, ["https://corporate.apollotyres.com/investors/financial-results/"], "governance pages are not results pages");
assert.equal(apollo.broken?.[0]?.url, "https://corporate.apollotyres.com/results/q1-fy27.pdf", "a 404 on a profile pattern is recorded");
assert.deepEqual(apollo.last_run, { date: "2026-11-19", factors: ["earnings"], missing: ["economics", "execution", "balance_sheet"] });
applyManual(learned, { profiles: { APOLLOTYRE: { domains: ["apollotyres.com"], notes: ["checked by hand"] } } }, "2026-11-19");
learnFromPayload(learned, { symbol: "APOLLOTYRE", payload: payload("https://corporate.apollotyres.com/results/q2-fy27.pdf", ["apollohospitals.com"]), today: "2026-11-20" });
assert.deepEqual(learned.profiles.APOLLOTYRE.domains, ["apollotyres.com"], "hand-set domains are never overwritten");
assert.equal(learned.profiles.APOLLOTYRE.source, "manual+learned");

// 6. Scanner: profile pages first, www fallback, coded links, governance pages last, rendering.
const pages: Record<string, string> = {
  "https://www.acme.com/": `<a href="/investors/agm-notice">AGM</a><a href="/investors/policies">Policies</a><a href="/investors/quarterly-results">Results</a>`,
  "https://www.acme.com/investors/quarterly-results": `<a href="/download.php?f=${Buffer.from("files/Results_Q2_FY27.pdf").toString("base64")}">Download</a>`,
  "https://www.acme.com/investors/known-page": `<a href="/files/Presentation-Q2FY27.pdf">Presentation</a>`,
};
const visited: string[] = [];
const fakeFetch = (async (input: any) => {
  const url = String(input); visited.push(url);
  if (url === "https://acme.com/" || url === "https://acme.com/sitemap.xml") throw new TypeError("fetch failed");
  const body = pages[url];
  return body ? new Response(body, { status: 200, headers: { "content-type": "text/html" } }) : new Response("", { status: 404 });
}) as typeof fetch;
const scan = await discoverIssuerIndexLinks(["acme.com"], fakeFetch, { seedPages: ["https://www.acme.com/investors/known-page", "https://evil.example/"] });
assert.equal(visited[0], "https://www.acme.com/investors/known-page", "profile pages are scanned first");
assert.ok(visited.includes("https://www.acme.com/"), "bare domain failure falls back to www.");
assert.ok(visited.indexOf("https://www.acme.com/investors/quarterly-results") < Math.max(visited.indexOf("https://www.acme.com/investors/agm-notice"), visited.length), "results page before governance pages");
assert.ok(!visited.includes("https://evil.example/"));
const uris = scan.candidates.map(c => c.uri);
assert.ok(uris.includes("https://www.acme.com/files/Presentation-Q2FY27.pdf"));
const codedHit = scan.candidates.find(c => c.uri.includes("download.php"));
assert.ok(codedHit && /Results_Q2_FY27\.pdf/.test(codedHit.title || ""), "coded link kept with its decoded name");

// Rendering: a JavaScript page with no files until rendered; render result must be used.
const rendered: string[] = [];
const jsFetch = (async (input: any) => new Response(String(input).endsWith("/") ? `<a href="/investors/results-reports">Results</a>` : `<div id="app"></div>`, { status: 200 })) as typeof fetch;
const jsScan = await discoverIssuerIndexLinks(["js.com"], jsFetch, { render: async (url) => { rendered.push(url); return `<a href="https://cms.js.com/uploads/Financial_Results_Q2_FY_2026_27.pdf">Q2</a>`; } });
assert.deepEqual(rendered, ["https://js.com/investors/results-reports"], "renders the results page, stops once a results file is found");
assert.ok(jsScan.candidates.some(c => c.uri === "https://cms.js.com/uploads/Financial_Results_Q2_FY_2026_27.pdf"));
assert.ok(jsScan.diagnostics.some(d => d.outcome === "issuer_index_rendered"));
// No rendering when the plain scan already found a recent results file.
const plainRendered: string[] = [];
await discoverIssuerIndexLinks(["acme.com"], fakeFetch, { render: async (url) => { plainRendered.push(url); return null; } });
assert.deepEqual(plainRendered, []);

// 7. Ranking reads "Q2 FY 2026-27" as Q2 FY27 (Carborundum's titles), ahead of old results files.
const ranked = rankCompanyCandidates([
  { uri: "https://www.cumi-murugappa.com/wp-content/uploads/2019/02/press-release-consolidated-results_55.pdf" },
  { uri: "https://www.cumi-murugappa.com/wp-content/uploads/2026/11/KotakSec-Carborundum-Nov03-2026_clean.pdf", title: "Q2 FY 2026-27 Earnings Call Transcript." },
], "2026-09-30");
assert.match(ranked[0].uri, /2026\/11/);

// 8. Landing pages: governance PDFs in the site menu no longer use up the document budget (Bharat Forge, 19 Nov).
const menu = ["investors/Memorandum-of-Association.pdf", "investors/kycForm.pdf", "investors/notice/Postal-Ballot-Notice.pdf", "media/CCI_Form_III.pdf",
  "investors/Code-of-Conduct.pdf", "reports/Results-Q1-FY-2026-27.pdf", "reports/ResultsQ2FY2025-26.pdf"];
const landing = `<html><body>${menu.map(m => `<a href="https://www.bf.com/assets/pdf/${m}">${m}</a>`).join("")}</body></html>`;
const fetched: string[] = [];
const landingFetch = (async (input: any) => {
  const url = String(input); fetched.push(url);
  return url.endsWith(".pdf") ? new Response(new Uint8Array([37, 80, 68, 70, 45]), { status: 200, headers: { "content-type": "application/pdf" } })
    : new Response(landing, { status: 200, headers: { "content-type": "text/html" } });
}) as typeof fetch;
const { retrieveGroundedFcsDocuments } = await import("../src/fcs-grounded-document-retrieval.ts");
const { isNonResultsDocument } = await import("../src/fcs-firecrawl-discovery.ts");
const landingResult = await retrieveGroundedFcsDocuments([{ uri: "https://www.bf.com/investors/reports/quarterly-results" }], {
  trustedIssuerDomains: ["bf.com"], fetchImpl: landingFetch, maxDocuments: 2, maxRequests: 4, extractText: (async () => "results text") as any,
  orderLandingLinks: links => rankCompanyCandidates(links.filter(l => !isNonResultsDocument(l.uri, l.title || "")), "2026-09-30"),
});
if (process.env.DEBUG_LANDING) console.log(fetched, landingResult.diagnostics);
const pdfsFetched = fetched.filter(u => u.endsWith(".pdf"));
assert.ok(pdfsFetched.length > 0 && pdfsFetched.every(u => /Results/.test(u)), `only results files followed: ${pdfsFetched.join(", ")}`);
assert.match(pdfsFetched[0], /Results-Q1-FY-2026-27/, "the newest results file first");

// 9. Quoted script paths on a landing page are followed (Bharat Forge), and the quarter before ranks above older ones.
const scripted = `<html><a href="https://www.bf.com/assets/pdf/reports/AR50.pdf">AR</a><script>var files=["/assets/pdf/reports/ResultsQ2FY2025-26.pdf","/assets/pdf/reports/Results-Q1-FY-2026-27-60year-logo.pdf"];</script></html>`;
const fetched2: string[] = [];
await retrieveGroundedFcsDocuments([{ uri: "https://www.bf.com/investors/reports/quarterly-results" }], {
  trustedIssuerDomains: ["bf.com"], maxDocuments: 1, maxRequests: 4, extractText: (async () => "results text") as any,
  fetchImpl: (async (input: any) => { const url = String(input); fetched2.push(url);
    return url.endsWith(".pdf") ? new Response(new Uint8Array([37, 80, 68, 70, 45]), { status: 200, headers: { "content-type": "application/pdf" } })
      : new Response(scripted, { status: 200, headers: { "content-type": "text/html" } }); }) as typeof fetch,
  orderLandingLinks: links => rankCompanyCandidates(links.filter(l => !isNonResultsDocument(l.uri, l.title || "")), "2026-09-30"),
});
assert.match(fetched2[1], /Results-Q1-FY-2026-27/, "quarter-before results file is read first");

console.log("verify-fcs-site-profiles: all checks passed");

// 10. Two-digit fiscal start ({fys}): Hyundai names files q2-26-27-result.pdf.
assert.equal(fillUrlTemplate("https://h.com/q{q}-{fys}-{fy}-result.pdf", "2026-09-30"), "https://h.com/q2-26-27-result.pdf");
console.log("fiscal short-year template passed");
