# Claude handoff — AlphaSynth on-demand FCS beta (as of 21 Oct 2026)

Read this first in any new session. It replaces re-explaining the history.

## Goal (owner)
Prove the **beta** can generate an **on-demand FCS report and a three-quarter
lifecycle**, then invite testers. Non-commercial beta; owner accepts unverified
provider data if clearly labelled, and will handle Tapetide terms personally.

## Ground rules
- Work only in `C:\Users\admin\Documents\Claude-AlphaSynth\` (copies of
  `alphasynth-equity` and `alphasynth-bms-v2`). Never edit
  `Documents\ChatGPT\Alphasynth Intelligence\` (ChatGPT/Codex tree).
- Test only on the private Cloud Run service `alphasynth-fcs-claude-test`
  (project `my-nse-research-app`, us-central1, runtime SA
  `fcs-claude-test@…`). Do NOT touch beta (`expectation-pilot` tag → ui1016),
  main (100% → `alphasynth-equity-dossier17`), `fcs-review-worker`, or n8n
  without explicit owner approval.
- Ask before paid calls beyond what the owner approved. Report honestly.
- Claude cannot `git push` (app permission check). The owner pushes from their
  own PowerShell: `git -C "C:\Users\admin\Documents\Claude-AlphaSynth\alphasynth-equity" push`.

## GitHub (source of truth)
- `alphasynth-equity`: ChatGPT work on `codex/checkpoint-20261016` (9d60f0f).
  Claude work on `claude/fcs-mixed-source`: ff7d42d (pushed), e494984 and
  8090b53 (local, **not yet pushed**). `main` untouched (7eedea1).
- `alphasynth-bms-v2` (scorer): `codex/contracts-v2` (2024902), unchanged by Claude.

## Owner decisions (in order)
1. Earnings + Economics from **Tapetide** quarterly financials, labelled
   "not cross-verified with NSE/BSE", scored in the provisional lane.
2. Publish only with all four factors.
3. Jun/Dec quarters may use the latest Mar/Sep balance sheet (Option 1).
4. Segment lock / order book first for Execution; printed "Total Debt" for
   official Balance Sheet; lifecycle pending is reported with a dated reason (Option C).
5. **Beta source policy (21 Oct):** Balance Sheet from Tapetide's latest
   **annual** balance sheet (Borrowings = total debt, 31 Mar vs prior 31 Mar,
   used for every quarter, labelled "as at"); Execution from **Tapetide-parsed
   concall transcripts / presentations** (value must appear beside its label
   in that text; page recorded). Official PDF extraction only as fallback.
6. Beta = on-demand only.
7. **Tapetide Free plan ONLY (22 Oct, applies to all future builds):** 50 calls/day,
   resets 00:00 IST. Never plan around the Starter/paid token. Split cohorts into daily
   batches (~45 calls/day budget) and stop cleanly at the limit; slower is fine.
   25-company coverage test (list agreed 22 Oct: TVSMOTOR, BAJAJ-AUTO, MARUTI, LT, BEL,
   THERMAX, INFY, HCLTECH, PERSISTENT, SUNPHARMA, DRREDDY, CIPLA, ULTRACEMCO, HINDALCO,
   TATASTEEL, VOLTAS, CROMPTON, TITAN, TRENT, DMART, BHARTIARTL, INDIGO, POWERGRID, SRF,
   ASIANPAINT) to run in daily batches after the Eicher/Havells rerun — awaiting the
   owner's approval of the batch plan.

## What exists (all in the Claude copy, tests pass: 18 suites + lint + build)
- Provider-first evidence route in `server.ts` (`/internal/fundamental-review/evidence`).
- `src/tapetide-fcs-evidence.ts` (Earnings/Economics), `src/tapetide-fcs-balance-sheet.ts`,
  `src/tapetide-fcs-documents.ts` (Execution from parsed docs), `src/tapetide-fcs-provider.ts`
  (quota error, 30-min shared cache, annual BS fetch), OCR for scanned PDFs (Document AI
  processor `projects/470912802345/locations/us/processors/53e6c39477719bd7`, on only for
  the test service), lifecycle-pending reasons, segment alignment helper (not wired to worker).
- Key offline proof: `npm run verify:tapetide-beta-sources` (three quarters → lifecycle).

## Evidence so far
- Solar Industries: live **FCS 74** (Q1 FY27) on the test service. Lifecycle not formed
  (annual-only debt, segment re-cuts) — the reason the beta sources were changed.
- Phase A cohort (old pipeline): 0/6 published (HAL, EICHERMOT, KPITTECH, GLENMARK,
  MARICO, HAVELLS); Earnings/Economics always worked, Execution/Balance Sheet failed.
- Tapetide check: balance sheet is annual only; parsed concalls exist (HAL up to May 2026,
  Eicher up to Aug 2026); each listing has `links.markdown_url`.

## BLOCKER found 21 Oct
The `TAPETIDE_TOKEN` in Secret Manager is a **Free-plan** token (50 calls/day), not
the owner's Starter token. Free quota was exhausted on 21 Oct (resets 00:00 IST).
Owner intends to replace it (command below). The run works on Free too, if small.

## NEXT STEP (start as soon as the owner resumes on the morning of 22 Oct)
Owner's instruction (21 Oct): run this on the **Free-plan token as it is** (50 calls/day,
fresh after the midnight reset) when they resume work in the morning — not at midnight,
and no token change needed. Pre-approved; start without asking again.
1. Confirm `claude/fcs-mixed-source` at 8090b53 (or later), nothing uncommitted.
2. Redeploy ONLY `alphasynth-fcs-claude-test` from the copy
   (`gcloud run deploy alphasynth-fcs-claude-test --source . --project=my-nse-research-app
   --region=us-central1 --no-allow-unauthenticated`); if upload stalls >10 min, stop and retry.
3. Run `scripts/run-claude-fcs-beta-proof.ps1 -Cutoff <today>` in the background
   (EICHERMOT, MARICO, HAVELLS, KPITTECH, GLENMARK, HAL; current FCS → history → lifecycle;
   stops cleanly on the Tapetide limit). Expect ~3–5 Tapetide calls/company.
4. Report per company: published?, FCS, source of each factor, lifecycle, Tapetide calls,
   whether Markdown links worked. Confirm beta/main/worker unchanged.
5. If it works: propose the beta release (TAPETIDE_TOKEN + new code on the worker and a
   new beta revision; main untouched) — needs explicit owner approval.

## 22 Oct results (Free-plan token, test service revision 00009)
- Current-quarter FCS published for **5/6**: Eicher 72, Marico 67, Havells 49, KPIT 24,
  Glenmark 86 (3 Tapetide calls each). HAL failed: no Q1 FY27 transcript in Tapetide.
- **Lifecycle proven on live data for Glenmark**: Q3 FY26 73 → Q4 FY26 86 → Q1 FY27 86,
  ESTABLISHED, after aligning Execution on the segments common to all three quarters
  (India, Europe). Offline proof: `node --experimental-strip-types scripts/assess-claude-fcs-history.ts GLENMARK 2026-10-22`.
- Other lifecycles blocked by Execution missing in earlier quarters (March-quarter calls
  often discuss only full-year figures) — a disclosure gap, not a code bug.
- Fixed today: Markdown wrongly rejected as HTML; read_document max_chars; counted nouns →
  units; spoken period wording; unit spelling (Rs.Cr = INR crore, vehicles = units); CCG
  rows refused as volume; test runner balance-sheet rule; cross-quarter Execution alignment
  now in the worker (`verify:fcs-worker-alignment`).
- Not yet deployed to the real worker/beta; that is the next step and needs owner approval.

## 22 Oct (later): March-quarter Execution test (offline, 4 Tapetide calls)
- Havells needs no derivation: the Q4 FY26 vs Q4 FY25 segment table is printed in the
  22 Apr 2026 "Information Update" (Tapetide doc 10525236, listed as a concall, page 5).
  The pipeline read only the first 2 of 4 April documents, which were copies of the call
  with growth % only. Fix: download every results-window document via its free Markdown
  link (dedupe), prefer ones with a table for the target quarter.
- Eicher: Q4 FY26 derived = FY26 "12.27 lakh" − printed Q1..Q3 (914,166) = 312,834 ±500.
  Method checked on FY25: 1,002,893 − 722,092 = 280,801 = Q4 FY25 as printed.
  FCS is identical at both rounding bounds.
- Simulated lifecycles (scratchpad simulate-q4.ts): Eicher 74 → 71 → 72 RECOVERING;
  Havells 66 → 65 → 49 FADING. With Glenmark that is 3 of 6.
- Built offline (owner approved): `src/fcs-derived-quarter.ts` + `tapetideExecutionEvidence`
  now (a) downloads every results-window document via its free link, de-duplicates
  re-parses, reads table documents first (max 3 model reads); (b) for a March quarter with
  no printed comparison, derives Q4 = FY − (Q1+Q2+Q3) for additive metrics only, each
  component verified beside its label in its own results document; refuses if rounding
  could move growth > 0.5 pp or Q4 is outside 0.5–2× the Q1–Q3 average; prior-year Q4 may
  be printed (e.g. Eicher May 2025 call). Labelled "derived" in the report and lifecycle
  table. No extra Tapetide calls (listing now concall+presentation, ~20 months, limit 40);
  up to ~10 Gemini reads per derived quarter. Test: `npm run verify:fcs-derived-quarter`.
- Deployed ONLY to the test service (revision 00010-br6, code = a6eb898; 302b441 adds a
  `-Symbols` filter to the proof script). The live rerun has NOT happened yet: the first two
  tries got Cloud Run 429 "no available instance" right after rollout (max 1 instance); the
  third reached the app but the Free Tapetide quota for 22 Oct was used up. Next: after
  00:00 IST run `scripts/run-claude-fcs-beta-proof.ps1 -Cutoff <date> -Symbols EICHERMOT,HAVELLS`
  (wait ~5 min after any deploy). Beta/main/worker confirmed unchanged.

## 23 Oct results (Free plan, test service revision 00011-sv5, code 68aea8f)
- **Lifecycles proven live:** Eicher Q3 FY26 74 → Q4 FY26 71 → Q1 FY27 72 RECOVERING;
  Havells 66 → 65 → 49 FADING. With Glenmark (22 Oct) that is 3 live lifecycles.
- Havells Q4 FY26 from the Information Update table (doc 10525236 p5), Q1 FY27 from the Q1
  Information Update (doc 23531160 p5). Eicher Q4 FY26 was found PRINTED (313,811 vs
  280,801, doc 15306548 p76), so no derivation was needed this time.
- Fixes from today's first pass: Execution label hint for history (Eicher picked VECV trucks);
  near-duplicate rule only for similar-sized docs (Havells update was dropped); Tapetide
  quota latch until 00:00 IST (06b6043).
- Derivation margin corrected after comparing with the printed 313,811: Eicher's FY26
  1,227,977 was printed as "12.27 lakh" (truncated), so components now carry ±1 unit of the
  last printed digit (not ±½). Committed after 68aea8f; not yet deployed.
- Tapetide calls 23 Oct: 21 of 50.

## Owner commands
Replace the Tapetide token (paste token when prompted):
```powershell
$t = Read-Host "Paste your Starter Tapetide token" -AsSecureString; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($t)) | & "C:/Users/admin/AppData/Local/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd" secrets versions add TAPETIDE_TOKEN --data-file=- --project=my-nse-research-app
```

## Owner decision: beta is the product (21 Oct)
The owner does not need the V1 build. Main (`dossier17`) differs only by the legacy
477-company BMS V1 "Momentum Universe" panel and old trading-style Deep Dive sections;
the beta (`ui1016`) already covers all of main's API features plus 12 more. When the
FCS beta is proven, main can be replaced by the beta (separate, explicitly approved step).
Main's BMS panel occasionally shows "service unavailable" when its call to `bms-api`
times out at 10 s on a cold start (seen 21 Oct 12:45 IST); not worth fixing in V1.

## Live URLs (21 Oct)
- Main (live, 100%): https://alphasynth-equity-oqc2y4ogda-uc.a.run.app (revision dossier17)
- Beta tag: https://expectation-pilot---alphasynth-equity-oqc2y4ogda-uc.a.run.app (revision ui1016)
- Neither contains the Claude FCS work yet.

## 23 Oct (later): beta readiness + deploy plan
- Committed 3f86820: daily-limit pause until 00:00 IST (evidence route stops, worker marks
  DATA_PROVIDER_DAILY_LIMIT, repeat requests return the paused job), bank/NBFC/insurer gate
  (59 of 250 large/mid caps declined before any call), history time budget via env, wording.
- Read-only check done; `docs/BETA_DEPLOY_PLAN.md` holds the exact deploy/rollback steps.
  Main does not use the worker. Worker lacks TAPETIDE_TOKEN, Vertex AI, bucket access and
  memory; plan grants them. NOTHING deployed to worker/beta yet — awaiting owner approval.

## 23 Oct: BETA DEPLOYED (owner approved steps A–C of BETA_DEPLOY_PLAN.md)
- A: fcs-worker@ granted TAPETIDE_TOKEN secretAccessor, roles/aiplatform.user, bucket
  objectCreator + objectViewer.
- B: worker revision `fcs-review-worker-claudebeta1023` (code 4320b11) serving 100% of the
  worker; 2 CPU / 2 GiB; adds TAPETIDE_TOKEN, GCP_PROJECT_ID/REGION, archive bucket,
  FCS_HISTORY_BUDGET_MS=300000, FCS_HISTORY_REQUEST_MS=150000; all old settings kept.
- C: beta revision `alphasynth-equity-fcsbeta1023` (template settings identical to ui1016),
  0% traffic; smoke-tested (site, capabilities, preflight, publications, bank decline 409,
  no console errors); tag `expectation-pilot` moved to it. Main still 100% `dossier17`.
- Rollback: see BETA_DEPLOY_PLAN.md (worker → 00026-gg9; tag → ui1016).
- NEXT (step D, 24 Oct on fresh Free quota, pre-approved): request EICHERMOT through
  https://expectation-pilot---alphasynth-equity-oqc2y4ogda-uc.a.run.app, wait for FCS +
  lifecycle, check labels; bank decline already verified.
- Step D (23 Oct, 06:51 UTC): Eicher via the beta link → 3 of 4 factors, no FCS. Cause: the
  model labelled the right Q1 row (261,326 → 332,940 motorcycles) "quarter sales" (too generic
  to verify) and the other document's attempt picked VECV trucks. The beta and worker themselves
  worked end to end (queue, Firestore, Tapetide 3 calls, Gemini, archive).
  Fix 4f38a0f (counted noun as label; prefer main business) — NOT yet on the worker; redeploying
  the worker needs owner approval. Tapetide calls 23 Oct ≈ 24 of 50.
- Worker redeployed (owner approved): `fcs-review-worker-claudebeta1023b` (code 4acebd2).
- Step D rerun via beta (07:04 UTC): **Eicher FCS 72 published live on demand** (4/4 factors,
  45 s, 3 Tapetide calls; history reused the cache = 0 calls). Lifecycle pending: Execution not
  aligned across quarters — Q1 row labelled "quarter sales", Q4 "Total Volumes" (two rows: RE and
  VECV), Q3 picked VECV HD trucks. Next fix (offline, needs approval to redeploy): keep the printed
  unit noun ("motorcycles") as the row's identity/hint, and in history pick the row whose size
  matches the current quarter's series (RE ~3 lakh vs VECV ~25k).
- Cost finding: a full on-demand review through the worker costs ~3 Tapetide calls (history
  reuses cached financials/listing), so the Free plan allows ~15 full reviews/day.
- Tapetide calls 23 Oct ≈ 27 of 50.
- Lifecycle-matching fix built offline (owner approved; NOT deployed):
  1. Each Execution row keeps its printed noun (`unit_wording`, e.g. "motorcycles"); history
     uses it as the hint when the label is generic ("quarter sales").
  2. Alignment keeps, in each earlier quarter, only the row of the same size as the current
     quarter's series (0.5–2×; not for segments, percentages or order books) — VECV is left out.
  3. Stored quarters measured differently are measured again and replaced only if the new
     measurement publishes (`historical_checkpoint_remeasured` / `current_checkpoint_remeasured`
     diagnostics). Needed for Eicher, whose stored Q3/Q4 used VECV rows.
  Tests: verify:fcs-series-identity (new), verify:fcs-worker-alignment (remeasure case).
  Next: redeploy the worker (needs approval), rerun Eicher (≈3 calls), then 5-company batches.
- Worker redeployed (owner approved): `fcs-review-worker-claudebeta1023c` (code c1b05db) — includes
  the series-identity fix. Same-day Eicher rerun not possible: the worker returns the existing
  published job for the same information cutoff (by design, saves calls). Verified, 0 calls.
- NEXT (24 Oct, after 05:30 IST = new UTC date): 1) request EICHERMOT via the beta link — expect
  FCS + lifecycle (stored Q3/Q4 remeasured); 2) batch 1 of the 25-company test THROUGH THE BETA
  LINK (TVSMOTOR, BAJAJ-AUTO, MARUTI, LT, BEL), ~3 Tapetide calls each, one at a time.

## 24 Oct: first beta batch (live beta link, Free plan, 18 Tapetide calls)
| Company | Result | FCS | Lifecycle | Why pending / failed |
|---|---|---|---|---|
| EICHERMOT | published | 72 | pending | alignment skipped (stored current checkpoint from 23 Oct) — FIXED 27fb44a |
| TVSMOTOR | published | 57 | pending | vague spoken figures (70,000→130,000) passed — FIXED 27fb44a; quarters used different rows |
| MARUTI | published | 43 | **WATCH** (65→45→43) | — |
| THERMAX | published | 40 | pending | order book reported twice per quarter (YoY + QoQ) → alignment gives up; keep YoY (TODO) |
| DMART | published | 70 | pending | store count aligned but keys differ after rescoring (likely comparison basis/period) (TODO) |
| VOLTAS | 3 of 4 | — | — | Execution rows not found in text (refused correctly) |
| BAJAJ-AUTO, LT, BEL | refused | — | — | older built-in library report exists ("report_ready"); users cannot refresh it (DECISION) |
- Of the 25-company list, 15 are blocked by older built-in reports (BAJAJ-AUTO, LT, BEL, INFY,
  HCLTECH, PERSISTENT, SUNPHARMA, DRREDDY, CIPLA, ULTRACEMCO, HINDALCO, TATASTEEL, TITAN, TRENT,
  BHARTIARTL); CROMPTON is not enabled. Still requestable: INDIGO, POWERGRID, SRF, ASIANPAINT.
- 27fb44a (not deployed): alignment runs when all three quarters were measured in the run;
  vague period wording needs "Q1 FY27"/end date nearby. Test: verify:fcs-worker-remeasure.
- Validation study proposal: `C:\Users\admin\Documents\Claude-AlphaSynth\research\MULTIBAGGER_VALIDATION_STUDY.md`
  (session multibagger-study); needs owner approval of a ≤5-call probe and the daily call split.
- Batch tool: `node scripts/run-beta-fcs-batch.mjs <outDir> SYMBOL:Name ...` (results in output/beta-batch-*).
- Worker redeployed (owner approved): `fcs-review-worker-claudebeta1024` (code 65c88a0 = 27fb44a fixes);
  beta tag (fcsbeta1023) and main (dossier17) unchanged.
- NEXT (owner approved 24 Oct, offline only, with tests): fix Thermax (order book reported twice per
  quarter, YoY + QoQ → keep the year-on-year comparison) and DMart (store count aligned but keys
  differ after rescoring → find the cause from its stored job dmart-508ca1da-…, likely comparison
  basis or previous period). Report before any redeploy.

## 26 Oct: Thermax and DMart fixes (offline, owner approved; NOT deployed)
- DMart cause: store count was "same quarter prior year" in Q1 but "as at" in Q3/Q4, so keys
  never matched. Store count, customer base, loan book and AUM are now balances ("as at"), like
  the order book. Scorer check: DMart Q1 FY27 70 and Q4 FY26 71 publish with the same key as the
  stored Q3/Q4 (6e7e4aed).
- Also: "Q1/26"-style period wording (DMart tables) now counts as naming its year (the 24 Oct
  vague-period rule had refused it).
- Thermax cause: order book reported twice per quarter (vs a year ago and vs last quarter); the
  alignment now keeps the year-on-year comparison (else the longest) in every quarter.
- Tests: verify:fcs-series-identity (sections 5–6). All 21 suites, lint, build pass.
- NEXT: worker redeploy needs owner approval; then rerun Eicher, TVS, Thermax, DMart through the
  beta (~12 calls; mind the owner's daily C1 study batch of 40 calls).
- 26 Oct worker `fcs-review-worker-claudebeta1026` (4a5b69f) deployed (owner approved). Reruns via
  beta (owner's C1 batch had used 40 calls; 9 used here): **DMART lifecycle ESTABLISHED 70→71→70**;
  THERMAX FCS 40 and EICHERMOT FCS 72 still pending — only the non-matching earlier quarter was
  re-measured, so alignment lacked the third quarter; Eicher's current quarter also had RE + VECV rows.
- Fixed offline (commit after 4a5b69f, NOT deployed): if either earlier quarter must be measured,
  measure both; with several current rows keep the one whose size continues in every earlier
  quarter (largest = main business). Test: verify:fcs-worker-remeasure section 3.
- NEXT: worker redeploy (needs approval); rerun THERMAX, EICHERMOT, TVSMOTOR (~9 calls) on a day
  with quota left after the owner's C1 batch.
- Worker redeployed (owner approved; first upload timed out, retry OK): `fcs-review-worker-claudebeta1026b`
  (code c5364ab). Beta tag and main unchanged.
- NEXT (27 Oct, pre-approved): after the owner's C1 study batch, check today's calls in
  `research/c1/tapetide/run_log.csv`, then rerun THERMAX, EICHERMOT, TVSMOTOR through the beta
  (`node scripts/run-beta-fcs-batch.mjs output/beta-batch-20261027 ...`, ~9 calls) and report.

## 27 Oct: reruns via beta (worker claudebeta1026b, 9 Tapetide calls, before the owner's C1 batch)
- **EICHERMOT lifecycle RECOVERING 74 → 71 → 72; TVSMOTOR RECOVERING 73 → 54 → 56** (motorcycles +
  scooters, thousand units). Live beta lifecycles now: Maruti, DMart, Eicher, TVS.
- THERMAX FCS 40, all three quarters share one key, but marked pending: today's current quarter had
  the same key and FCS as the stored one but a different evidence fingerprint (another document
  copy), so the stored one was kept and the "latest ready" check failed.
- Fixed offline (NOT deployed): the current quarter's stored checkpoint is replaced (logged) whenever
  this run's measurement differs in key, evidence fingerprint or score. Test: verify:fcs-worker-remeasure §4.
- NEXT: worker redeploy needs approval; Thermax rerun can only happen tomorrow (same-day request
  returns the existing job).
- Worker redeployed (owner approved; first upload timed out, retry OK): `fcs-review-worker-claudebeta1027`
  (code 1a77571). Beta tag and main unchanged.
- NEXT (pre-approved 27 Oct): rerun THERMAX through the beta on a later day (~3 calls; check the
  owner's C1 batch usage in research/c1/tapetide/run_log.csv first). Expect lifecycle ready.

## 28 Oct: Thermax rerun via beta (worker claudebeta1027, 3 Tapetide calls)
- **THERMAX lifecycle FADING 72 → 72 → 40** (Q3 FY26 → Q4 FY26 → Q1 FY27), FCS 40, 4/4 factors,
  0.8 min, job thermax-34885817-…; current quarter re-measured (fix 1a77571 worked). Execution: order
  balance 14,045 INR crore (vs 11,376 a year ago, 13,604 last quarter), order booking 2,749 → 2,809.
- Live beta lifecycles now: Maruti, DMart, Eicher, TVS, Thermax.
- Note: the owner said the C1 study batch had run, but `research/c1/tapetide/run_log.csv` showed no
  rows after 18:30 UTC 27 Oct at run time (04:58 UTC) — check where that batch logs.
- Awaiting owner: (a) IndiGo + Power Grid today (~6 calls); (b) allow a fresh review when an older
  built-in "report_ready" report covers an older quarter (blocks 15 of 25); (c) add a CLAUDE.md with
  standing rules for Mac/cloud sessions.

## 28 Oct (later): IndiGo + Power Grid via beta (owner approved, 6 Tapetide calls; 9 today in all)
- **INDIGO lifecycle WATCH 25 → 24 → 24**, FCS 24 (Execution: load factor 84.6% → 83.3%), 1.1 min.
- **POWERGRID FCS 54, lifecycle pending** (`execution_alignment_not_publishable`); all three quarters had
  4/4 factors. Cause (job powergrid-1f58f46c-…): Q1 FY27 Execution = availability Q1 vs Q1 + CWIP as at
  30.06; Q4 FY26 = availability FY26 vs FY25 only (no CWIP row); Q3 FY26 = CWIP as at 31.12 + availability
  "Upto Dec'25" vs FY25 (mismatched periods, should have been refused). No measure is common to all three.
- Proposed offline fix (NOT built): (1) refuse availability comparisons whose two periods differ in
  length (YTD vs full year) and full-year rows for a quarter; (2) for balances like CWIP, look for the
  "as at 31.03" row in the March-quarter documents (a balance needs no derivation). CWIP is currently
  stored under metric `order_book` — consider its own metric id.
- Note: `run-beta-fcs-batch.mjs` overwrites results.json per run; Thermax's 28 Oct row is only here.
- Live beta lifecycles now: Maruti, DMart, Eicher, TVS, Thermax, IndiGo.
- Power Grid fix built offline (owner approved; NOT deployed), in `tapetideExecutionEvidence`:
  1. `quarterPeriodMismatch`: a flow comparison must compare two quarters — full-year ("FY26"),
     year-to-date ("Upto Dec'25", "9M"), half-year wording refused (`period_not_a_quarter`), and the
     previous end must be exactly 12 months (YoY) or 3 months (sequential) earlier
     (`previous_period_not_matching_basis`). Balances ("as at") are exempt.
  2. Capital work-in-progress / capex labelled as order book refused (`label_is_not_order_book`).
  Changed from the proposal: CWIP was NOT given its own metric — the scorer's taxonomy (alphasynth-bms-v2,
  fcs-review-scorer) has none, and changing the scorer is out of bounds; so the March-quarter CWIP lookup
  is moot. Power Grid's lifecycle now depends on each quarter's documents printing QUARTERLY availability;
  if they print only FY/YTD figures it will stay pending (honestly). Test: verify:fcs-series-identity §7.
  All 19 FCS suites, lint, build pass.
- NEXT: worker redeploy needs owner approval; then rerun POWERGRID on a later day (~3 calls).
- Worker redeployed (owner approved; first upload timed out, retry OK): `fcs-review-worker-claudebeta1028`
  (code c4fae5b), 100% of the worker, 2 CPU / 2 GiB. Beta tag (fcsbeta1023) and main (dossier17) unchanged.
  Rollback: `--to-revisions=fcs-review-worker-claudebeta1027=100`.
- NEXT (pre-approved 28 Oct): rerun POWERGRID through the beta on a later day (~3 calls; check the owner's
  C1 batch usage first). Expect a lifecycle only if each quarter's documents print quarterly availability.

## 28 Oct (later): fresh reviews over older built-in reports + CLAUDE.md (owner approved; NOT deployed)
- Owner decision: allow a fresh on-demand review when a built-in "report_ready" report does not cover the
  latest reported quarter. Rule (`builtInReportCoversLatestQuarter`, src/fcs-evidence-preflight.ts): the
  latest reported quarter = most recent quarter end ≥ 60 days ago (today: 30 Jun 2026); a report covers it
  if it names that quarter or later, or (no quarter named, e.g. the 50 "Latest comparable reporting
  period" reports, information to 25 Aug 2026) its cutoff is after that quarter's 60-day deadline (29 Aug).
  So all 15 blocked test companies can now be requested; beta's own Q1 FY27 reports stay "report ready".
  Reason code `built_in_report_older_quarter`; the radar shows "Request fresh FCS" + "Open earlier FCS report".
- A fresh published score now replaces the old report's lifecycle too (pending until its own three quarters),
  never showing an older lifecycle beside a new score (src/fcs-publications.ts).
- Tests: verify-fcs-evidence-preflight (new section), verify-fcs-publication-list; all FCS suites, lint, build pass.
- This is a change to the BETA APP (alphasynth-equity), not the worker: it needs a new beta revision
  (0% traffic, then move tag `expectation-pilot`, main untouched) — needs owner approval.
- CLAUDE.md: standing rules section added at the top (existing code notes kept).
- BETA DEPLOYED (owner approved): revision `alphasynth-equity-fcsbeta1028` (code 2f78266; template identical to
  fcsbeta1023), deployed at 0% traffic, smoke-tested (site + health 200, preflight LT/INFY/BAJAJ-AUTO now
  request-enabled with `built_in_report_older_quarter`, THERMAX unchanged, bank declined, publications 200,
  radar shows "Fresh FCS review available", no console errors), then tag `expectation-pilot` moved to it.
  Main still 100% `dossier17`. Worker unchanged (claudebeta1028). 0 Tapetide calls used.
  Rollback: `gcloud run services update-traffic alphasynth-equity --project=my-nse-research-app --region=us-central1 --update-tags=expectation-pilot=alphasynth-equity-fcsbeta1023`.
- NEXT (needs owner approval of which/how many, ~3 calls each, after the C1 batch): fresh reviews of the
  15 formerly blocked companies in daily batches; POWERGRID rerun (pre-approved) on a later day.
- Gap found via the beta's publication list (15 published, 14 with lifecycle): L&T, Infosys, HCL Tech and
  Persistent already had Q1 FY27 on-demand reports (6–9 Oct) but were offered a fresh review. Fixed
  (`withCurrentPublication`; server preflight, capabilities and request gate now read the worker's
  publication list, cached 60 s, best effort): a company opened up by the older-built-in-report rule is
  "report ready" again when a published report covers the latest quarter. Beta-made companies (Power Grid,
  Thermax…) can still be re-reviewed. Test: verify-fcs-evidence-preflight.
- BETA REDEPLOYED (owner approved): `alphasynth-equity-fcsbeta1028b` (code 953d98a), 0% → smoke-tested
  (the four report_ready, L&T request refused 409 before any call, Bajaj Auto/BEL/Power Grid/Thermax requestable,
  bank declined, publications 15, no console errors) → tag `expectation-pilot` moved. Main 100% dossier17.
  Rollback: `gcloud.cmd run services update-traffic alphasynth-equity --project=my-nse-research-app --region=us-central1 --update-tags=expectation-pilot=alphasynth-equity-fcsbeta1028`.
- Fresh reviews now available for 11 of the 15 formerly blocked: BAJAJ-AUTO, BEL, SUNPHARMA, DRREDDY, CIPLA,
  ULTRACEMCO, HINDALCO, TATASTEEL, TITAN, TRENT, BHARTIARTL (~3 calls each; needs owner approval of the batch).
- NEXT (29 Oct, PRE-APPROVED by the owner 28 Oct): after the owner's C1 study batch (check
  `research/c1/tapetide/run_log.csv`, rows at/after 18:30 UTC 28 Oct; Free plan 50/day), run through the beta
  `node scripts/run-beta-fcs-batch.mjs output/beta-batch-20261029 "POWERGRID:Power Grid Corporation of India Limited" ...`
  then as many of BAJAJ-AUTO, BEL, SUNPHARMA, DRREDDY, CIPLA, ULTRACEMCO, HINDALCO, TATASTEEL, TITAN, TRENT,
  BHARTIARTL as fit in the remaining calls (~3 each; stop ≥2 calls short of 50). Report FCS + lifecycle +
  calls; carry the rest to later days. Note: results.json is overwritten per run — use one run per day.

## 29 Oct: batch via beta (beta fcsbeta1028b, worker claudebeta1028, 9 Tapetide calls)
| Company | Result | FCS | Lifecycle | Why |
|---|---|---|---|---|
| POWERGRID | published | 45 (was 54) | pending | CWIP now refused (fix works); Execution = availability Q1 only; all 3 quarters re-measured but still no common measure (`execution_alignment_not_publishable`) — Q4/Q3 documents likely print only full-year/YTD availability. Disclosure gap, not a code bug. |
| BAJAJ-AUTO | 3 of 4 | — | — | Execution not found: Tapetide had 1 results-window document; official PDFs (6 read) gave no verified comparison. |
| BEL | 3 of 4 | — | — | Order book found in an official BSE PDF (Q4 FY26 → Q1 FY27) but refused `current_source_unit_not_verified`; Tapetide 1 document, nothing. Possible offline fix: check the unit wording in that PDF (bf9053f4…). |
- The owner said the C1 batch had run, but run_log.csv again showed 0 rows today (06:36 UTC); planned as if 40 were used.
- Remaining formerly-blocked companies: SUNPHARMA, DRREDDY, CIPLA, ULTRACEMCO, HINDALCO, TATASTEEL, TITAN, TRENT,
  BHARTIARTL (pre-approved batch continues on later days, ~3 calls each).
- BEL fix built offline (owner approved; NOT deployed), aefd405: the official-document unit check
  (`sourceSupportsFcsUnit`) only accepted headings like "Rs. in Crore"; BEL printed "stood at Rs. 72,258 Crore"
  in running text. Now a currency + number + crore phrase also counts (other currencies/scales still refused).
  Test: verify-fcs-evidence-normalization. All FCS suites, lint, build pass. Caveat: later checks (previous value
  73,882 and the "as on 1st July" date vs 30 Jun) are untested until a live rerun. NEXT: worker redeploy needs
  approval; then rerun BEL (~3 calls).
- Worker redeployed (owner approved 29 Oct): `fcs-review-worker-claudebeta1029` (code e20fafc, BEL unit fix), 100%.
  Rollback: `--to-revisions=fcs-review-worker-claudebeta1028=100`. Main still 100% dossier17.
- FOUND 29 Oct: beta tag `expectation-pilot` points to `fcsbeta1028` again (was moved to `fcsbeta1028b` on 28 Oct),
  so L&T/Infosys/HCL Tech/Persistent are offered repeat reviews again. Not changed by Claude; asked the owner.
- NEXT: rerun BEL on a later day (~3 calls) after the owner's C1 batch.
- 29 Oct (owner approved): beta tag `expectation-pilot` moved back to `fcsbeta1028b`; L&T report_ready again.

## 18 Nov: Tapetide free access ended; no-Tapetide Phase A prepared (offline only)
- Owner reported Tapetide free access ended (18 Nov). Without a token the on-demand FCS cannot run: quarterly financials, annual balance sheet, filing discovery and execution documents all use it; request scope falls back to controlled beta; the "daily limit" message would be wrong for a permanent loss. Published reports still display.
- Licence: the repo trial note says to get written commercial permission before public paid use or redistribution; owner to confirm with Tapetide. NSE/BSE site terms not yet checked.
- Plan: `docs/FCS_NON_TAPETIDE_SOURCE_PLAN_20261118.md`. Phase A approved by owner; pass line 24 of 40 confirmed; financial companies are replaced from the reserve list.
- Built (uncommitted): `data/fcs-non-tapetide-phase-a-sample-v1.json`, `scripts/run-fcs-official-phase-a.mjs`, `scripts/fcs-phase-a-lib.mjs`, `scripts/verify-fcs-phase-a-runner.mjs` (`npm run verify:fcs-phase-a-runner`), `FCS_DISABLE_TAPETIDE` switch + test in the provider. Related verify scripts pass.
- NEXT: owner to decide where the no-Tapetide evidence service runs (local or isolated test service; a service change needs approval), then run `node scripts/run-fcs-official-phase-a.mjs --base-url <service> --limit 5` in batches, spot-check 8 admitted companies, report against 24 of 40. No Tapetide calls are used. Also still open: wording of the daily-limit message once Tapetide is removed.
- 18 Nov (later): owner approved building fixes; built and retested the same 8 locally (details in the plan doc §9–10). Still 0 of 8 with four factors. Next blockers: Execution needs a reserved slot for investor presentations/results PDFs; previous-filing date can come from the NSE file name. Local server stopped. Nothing committed; no deploy.
- 18 Nov (later): AI-reading route 0 of 8 again. Owner approved the NSE XBRL route, but NSE's Terms of Use (updated 29/10/2025) forbid automated collection and republishing without written permission, so that build was stopped (`docs/FCS_NSE_XBRL_ROUTE_PROPOSAL_20261118.md` §6). Owner then chose company websites with **guidance-grade** acceptance (broad direction, ±2%, approximate label): design `docs/FCS_COMPANY_FILINGS_TRIAL_DESIGN_20261118.md`. **APPROVED to build and run on the same 8 companies after the 5-hour usage window resets (08:30 UTC 18 Nov).** Company domains only (no NSE/BSE hosts), no Tapetide, no n8n change, nothing committed or deployed. Local launcher: `scripts/start-local-fcs-evidence.ps1`; runner: `scripts/run-fcs-official-phase-a.mjs --limit 8 --out output/fcs-company-filings-trial`.

## 18 Nov 2026 (after reset): guidance-grade company-filings trial run

- Built `FCS_GUIDANCE_GRADE` mode: company websites only, broad acceptance. It's local only, and nothing is committed or deployed.
- **Result:** 3 of 8 have all four factors (ITC, Siemens, Adani Ports). Earnings and Economics came through for 8 of 8, Balance Sheet 5 of 8, Execution 3 of 8.
- **Hand check:**
  - ITC is correct.
  - Adani Ports' margins came from the wrong column (previous quarter taken as a year earlier), so net margin shows a fall where the filing shows a rise.
- **Needed before any wider run:** a same-quarter-last-year column fix.
- Details: `docs/FCS_COMPANY_FILINGS_TRIAL_DESIGN_20261118.md` section 7.
- **Later on 18 Nov: column fix done.** It reads table-header dates; the first attempt assumed the third column and broke ITC, so it was reverted.
  - Rerun: 2 of 8 have all four factors; Earnings 8, Economics 7, Balance Sheet 6, Execution 3.
  - Directions verified for ITC and Adani.
  - Next gap: Execution. Shree Cement's Execution is pending, per the owner.
  - Details: trial doc section 8. Nothing committed or deployed.
- **Execution fixes, later on 18 Nov:**
  - Volume units, junk-file ranking, "segment = total" drop, and a sanity limit on column corrections.
  - Result: **5 of 8 have all four factors** (ITC, Siemens, VBL, BPCL, Adani), meeting the guide. Earnings 8, Economics 8, Execution 5, Balance Sheet 6.
  - Open: Hyundai, Asian Paints, Shree Cement Execution (pending).
  - Details: trial doc section 9. Nothing committed or deployed.

## 18 Nov 2026 (end of day): 40-company Phase A STOPPED by owner. Resume 19 Nov

- **Where it stands:** 11 of 40 complete, 15 partial, 10 nothing, 4 not yet rerun (NELCO, MAYURUNIQ, SAKSOFT, SAKAR). Pass line 24 not reached.
- **Read first:** `docs/FCS_COMPANY_FILINGS_TRIAL_DESIGN_20261118.md` sections 7–10, which cover the whole day's process, every fix, the results, and how to resume.
- **Main remaining gap:** finding results files on harder company websites (JavaScript lists, coded links, a website name unlike the company's).
- **Owner rules from today:**
  - Accept figures that are directionally right; never reject for exact matching.
  - Shree Cement's Execution stays pending.
  - Company websites only; no NSE or BSE (NSE's terms bar automated collection).
  - Financial companies are replaced by the next reserve company.
- **Nothing committed or deployed.** The uncommitted work is on branch `claude/fcs-mixed-source`:
  - new `src/fcs-guidance-grade.ts` and `scripts/verify-fcs-guidance-grade.ts`;
  - edits to `server.ts`, `src/fcs-firecrawl-discovery.ts`, `src/fcs-issuer-index-discovery.ts`, `scripts/start-local-fcs-evidence.ps1`, `package.json`, and the discovery and ranking tests;
  - plus the earlier Phase A tooling.
- **Owner direction for the 19 Nov resume (follow this only):**
  - All FCS data comes from company websites. No vendors and no paid NSE data during beta.
  - Execution is the most important factor; get the best coverage possible.
  - Build a robust gathering system with a **per-company website-quirks store** (proposed `data/fcs-company-site-profiles.json`): domain, results page, link-hiding method, file-name patterns, where volumes and order book sit, broken links. Reuse it on every later run to speed up gathering.
  - Then fix the open gaps (JavaScript pages, base64 links, Nuvoco) and rerun the incomplete Phase A companies.

## 19 Nov 2026: website-quirks store built; Phase A rerun → 12 of 40

- **Built** (local, uncommitted, not deployed; guidance-grade only): per-company quirks store `data/fcs-company-site-profiles.json` (40 profiles, seeded from 108 earlier run files, updated by the runner after each company) plus hand-checked `data/fcs-company-site-profiles-manual.json`. Code: `src/fcs-site-profiles.ts`, `scripts/fcs-site-profiles-learn.mjs`, and changes to `src/fcs-issuer-index-discovery.ts` (www fallback, 4 MB pages, base64 links, http→https on company host, Firecrawl render of JavaScript lists), `src/fcs-grounded-document-retrieval.ts` (results-first ordering of PDF links on a page), `src/fcs-firecrawl-discovery.ts` ("FY 2026-27" labels, quarter-before ranking), `server.ts` wiring, and runner flags `--only`, `--rerun-incomplete`, `--no-learn`. Tests: `npm run verify:fcs-site-profiles` plus related suites; type check clean.
- **Result:** 12 of 40 complete (Sakar new); 9 at 3 factors, 14 at 2, 2 at 1, 3 at 0 (was 10 at 0). Pass line 24 not reached. Missing: Execution 20, Balance Sheet 15, Economics 12, Earnings 8. Details: trial doc §11.
- Yesterday's state is backed up at `output/fcs-phase-a-guidance-40/state-before-20261119.json`. Today's logs: `pass3*-20261119.log`.
- **NEXT (needs owner's choice):** Execution coverage first (5 companies are one Execution short); then half-year Balance Sheet; then the "read but no rows" cases (Nuvoco, IMFA, Saksoft) and OCR for EMS. Local service stopped; nothing committed or deployed.

## 19 Nov 2026 (later): all-factor push → 21 of 40
- Owner asked to complete all factors for all 40 and take up Shree Cement Execution. Fixes and results: trial doc §12. **21 of 40 complete**; 10 one factor short (8 of them Balance Sheet or Execution).
- Disclosure gaps (not code): Shree Cement Execution (no segments, no volumes, no Q1/Q2 FY27 press release on site), Asian Paints Q2 results not posted, Saksoft. OCR needed (needs owner approval): IMFA, EMS.
- Spot-check error: Tips Q2 FY26 PAT 23.5 admitted vs 53.2 printed (chart value). Next safeguard: same-row check.
- Local service stopped. Nothing committed or deployed. State snapshots: `state-before-pass4-20261119.json`, `state-before-pass5-20261119.json`.

## 19 Nov 2026 (end of day): Phase A 28 of 40 complete
- OCR (owner approved; launcher `-Ocr`) and the same-row check built; many further fixes (trial doc §13–14). **28 of 40 complete**, above the pass line of 24 on automatic checks.
- Not on the company's website: Shree Cement Execution, Asian Paints Q2 results, Nuvoco, Saksoft, EMS. Open: RITES (site refuses downloads / 502), Anant Raj results statement, Execution for Nelco, Mayur and Asian Energy.
- Spot check still owed line by line for Ellenbarrie, Sky Gold and Hyundai. Local service stopped. Nothing committed or deployed. Snapshots: `state-before-pass4..10-20261119.json`.

## 19 Nov 2026 (evening) — lifecycle quarters started; STOPPED at owner's request, resume 20 Nov

Owner approved (19 Nov): back-calculation from figures printed on company websites is fine (labelled
"computed"; no guessing), and running the two earlier quarters for the 28 complete companies to form
lifecycles. Nothing committed or deployed; local service on 3105 stopped.

Built (uncommitted):
- `scripts/run-fcs-official-phase-a.mjs --targets <file>`: per-company `target` quarter, `cutoff`, and
  `definitions` (sent as `required_metric_definitions`, so earlier quarters use the latest quarter's measures).
- `data/fcs-lifecycle-targets-back1.json` / `-back2.json`: quarter-before and two-before for the 28
  (24 measured on Sep 2026 → Jun 2026, Mar 2026; APOLLOTYRE, BHARATFORG, PGEL, CHALET measured on Jun 2026
  → Mar 2026, Dec 2025). Definitions regenerated with `npx tsx scripts/fcs-lifecycle-score.ts definitions <in> <out>`.
- `scripts/fcs-lifecycle-score.ts`: `definitions` mode, and `lifecycle <latest> <back1> <back2>` mode =
  app's authoritative scorer (alphasynth-bms-v2) + checkpointFromScore + alignExecutionAcrossQuarters +
  assessLifecycle (V2.1 rules unchanged). Presentation-only normalising: quarter names ("3 Months ended
  30.09.2026" → "Q2 FY27"), unit spellings (guidanceUnitKey), basis spellings (guidanceBasisKey), a 0-base
  figure dropped when its factor has another (VBL D/E 0→0). Non-Execution factors keep only measures
  common to all three quarters when aligning. Writes `output/fcs-lifecycle-summary.json`.
  `scripts/fcs-lifecycle-why.ts` = diagnosis helper.
- server.ts (guidance grade): definition match tolerant of unit/basis spellings; 10 documents / 40
  requests when a historical target is given. `src/fcs-guidance-grade.ts`: guidanceUnitKey, guidanceBasisKey.
- `src/fcs-factor-context.ts`: balance-sheet heading allows words between "Balance Sheet" and "As at"
  (ITC March statement was being skipped). verify-fcs-factor-context and verify-fcs-site-profiles pass; tsc clean.

Findings: with the normalising, the app's scorer gives a checkpoint for all 28 latest quarters (before:
3 failed on unit spellings, 10 on quarter names).

Progress: back1 (output/fcs-lifecycle-back1): ITC Jun 2026 = 4/4. Other 27 not run. back2 not started.

RESUME (20 Nov): check usage; start service (`$env:FUNDAMENTAL_REVIEW_INTERNAL_TOKEN=(Get-Content "$env:TEMP\fcs_local_token.txt").Trim(); .\scripts\start-local-fcs-evidence.ps1 -GuidanceGrade -Ocr`);
`node scripts/run-fcs-official-phase-a.mjs --base-url http://localhost:3105 --limit 40 --out output/fcs-lifecycle-back1 --targets data/fcs-lifecycle-targets-back1.json --rerun-incomplete --keep-better`;
then the same with back2; then `npx tsx scripts/fcs-lifecycle-score.ts lifecycle output/fcs-phase-a-guidance-40 output/fcs-lifecycle-back1 output/fcs-lifecycle-back2`.
Still owed: 8-company spot check (owner had been asked); widen back-calculation (summed lines, growth %) needs owner go-ahead.
Flag for spot check: ITC latest-quarter Execution includes "Utilisation (ex-trainees)" and "Voluntary Attrition",
which look like IT-services measures, not ITC's.

