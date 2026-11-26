import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FACTORS, PASS_MIN, assertSafeBaseUrl, evaluateEvidence, replaceCompany, spotCheckSample, summarize } from "./fcs-phase-a-lib.mjs";

// Base URL safety: local ok, protected hosts refused, other hosts need explicit confirmation.
assert.equal(assertSafeBaseUrl("http://localhost:8080"), "http://localhost:8080");
assert.throws(() => assertSafeBaseUrl("https://alphasynth-equity-dossier17-x.a.run.app", { confirmLive: true }), /protected/i);
assert.throws(() => assertSafeBaseUrl("https://expectation-pilot---alphasynth-equity-x.a.run.app", { confirmLive: true }), /protected/i);
assert.throws(() => assertSafeBaseUrl("https://alphasynth-fcs-claude-test-x.a.run.app"), /--confirm-live/);
assert.equal(assertSafeBaseUrl("https://alphasynth-fcs-claude-test-x.a.run.app", { confirmLive: true }), "https://alphasynth-fcs-claude-test-x.a.run.app");

// Evidence evaluation counts only qualified validations and distinct factors.
const cand = (id, factor) => ({ candidate_id: id, factor_id: factor, canonical_metric_id: `${factor}_m`,
  previous_period: { label: "Q1 FY26" }, current_period: { label: "Q1 FY27" }, previous_canonical_value: 1, current_canonical_value: 2,
  canonical_unit: "INR crore", current_source_locator: { quoted_label: "x" } });
const qual = (id) => ({ candidate_id: id, status: "qualified" });
const full = { candidates: FACTORS.map((f, i) => cand(`c${i}`, f)), validations: FACTORS.map((_, i) => qual(`c${i}`)), diagnostics: [] };
assert.equal(evaluateEvidence(full).complete, true);
const partial = evaluateEvidence({ ...full, validations: full.validations.slice(0, 3) });
assert.equal(partial.complete, false);
assert.deepEqual(partial.missingFactors, ["balance_sheet"]);
assert.equal(evaluateEvidence({ candidates: [cand("a", "earnings"), cand("b", "earnings")], validations: [qual("a"), qual("b")] }).factors.length, 1);
assert.equal(evaluateEvidence(null).complete, false);

// Any Tapetide activity in the diagnostics is flagged; the not-configured note is not.
assert.equal(evaluateEvidence({ ...full, diagnostics: [{ outcome: "tapetide_not_configured" }] }).tapetideDiagnostics.length, 0);
assert.equal(evaluateEvidence({ ...full, diagnostics: [{ outcome: "tapetide_tool_completed" }] }).tapetideDiagnostics.length, 1);

// Replacement uses the next unused reserve symbol in the same segment and logs it.
const sample = { seed: 7, companies: [{ symbol: "AAA", segment: "S" }, { symbol: "BBB", segment: "S" }],
  replacement_rule: { reserve_order_by_segment: { S: ["AAA", "BBB", "CCC", "DDD"] }, replacements_used: [] } };
assert.equal(replaceCompany(sample, "AAA", "financial"), "CCC");
assert.equal(replaceCompany(sample, "BBB", "financial"), "DDD");
assert.equal(replaceCompany(sample, "CCC", "financial"), null);
assert.deepEqual(sample.replacement_rule.replacements_used.map((r) => r.replacement), ["CCC", "DDD"]);

// Summary: the pass line is applied only once every company has been run.
const results = (n, total) => Object.fromEntries(Array.from({ length: total }, (_, i) => [`S${i}`, { complete: i < n, missingFactors: i < n ? [] : ["execution"] }]));
const mk = (total) => ({ seed: 20261118, companies: Array.from({ length: total }, (_, i) => ({ symbol: `S${i}` })), replacement_rule: { replacements_used: [] } });
assert.equal(summarize(mk(40), results(24, 40)).verdict, "pass_on_automatic_checks");
assert.equal(summarize(mk(40), results(23, 40)).verdict, "fail");
const partialRun = results(30, 40); delete partialRun.S39;
assert.equal(summarize(mk(40), partialRun).verdict, "in_progress");
assert.equal(summarize(mk(40), results(24, 40)).spotCheck.length, 8);
assert.deepEqual(spotCheckSample(["A", "B", "C", "D"], 1, 2), spotCheckSample(["A", "B", "C", "D"], 1, 2));
assert.equal(summarize(mk(40), results(23, 40)).missingByFactor.execution, 17);
assert.equal(PASS_MIN, 24);
const withError = results(24, 40); withError.S39 = { complete: false, missingFactors: FACTORS, error: "http_502" };
assert.equal(summarize(mk(40), withError).verdict, "in_progress", "a service error is rerun, not counted");

// The frozen sample file is intact: 40 companies, owner-confirmed pass line, replacement reserve present.
const frozen = JSON.parse(readFileSync(new URL("../data/fcs-non-tapetide-phase-a-sample-v1.json", import.meta.url), "utf8"));
assert.equal(frozen.companies.length, 40);
assert.equal(new Set(frozen.companies.map((c) => c.symbol)).size, 40);
assert.equal(frozen.pass_line.confirmed_by_owner, true);
for (const [segment, quota] of Object.entries(frozen.quota)) {
  assert.deepEqual(frozen.replacement_rule.reserve_order_by_segment[segment].slice(0, quota), frozen.companies.filter((c) => c.segment === segment).map((c) => c.symbol));
}
console.log("FCS Phase A runner helpers verified: URL safety, evidence evaluation, Tapetide guard, replacement, pass line.");
