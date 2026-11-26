# Proposal: FCS from NSE XBRL filings, without Tapetide (18 Nov 2026)

*PROPOSAL ONLY. Nothing is built for this yet. Owner approval needed before any work starts.*

## 1. What the earlier files show

**The AI-reading route has failed every time it was tested.** In this route, Firecrawl and Gemini find official PDFs or NSE pages, Gemini reads the numbers, and a checker matches them against the text.

| Date | Test | Full four-factor FCS |
|---|---|---|
| 15–16 Oct | Solar Industries canary | 0 factors admitted |
| 17 Oct | Five-company trial (Shilpa, Aditya, Cupid, Sansera, Sky Gold) | 0 of 5 |
| 21 Oct | First Phase A cohort, before the Tapetide change | 0 of 6 |
| 18 Nov | Phase A, 8 companies, with today's fixes | 0 of 8 |

- **The causes were the same each time:** AI-read figures failed the exact text match; periods, units or dates were mis-associated; and NSE result pages print only one period each.
- **The 16 Oct handoff already named the missing piece:** "deterministic source/table/period association". Tapetide was adopted on 19 Oct to get around it for Earnings and Economics.

**A Tapetide-free route has already worked on the research side**, in the C3 micro-cap study and the Version A watch list, 2–6 Nov:

- **The source is NSE's own results service** (`integrated-filing-results`, `research/XBRL_PROBE_2026-11-03.md`).
  - It lists every quarterly filing since March 2025, both consolidated and standalone.
  - Each entry has the exact period, the real announcement date and a link to the XBRL data file.
  - Plain requests work, NSE's robots.txt allows crawling, and hundreds of polite requests caused no blocks.
- **The XBRL file holds tagged numbers, so no AI reading is needed.** Revenue, other income, expenses, finance costs, depreciation, profit before tax, profit after tax, borrowings (current and non-current), equity, total assets, and **segment revenue per reportable segment** are all tagged. Context names are fixed: OneD is the quarter, FourD the year to date, OneI the balance-sheet date.
- **Accuracy is already measured:**
  - Against Tapetide on 40 companies, sales and net profit match within 0.01–0.04% (median), net worth within 0.01%, and operating margin within 0.34 points.
  - Against company PDFs on 19 companies, there were 0 mismatches.
- **The code exists in Python:** `research/shortlist/scripts/fetch_filings.py`, `research/qualitative/scripts/nse_figures.py` and `research/micro/scripts/parse_xbrl.py`.
- **Known limits:**
  - BSE blocks requests, so BSE-only companies can't be covered.
  - NSE borrowings run below Tapetide's because they exclude leases, but a company's own year-on-year comparison is consistent.
  - Banks, NBFCs and insurers use a different format and are already excluded from FCS.

## 2. Proposed route

Each factor comes straight from tagged NSE filing data. The current quarter is compared with the same quarter a year earlier, on the same basis (consolidated preferred).

| FCS factor | Metric (already in the FCS metric list) | From the XBRL file | AI needed? |
|---|---|---|---|
| Earnings | `revenue`, `pat` | RevenueFromOperations, ProfitLossForPeriod (OneD), this year's filing vs last year's | No |
| Economics | `operating_margin`, `pat_margin` | Operating margin = (revenue − expenses + finance costs + depreciation) ÷ revenue, the formula already checked against Tapetide | No |
| Balance Sheet | `total_debt` and/or `net_worth` (**D2**) | BorrowingsCurrent + BorrowingsNoncurrent, EquityAttributableToOwnersOfParent, at the Sep/Mar balance sheet. June and December quarters use the latest half-year balance sheet, as you decided on 19 Oct. | No |
| Execution | `segment_revenue` | SegmentRevenue for each reportable segment, keeping segments common to all quarters, as you decided on 21 Oct | No, for multi-segment companies |
| Execution, single-segment companies | `order_book`, `sales_volume` | Not in XBRL. Needs the investor presentation (**D3**) | Yes, only here |

- **Lifecycle:** three quarterly pairs come from the same service. The Sep 2026 lifecycle needs the Sep, Jun and Mar quarters of 2026 and 2025, and all six are in the list.
- **Evidence trail:** the XBRL file is the official original. It is archived with its fingerprint (SHA-256), and each value records its tag, period, basis and unit. The report labels these as "from the company's NSE XBRL filing". There's no OCR, no web search and no AI reading for Earnings, Economics or Balance Sheet.
- **What stops being used for these three factors:** Tapetide, Firecrawl search and Gemini. Today's AI-route fixes stay in the code as a backup for Execution from presentations.

## 3. Test plan

1. Port the Python reader to TypeScript in the app and plug it in where Tapetide fed Earnings and Economics. Add tests using saved real filings (SHREECEM, VBL, Gravita).
2. Re-run the frozen 40-company Phase A sample: same seed, pass line of 24 of 40, financial companies replaced as agreed.
3. Report coverage per factor as well as full four-factor results, so we can see whether Execution is the limit.
4. Hand-check 8 companies against their filings, as already locked.

