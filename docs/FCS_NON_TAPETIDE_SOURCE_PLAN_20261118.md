# FCS without Tapetide: NSE/BSE route plan (draft, 18 Nov 2026)

Status: **draft for owner decision. Nothing built or run. No code, deploy or paid call has been made.**

## 1. What Tapetide supplied, and what replaces it

| Tapetide use (code) | Replacement | Difficulty |
|---|---|---|
| Quarterly financials, 8 quarters (`fetchTapetideQuarterlyFinancials`, `fetchTapetideFinancialCandidates`) | NSE/BSE quarterly results: XBRL where filed (`nsearchives.nseindia.com/corporate/ixbrl/`), otherwise the official PDF | Medium for XBRL, high for PDFs |
| Annual balance sheet (`fetchTapetideAnnualBalanceSheet`) | Annual report / audited results from NSE/BSE | Medium |
| Filing discovery (`discoverTapetideFcsSources`) | Existing NSE/BSE discovery (`fcs-firecrawl-discovery.ts`, `fcs-issuer-source-discovery.ts`) | Already built; needs testing |
| Execution documents (`fetchTapetideMarkdown`) | Existing official-document fetch (`fcs-firecrawl-document-fetch.ts`, `official-document-cache.ts`) | Already built; needs testing |

The official path is already in the code. What is missing is proof that it works on a fair sample, and an answer on cost and licence.

## 2. What the October trial showed

- 7 of 10 companies passed the provider check; 3 were incomplete.
- Official PDF checks: **3 corroborated, 2 manual review, 5 not comparable** (period mismatch, unreadable PDF, or the bounded reader limit).
- Sector-specific statements (banks, insurers) need their own schemas. The generic four-field schema failed for AXISBANK.
- The trial recommended a **go for a second phase**, not a replacement, and set the bar for an FCS promise at a larger frozen sample with a predeclared threshold.

## 3. Phased plan

**Phase A: frozen sample (about 40 companies, no paid OCR yet)**
- Pick 40 companies from the current universe, stratified by sector and size. Freeze the list before running.
- For each: find the quarterly XBRL or PDF from NSE/BSE, extract the four factor metrics, and check them against the official original.
- Pass line set before the run (for example, at least 75% of companies with full four-factor evidence). Record failures by cause.
- Cost: no paid calls expected if XBRL covers most. PDF fallbacks may use Firecrawl credits (the code records them) and Gemini (Google billing).

**Phase B: fix the top failure causes**
- Likely causes from the trial: period misalignment, labels not found, bank and insurer statements, scanned PDFs.
- Scanned PDFs can use the existing Document AI OCR path (`FCS_OCR_ENABLED`). The repo's note gives a list price of about **US$1.50 per 1,000 pages**; check the current price before relying on it.

**Phase C: rerun Phase A and decide**
- Only if the frozen sample passes the predeclared line, enable the path for review requests.
- Keep the official-source gate: a green FCS needs an admitted official original, as the trial said.

## 4. Cost and effort (estimates; check before committing)

| Item | Estimate | Note |
|---|---|---|
| Engineering, Phase A + B | About 2–4 weeks of focused work | Depends on how many sector schemas are needed |
| Phase A run | Likely 0 paid calls if XBRL-first | Unknown until tested |
| Firecrawl credits | Unknown | Depends on the plan you hold; the code logs credits used |
| Document AI OCR | About US$1.50 per 1,000 pages | Only for scanned PDFs; capped at 30 pages per document, 2 documents per review |
| Gemini | Unknown | Used to locate tables; billing on the Google account |

## 5. Licence and terms (open)

- **Tapetide:** the repo's trial note says to get written commercial permission before using provider data in a public paid product or redistributing it. Confirm with Tapetide directly. Do not assume the free plan's terms cover public use.
- **NSE and BSE:** check the sites' terms of use before any automated download at scale. Not checked in this draft.
- **Firecrawl and Google:** check each service's terms for commercial use of outputs.

## 6. Decisions needed from the owner

1. Approve Phase A (the 40-company frozen sample) as a bounded piece of work.
2. Set the predeclared pass line for Phase A.
3. Confirm which Firecrawl and Google plans are in use, so credit and OCR costs can be budgeted.
4. Start the Tapetide licence question now, separately from this work.

## 7. What is not in this plan

- No change to live scoring or to the published reports.
- No change to `main`, the beta, or n8n.
- No deploy, and no paid calls, without owner approval.

