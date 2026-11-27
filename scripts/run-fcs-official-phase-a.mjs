// No-Tapetide Phase A: run the frozen 40-company sample through the official-source evidence path
// (Firecrawl + Gemini + NSE/BSE originals) and measure how many reach all four verified factors.
// Diagnostic only: nothing is scored, published or written to the app, beta or main.
//
// Start the evidence service WITHOUT Tapetide (locally or an isolated test service), for example:
//   FCS_DISABLE_TAPETIDE=true FUNDAMENTAL_REVIEW_INTERNAL_TOKEN=... FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_URL=<service>/api/bms/factor-evidence/research ...
// then:
//   node scripts/run-fcs-official-phase-a.mjs --dry-run
//   node scripts/run-fcs-official-phase-a.mjs --base-url http://localhost:8080 --limit 5
//   node scripts/run-fcs-official-phase-a.mjs --base-url http://localhost:8080 --mark-financial SYMBOL
// The run is resumable (state.json) and processes one company at a time. Stops at once if any Tapetide activity appears.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { assertSafeBaseUrl, evaluateEvidence, replaceCompany, summarize, FACTORS } from "./fcs-phase-a-lib.mjs";
import { learnFromPayload, loadStore, saveStore } from "./fcs-site-profiles-learn.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback; };
const outDir = value("out", "output/fcs-official-phase-a");
const limit = Number(value("limit", "5"));
const cutoff = value("cutoff", new Date().toISOString().slice(0, 10));
const GCLOUD = "C:/Users/admin/AppData/Local/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd";
const statePath = `${outDir}/state.json`;
mkdirSync(`${outDir}/raw`, { recursive: true });

const universe = JSON.parse(readFileSync(new URL("../src/data/bmsMomentumRadarExpanded.json", import.meta.url), "utf8")).companies;
const nameOf = (symbol) => universe.find((c) => c.symbol === symbol)?.company_name || symbol;
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8"))
  : { sample: JSON.parse(readFileSync(new URL("../data/fcs-non-tapetide-phase-a-sample-v1.json", import.meta.url), "utf8")), results: {} };
const save = () => writeFileSync(statePath, JSON.stringify(state, null, 2));

for (const symbol of (value("mark-financial", "") || "").split(",").filter(Boolean)) {
  const next = replaceCompany(state.sample, symbol, "financial company found at filing check");
  if (!next) { console.log(`${symbol}: not in the sample or no reserve left`); continue; }
  state.sample.companies.find((c) => c.symbol === next).company_name = nameOf(next);
  delete state.results[symbol];
  console.log(`${symbol} replaced by ${next} (${nameOf(next)})`);
}
save();

// --targets file.json (owner, 19 Nov 2026, lifecycle quarters): { "SYMBOL": { "target": "2026-06-30", "cutoff": "2026-09-14" } }.
// Each listed company is measured for that earlier quarter, with documents up to its cutoff.
const targets = value("targets", "") ? JSON.parse(readFileSync(value("targets", ""), "utf8")) : null;
const only = targets ? Object.keys(targets) : (value("only", "") || "").split(",").filter(Boolean);
const pending = (c) => !state.results[c.symbol] || state.results[c.symbol].error || (flag("rerun-incomplete") && !state.results[c.symbol].complete);
// --rerun-incomplete: run again every company without all four factors (after site-profile fixes).
const queue = state.sample.companies.filter((c) => targets ? only.includes(c.symbol) && pending(c)
  : only.length ? only.includes(c.symbol) : pending(c));
const body = (company) => targets?.[company.symbol]
  ? { ticker: company.symbol, company_name: company.company_name, sector: "Unclassified", information_cutoff: targets[company.symbol].cutoff, target_period_end: targets[company.symbol].target,
      // Same measures as the latest quarter (scripts/fcs-lifecycle-score.ts definitions), so the quarters compare.
      ...(targets[company.symbol].definitions?.length ? { required_metric_definitions: targets[company.symbol].definitions } : {}),
      // --only-factors execution: ask the reader for just these factors (NSE XBRL covers the others).
      ...(value("only-factors", "") ? { only_factors: value("only-factors", "").split(",") } : {}) }
  : { ticker: company.symbol, company_name: company.company_name, sector: "Unclassified", information_cutoff: cutoff };

