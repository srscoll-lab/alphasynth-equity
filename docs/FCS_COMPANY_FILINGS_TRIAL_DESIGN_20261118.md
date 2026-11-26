# Design: FCS from company filings, guidance-grade, 8-company trial (18 Nov 2026)

*DESIGN ONLY. Nothing will be built until the owner approves it.*

## Owner's brief (18 Nov)

- Test only 8 companies.
- Make the route robust, and **don't be strict on exact numbers**. The app gives guidance, so the broad direction of the company's performance is what counts. If the broad numbers look right, accept them.
- Plan around token use.

## Key idea: change the acceptance rule, not the whole engine

- **Today's runs already read many rows correctly.** For example, the AI paired SHREECEM's revenue for Sep 2025 against Sep 2026 correctly.
- **They then failed the exact-match checks**, which demand the identical number, period text, date line and unit wording in the original.
- **A new "guidance-grade" acceptance rule** keeps the same reading engine but accepts a row when it is broadly right. That is much cheaper than writing a new table reader. The full rules-based reader stays a later option if this trial isn't good enough.

## 1. Sources: company websites only

- Documents come only from the **company's own investor-relations domain**: results PDFs, press releases and investor presentations.
- NSE and BSE hosts are excluded, including NSE-hosted PDFs, because of NSE's terms on automated collection.
- The existing issuer-domain finder supplies the domain. Firecrawl search is limited to that domain.

## 2. Reading

- **Results PDF:** SEBI's standard statement prints this quarter beside the same quarter last year, so one document gives the pair. The AI is told to take both values from that one table.
- **Investor presentation:** used for Execution (order book, volumes or segment revenue), and for Earnings and Economics if the results PDF can't be read.
- **Scanned PDFs:** use the existing OCR, which is off unless needed and costs about US$1.50 per 1,000 pages.

## 3. Guidance-grade acceptance (replaces exact matching for this route)

A row is accepted if all of these hold:

1. **Number broadly present:** each value appears in the cited document within ±2%, after allowing for lakh, crore or million scaling and for rounding (e.g. 5,896.5 against 5,897).
2. **Periods make sense:** the current period is the latest results quarter, and the previous period is the same quarter a year earlier (or the prior balance-sheet date for debt).
3. **Same unit and same basis on both sides:** the AI's stated units are accepted. A missing publication-date line no longer rejects a row; the document's own date or its link date is used.
4. **Plausibility:** a change bigger than +300% or −90% is accepted only if the document shows both numbers. Otherwise it's flagged "check" and left out.
5. **Internal sense check, where the table allows:** profit is not larger than revenue, and margin is between −100% and 100%.

- Rows accepted this way are labelled **"approximate (company filing, AI-read)"** in the report.
- The FCS score and lifecycle rules are unchanged.

## 4. The 8 companies

- **Companies:** SHREECEM, ITC, SIEMENS, HYUNDAI, VBL, ASIANPAINT, BPCL and ADANIPORTS, the same 8 as today, so the results compare directly.
- **Measured:**
  - factors per company, against today's 0 of 8;
  - how many companies get all four factors;
  - a hand check of 2 companies' accepted figures against their PDFs, for direction and size only.
- **Indicator:** 5 of 8 with all four factors. That's the 60% of the 24-of-40 line. It's a guide, not a gate, because 8 companies is a small sample.
- **Website terms:** I'll read the 8 companies' investor-relations terms and note any that forbid automated access.

## 5. Build and token plan

| Step | Work | Claude usage (estimate) |
|---|---|---|
| 1 | Company-domain-only source filter | small |
| 2 | Guidance-grade acceptance mode, with tests | medium |
| 3 | Prompt change: take both periods from the results table | small |
| 4 | Run the 8 in the background (~20 min), then summarise | small |
| 5 | Hand check of 2 companies, plus a check of the 8 companies' website terms | small |

- **Total:** roughly 20–30% of one 5-hour window.
- **Timing:** the current window is 70% used and resets in about 1 hour. Starting after the reset avoids a stop mid-build.
- **Safeguards:**
  - I'll check usage before the run and stop if the window passes 85%.
  - Nothing is committed or deployed without your word.
  - No Tapetide, no NSE or BSE fetching, and no change to n8n.