## 8. Phase A status (18 Nov 2026)

- Owner approved Phase A, confirmed the pass line (24 of 40), and agreed that a financial company is replaced by the next symbol in the same segment reserve list (financials get their own study later). No budget needed; owner has Firecrawl and Google plans.
- Frozen sample: `data/fcs-non-tapetide-phase-a-sample-v1.json` (seed 20261118, 40 companies, reserve order per segment, replacement log).
- Runner built offline and tested against a mock server: `scripts/run-fcs-official-phase-a.mjs` (helpers in `scripts/fcs-phase-a-lib.mjs`, test `npm run verify:fcs-phase-a-runner`).
- `FCS_DISABLE_TAPETIDE=true` switches every Tapetide path off (`src/tapetide-fcs-provider.ts`). The runner also stops at once if any Tapetide activity appears in a response.
- The runner refuses main (`dossier17`) and the live beta, runs one company at a time, defaults to 5 per run, and is resumable. Nothing is scored or published.
- **No live run has been made.** The evidence service must run without Tapetide (locally with the Firecrawl key, Vertex credentials and `FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_URL` set, or an isolated test service). A deploy or service change needs owner approval.
- After the run: spot-check 8 admitted companies against their originals (the runner picks them by seed) before calling the pass line met.

## 9. Phase A baseline stopped at 8 of 40 (owner request, 18 Nov) and diagnosis

Run locally (`scripts/start-local-fcs-evidence.ps1`, Tapetide off). Results kept in `output/fcs-official-phase-a/state.json`:
SHREECEM 0, ITC 1 (economics), SIEMENS 1 (balance sheet), HYUNDAI 0, VBL 0 (rerun after a Gemini 429), ASIANPAINT 0, BPCL 1 (balance sheet), ADANIPORTS 1 (balance sheet). **0 of 8 with all four factors.**

Causes found (checked on the saved diagnostics and one downloaded filing):
1. **NSE structured filings (iXBRL "Integrated Filing — IndAS") print only the current quarter and year-to-date, no prior-year column.** A year-on-year comparison needs two filings a year apart.
2. **Filing selection is by web-search rank, not by quarter.** Governance filings take document slots (ITC 5 of 6, SHREECEM 2 of 6). In 5 of 8 companies the same quarter a year earlier was not retrieved; in HYUNDAI and ADANIPORTS the latest quarter was missing.
3. **Standalone and consolidated results are separate filings** and are not told apart before pairing.
4. **Unit check rejects the iXBRL form of "INR lakh".** The filing says "Description of presentation currency | INR" and "Level of rounding … Lakhs" in separate places; `sourceSupportsFcsUnit(text, "INR lakh")` returns false (VBL earnings rows refused as `current_source_unit_not_verified`). Related risk: the crore check is document-wide, so a "(Rs. in Crore)" heading elsewhere passes "INR crore" for a lakhs table.
5. Gemini rate limit (HTTP 429) is not retried inside the service.

## 10. Fixes built and retested on the same 8 (18 Nov, local, Tapetide off)

Built (uncommitted, all related verify scripts pass, tsc clean): quarter-based NSE filing selection
(`src/fcs-nse-structured-filings.ts`, ranking + one targeted year-ago search), period/basis line for each
structured filing in the model context, NSE split currency/rounding accepted by the unit check, two bare
scales paired (each filing still proves INR + scale; this relaxes an older rule), refill of slots lost to
other issuers' filings (ITC→ITCHOTELS, SIEMENS→Siemens Energy), Gemini 429 retry (`src/vertex-retry.ts`).

Result (`output/fcs-official-phase-a-fix2`): **still 0 of 8 with all four factors**; 4 factors found in all
(SHREECEM earnings, ITC economics, VBL earnings, BPCL balance sheet), the same count as the baseline.
Filing selection and pairing now work (SHREECEM revenue Sep 2025 → Sep 2026 from two filings).

Remaining blockers found:
1. **Execution: 0 rows in all 8.** All 61 documents read were NSE structured filings; none was an investor
   presentation or results PDF, which is where order book, volumes and segments are printed.
2. **Previous filing date:** 9 of 15 rejections are `invalid_previous_document` or
   `previous_publication_date_not_supported_by_document_header`; the model gives no date for the earlier
   filing. The NSE file name carries the filing date and could supply it.
3. Some rows refused for value mismatches or wrong metric choice (correct refusals).