if (flag("dry-run")) {
  console.log(`DRY RUN: ${queue.length} of ${state.sample.companies.length} companies still to run; this run would take ${Math.min(limit, queue.length)}.`);
  for (const company of queue.slice(0, limit)) console.log(JSON.stringify(body(company)));
  console.log(JSON.stringify(summarize(state.sample, state.results), null, 2));
  process.exit(0);
}

const baseUrl = assertSafeBaseUrl(value("base-url", ""), { confirmLive: flag("confirm-live") });
const internal = process.env.FUNDAMENTAL_REVIEW_INTERNAL_TOKEN;
if (!internal) throw new Error("Set FUNDAMENTAL_REVIEW_INTERNAL_TOKEN in this shell.");
const headers = { "content-type": "application/json", "x-fundamental-review-token": internal };
if (flag("identity-token")) headers.Authorization = `Bearer ${execSync(`"${GCLOUD}" auth print-identity-token`, { encoding: "utf8" }).trim()}`;

let stopped = false;
for (const company of queue.slice(0, limit)) {
  const started = Date.now();
  let record;
  try {
    const response = await fetch(`${baseUrl}/internal/fundamental-review/evidence`, { method: "POST", headers, body: JSON.stringify(body(company)), signal: AbortSignal.timeout(15 * 60_000) });
    const payload = await response.json().catch(() => ({}));
    writeFileSync(`${outDir}/raw/${company.symbol}-${new Date().toISOString().replace(/[:.]/g, "")}.json`, JSON.stringify({ status: response.status, payload }, null, 2));
    // Website-quirks store (owner, 18 Nov 2026): remember what worked on this company's site.
    if (response.ok && !flag("no-learn")) {
      try { const store = loadStore(); learnFromPayload(store, { symbol: company.symbol, companyName: company.company_name, payload }); saveStore(store); }
      catch (error) { console.log(`${company.symbol}: site profile not updated (${error instanceof Error ? error.message : error})`); }
    }
    record = response.ok ? evaluateEvidence(payload)
      : { ...evaluateEvidence(null), error: `http_${response.status}`, message: payload?.detail || payload?.error || payload?.code || null };
  } catch (error) {
    record = { ...evaluateEvidence(null), error: "request_failed", message: error instanceof Error ? error.message : String(error) };
  }
  record.minutes = Math.round((Date.now() - started) / 6000) / 10;
  // --keep-better (owner, 19 Nov 2026): a retry never replaces an earlier whole run that had more
  // factors. Factors are never combined across runs; the kept record is one run, one quarter.
  const earlier = state.results[company.symbol];
  if (flag("keep-better") && earlier && !earlier.error && (record.error || earlier.factors.length > record.factors.length)) {
    console.log(`${company.symbol}: this run ${record.error ? `${record.error} (${record.message || ""})` : `${record.factors.length} factors`}; kept the earlier run with ${earlier.factors.length}`);
    earlier.retries = [...(earlier.retries || []), { at: new Date().toISOString(), factors: record.factors, error: record.error || null }];
    save();
    await new Promise((r) => setTimeout(r, 20_000));
    continue;
  }
  state.results[company.symbol] = record;
  save();
  console.log(`${company.symbol}: ${record.complete ? "ALL 4 FACTORS" : `missing ${record.missingFactors.join(", ")}`}${record.error ? ` [${record.error}]` : ""} (${record.minutes} min)`);
  await new Promise((r) => setTimeout(r, 20_000)); // eases Gemini rate limits (VBL hit HTTP 429)
  if (record.tapetideDiagnostics.length) {
    console.log("STOP: Tapetide activity appeared in the diagnostics. Check that the service has FCS_DISABLE_TAPETIDE=true.");
    stopped = true;
    break;
  }
}
const summary = summarize(state.sample, state.results);
writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
if (stopped) process.exitCode = 2;
