# NSE XBRL download list (owner, by hand)

Route chosen by the owner on 26 Nov 2026: you download results XBRL files from NSE by hand; the app reads them
locally and never contacts NSE (NSE's terms bar automated collection; "available for download" content may be downloaded).

## How to download (about 1 minute per file)
1. Open https://www.nseindia.com/companies-listing/corporate-integrated-filing ("Integrated Filing - Financials", Equity tab).
2. Type the company symbol in "Company Name or Symbol". Optionally set "For Quarter Ending".
3. In the row for the quarter you need, check the column "Consolidated / Standalone": take **Consolidated**
   (use Standalone only if the company files no consolidated results; keep one basis for all of a company's files).
4. Click the link in the **XBRL** column and save the .xml file **without renaming it**.
5. Save it in `alphasynth-equity/data/nse-xbrl-manual/<SYMBOL>/` (create the folder with the symbol as its name).

Then tell me, or run `npx tsx scripts/fcs-xbrl-local.ts status` to see what is still needed.
Quarters before 2025 may only be on NSE's older "Financial Results" page; the reader handles both formats.

## What each company needs (6 quarter files: the latest quarter, two earlier quarters, and the same three quarters a year before; 8 for Apollo Tyres, Bharat Forge, PG Electroplast and Chalet, whose December quarter needs the September balance sheet)
Balance sheets come inside the March and September files, so no extra files are needed for them.

| Symbol | Company | Quarter-ending files needed | Today's status (first earlier quarter) |
|---|---|---|---|
| ITC | ITC Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| SIEMENS | Siemens Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| HYUNDAI | Hyundai Motor India Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| VBL | Varun Beverages Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| BPCL | Bharat Petroleum Corporation Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: balance_sheet |
| ADANIPORTS | Adani Ports and Special Economic Zone Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| PERSISTENT | Persistent Systems Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| APOLLOTYRE | Apollo Tyres Limited | Jun 2026, Mar 2026, Dec 2025, Sep 2025, Jun 2025, Mar 2025, Dec 2024, Sep 2024 | done from website |
| BIOCON | Biocon Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| HEROMOTOCO | Hero MotoCorp Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: balance_sheet |
| APLAPOLLO | APL Apollo Tubes Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: execution |
| INDUSTOWER | Indus Towers Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| BHARATFORG | Bharat Forge Limited | Jun 2026, Mar 2026, Dec 2025, Sep 2025, Jun 2025, Mar 2025, Dec 2024, Sep 2024 | website gap: earnings |
| TBOTEK | TBO Tek Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: earnings, balance_sheet |
| CARBORUNIV | Carborundum Universal Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| PGEL | PG Electroplast Limited | Jun 2026, Mar 2026, Dec 2025, Sep 2025, Jun 2025, Mar 2025, Dec 2024, Sep 2024 | done from website |
| ANURAS | Anupam Rasayan India Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: execution |
| CARTRADE | Cartrade Tech Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: balance_sheet |
| CHALET | Chalet Hotels Limited | Jun 2026, Mar 2026, Dec 2025, Sep 2025, Jun 2025, Mar 2025, Dec 2024, Sep 2024 | done from website |
| SARDAEN | Sarda Energy & Minerals Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | done from website |
| HCG | Healthcare Global Enterprises Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: balance_sheet |
| AZAD | Azad Engineering Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: execution, balance_sheet |
| IMFA | Indian Metals & Ferro Alloys Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: earnings, economics, execution |
| ELLEN | Ellenbarrie Industrial Gases Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: balance_sheet |
| SKYGOLD | SKY GOLD AND DIAMONDS LIMITED | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: economics, balance_sheet |
| TIPSMUSIC | Tips Music Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: execution |
| SAKAR | Sakar Healthcare Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: execution, balance_sheet |
| APARINDS | Apar Industries Limited | Sep 2026, Jun 2026, Mar 2026, Sep 2025, Jun 2025, Mar 2025 | website gap: balance_sheet |

**Suggested start (pilot):** 2-3 companies with website gaps, e.g. BPCL, Hero MotoCorp, CarTrade (6 files each = 18 files),
so we can check the figures against the website results before you download the rest (176 files for all 28).

## What the files give (no AI reading)
- Earnings: revenue, profit for the period.
- Economics: EBITDA margin computed from printed figures (revenue, expenses, finance costs, depreciation), labelled "computed".
- Balance Sheet: owners' equity at the half-year balance sheet. Borrowings (two printed lines added) wait for the owner's go-ahead.
- Execution: revenue of each named segment, for segments present in both years. Single-segment companies (no segment table)
  still need volumes or order book from the company's own presentation (website route).
