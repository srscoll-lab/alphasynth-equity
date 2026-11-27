// Pure helpers for the no-Tapetide Phase A runner (frozen 40-company sample, official-source evidence only).
export const FACTORS = ["earnings", "economics", "execution", "balance_sheet"];
export const PASS_MIN = 24;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
// Main and the live beta must never receive Phase A traffic.
const PROTECTED_HOST_PARTS = ["dossier17", "expectation-pilot", "fcsbeta"];

export function assertSafeBaseUrl(raw, { confirmLive = false } = {}) {
  const url = new URL(raw);
  const host = url.hostname.toLowerCase();
  if (PROTECTED_HOST_PARTS.some((part) => host.includes(part))) throw new Error(`Refusing protected service ${host}`);
  if (!LOCAL_HOSTS.has(host) && !confirmLive) throw new Error(`Non-local service ${host} needs --confirm-live`);
  return url.origin;
}

/** Distinct factors with at least one candidate whose source admission validation qualified. */
export function evaluateEvidence(payload) {
  const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
  const validations = Array.isArray(payload?.validations) ? payload.validations : [];
  const qualified = new Set(validations.filter((v) => v?.status === "qualified").map((v) => v.candidate_id));
  const admitted = candidates.filter((c) => qualified.has(c.candidate_id));
  const factors = [...new Set(admitted.map((c) => String(c.factor_id)))].filter((f) => FACTORS.includes(f)).sort();
  const diagnostics = Array.isArray(payload?.diagnostics) ? payload.diagnostics : [];
  const tapetideDiagnostics = diagnostics.filter((d) => /^tapetide/i.test(String(d?.outcome || "")) && d.outcome !== "tapetide_not_configured");
  return {
    factors,
    missingFactors: FACTORS.filter((f) => !factors.includes(f)),
    complete: factors.length === FACTORS.length,
    candidateCount: candidates.length,
    admittedCount: admitted.length,
    tapetideDiagnostics,
    evidence: admitted.map((c) => ({ factor: c.factor_id, metric: c.canonical_metric_id,
      previous: `${c.previous_period?.label} ${c.previous_canonical_value}`, current: `${c.current_period?.label} ${c.current_canonical_value}`,
      unit: c.canonical_unit, quotedLabel: c.current_source_locator?.quoted_label })),
  };
}

/** Swap a financial company for the next unused symbol in the same segment reserve list. */
export function replaceCompany(sample, symbol, reason) {
  const index = sample.companies.findIndex((c) => c.symbol === symbol);
  if (index < 0) return null;
  const segment = sample.companies[index].segment;
  const used = new Set([...sample.companies.map((c) => c.symbol), ...sample.replacement_rule.replacements_used.flatMap((r) => [r.removed, r.replacement])]);
  const next = (sample.replacement_rule.reserve_order_by_segment[segment] || []).find((s) => !used.has(s));
  if (!next) return null;
  sample.replacement_rule.replacements_used.push({ removed: symbol, replacement: next, segment, reason });
  sample.companies[index] = { symbol: next, company_name: next, segment, industry: null, replaced: symbol };
  return next;
}

/** Seeded pick of admitted companies for manual comparison against the originals. */
export function spotCheckSample(completeSymbols, seed, count = 8) {
  let a = seed >>> 0;
  const rand = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pool = [...completeSymbols];
  for (let i = pool.length - 1; i > 0; i -= 1) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, count);
}

export function summarize(sample, results) {
  const active = sample.companies.map((c) => c.symbol);
  // Service errors (rate limits, outages) say nothing about the filings: such companies are rerun, not counted.
  const done = active.filter((s) => results[s] && !results[s].error);
  const complete = done.filter((s) => results[s].complete);
  const failed = done.filter((s) => !results[s].complete);
  const finished = done.length === active.length;
  return {
    companies: active.length, run: done.length, complete: complete.length, notComplete: failed.length,
    remaining: active.length - done.length, passMin: PASS_MIN,
    verdict: !finished ? "in_progress" : complete.length >= PASS_MIN ? "pass_on_automatic_checks" : "fail",
    note: "Pass also needs a manual spot check: no admitted value may disagree with its official original.",
    spotCheck: finished ? spotCheckSample(complete, sample.seed) : [],
    replacements: sample.replacement_rule?.replacements_used ?? [],
    missingByFactor: Object.fromEntries(FACTORS.map((f) => [f, failed.filter((s) => results[s].missingFactors.includes(f)).length])),
  };
}