- **Cost:** about 6 NSE requests per company at 2.5-second spacing, so about 15 minutes for 40. That's 0 Tapetide and no Gemini, except Execution for single-segment companies if D3 allows it.
- **Effort:** about 2–3 working days for the reader, the wiring, the tests and the Phase A run. A beta deploy is separate and needs your approval.

## 4. Decisions for the owner

- **D1. Adopt this route** for Earnings, Economics and Balance Sheet, plus Execution for multi-segment companies, and stop patching the AI-reading route for these factors. *My suggestion: accept.* It is the only route that has produced accurate figures without Tapetide.
- **D2. Balance-sheet standard.** On 21 Oct you chose "the company's own printed Total Debt line only, no statement-borrowings fallback". XBRL has borrowings (current plus non-current) and net worth, but no "Total Debt" line.
  - *My suggestion:* use XBRL borrowings as `total_debt`, labelled "borrowings as filed", plus `net_worth`.
  - The 21 Oct rule exists to stop the AI adding up lines itself. Here the figures are the company's own tagged totals, not a model's sum.
- **D3. Execution for single-segment companies** (order book or volumes are only in presentations). Choose one:
  - **(a)** read the latest investor presentation with the existing AI route, Execution only, under the current strict checks; or
  - **(b)** mark Execution "not available from filings" and leave the FCS incomplete.
  - *My suggestion: (a), with (b) as the fallback when the check fails.*
- **D4. NSE terms.** robots.txt allows crawling, but NSE's website terms on automated use have not been read.
  - *My suggestion:* I read the terms page and summarise it before any public use.
  - The data is the companies' own public filings. Tapetide's licence question doesn't apply to this route.

## 5. Today's uncommitted changes

- **Keep:**
  - the Tapetide off-switch (`FCS_DISABLE_TAPETIDE`);
  - the local ADC token fallback;
  - the Gemini rate-limit retry;
  - the Phase A runner and frozen sample;
  - the NSE split-unit acceptance.
- **Park:** the NSE web-page selection and pairing changes and the refill of document slots. They only help the AI route, but are harmless. Commit or drop them on your word.

## 6. Owner approval and D4 result (18 Nov 2026)

- **Owner approved D1–D4** ("Approve all").
- **D4 result:** I read NSE's Terms of Use, "Updated on: 29/10/2025", at https://www.nseindia.com/static/nse-terms-of-use, in the browser. **Building has stopped because of it.**
  - **Automated collection is prohibited.** The terms bar "any systematic or automated data collection activities (including scraping, data mining, data extraction and data harvesting)" on or in relation to the website.
  - **Storing and republishing need permission.** Information or data on the website may not be copied, stored, reproduced, published or distributed "without prior written permission of NSE". Content that is "available for download" is excepted from the bar on aggregating and copying.
  - **NSE claims ownership** of all content on the website except third-party content.
- **Consequence:** an app that automatically lists and downloads NSE filings, and shows figures derived from them, needs NSE's written permission or a data licence. The same applies to the research scripts that already fetched NSE filings automatically (C3 micro-cap loader, shortlist `fetch_filings.py`, `nse_figures.py`).
- **Not legal advice:** whether filings that are the companies' own public disclosures fall under NSE's claim is a legal question for NSE or a lawyer.
- **Status:** nothing built for D1. Waiting for the owner's choice of permission route.

## 7. Recheck (26 Nov 2026, owner request)

- Read https://www.nseindia.com/static/nse-terms-of-use again in the browser (one manual page view, no scraping). Still "Updated on: 29/10/2025"; wording unchanged:
  "User is prohibited to conduct any systematic or automated data collection activities (including scraping, data mining,
  data extraction and data harvesting)", and no copying/storing/republishing "without prior written permission of NSE";
  content "available for download" is excepted only from the aggregate/copy bar.
- So automated collection of NSE XBRL filings is still barred without NSE's written permission or a data licence
  (NSE Data & Analytics). No automated NSE request was made.
- Routes that stay within the terms: (a) ask NSE for written permission / licence; (b) owner downloads the XBRL files
  by hand from NSE (the "available for download" exception) into a local folder and the app parses them locally, with no
  automated NSE requests; (c) keep company websites only (current route). Not legal advice.

## 8. Owner decision (26 Nov 2026, later)

- News check: no reported NSE action against website scraping in the past year; NSE Data's 2022 cease-and-desist notices targeted
  stock-gaming apps using live data; developers report temporary IP blocks for fast scraping.
- The owner chose automated collection of NSE results XBRL for personal research, accepting the risk under the terms as theirs,
  with disclaimers on anything published. Conditions: ≥3 s between requests, owner-started runs, stop on refusal/blocks, no
  circumvention. Fetcher: `scripts/fetch-nse-xbrl.mjs` (saves to data/nse-xbrl-manual/<SYMBOL>/ with NSE file names).