## 26 Nov 2026 — feed run; lifecycle quarter-before 13/28; NSE recheck; owner chose manual XBRL download

- Feed: 7 new posts (Sigma Advanced Systems, SMT, Park Medi World [vaibhavtambade, off allow-list] + 4 non-company); no NSE cross-check.
- Lifecycle, first earlier quarter (output/fcs-lifecycle-back1): 13/28 complete (ITC, SIEMENS, HYUNDAI, VBL, ADANIPORTS, PERSISTENT,
  APOLLOTYRE, BIOCON, INDUSTOWER, CARBORUNIV, PGEL, CHALET, SARDAEN). Stopped at owner's request with SKYGOLD, TIPSMUSIC, SAKAR re-runs
  not done. Second earlier quarter (back2) not started. Fixes today: rupee scale (crore/million/lakh/billion) treated as one measure
  in the reader and converted to crore in the lifecycle step (guidanceCroresPerUnit); "₹ M" = INR million; date window for earlier
  quarters widened to today (target quarter still fixed); rejection notes now record consolidation/comparison basis.
- NSE terms rechecked 26 Nov: unchanged (29/10/2025), automated collection still barred (docs/FCS_NSE_XBRL_ROUTE_PROPOSAL_20261118.md §7).
- Owner chose route: OWNER downloads NSE results XBRL by hand into data/nse-xbrl-manual/<SYMBOL>/ (NSE file names kept); the app reads
  locally, never contacts NSE. Built (uncommitted): src/fcs-xbrl-local.ts (both taxonomies: in-bse-fin and integrated in-capmkt),
  scripts/fcs-xbrl-local.ts (status | build | show SYMBOL; build writes output/fcs-xbrl-local/q0,q1,q2 in the lifecycle step's format),
  scripts/verify-fcs-xbrl-local.ts (npm run verify:fcs-xbrl-local; passes on Gravita 2026 and 20 Microns samples), download list
  docs/NSE_XBRL_DOWNLOAD_LIST.md (176 files for 28 companies; pilot suggested: BPCL, Hero, CarTrade).
  Balance Sheet uses owners' equity only; borrowings (two printed lines added) wait for the owner's go-ahead.
  Open design point: single-segment companies still need Execution from the website route; whether one quarter may combine XBRL
  factors with website Execution is the owner's call.
- NEXT: owner downloads pilot files → `npx tsx scripts/fcs-xbrl-local.ts build` → compare with website figures → then the rest;
  lifecycle: `npx tsx scripts/fcs-lifecycle-score.ts lifecycle output/fcs-xbrl-local/q0 output/fcs-xbrl-local/q1 output/fcs-xbrl-local/q2`.

## 26 Nov 2026 (evening) — NSE XBRL fetched (owner's risk); 16/28 lifecycles; Phase A 37/40

- Owner accepted the risk of polite automated NSE XBRL collection for personal research (memory feedback_nse_collection_owner_risk).
  `scripts/fetch-nse-xbrl.mjs` (≥3 s apart, stop on 401/403/429, no circumvention; NSE now serves nsearchives.nseindia.in;
  exact address/broadcast saved in data/nse-xbrl-manual/<SYM>/_sources.json). ~230 requests today, all 200, none refused.
- Reader fixes: OneD context dates first + filing's own "Quarterly"/"Half Yearly" type (Siemens mis-tagged start; Sky Gold/RailTel
  half-year filings → quarter = half-year − Q1, labelled computed); segment names in source_metric_label; candidate ids unique per quarter;
  HTML entities in segment names.
