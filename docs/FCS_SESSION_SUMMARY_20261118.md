# FCS without Tapetide: session summary (17–18 Nov 2026)

*Read this file first in a fresh chat. It summarises the whole discussion, every decision, what was built, the results, and exactly where to resume.*

---

## 1. Starting point

- **Tapetide's free access ended on 18 Nov 2026.**
  - The on-demand FCS (Fundamental Conviction Score: Earnings, Economics, Execution, Balance Sheet) depended on Tapetide for Earnings and Economics.
  - Standing rule: never use a paid Tapetide plan.
- **You asked three things:**
  1. which parts fail now;
  2. what it would take to use NSE filings and company documents instead;
  3. the licence question (Tapetide says business use or publishing needs its Enterprise plan).

## 2. The path we took, step by step

| # | Step | Outcome |
|---|---|---|
| 1 | Diagnosis and plan (`docs/FCS_NON_TAPETIDE_SOURCE_PLAN_20261118.md`) | Approved Phase A: a frozen 40-company sample with pass line **24 of 40**. Financial companies are replaced by the next reserve company and get a separate study later. Runs locally on your PC. |
| 2 | Phase A on the existing strict AI-reading route (Firecrawl + Gemini + exact-match checks), first 8 companies | **0 of 8**. Fixes for NSE web-page pairing, retries and units still gave 0 of 8. |
| 3 | Review of all earlier files, at your request | The strict AI route had failed every time (Oct: 0/5, Solar 0, 0/6). The research-side NSE XBRL route had been accurate. |
| 4 | NSE XBRL proposal (`docs/FCS_NSE_XBRL_ROUTE_PROPOSAL_20261118.md`), **approved (D1–D4)** | D4 check: **NSE's Terms of Use (29/10/2025) prohibit automated collection** and storing or republishing without written permission. **Build stopped.** This also affects the research scripts that fetched NSE automatically. |
| 5 | You asked: why not company websites, possibly via n8n? | Agreed. n8n only orchestrates; it calls the same app engine. Decided to use company investor-relations websites directly. |
| 6 | **Guidance-grade design** (`docs/FCS_COMPANY_FILINGS_TRIAL_DESIGN_20261118.md`), 8-company trial | Your rule: **accept figures that are directionally right; never reject for exact matching.** |
| 7 | Built and ran the trial (after the usage reset) | 0 → 3 of 8 complete. The hand check found Adani's margins taken from the wrong column. |
| 8 | Column fix | First version (assume the third column) broke ITC, so it was replaced by **reading table-header dates**. ITC and Adani now correct. |
| 9 | Execution fixes | **5 of 8 complete**, meeting the trial guide. |
| 10 | 40-company Phase A run | Pass 1: 9 of 40. Fixes, then pass 2. **Stopped by you at 11 of 40 complete.** |
| 11 | Your final direction for the way forward | See section 6. |

## 3. What was built

**Switch:** everything sits behind `FCS_GUIDANCE_GRADE=true`. It's local only, **uncommitted, and not deployed**. Branch: `claude/fcs-mixed-source` in `Documents\Claude-AlphaSynth\alphasynth-equity`.