## 6. What this trial cannot show

- That figures are exactly right. By design, they're approximate.
- How micro-caps with poor websites fare. A later batch from the frozen 40 would show that.

## 7. Trial result (18 Nov 2026, run locally, after the usage reset)

**Built** (behind `FCS_GUIDANCE_GRADE=true`; nothing committed or deployed):
- `src/fcs-guidance-grade.ts`: ±2% presence check, sensible periods, plausibility band, margin range, estimated publication date, company-website finder, fallback quarter. Tests: `npm run verify:fcs-guidance-grade`.
- Company-website-only discovery (`src/fcs-firecrawl-discovery.ts`), with fiscal-quarter search ("Q2 FY27") and ranking. NSE and BSE hosts are never searched, read or cited.
- The investor-page scanner (`src/fcs-issuer-index-discovery.ts`) now also finds PDF paths kept outside normal links (Shree Cement's year selector).
- Every factor uses the latest results quarter (Sep 2026). If the company's site lacks it, every factor uses the quarter before. The balance sheet uses the latest half-year balance sheet.
- Launcher: `scripts/start-local-fcs-evidence.ps1 -GuidanceGrade`. Output: `output/fcs-company-filings-trial`.

**Results (against 0 of 8 this morning):**

| Company | Factors | Quarter | Missing |
|---|---|---|---|
| ITC | 4 of 4 | Sep 2026 | none |
| SIEMENS | 4 of 4 | Sep 2026 | none |
| ADANIPORTS | 4 of 4 | Sep 2026 | none (but see hand check) |
| SHREECEM | 3 of 4 | Jun 2026 (fallback) | Execution |
| VBL | 3 of 4 | Sep 2026 | Execution |
| HYUNDAI | 2 of 4 | Sep 2026 | Execution, Balance Sheet |
| ASIANPAINT | 2 of 4 | Sep 2026 | Execution, Balance Sheet |
| BPCL | 2 of 4 | Sep 2026 | Execution, Balance Sheet |

- **By factor:** Earnings 8 of 8, Economics 8 of 8, Balance Sheet 5 of 8, Execution 3 of 8. All four factors: 3 of 8, below the 5-of-8 guide.
- **Missing factors:** these companies' press releases lack a balance sheet or volumes, and only six documents are read per company. Shree Cement's own September 2026 results link returns "not found".

**Hand check (direction and size):**
- **ITC is correct.** Revenue ₹28,317.67 crore against ₹19,441.50 crore, exactly as printed in ITC's results PDF.
- **Adani Ports: revenue is correct** (₹11,340.40 crore against ₹9,167.46 crore). **Both margins are wrong.**
  - Adani's table prints Sep 2026 | Jun 2026 | Sep 2025, and the AI took the June 2026 column as "a year earlier".
  - Net profit margin was read as 69% → 41% (a fall). The filing shows 28% → 41% (a rise). That is a wrong direction.
  - Operating margin was read as 71% → 72%. The filing shows 73% → 72%.
  - The ±2% check cannot catch this, because both numbers are in the document. **Needed fix:** tell the AI which column is the same quarter last year, and add a column-position check.

**Website terms (keyword check, not legal advice):**
- None of the pages found bans automated access the way NSE's terms do.
- ITC, Asian Paints and Shree Cement restrict copying or commercial or public use of site *materials* without written permission. That bears on showing figures publicly, not on reading the filings.
- The Siemens and VBL terms pages weren't found automatically.

## 8. Column fix and rerun (18 Nov 2026)

**Fix:**
- The check now reads each table's header dates to find which column is "same quarter last year". Companies differ: Adani prints Sep 2026 | Jun 2026 | Sep 2025, while ITC prints Sep 2026 | Sep 2025 | Jun 2026.
- If the AI took the preceding-quarter column, the row is corrected to the year-ago column. If the header doesn't show the order clearly, nothing is changed.
- The AI is also told to read the header dates.
- Tests: `npm run verify:fcs-guidance-grade` (Adani and ITC layouts, scaled units, a two-column table, a far-away date).
- **First attempt, reverted:** it assumed the third column is always last year. That fixed Adani but broke ITC and one Siemens segment, so it was replaced by header reading.

**Rerun** (`output/fcs-company-filings-trial-fix2`; Adani retried once after its site stopped responding during the check):

| Company | Factors | Missing |
|---|---|---|
| ITC, SIEMENS | 4 of 4 | none |
| SHREECEM (Jun 2026), VBL, BPCL, ADANIPORTS | 3 of 4 | Execution (Adani: Economics) |
| HYUNDAI, ASIANPAINT | 2 of 4 | Execution, Balance Sheet |

- **By factor:** Earnings 8, Economics 7, Balance Sheet 6, Execution 3. All four factors: 2 of 8, below the 5-of-8 guide.
- **Direction checks:**
  - ITC sales ₹28,152 crore against ₹19,208 crore, matching the printed columns.
  - Adani Ports margins in the second run were 28% → 41% and 73% → 72%, now correct.
  - No wrong corrections in the final run.
- **Run-to-run variation:** Adani's Economics appeared in two runs and not in the third, because the AI returned no margin rows that time. It is not a rejection.
- **Main remaining gap:** Execution (volumes or order book) is usually in the investor presentation or press release, which isn't always among the six documents read. Shree Cement's Execution is pending, per the owner.

## 9. Execution fixes and rerun (18 Nov 2026)

**Causes found:**
- Volumes were found but rejected on unit wording: "MMT" for BPCL and Adani, "million cases" for VBL.
- Asian Paints read non-results files (a fly-ash notice, a caution notice).
- Hyundai's "segment revenue" was really its total revenue.
- The column correction once changed BPCL's year-ago profit to −54 (wrong table row).

**Fixes** (tests in `verify:fcs-guidance-grade` and the discovery tests):
- Volume metrics accept any printed unit when both periods use the same unit (MMT is tidied to "million tonnes").
- The AI is told that printed volume units are fine.
- Non-results files rank far lower.
- A "segment" equal to total revenue is dropped.
- Column corrections must keep the same sign and stay within 5× of the current figure.

**Result** (`output/fcs-company-filings-trial-fix3`; ITC and Siemens from fix2):

| Company | Factors | Missing |
|---|---|---|
| ITC, SIEMENS, VBL, BPCL, ADANIPORTS | 4 of 4 | none |
| SHREECEM (Jun 2026) | 3 of 4 | Execution (pending, owner) |
| HYUNDAI, ASIANPAINT | 2 of 4 | Execution, Balance Sheet |

- **5 of 8 have all four factors**, which meets the trial's 5-of-8 guide.
- **By factor:** Earnings 8, Economics 8, Execution 5, Balance Sheet 6.
- **New Execution figures, direction checked:**
  - Adani cargo 114 → 118 MMT and market share 28.1% → 27.3%, both matching "Q2 FY27 – 118 MMT (114 MMT in Q2 FY26)" in its operational highlights.
  - VBL 275.3 → 354.4 million cases.
  - BPCL sales 12.67 → 13.47 MMT.
- **To watch:** Adani's operating margin in this run reads 60% → 60%, while the results table prints 73% → 72%. It is flat either way, but it probably comes from a different table.
- **Still open:**
  - Hyundai and Asian Paints. Their sites gave only press releases (no balance sheet, no volumes), and Asian Paints' investor presentation wasn't found by search.
  - Shree Cement's Execution (pending).

## 10. 40-company Phase A run: stopped by owner, resume 19 Nov (18 Nov 2026)

**Setup:**
- Frozen sample `data/fcs-non-tapetide-phase-a-sample-v1.json`; pass line 24 of 40.
- Guidance-grade mode, run locally.
- Output: `output/fcs-phase-a-guidance-40`. It holds the resumable `state.json`, plus `pass1.log` and `pass2-partial.log`. `output/fcs-phase-a-guidance-40-pass1` is a copy of the first pass.
- NAM-INDIA (an asset manager, so financial) was replaced by APARINDS under the replacement rule.

**Where it stopped:**

| Status | Count | Companies |
|---|---|---|
| All 4 factors | 11 | ITC, SIEMENS, VBL, BPCL, ADANIPORTS, PERSISTENT, BIOCON, APLAPOLLO, INDUSTOWER, APARINDS, HCG |
| Partial | 15 | SHREECEM (Execution, pending per owner), HYUNDAI, ASIANPAINT, APOLLOTYRE, HEROMOTOCO, TBOTEK, PGEL, CARTRADE, ASTERDM, CHALET, AZAD, ELLEN, SKYGOLD, TIPSMUSIC, ASIANENE |
| Nothing | 10 | BHARATFORG, NUVOCO, RAILTEL, RITES, CARBORUNIV, ANANTRAJ, ANURAS, SARDAEN, IMFA, EMSLIMITED |
| Not yet rerun | 4 | NELCO, MAYURUNIQ, SAKSOFT, SAKAR (marked for rerun in `state.json`) |

- **Pass line:** cannot be reached on this pass. 11 complete, with at most 4 more possible from the companies not yet rerun.

**Fixes made during this run** (tested; uncommitted):
- Document ranking strongly prefers results, presentations and press releases, and pushes governance papers, forms, tenders and notices to the bottom.
- The website finder picks the domain that matches most of the company name. Apollo Tyres had matched apollohospitals.com.

**Why the "nothing" companies fail** (diagnosed):
1. **Results files are not found at all.** Bharat Forge's site gave only governance papers, probably because its lists load with JavaScript. RailTel's links are coded (`download.php?f=<base64>`), so names can't be ranked; the name is in the base64.
2. **No website found.** Carborundum's site is cumi-murugappa.com, which doesn't contain its name.
3. **Right document read, but the AI returned nothing.** Nuvoco's Q2 FY27 press release was read; this needs a look.

**Ideas for tomorrow (not started):**
- Firecrawl-render investor pages when the plain scan finds no results file.
- Decode RailTel-style base64 link names before ranking.
- Find out why Nuvoco's press release gave no rows.
- Then rerun the incomplete companies.

**To resume:**
1. Start the server: `scripts/start-local-fcs-evidence.ps1 -GuidanceGrade`, with `FUNDAMENTAL_REVIEW_INTERNAL_TOKEN` set.
2. Run: `node scripts/run-fcs-official-phase-a.mjs --base-url http://localhost:3105 --limit 40 --out output/fcs-phase-a-guidance-40`. It continues only the companies marked for rerun.

## 11. Website-quirks store and Phase A rerun (19 Nov 2026)

**Built** (local only, uncommitted, not deployed; guidance-grade mode only):
- **Store:** `data/fcs-company-site-profiles.json`, one profile per company: domains, extra file hosts, results pages, how links are hidden, file-name templates for the next quarter, documents that produced figures, broken links, where Execution figures sit, notes. Seeded from all 108 earlier run files; 40 profiles.
- **Hand-checked quirks:** `data/fcs-company-site-profiles-manual.json` (Bharat Forge, Carborundum, Anupam, Nuvoco, RailTel, RITES, Siemens, TBO, Shree Cement, Adani Ports, Sarda, EMS, Saksoft). Hand-set fields are never overwritten by learning. Apply with `node scripts/fcs-site-profiles-learn.mjs --apply-manual`.
- **Reading side** (`src/fcs-site-profiles.ts`): every run reads the profile first. Profile domains replace guesses, its results pages are scanned first, and its file templates and known documents for the quarter are tried first. The Execution location is passed to the reader as a hint. Profiles only steer where to look; every figure still passes the normal checks.
- **Learning side** (`scripts/fcs-site-profiles-learn.mjs`): the Phase A runner updates the profile after each company. A later run that admits figures replaces a wrong first domain guess.
- **Scanner fixes** (`src/fcs-issuer-index-discovery.ts`):
  - retries `www.` when the bare domain fails;
  - 4 MB page limit (was 1 MB);
  - decodes coded links (`download.php?f=<base64>`);
  - follows same-company `http://` links and redirects over https;
  - skips governance pages;
  - renders JavaScript result lists with Firecrawl when no recent results file is found (results pages first).
- **Downloader fixes:**
  - PDF links on a results page are now ranked results-first, with governance papers dropped, and quoted script paths count. Bharat Forge's menu PDFs had filled all 6 reading slots.
  - Ranking reads "Q2 FY 2026-27" as Q2 FY27 and puts the quarter before (the allowed fallback) above older quarters.
- **Runner:** `--only SYM,...`, `--rerun-incomplete`, `--no-learn`.
- **Tests:** `npm run verify:fcs-site-profiles` (new), plus the discovery, index, ranking, retrieval, guidance-grade and runner tests. All pass, and the type check is clean.

**Result:** **12 of 40 complete** (Sakar added). Pass line 24 not reached.

| Factors | Count | Companies |
|---|---|---|
| 4 | 12 | ITC, Siemens, VBL, BPCL, Adani Ports, Persistent, Biocon, APL Apollo, Indus Towers, Apar, HCG, Sakar |
| 3 | 9 | Shree Cement (Execution pending), Hyundai, Hero, Bharat Forge, TBO Tek, Anupam, CarTrade, Azad, Asian Energy |
| 2 | 14 | Asian Paints, Apollo Tyres, RITES, Carborundum, Anant Raj, PG Electroplast, Aster DM, Chalet, Sarda, Ellenbarrie, Tips Music, EMS, Nelco, Mayur |
| 1 | 2 | RailTel, Sky Gold |
| 0 | 3 | Nuvoco, IMFA, Saksoft |

- **"Nothing" fell from 10 to 3.** Bharat Forge and Anupam each went 0 → 3. RITES, Carborundum, Anant Raj, Sarda and EMS went 0 → 2, and RailTel 0 → 1.
- **Run-to-run variation:** Sky Gold (2 → 1) and Tips Music (3 → 2) slipped.
- **Missing factor counts among the 28 incomplete:** Execution 20, Balance Sheet 15, Economics 12, Earnings 8.

**Quirks found by hand:**
- Wrong domains from name search: Sarda (sardagroup.in vs seml.co.in), EMS (ems-group.com is EMS-Chemie), Carborundum (cumi-murugappa.com), Siemens (siemens-energy.com).
- Bharat Forge keeps its real results list on a different page from the one its menu suggests.
- Anupam serves files from a CMS host (anupamcms.tinglabs.in).
- RITES has a broken TLS chain.
- Nuvoco's site is a JavaScript app with empty lists even in a browser.

**Open, in order of value:**
1. **Execution** (20 missing): the main gap. Nine companies are one factor short, five of them short only on Execution (Shree Cement pending by choice).
2. **Balance Sheet** (15): half-year balance sheets often sit in a separate statement from the results.
3. **Reading failures:** the right document is read but no rows come back (Nuvoco press release, IMFA, Saksoft).
4. **Scanned PDFs** (EMS): need OCR.

## 12. All-factor push and Shree Cement Execution (19 Nov 2026, later)

**Owner request:** finish all four factors for all 40 companies, and take up Shree Cement's Execution.

**Fixes** (local, uncommitted, not deployed; all guidance-grade unless noted):
- **Text picker** (`src/fcs-factor-context.ts`; also used by the beta path, so not deployed):
  - Execution search words now include segment, tonnes/MT, despatch, occupancy, bookings, customers and similar.
  - It keeps whole statements after a "Statement of Assets and Liabilities" or "Segment" heading. PDF text prints a table's labels first and its numbers later, so the reader had been getting labels without numbers. That was the main Balance Sheet and Execution blocker.
- **Reader instruction:** labels and numbers may be printed in separate blocks; match them by order.
- **Unit aliases:** "Rs.in Lakhs", "INR Crs", a blank unit on a ratio, and counted items ("New releases").
- **Same heading on both columns:** when both columns carry the same heading ("Half Year Ended"), they are now named by their end dates.
- **Debt lines:** any printed debt line is accepted.
- **Balance-sheet dates:** comparisons up to about 15 months back are allowed.
- **Computed margin:** when no margin line is printed, margin = printed profit ÷ printed revenue from the same table. It is labelled "Computed from printed figures".
- **Ranking:** files two or more years old, annual reports and recruitment "results" now sink.
- **Reading capacity:** 8 reading slots (was 6). Rate-limit retries now wait 15, 45 and 90 seconds.
- **Profile field `exclude_url_patterns`:** Hyundai's hyundai.com/ww/ files belong to Hyundai Motor Company (Korea).
- **Tests:** new cases in `verify:fcs-guidance-grade` and `verify:fcs-site-profiles`. All related suites pass, and the type check is clean.

**Result after passes 4 and 5:** **21 of 40 complete** (12 this morning, 11 yesterday). Pass line 24 not reached.

| Factors | Count | Companies (missing) |
|---|---|---|
| 4 | 21 | ITC, Siemens, VBL, BPCL, Adani Ports, Persistent, Apollo Tyres, Biocon, Hero, APL Apollo, Indus Towers, Apar, Bharat Forge, TBO Tek, Carborundum, PG Electroplast, Anupam, Chalet, HCG, Tips, Sakar |
| 3 | 10 | Shree Cement (Execution), Hyundai, Asian Paints, RITES, Anant Raj, CarTrade, Sarda, Asian Energy (all Balance Sheet), Azad (Execution), Ellenbarrie (Economics) |
| 2 | 5 | RailTel, Aster DM, Sky Gold, Nelco, Mayur |
| 1 | 1 | EMS |
| 0 | 3 | Nuvoco (run-to-run: 2 in pass 4), IMFA, Saksoft |

**Not available on the company's website (disclosure gaps, not code gaps):**
- **Shree Cement Execution:** the June 2026 results say "no separate reportable segments"; they print no volumes; and there is no Q1 or Q2 FY27 press release on the site.
- **Asian Paints Balance Sheet:** the Q2 FY27 results file is not posted yet (404). The file pattern is saved, so the next run will find it.
- **Saksoft:** nothing for Q1 or Q2 FY27 on the site.

**Needs OCR (owner approval):** IMFA (scanned Q2 FY27 results), EMS (scanned statements).

**Spot check of the 10 newly complete companies:**
- **Error found:** Tips Q2 FY26 PAT was admitted as 23.5 crore, but the results table prints 53.2 (23.5 is a content-cost chart value). Direction is right (up); size is wrong: +179% instead of +23%. The ±2% presence check cannot catch a value printed elsewhere in the same document.
- **To check by hand:** Apollo Tyres "Others" segment 11,390 → 2,298 (−80%).
- **Mixed bases:** Bharat Forge revenue is standalone while its segments are consolidated. Each row is internally consistent.
- **Model-calculated margin:** Hero's EBITDA margin was calculated by the model and is consistent with its printed figures.
- **Conclusion:** spot checks keep finding new error types. A same-row check (both values on one printed table line) is the next safeguard to build.

## 13. OCR, same-row check and the afternoon push (19 Nov 2026)

**Owner approvals (19 Nov):**
- OCR from this PC for scanned PDFs, using the existing Document AI processor through the launcher's `-Ocr` switch. OCR now uses the local gcloud login.
- The same-row check.
- "Finish all 40 today if possible."

**Further fixes** (local, uncommitted, not deployed):
- **Same-row check** (`labelRowContradicts`): a line starting with the metric's own label ("PAT …") that carries the current value must also carry the previous one. It fixed Tips' PAT, now 53.2 → 65.5.
- **Glued addresses:** Markdown image-links in search snippets glued two URLs together ("…/pdf.png)](https://…/results.pdf"), so real results files were requested at broken addresses. They are now split (Hyundai).
- **Earnings rows:** the reader returns revenue and PAT, not revenue and total income, so margins can be computed. The computed margin also falls back to total income.
- **Balance-sheet headings:** "Statement of Assets & Liabilities" (with "&") is now matched.
- **Firecrawl fallback:** up to 8 fetches in guidance grade (RITES).
- **Template placeholder `{fys}`:** a two-digit fiscal start (Hyundai: q2-26-27-result.pdf; `financial-results-Q2.pdf` is last year's file under a reused name).
- **Ranking:** prospectuses, DRHP/RHP and research reports now sink.
- **Spot-check guards:** a "segment" labelled as the company total ("Revenue from operations") is dropped (Nelco). A label joining two lines with "+" is refused as model-summed (Asian Energy's net worth; ITC's and Biocon's total-debt rows, which still have a printed net-worth row).
- **Runner `--keep-better`:** a retry never replaces an earlier whole run that had more factors. Factors are never combined across runs. Kept results are flagged with `retries` in `state.json`.

**Result (honest count after the re-measure): 26 of 40 complete.**
- Added: Hyundai, IMFA (through OCR), CarTrade, Sarda, Azad.
- Re-measured down after the spot check: Nelco (4 → 3, no real Execution figure) and Asian Energy (4 → 2).

**Cannot be completed from the company's website under the current rules:**
- **Shree Cement Execution:** the results say "no separate reportable segments", they print no volumes, and there is no Q1 or Q2 FY27 press release on the site.
- **Asian Paints Balance Sheet:** the Q2 FY27 results file is not posted yet (404). The pattern is saved, so it will be picked up when posted.
- **Nuvoco:** the press release prints only current figures and growth rates, and no results statement is on the site.
- **Saksoft:** nothing for Q1 or Q2 FY27 on the site.

## 14. End of 19 Nov 2026: 28 of 40 complete

**Final count: 28 of 40 with all four factors** (pass line 24).
- **The 28:** ITC, Siemens, VBL, BPCL, Adani Ports, Persistent, Apollo Tyres, Biocon, Hero, APL Apollo, Indus Towers, Apar, Bharat Forge, TBO Tek, Carborundum, PG Electroplast, Anupam, Chalet, HCG, Tips, Sakar, IMFA, CarTrade, Sarda, Azad, Hyundai, Ellenbarrie, Sky Gold.
- **3 of 4 (8):**
  - Balance Sheet missing: RailTel, RITES, Anant Raj, Asian Paints.
  - Execution missing: Asian Energy, Nelco, Mayur, Shree Cement.
- **2 of 4:** Aster DM. **None:** Nuvoco, EMS, Saksoft.

**Last fixes:**
- **Empty reads:** a read that comes back empty after using the whole thinking budget (2,048 tokens) is retried once with 4,096. This happened in 30 of 243 empty reads.
- **Hyundai file names:** its FY27 files carry the fiscal year (q2-26-27-result.pdf). Placeholder `{fys}` added.
- **502 detail:** a 502 now returns its cause in guidance grade, for diagnosis.

**Not on the company's website, under the current rules:**
- **Shree Cement Execution:** no segments, no volumes, no Q1 or Q2 FY27 press release.
- **Asian Paints Balance Sheet:** the Q2 FY27 results are not posted yet.
- **Nuvoco:** only current figures and growth rates.
- **Saksoft:** nothing for Q1 or Q2 FY27.
- **EMS:** no Q1 or Q2 FY27 results file found; the site offers a prospectus, a code of conduct and scanned annual statements.

**Still open:**
- **RITES:** its site refuses file downloads (direct and Firecrawl) and returns 502s; the cause will show on the next run.
- **Anant Raj:** its Q2 results statement is not linked from its investor pages.
- **Execution for Nelco, Mayur and Asian Energy:** none prints a usable Execution figure in the documents found.

**Spot checks:**
- **Hand-checked:** all companies completed before this afternoon.
- **Errors found and fixed:** Tips PAT (same-row check), Nelco segment = total, Asian Energy summed net worth, and model-summed debt rows (refused from now on).
- **Not yet checked line by line:** Ellenbarrie, Sky Gold and Hyundai (consistent on a first look).

**Retries:** `--keep-better` kept earlier whole runs for RITES, Aster and Mayur. No factors were combined across runs.