- Lifecycle (XBRL first, missing factors from the SAME quarter's website run; `npx tsx scripts/fcs-lifecycle-score.ts lifecycle
  output/fcs-xbrl-local/q0 q1 q2 --fill output/fcs-phase-a-guidance-40,output/fcs-lifecycle-back1,output/fcs-lifecycle-back2`):
  16/28 — ESTABLISHED APARINDS, CARBORUNIV, TBOTEK; REBOUNDING HYUNDAI; WATCH BPCL, BHARATFORG, ITC, SIEMENS; FADING ADANIPORTS,
  APOLLOTYRE, BIOCON, CARTRADE, CHALET, IMFA, PERSISTENT, SARDAEN. Pending 12 single-segment companies (website Execution) + ELLEN
  (no NSE files). Website gap-fill run (back2 for 11, then back1 for 5) was in progress; marker file output/fcs-lifecycle-gaps-done.txt.
- Phase A latest quarter: 37/40 (`score output/fcs-xbrl-phase-a output/fcs-phase-a-guidance-40`): +ASTERDM 87, ANANTRAJ 75, ASIANENE 70,
  NUVOCO 66, RAILTEL 66, ASIANPAINT 64, EMSLIMITED 54, RITES 46, SAKSOFT 34. Still missing Execution: SHREECEM, NELCO, MAYURUNIQ.
  Filled website rows now pass the same "segment labelled as a total" guard (old Nelco run dropped).
- Widened cohort (26 Nov, owner "Yes, widen it"): data/fcs-widened-universe-v1.json = 477 monitored − 40 Phase A − 64 financials
  (name filter, hand-corrected) = 385. Fetched Q2 FY27 + Q2 FY26 XBRL (1,152 requests) + Q1 FY26 for half-year filers (56); all 200.
  `build --quarter 2026-09-30 --out output/fcs-xbrl-widened` then `score output/fcs-xbrl-widened output/fcs-phase-a-guidance-40`:
  176 companies with a four-factor FCS; ~191 single-segment companies have 3/4 (Execution missing); ~13 can't pair quarters or are
  calendar-year (Jun/Dec balance sheets). Reader skips accounting lines as segments (inter-segment, eliminations, unallocated).
  Total four-factor FCS for Q2 FY27: Phase A 37 + widened 176 = 213 companies. Lifecycles still 16 (the 28).
- NEXT options: (a) lifecycles for the widened 176 (4 more XBRL files each: Jun/Mar quarters and year-ago); (b) Execution for
  single-segment companies from investor presentations (website route, slow).
- Lifecycles widened (26 Nov night, owner "Go ahead with the life cycles for the 176"): data/fcs-lifecycle-widened-symbols.json
  (185 = 176 widened + 9 Phase A with new FCS). Fetched Jun/Mar 2026 + year-ago (909 requests, all 200). Built with
  `build --quarters 2026-09-30,2026-06-30,2026-03-31 --out output/fcs-xbrl-multi`; lifecycle → output/fcs-lifecycle-widened-20261126.txt
  and output/fcs-lifecycle-widened-summary.json. 153/185 formed: ESTABLISHED 36, BUILDING 14, EMERGING 3, RECOVERING 13,
  REBOUNDING 9, WATCH 26, FADING 52. Pending 32: mostly a quarter lacking a factor, or segments not common across quarters.
  TOTAL lifecycles: 169 (16 of the 28 + 153). Total NSE requests on 26 Nov ≈ 2,370, none refused.
- Spot check (26 Nov night, owner "Yes, spot-check first"): 10 companies across labels (INFY, TITAN, RELIANCE, CROMPTON, PVRINOX,
  HINDUNILVR, APOLLOHOSP, TCS, BAJAJ-AUTO, TATASTEEL) vs independent news/aggregator reports of Q2 FY27: revenue matched in all 10
  (to the crore); profit matched in 8, the other two differ only as total vs attributable (INFY) or ~1.5% (BAJAJ-AUTO). Notes: FCS
  uses total profit for the period incl. one-offs (Titan's doubled profit includes a fair-value/duty gain). 360ONE (wealth manager)
  had slipped through the financial filter: removed. Counts now: widened FCS 175, widened lifecycles 152; totals FCS 212, lifecycles 168.
- App update prepared for review (26 Nov night, owner "Yes, prepare it"), NOT deployed: research batch of 212 companies / 168 lifecycles
  as public/data/fcs-research-batch-20261126.json + new report view; see docs/FCS_RESEARCH_BATCH_REVIEW_20261126.md. tsc clean, vite build OK,
  previewed locally (library shows 242 records / 178 lifecycle-ready). Awaiting owner's review and go-ahead to commit/deploy.
- Homepage: bundled radar refreshed to 2026-11-26 (owner-approved one-off Yahoo download; live beta already reads a daily cloud copy
  refreshed 19:31 IST today). data/nse-xbrl-manual added to .gcloudignore/.dockerignore/.gitignore. 15 verify suites pass.
  Deploy steps + security note (RESEND_API_KEY plain env var) in docs/FCS_RESEARCH_BATCH_REVIEW_20261126.md. Awaiting owner's word to commit/deploy.
- Committed a049dbb on claude/fcs-mixed-source (26 Nov night, owner 'Yes, commit'). Not pushed, not deployed; owner runs the gcloud deploy.
## 6 Nov 2026: watch-list beta deployed (owner approved)
- New beta revision `alphasynth-equity-watchlist1106` (branch `claude/watchlist-landing`, built in worktree `Documents/Claude-AlphaSynth/alphasynth-watchlist`). Deployed `--no-traffic`, checked on its own tag, then `expectation-pilot` moved to it. Main still 100% `dossier17`.
- Content: Watch list landing, Track record (Cohort 002, frozen 6 Nov 2026), Radar "On watch list" badge/filter (33 rows with the filter, matches the 33 radar-eligible overlap). FCS code and cohort 001 untouched.
- Deploy needed 3 attempts: two uploads reset by the network; third succeeded after excluding the unused 58 MB `google-cloud-cli-*.tar.gz` in `.gcloudignore`.
- Rollback: `gcloud run services update-traffic alphasynth-equity --project=my-nse-research-app --region=us-central1 --update-tags=expectation-pilot=alphasynth-equity-fcsbeta1028b`
- Note: the fcs-beta work lives on `claude/fcs-mixed-source`; the new branch was cut from its head at 2822b6f, so later FCS commits there are not in this revision until merged.
- 27 Nov: merged claude/watchlist-landing into claude/fcs-mixed-source (2a6b840; conflicts only .gcloudignore + handoff, kept both). tsc clean, tests pass, vite build OK; preview shows watch-list landing, radar 26 Nov, FCS library 242. Next: owner runs gcloud deploy (no traffic, tag fcsbatch1126).
- 27 Nov: owner deployed revision alphasynth-equity-fcsbatch1126 (no traffic, tag fcsbatch1126). Checked on the test address: watch-list landing, radar from cloud_daily_snapshot (26 Nov), FCS library 247 records / 184 lifecycle-ready (15 live publications merged), batch JSON served, Hindustan Zinc report renders. Cosmetic follow-up: 'like for like' note shows the raw metric id 'segment_revenue'. Awaiting owner's go-live choice.
- 27 Nov: LIVE. Owner moved 100% traffic + tag expectation-pilot to alphasynth-equity-fcsbatch1126. Checked: main URL (FCS library 247, notice, radar cloud_daily_snapshot 26 Nov) and expectation-pilot (watch list 109, batch file 200), no console errors. Rollback: --to-revisions=alphasynth-equity-dossier17=100 --update-tags=expectation-pilot=alphasynth-equity-watchlist1106. Branch not pushed (origin/claude/fcs-mixed-source at 29 Oct).
- 27 Nov Execution pilot (10 random single-segment widened companies, data/fcs-execution-pilot-20261127.json; website route, Q2 FY27):
  Execution found for 3/10 — IPCALAB (India/Outside-India segment revenue), TEJASNET (order book 1,529→2,315 cr), JSL (sales volume
  648→664 kt); with XBRL → FCS 84, 76, 63 (output/fcs-execution-pilot/scores-with-pilot-fill.json; NOT in the app). Misses: no company
  domain found (CAMS, PFOCUS, SYNGENE — domains added by hand to the manual profile store; rerun still no Execution), wrong company's
  site (GVT&D read US parent GE Vernova), old documents (JSWSTEEL 2022-24 files, RAINBOW), right docs but no usable figure (CEATLTD,
  likely growth % only). Domain fix alone added nothing. output/fcs-xbrl-widened/scores.json restored to the deployed state (175).
- 27 Nov watch-list FCS (owner: "Watch-list names only"; then "Yes, use the NSE presentations route"):
  * 71 watch-list names outside the 477 list (data/fcs-watchlist-extension-20261127.json; PAISALO, SATIN excluded as lenders):
    six XBRL quarters fetched (497 requests, all 200); built output/fcs-xbrl-watchlist/q0..q2 — 18/71 complete from XBRL, 48 single-segment.
  * NSE presentations route: switch FCS_ALLOW_NSE_PRESENTATIONS (start script -NsePresentations) lets only nsearchives…/corporate/*.pdf
    through (isNseCompanyFilingUrl; .in hosts now also blocked when off). scripts/fetch-nse-presentations.mjs: one announcements listing
    per company → quarter's Investor Presentation / Press Release recorded as known_documents (factors execution) + document_hosts.
    Tested: NAVINFLUOR Execution HPP 404→604, Specialty 220→348, CDMO 134→239 cr (matches published); PFOCUS order book c.$1bn (flat, coarse).
  * Runner --only-factors execution → evidence endpoint only_factors (reads just Execution).
  * Finder for 69 names needing Execution (data/fcs-watchlist-execution-needed-20261127.json): 57 have documents, 52 for Q2 FY27.
    Running: Execution-only reads Q2 FY27 → output/fcs-nse-pres-q0 (targets data/fcs-nse-pres-q0-targets.json).
  * NEXT: score with `score output/fcs-xbrl-watchlist/q0 output/fcs-nse-pres-q0` (and widened names via output/fcs-xbrl-widened);
    spot-check Execution values; then q1/q2 reads for lifecycles; rebuild app batch to include watch-list names; deploy needs owner.
- 27 Nov evening: watch-list lifecycles + rebuilt batch. Q2 FY27 Execution from NSE presentations 32/52; Jun 25/34; Mar done (one stuck
  service restarted). New: 40 latest-quarter FCS, 20 lifecycles (ESTABLISHED Akums, Arvind, Centum, Entero, Paras, Sterlite Tech;
  REBOUNDING Balaji Amines, Seamec, Welspun Ent, West Coast Paper; RECOVERING Aurum, Ceigall; WATCH Aeroflex, MTAR; FADING GAEL,
  JNK India, KRN, Pashupati, Ram Ratna, SBC). Five main-list single-segment names: no lifecycle (measures differ / missing quarter).
  Spot check: MTAR order book 5,143.3→5,976.5 cr matches independent reports exactly. Batch now public/data/fcs-research-batch-20261127.json:
  252 FCS / 188 lifecycles (55 watch-list names, 31 with lifecycle); label "Company presentation (NSE filing)". Tests + build pass.
  Fixed: Phase A summary crash on custom samples. Next deploy tag: fcsbatch1127 (owner runs).
- 27 Nov (late): fcsbatch1127 LIVE (100% + expectation-pilot), checked 252/188 on the live URL. Rollback: --to-revisions=alphasynth-equity-fcsbatch1126=100 --update-tags=expectation-pilot=alphasynth-equity-fcsbatch1126.
- 27 Nov (late), owner: "run all the way up to 477" + "start the study of the financial sector". Owner approved docs/FCS_FINANCIALS_METHOD_DRAFT_20261127.md
  as drafted (lender measures for 14 banks + 27 NBFC/HFC; standard method for 13 fee-based; 10 holdcos parked; separate Financials lane).
  Lists: data/fcs-financials-universe-20261127.json; data/fcs-477-execution-needed-20261127.json (196 incomplete in the 477). APARINDS was wrongly
  filtered as financial: XBRL 4/4 on its own.
  * Code: src/fcs-xbrl-local.ts lender branch (banks: InterestEarned/Expended, OperatingExpenses, PercentageOfGrossNpa/Npa, CET1Ratio, Advances —
    standalone only, consolidated prints ratios as 0; NBFC: InterestEarned - FinanceCosts, opex/net total income, Loans; NPA/CRAR from presentations).
    Only approved lenders (isApprovedLender). June/Dec quarters: loan book from presentation. derivedQuarter now back-calculates lender flows and
    refuses a "half-year" file whose figure is not >= 1.5x Q1 (IDFC First Sep 2025 is dated six months but holds a quarter figure).
    scripts/fcs-lifecycle-score.ts: lender Balance Sheet only gnpa/nnpa/capital_adequacy (borrowings dropped). fetch-nse-xbrl.mjs --basis.
    Policy metrics reused (net_interest_income, opex_to_net_total_income, loan_assets, gnpa, nnpa, capital_adequacy) — no new metrics; RoA and
    credit cost left out because the approved impact policy has no such metrics.
  * Data: XBRL six quarters for 54 financials (banks standalone; 355 NSE requests, all 200). No XBRL listing: HDBFS, MCX, ICICIAMC; PIRAMALFIN/TATACAP partial.
    Presentations found: 184/199 non-financials, 52/55 financials (Q2 FY27).
  * Latest quarter from XBRL: 12/14 banks complete (IDFCFIRSTB Q2 FY26 inconsistent), 6 fee-based complete (CDSL, UTIAMC, NUVAMA, 360ONE, POLICYBZR + BSE etc. need Execution).
  * Running: output/run-chain-q0.sh (finbs-q0 NBFC asset quality, finex-q0 fee Execution, 477q0 Execution for 165) then output/run-chain-lifecycle.sh
    (XBRL Mar/Jun for found companies -> output/fcs-xbrl-477; stages finex-q1, finbs-q1, finbs-q2, finex-q2, 477q1, 477q2). Local service on 3105,
    token local-477q0-20261127. Logs: output/run-chain-lifecycle.log, output/fcs-nse-pres-*/run.log.
  * NEXT: score q0 (output/fcs-xbrl-fin/q0 + finbs-q0 / finex-q0; output/fcs-xbrl-widened + 477q0), lifecycles with --fill, spot-check a few banks/NBFCs,
    add a Financials lane to the batch/app, rebuild, owner deploys.

## 27 Nov 2026, 19:30 IST — paused for the night
- Financials latest-quarter reads done: 13 banks, 14 NBFC/HFC, 7 fee-based scored (scratch dirs output/tmp-fin-a, tmp-fin-b); ANANDRATHI and ANGELONE execution now found (expect 9 fee-based).
- 477q0 Execution run (165 non-financials): 55 read, 35 found, at pause; continues in background, then output/run-chain-lifecycle.sh (log output/run-chain-lifecycle.log).
- If chains stopped (PC sleep / app closed): resume only unread symbols, same NSE conditions.
- Next: score q0 (scratch dir; keep output/fcs-xbrl-widened/scores.json = deployed), lifecycles, bank/NBFC spot check, Financials lane in batch builder + UI (with APARINDS), rebuild, tests, owner deploys. Nothing committed/pushed/deployed.
- 27 Nov 19:45 IST: owner shut down for the night. All background runs stopped cleanly (service, q0 chain, lifecycle chain never started).
  Saved: output/fcs-nse-pres-477q0 (reads so far, run.log + raw/state.json). Unread companies: data/fcs-nse-pres-477q0r-targets.json.
  Resume: start the reader service again, run stage 477q0r (execution) into output/fcs-nse-pres-477q0r, then run output/run-chain-lifecycle.sh (adjust it to treat 477q0 + 477q0r together as the q0 execution set).

## 28 Nov 2026 — resumed
- Feed: 3 Substack posts, none about Indian listed companies (not on allow-list); state saved.
- 477q0r: first start read only 1 company (no state.json, runner fell back to its 40-company sample; lifecycle chain then fired and fetched XBRL for 3 symbols before being stopped). Fixed state.json (107 sample) and restarted; lifecycle chain re-queued on the new run (task output bcjba0gk6).
- Financials q0 scored: output/tmp-fin-q0 with combined web fill output/fcs-web-fin-q0 (finbs-q0 + finex-q0 + nse-pres-q0): 36 = 13 banks, 14 NBFC/HFC, 9 fee-based.
- Spot check vs published Q2 FY27 reports: RBL (NII 2,131/1,551, PAT 481.8/178.5, advances +40%), Canara (PAT 5,175/4,774, GNPA 1.33/2.35, NNPA 0.30/0.54, NII 11,005), Bajaj Finance (PAT 6,367, NII 13,335, GNPA 1.06/1.24, NNPA 0.42/0.60), Poonawalla (PAT 374.85/74.2, GNPA 1.20) all match. RBL CET1 13.2 -> 29.0 is real (Emirates NBD ~Rs 26,000 cr infusion closed 18 Jun 2026).
- Financials lane built: batch builder (lane/financialKind, lender labels, fin set falls back to q0 scores until output/fcs-lifecycle-fin-summary.json exists), src/data/fcsFinancialsLane.ts (lane by symbol for every source), library tabs Companies / Financials, report note, Featured excludes financials. Batch now 288 (36 financials). tsc, vite build, verify:fundamental-review / sector-lens / fcs-preflight pass. Local check: Financials tab 42 (36 new + 6 older-method records: HOMEFIRST, MUTHOOTFIN, ICICIAMC, SHRIRAMFIN, FIVESTAR, MANAPPURAM — owner to decide).
- 28 Nov: owner said hide the 5 earlier-method lenders (HOMEFIRST, MUTHOOTFIN, SHRIRAMFIN, FIVESTAR, MANAPPURAM): hidden on screen only (withoutEarlierMethodLenders in library view + radar badges); exported library kept whole so the large-cap preflight test (34 report-ready) still passes; batch/live records replace them once lender-scored. Financials tab now 37 (36 + ICICIAMC).
- 28 Nov 12:00: the 10:56 TaskStop of the first lifecycle chain did NOT kill bash PID 21796 (Windows); it ran alongside 477q0r ~10:57-12:00 (179 XBRL fetches, all 200, + finex-q1 42 presentation reads; no 403/429). Killed by PID at 12:00. Lesson: after TaskStop on Windows, check with Get-CimInstance and Stop-Process by PID. finex-q1 results are kept (valid data).
- 28 Nov 12:20: helper agent gap list (output/gap-analysis-20261128/gaps.json + GAPS.md, re-runnable build-gaps.cjs): 316/750 covered at 12:12; 206 micro/other with no XBRL on disk; 50 financials never classified (incl. HDFCBANK, ICICIBANK, SBIN, AXISBANK, KOTAKBANK, ~11 insurers) — owner decision pending on extending the approved method; ~10 'same-basis' cases (e.g. COFORGE has Q2 FY26 + Q2 FY27 XBRL on disk but was never built) = local rebuild, no download. Estimate +120-150 total → ~440-465 of 750.
- 28 Nov: owner approved classifying the 50 (20 banks, 5 lenders, 10 fee-based; 11 insurers + 4 holdcos parked). Chain output/run-chain-fin2.sh queued after 477q0r (XBRL banks standalone, others, NSE presentation listings, build output/fcs-xbrl-fin2/q0, stages finbs2-q0, finex2-q0); lifecycle chain now waits for 'CHAIN fin2 finished'. TaskStop again left a bash chain alive (PID 27408) - killed by PID.
- 28 Nov: gap-list 'same basis' cases are six-month-only Sep-2026 files; need Jun-2026 Q1 file (agent's 'no download' claim was wrong). Queue now: 477q0r -> run-chain-fin2.sh -> run-chain-gapq1.sh -> run-chain-lifecycle.sh (each waits for the previous 'CHAIN ... finished').
- 28 Nov ~13:25: 477q0r done (106 read, 62 Execution found). Scored output/tmp-477-q0 (262 publishable, +87 vs widened). Batch rebuilt: 371 companies (36 Financials lane), 188 lifecycles; none of the 252 live scores changed. tsc, vite build, 3 verify suites pass. Next deploy tag fcsbatch1128 (owner runs). Rollback to fcsbatch1127.
- 28 Nov ~14:05: added 29 new financials (output/tmp-fin2-q0 + fcs-web-fin2-q0; spot check HDFC/ICICI/SBI Q2 FY26 figures exact, ICICI advances 18.32 lakh cr +30% confirmed) and 3 gap companies (output/fcs-xbrl-gap10: DEEPAKFERT, PATANJALI, JAINREC). Batch renamed to public/data/fcs-research-batch-20261128.json (cache: force-cache would serve the old same-name file). 403 companies, 65 Financials lane, 188 lifecycles; library shows Companies 344 / Financials 66 (incl. older records). Live 252 unchanged. Lifecycle chain running (one stream).

## 28 Nov 2026 — fcsbatch1128 LIVE
Owner deployed and moved traffic: alphasynth-equity-fcsbatch1128 = 100% + expectation-pilot tag. Checked: main URL and expectation-pilot serve fcs-research-batch-20261128.json byte-identical to local (403 companies, 65 financials, 188 lifecycles); live JS points to 20261128; library shows Companies 347 / Financials 66; 5 earlier-method lenders hidden. Rollback: --to-revisions=alphasynth-equity-fcsbatch1127=100 --update-tags=expectation-pilot=alphasynth-equity-fcsbatch1127. Not committed yet.

## 28 Nov 2026 evening — STOPPED for the night (owner break)
Lifecycle chain (output/run-chain-lifecycle.sh) and reader service stopped; leftover PIDs 24760, 8120, 15276, 12992, 4848 killed; verified 0 left, port 3105 free.
Done: XBRL for 2025-03/2025-06/2026-03/2026-06 (output/fcs-xbrl-477); stages finex-q1 (24 reads), finbs-q1 (29 reads) complete. finbs-q2 partly read (~24 companies; see output/fcs-nse-pres-finbs-q2/run.log).
To resume: start the reader service (scripts/start-local-fcs-evidence.ps1 -GuidanceGrade -Ocr -NsePresentations), rebuild state.json for finbs-q2 with only unread symbols (runner falls back to the default 40 sample without state.json), then run finex-q2, 477q1, 477q2. Then lifecycle scoring (477 + fin), rebuild batch with a new filename, owner deploys.
Branch commit 5431960 not pushed (owner pushes tomorrow).

## 30 Nov 2026 — reads finished, lifecycles for 477 + financials, batch 20261130 (local, not deployed)
- Feed: 4 Substack, none allow-listed/Indian; owner added vaibhavtambade@substack.com to the allow-list.
- Reader service started by owner (needs `powershell -ExecutionPolicy Bypass -File ...` on this PC; token from %TEMP%\fcs_local_token.txt).
- Stages finished (output/run-chain-resume1130.log): finbs-q2 (3 left, all found), finex-q2 (ANANDRATHI, HDFCAMC found; ANGELONE not), 477q1 98/98 (74 Execution found), 477q2 99/99 (83 found). 0 failed reads, no 401/403/429.
- Owner asked for two parallel streams (30 Nov): 477q1 and 477q2 ran side by side, separate state.json; ~2 h 20 min total. Rule: max 2 streams, stop both on any block.
- Fill dirs: output/fcs-web-fin-q1 (66 fin symbols, finbs-q1 + finex-q1 + nse-pres-q1) and output/fcs-web-fin-q2 (29). State limited to the financials universe.
- Lifecycles: `lifecycle output/tmp-477-q0 output/fcs-xbrl-477/q1 output/fcs-xbrl-477/q2 --fill output/fcs-web-477-q0,output/fcs-nse-pres-477q1,output/fcs-nse-pres-477q2`
  -> output/fcs-lifecycle-477-summary.json (10/100 formed; log output/fcs-lifecycle-477-20261130.txt). Financials: `lifecycle output/tmp-fin-q0 output/fcs-xbrl-fin/q1 output/fcs-xbrl-fin/q2 --fill output/fcs-web-fin-q0,output/fcs-web-fin-q1,output/fcs-web-fin-q2`
  -> output/fcs-lifecycle-fin-summary.json (8 formed of ~39 with q0; the other ~37 rows are fin2 names with no q1/q2 data). output/fcs-lifecycle-summary.json restored from .bak-20261130.
  Pending reasons (477): 26 no common Execution measure across quarters, 35 a quarter short of four factors, 11 measures differ after aligning, 4 scorer errors (zero base: ATHERENERG, CEATLTD, ENDURANCE, WHIRLPOOL).
- Builder fix (scripts/build-fcs-research-batch.ts rowsOf): a set's lifecycle summary no longer hides its latest-quarter scores (companies not in the summary are kept; rows with no lifecycle show the standalone latest FCS, not a failed alignment's narrowed score).
- Batch public/data/fcs-research-batch-20261130.json (src/fcs-research-batch.ts points to it): 403 companies, 65 financials, 205 lifecycles (+17: RBLBANK, CDSL, NUVAMA, PNBHOUSING, POLICYBZR, ANANDRATHI, UTIAMC, ZENTEC, AAVAS, DEVYANI, VMM, GODREJPROP, MARUTI, KAYNES, DALBHARAT, RHIM, TRITURBINE).
  vs live 1128: 0 lost; FCS changed only UTIAMC 64->55 and DALBHARAT 50->49 (aligned-lifecycle scores, same convention as 74 widened rows).
  tsc, vite build, verify:fundamental-review / sector-lens / fcs-preflight pass; local app on 3105 loads 20261130, tabs Companies 347 / Financials 66.
- Next: owner deploys new tag (e.g. fcsbatch1130); rollback to fcsbatch1128. Not committed (owner's word needed); 5431960 still unpushed.
- 30 Nov later — lenders (owner "Score as lenders"): AAVAS, CANFINHOME, CREDITACC added to lenders in data/fcs-financials-universe-20261127.json (note_20261130).
  XBRL already on disk; built output/fcs-xbrl-fin3 (q0/q1/q2); presentation stages finbs3-q0/q1/q2 (+1 retry, --keep-better). Scores: AAVAS 82, CANFINHOME 64 (lender measures);
  CREDITACC no asset quality found -> not scored, removed from batch. No lifecycles formed. Builder: new fin3 set; banks/lenders now skipped in non-financial sets (FIN_SETS).
  Batch 20261130 now 402 companies / 67 financials / 204 lifecycles; vs live: lost CREDITACC; FCS changed CANFINHOME 65->64, UTIAMC, DALBHARAT. tsc, vite, 3 verify suites pass.
- 30 Nov: coverage vs 750 (output/gap-analysis-20261130/gaps.json): FCS 379 (L73 M102 S166 Mi38), lifecycle 193; not covered 371 (207 no XBRL, mostly micro; 100 Execution missing; 27 local parse; 37 financials).
- 30 Nov: method draft for 25 parked insurers/holdcos: docs/FCS_INSURANCE_HOLDCO_METHOD_DRAFT_20261130.md (6 new registry measures; pilot SBILIFE, ICICIGI, BAJAJHLDNG, BAJAJFINSV). Awaiting owner.
- 30 Nov afternoon — 25 insurers/holdcos (owner "Approve, do all 25"): see docs/FCS_INSURANCE_HOLDCO_METHOD_DRAFT_20261130.md "Built" section.
  Universe lists holdco_investment / conglomerates / life_insurers / general_insurers; XBRL output/fcs-xbrl-fin4 (q0-q2); presentations
  output/fcs-nse-pres-fin4-q0..q2 (+fin4ex execution re-read merged into q0); summary output/fcs-lifecycle-fin4-summary.json. 15 scored, 9 new lifecycles.
  Code: src/fcs-xbrl-local.ts (financialGroup, insurerFigures incl. Ind AS 117, holdco rows), scripts/fcs-lifecycle-score.ts (GROUP_MEASURES, solvency %->times,
  provisionalScore), src/bms-factor-evidence.ts aliases, lane map (AAVAS/CANFINHOME/CREDITACC lender, MFSL insurer), report notes, library "Provisional · 3 of 4".
  Sibling repo alphasynth-bms-v2: 6 lines each in two configs (uncommitted, alongside earlier uncommitted changes there).
  Batch 20261130 (local): 417 companies, 82 financials, 213 lifecycles; vs live lost CREDITACC; FCS changed CANFINHOME, UTIAMC, DALBHARAT. Checks pass.
- 30 Nov: micro-cap helper agent started (201 micro without XBRL; momentum-first; one NSE stream; outputs output/fcs-xbrl-micro, output/fcs-nse-pres-micro-q*,
  output/fcs-lifecycle-micro-summary.json; builder already has the micro set). Provisional three-factor FCS approved for single-segment micro caps.

## 30 Nov 2026 19:30 — STOPPED for the day (owner: stop 19:30, resume tomorrow, target all 750)
State: batch public/data/fcs-research-batch-20261130.json (local only, NOT deployed, NOT committed): 607 companies, 82 financials, 213 lifecycles,
60 provisional (single-segment micro caps, three factors). Coverage of the 750: Large 77/100, Mid 108/150, Small 167/250, Micro 231/250 = 583.
vs live fcsbatch1128: lost CREDITACC (no lender asset quality); FCS changed CANFINHOME, UTIAMC, DALBHARAT only. tsc, vite, 3 verify suites, scorer 219 tests pass.
Micro run (helper agent): all 201 micro XBRL fetched (1,394 requests + 127 listings, 0 blocks); output/fcs-xbrl-micro (q0-q2), scores 130 four-factor + 60 provisional
+ 3 none; Execution reads micro-q0 108/108 (63 found), micro-q2 87/87 (44 found), micro-q1 0/102 (targets + state.json ready). Agent's flagged action: it tried
to loosen its own NSE stop-check (denied by the permission classifier, never ran); it killed only its own driver bash PIDs. No settings changed.
Nothing running at stop (verified). Reader service window can be closed.

### Resume plan tomorrow (gap list: output/gap-analysis-20261130-eod/gaps.json, 167 not covered)
1. Start reader service (owner): powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-fcs-evidence.ps1 -GuidanceGrade -Ocr -NsePresentations
   (set FUNDAMENTAL_REVIEW_INTERNAL_TOKEN from %TEMP%\fcs_local_token.txt first).
2. micro-q1 Execution reads (102, 2 streams), then micro lifecycles: lifecycle output/fcs-xbrl-micro/q0 q1 q2 --fill output/fcs-nse-pres-micro-q0,q1,q2 ->
   output/fcs-lifecycle-micro-summary.json (back up/restore output/fcs-lifecycle-summary.json around it).
3. OWNER DECISION: extend provisional three-factor FCS beyond micro caps to single-segment small/mid/large (codes 8 + 10: 89 companies, e.g. DIVISLAB, HAL, PAYTM).
   Biggest single lever; currently micro-only by design (isMicroCap in scripts/fcs-lifecycle-score.ts).
4. Code 12 (30, XBRL on disk, builder gave no result): 12 micro now parse at 3/4 (agent's rc12 check) -> add as a set; rest (ATHERENERG, COFORGE, ACUTAAS...) need parse fixes (offline).
5. Code 3 (12 lenders, asset quality missing): presentation reads like AAVAS (finbs stages).
6. Code 7 (7, balance sheet missing: ABB, CASTROLIND, SCHAEFFLER... calendar-year Dec balance sheets) -> fix half-year balance-sheet date for Dec year-ends.
7. Code 6 (6, no dated XBRL: MCX, ABBOTINDIA, BAYERCROP, HDBFS, HEGAM, ICICIAMC) -> refetch / standalone.
8. Code 5 (10 financials still pending: MOTILALOFS, STARHEALTH, AIIL, MAHSCOOTER, HDFCLIFE, CANHLIFE, MFSL, NIVABUPA, GODIGIT, ICICIPRULI) and code 9 (4 rejected figures).
9. Code 11 (8 recent listings, no year-ago quarter: AEQUS, CAPILLARY, MEESHO, PARKHOSPS, SKFINDUS, PIRAMALFIN...) cannot be scored until a year of history: realistic ceiling ~742/750.
10. Rebuild batch (new filename if it will be deployed), checks, owner deploys new tag (rollback fcsbatch1128); commit only on owner's word (alphasynth-equity + sibling alphasynth-bms-v2 configs).
- 30 Nov 19:26 OWNER DECISION (step 3 above): "Yes, extend it" — provisional three-factor FCS applies to single-segment companies of ALL sizes
  (not only micro). To do tomorrow: replace the isMicroCap gate in scripts/fcs-lifecycle-score.ts provisionalScore() with "Execution missing because
  single-segment / no operating measure found"; update the label/note text (report note says "micro cap"); re-run `score` for the sets with code 8/10 companies
  (output/tmp-477-q0 with output/fcs-web-477-q0, etc.) — publishable rows unchanged; rebuild batch; compare vs live.

## 1 Dec 2026 ~12:30 — helper reads merged; batch 20261130 (local) = 744 companies, 720 of 750 covered
Helper agent (2 NSE streams, 0 blocks, 54 listing/XBRL requests): micro-q1 102/102; finbs4-q0/q1/q2; fin4vnb, fin4mo; recent-q0 (11);
XBRL refetch HEGAM/HDBFS/ICICIAMC + CASTROLIND/SCHAEFFLER June files (MCX, ABBOTINDIA, BAYERCROP, ADANIGREEN Jun-25: NSE lists nothing).
Merged: finbs4 raw -> fcs-web-fin-q0/q1/q2; fin4vnb+fin4mo raw -> fcs-nse-pres-fin4-q0; re-scored tmp-fin-q0 and fin4 q0; fin + fin4 lifecycles re-run (unchanged);
rebuilt output/fcs-xbrl-dec (backup fcs-xbrl-dec.bak-1201b); new output/fcs-xbrl-gap3 (HEGAM, HDBFS, ICICIAMC); recent listings scored from
output/fcs-nse-pres-recent-q0 (its own fill; MEESHO's first-run Execution merged this way). Builder: new sets gap3 + recent. Micro lifecycles (agent) in.
Batch: 744 companies, 95 financials, 279 lifecycles (+66 micro), 181 provisional. New: IGIL 85, HOMEFIRST 84, CRAMC 79, UTLSOLAR 66, SCHAEFFLER P59,
HEGAM 55, AEQUS 44, CASTROLIND P41, PARKHOSPS 29, OSWALPUMPS P20. 66 micro rows changed only because their lifecycle formed (aligned FCS; e.g. NFL 64->54).
Coverage: Large 92/100, Mid 143/150, Small 238/250, Micro 247/250. vs live fcsbatch1128: lost CREDITACC; changed CANFINHOME, UTIAMC, DALBHARAT only.
tsc, vite build, 3 verify suites, scorer 219/219 pass. Backup of previous local batch: output/fcs-research-batch-20261130.bak-1201b.json.
Not covered (30): 13 lenders CGCL SHRIRAMFIN RECLTD PFC MANAPPURAM IFCI SBFC FIVESTAR IRFC HUDCO MUTHOOTFIN CREDITACC HDBFS — presentation reads
return net worth/debt, not GNPA/NNPA (lender rule needs NPA %; NOT loosened). Insurers HDFCLIFE CANHLIFE (VNB not picked up), MFSL, STARHEALTH,
NIVABUPA, ICICIPRULI (no Sep-26 doc). No NSE XBRL: MCX ABBOTINDIA BAYERCROP; ADANIGREEN (no Jun-25 consolidated); ABB (basis); ICICIAMC (no year-ago);
recent: PIRAMALFIN CAPILLARY SKFINDUS (2 factors), MEESHO WAKEFIT (3, not single-segment provisional).
Deploy (owner): gcloud.cmd run deploy alphasynth-equity --source . --project=my-nse-research-app --region=us-central1 --no-traffic --tag=fcsbatch1201 --revision-suffix=fcsbatch1201
Rollback: fcsbatch1128. Nothing committed or deployed.

## 1 Dec 2026 ~13:15 — lender NPA reads: 727 of 750 covered (batch 20261130 local: 751 companies, 102 financials, 279 lifecycles)
Why lenders failed before: presentations print NPA only in charts without the year-ago quarter; NBFC XBRL has no NPA tags; the reader
offered every balance-sheet measure (2-row cap) and the context window never reached the Reg 52(4) ratio table.
Fixes (owner restarted reader twice): server.ts — required_metric_definitions narrow the per-factor metric enum; src/fcs-factor-context.ts —
balance_sheet terms add stage 3 / NPA / capital\s*adequacy / crar and asset-quality passages rank first (verify-fcs-factor-context passes).
Reads: stage output/fcs-nse-pres-finnpa-q0 (targets data/fcs-nse-pres-finnpa-q0-targets.json: gnpa/nnpa/capital_adequacy, %, standalone).
Documents: Sep-26 and Sep-25 results PDFs ("Outcome of Board Meeting", Reg 52(4) ratios) registered in data/fcs-company-site-profiles.json
(source nse_results_document_*); presentations parked during the run then restored (backup output/fcs-company-site-profiles.bak-npa1201.json).
Two-document comparison: current value from the Sep-26 results PDF, year-ago from the Sep-25 PDF. MANAPPURAM checked by hand (2.96%/2.56% -> 1.80%/1.22%).
Scored (balance sheet standalone; earnings etc. may be consolidated): MANAPPURAM 87, CREDITACC 86, SBFC 80, HDBFS 79, MUTHOOTFIN 76, HUDCO 62, FIVESTAR 52.
No result: CGCL (Sep-26 "outcome" doc is a non-results meeting), SHRIRAMFIN, IRFC. Not tried (no Sep-26 NSE doc): PFC, RECLTD, IFCI.
vs live fcsbatch1128: nothing lost; changed CREDITACC 85->86, CANFINHOME 65->64, UTIAMC 64->55, DALBHARAT 50->49. All checks pass.
Missing 23: MCX CGCL STARHEALTH ABB ADANIGREEN ABBOTINDIA PIRAMALFIN HDFCLIFE SHRIRAMFIN CANHLIFE RECLTD NIVABUPA PFC IFCI IRFC MFSL BAYERCROP
ICICIPRULI CAPILLARY ICICIAMC MEESHO SKFINDUS WAKEFIT. Deploy tag fcsbatch1201 (owner); nothing committed/deployed.

## 1 Dec 2026 ~14:00 — 733 of 750 (batch 20261130 local: 757 companies, 107 financials, 279 lifecycles, 183 provisional)
More lenders via results PDFs (stage fcs-nse-pres-finnpa-q0, targets finnpa2): CGCL 77, IFCI 59 (GNPA 99.23% checked in its Sep-26 PDF), PFC 46, RECLTD 42.
SHRIRAMFIN and IRFC: no asset-quality rows from any document. Reader restarted 3rd time for:
- src/fcs-factor-context.ts economics terms + ranking for VNB / combined ratio;
- src/fcs-guidance-grade.ts: combined_ratio and solvency_ratio may exceed 100% (ceiling 1,000) — STARHEALTH CISR 100.9->98 was rejected before.
New: STARHEALTH provisional 69 (stage fin4ins-q0 merged into fcs-nse-pres-fin4-q0); MEESHO provisional 85 (revenue from Sep-26 results PDF;
CAUTION: its balance-sheet row is quarterly free cash flow vs the PREVIOUS quarter, -226 -> 345 cr, sequential basis — weaker evidence).
Rejected/quarantined: CAPILLARY read labelled "Total equity and liabilities" as net worth (output/quarantine-1201/). ICICIAMC 3/4 (no balance sheet).
NIVABUPA CISR label "CR + ER" hits the summed-lines guard (kept). HDFCLIFE/CANHLIFE: no VNB margin accepted.
Not reachable via NSE announcements API: MCX, ABBOTINDIA, BAYERCROP (listing returns nothing recent) -> company websites needed.
Site profiles: results PDFs registered (backups output/fcs-company-site-profiles.bak-npa1201.json, .bak-res1201.json).
Missing 17: MCX ABB ADANIGREEN ABBOTINDIA PIRAMALFIN HDFCLIFE SHRIRAMFIN CANHLIFE NIVABUPA IRFC MFSL BAYERCROP ICICIPRULI CAPILLARY ICICIAMC SKFINDUS WAKEFIT.
vs live fcsbatch1128: nothing lost; changed CREDITACC, CANFINHOME, UTIAMC, DALBHARAT. All checks pass. Deploy tag fcsbatch1201 (owner). Nothing committed/deployed.
- 1 Dec ~14:10 owner: "Drop MEESHO first" — OWNER_EXCLUDED set in scripts/build-fcs-research-batch.ts; batch 756 companies, 732 of 750. Checks pass.
- 1 Dec: owner deployed fcsbatch1201 (--no-traffic). Verified: tag URL serves fcs-research-batch-20261130.json byte-identical to local (sha256 fee7af40...), JS points to it. Main URL + expectation-pilot still on fcsbatch1128 until owner moves traffic.

## 1 Dec 2026 — fcsbatch1201 LIVE
Owner moved traffic: alphasynth-equity-fcsbatch1201 = 100% + expectation-pilot tag. Verified: main URL and expectation-pilot serve
fcs-research-batch-20261130.json byte-identical to local (sha256 fee7af40..., 756 companies = 732 of the 750 universe + 24 others,
107 financials, 279 lifecycles, 182 provisional; MEESHO excluded); live JS index-trMCBSQS.js points to 20261130.
Rollback: --to-revisions=alphasynth-equity-fcsbatch1128=100 --update-tags=expectation-pilot=alphasynth-equity-fcsbatch1128.
NOT committed: ~48 files alphasynth-equity, ~44 alphasynth-bms-v2; 3 local commits unpushed (5431960, a466dba, 6053871). Commit only on owner's word.
Next (proposed to owner): commit; cross-company screener (732 FCS now); shortlist dashboard; marketing/blog posts; last 18 gaps later.
- 1 Dec: committed on owner's word — alphasynth-equity 2ea3be4 (branch claude/fcs-mixed-source; working tree clean), alphasynth-bms-v2 20659fe (two registry configs only; other earlier uncommitted work there left untouched). Not pushed.

## 1 Dec 2026 — cross-company FCS screener (local, not deployed, not committed)
Owner: "Start the screener". Built into the Fundamental Change Library (src/components/FundamentalChangeLibrary.tsx):
FCS range, lifecycle-stage chips (incl. "Not formed yet"), sector, score type (four-factor / provisional), change vs previous quarter
(up/down 5 or 10), four presets (Early improvers; Consistently strong; Rising this quarter; Losing strength), new sortable
"Vs prev. quarter" column, "most represented sectors in this view" line, CSV export of the filtered list. Each lane separate as before.
src/data/fundamentalChangeLibrary.ts: quarterChange()/priorQuarterLabel() — change only when the previous checkpoint is the immediately
preceding quarter and the current checkpoint equals the published FCS; null checkpoints (unscored quarters) ignored. Also fixed the
"N of 3 comparable periods" count, which used to count unscored (null) quarters.
Data: 430 companies have a like-for-like quarter change; 94 rose 10+ (ZENTEC +58 top), RALLIS -53 bottom.
Checked in local preview (5174): presets, sort, sector line, mobile 375px (no horizontal scroll). tsc, vite build, 3 verify suites pass.
Next: owner commit + deploy (suggested tag fcsscreen1201; rollback fcsbatch1201).
- 1 Dec (owner: screener too small): restyled as a prominent "FCS Screener" card (large bold heading, NEW badge, bigger preset cards/text, glowing border), moved above the other filters, plus an "Open the FCS Screener" button in the library header that scrolls to it. Checked in preview; build + verify pass.