**Sources: company websites only**
- NSE and BSE hosts are never searched, read or cited.
- **Website finder:** when no domain is on record, a web search keeps only domains matching the company's name or symbol; the best name match wins (apollotyres beats apollohospitals). Aggregators and news sites are excluded.
- **Search** uses both month-year ("September 2026") and fiscal labels ("Q2 FY27").
- **Investor-page scanner** also finds PDF paths kept outside normal links (for example Shree Cement's year selector).
- **Ranking** puts results, presentations and press releases first, and pushes governance papers, forms, tenders, notices and old quarters down.

**Choosing the period**
- Every factor uses the **latest results quarter** (Sep 2026 today).
- If the company's site lacks it, every factor uses the **quarter before** (no mixing).
- The Balance Sheet uses the latest **half-year** balance sheet (your 19 Oct rule).

**Guidance-grade acceptance** (`src/fcs-guidance-grade.ts`)
- **Number present:** within ±2% after lakh, crore or million scaling. Margins: within 0.15 points.
- **Periods:** must make sense, for example a year apart for year-on-year.
- **Big changes:** a change beyond +300% or −90% needs both numbers shown in the document.
- **Margins:** must lie between −100% and 100%.
- **Dates and units:** a missing date line no longer rejects a row, and the AI's stated units are accepted.

**Corrections and safety checks**
- **Same-quarter-last-year column check:** reads the header dates, since companies print columns in different orders (Adani: Sep | Jun | Sep; ITC: Sep | Sep | Jun). The previous-year figure is corrected only when the header is clear and the result looks like the same line item (same sign, within 5×).
- **Volumes:** accepted in any printed unit when both periods use the same one (MMT, million cases, units).
- **"Segment revenue" equal to total revenue** is dropped. It isn't an Execution signal.
- Rows are labelled **"approximate (company filing, AI-read)"**.

**Tests and tools**
- Tests: `npm run verify:fcs-guidance-grade`, plus the updated discovery, ranking and index tests. All pass, and the TypeScript type check is clean.
- Phase A runner: `scripts/run-fcs-official-phase-a.mjs` (resumable).
- Local launcher: `scripts/start-local-fcs-evidence.ps1 -GuidanceGrade`.

## 4. Results

**8-company trial (final):** 5 of 8 complete. ITC, Siemens, Varun Beverages, BPCL and Adani Ports have all four factors. Shree Cement and Hyundai have 3, and Asian Paints has 2.

Hand checks against the filings, direction and size:
- ITC sales ₹19,208 crore → ₹28,152 crore.
- Adani Ports profit margin 28% → 41%; cargo 114 → 118 MMT.
- Varun Beverages 275.3 → 354.4 million cases.

**40-company Phase A (stopped 18 Nov):**

| Status | Count | Companies |
|---|---|---|
| All 4 factors | 11 | ITC, Siemens, VBL, BPCL, Adani Ports, Persistent, Biocon, APL Apollo, Indus Towers, Apar Industries, HCG |
| Partial | 15 | Shree Cement (Execution pending, by your choice), Hyundai, Asian Paints, Apollo Tyres, Hero MotoCorp, TBO Tek, PG Electroplast, CarTrade, Aster DM, Chalet, Azad, Ellenbarrie, Sky Gold, Tips Music, Asian Energy |
| Nothing | 10 | Bharat Forge, Nuvoco, RailTel, RITES, Carborundum, Anant Raj, Anupam Rasayan, Sarda Energy, IMFA, EMS |
| Not yet rerun | 4 | Nelco, Mayur Uniquoters, Saksoft, Sakar |

- Nippon Life AMC is a financial company, so it was replaced by Apar Industries.
- The pass line of 24 was not reached.

**Why the "nothing" companies fail:**
1. **No results file found.** Bharat Forge's lists load with JavaScript. RailTel's links are coded (`download.php?f=<base64>`).
2. **No website found.** Carborundum's site is cumi-murugappa.com, which doesn't contain its name.
3. **Right document, but the AI returned nothing.** This happened with Nuvoco's Q2 FY27 press release.

## 5. Other conclusions from the discussion

- **Website terms:** none of those checked bans automated access the way NSE's does. ITC, Asian Paints and Shree Cement restrict commercial or public use of their site material without permission. That matters for public display, not research. (Not legal advice.)
- **Run-to-run variation:** the same company can differ between runs; Adani's Economics appeared in two runs, not the third. That's fine for guidance.
- **Scaling to more companies:**
  - The fixes are general, so new companies run unattended at about 2–3 minutes each. All 477 would take about 20 hours of machine time.
  - Coverage plateaus, and each new batch shows new website quirks.
  - Spot checks must continue, because each check so far found a new error type.
- **Usage:** the full day stayed well within limits. Usage was checked before finishing each activity.

## 6. Your direction for the way forward (follow only this)

1. **All FCS data comes from company websites only.** No paid data vendors and no paid NSE data during beta.
2. **Execution comes first.** It matters most for predicting future price movement. Earnings, Economics and Balance Sheet also come from company websites.
3. **Build a robust gathering system with a per-company "website quirks" memory.** Proposed file: `data/fcs-company-site-profiles.json`. For each company it records:
   - the domain and results-page URL;
   - how links are hidden (JavaScript, coded links, year selector);
   - file-naming patterns;
   - where volumes or order book appear;
   - broken links.

   Every later run reads it first, to go straight to known pages and patterns.
4. **Then fix the open gaps** (JavaScript pages via Firecrawl rendering, decoding coded links, Nuvoco's empty result) and rerun the incomplete companies.

**Standing rules carried forward:**
- Directionally right is accepted; never reject for exact matching.
- Shree Cement's Execution is pending.
- Financial companies are replaced by the next reserve company.
- Never edit the ChatGPT AlphaSynth folder; never touch main or n8n.
- Nothing is committed, deployed or pushed without your word. You push from PowerShell, and commands are given with `gcloud.cmd`.
- Check usage before finishing any activity. Keep replies plain-language.

## 7. How to resume in a fresh chat

1. Tell Claude: *"Read `docs/FCS_SESSION_SUMMARY_20261118.md` and `docs/CLAUDE_HANDOFF.md`, then build the company website-quirks store and continue Phase A."*
2. Start the local service in PowerShell, from `Documents\Claude-AlphaSynth\alphasynth-equity`, with the runner token set:
   `scripts\start-local-fcs-evidence.ps1 -GuidanceGrade`
3. Continue the run. It only reruns the companies still marked:
   `node scripts/run-fcs-official-phase-a.mjs --base-url http://localhost:3105 --limit 40 --out output/fcs-phase-a-guidance-40`

**Detailed records:**
- `docs/FCS_COMPANY_FILINGS_TRIAL_DESIGN_20261118.md`, sections 1–10;
- `docs/CLAUDE_HANDOFF.md`, the 18 Nov entries;
- `docs/FCS_NSE_XBRL_ROUTE_PROPOSAL_20261118.md`;
- `docs/FCS_NON_TAPETIDE_SOURCE_PLAN_20261118.md`.

**Run outputs:** `output/fcs-company-filings-trial*` and `output/fcs-phase-a-guidance-40` (this folder is gitignored).
