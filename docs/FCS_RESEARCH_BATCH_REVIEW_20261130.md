# FCS research batch (30 Nov 2026): what changes vs the live app

**Status:** built and checked locally only (`public/data/fcs-research-batch-20261130.json`). Nothing deployed, committed or pushed.
Live today: fcsbatch1128 (403 companies, 65 financials, 188 lifecycles).

## Summary
| | Live (1128) | New (1130) |
|---|---|---|
| Companies | 403 | **402** (CREDITACC removed, see below) |
| Financials lane | 65 | **67** (+AAVAS, CANFINHOME as lenders) |
| Lifecycles | 188 | **204 (+16)** |
| Latest FCS changed | — | 3 (UTIAMC, DALBHARAT; CANFINHOME 65 → 64 on lender measures) |

**Update 30 Nov (owner "Score as lenders"):** AAVAS and CANFINHOME re-scored on the approved lender measures (NII, cost-to-income,
loan book, GNPA/NNPA from presentations): AAVAS FCS 82 (no lifecycle yet: June quarter printed disbursements, not loan book),
CANFINHOME FCS 64 (March quarter one factor short). CREDITACC: asset quality not found in any presentation read (two tries per
quarter), so no lender score; it leaves the batch rather than stay on the wrong method. The table below still lists AAVAS's earlier
non-lender ESTABLISHED lifecycle; that row is gone.

Library tabs unchanged: Companies 347 / Financials 66. Scoring and lifecycle rules unchanged (BMS V2, V2.1).

## The 17 new lifecycles
Quarters are Q4 FY26 > Q1 FY27 > Q2 FY27. "Aligned" = Execution measured the same way in all three quarters and only the
measures all three quarters share were kept (same method as 74 lifecycles already live).

| Company | Lane | Lifecycle | FCS by quarter | Method |
|---|---|---|---|---|
| RBL Bank | Financials | ESTABLISHED | 78 > 86 > 87 | as measured |
| PNB Housing Finance | Financials | ESTABLISHED | 64 > 64 > 65 | aligned (loan book) |
| Aavas Financiers | **Companies (wrong, see below)** | ESTABLISHED | 65 > 83 > 82 | aligned (AUM) |
| CDSL | Financials | BUILDING | 54 > 64 > 85 | as measured |
| Nuvama Wealth | Financials | BUILDING | 52 > 59 > 77 | as measured |
| Zen Technologies | Companies | REBOUNDING | 44 > 26 > 84 | aligned (order book) |
| Godrej Properties | Companies | RECOVERING | 77 > 56 > 57 | aligned (order inflow) |
| Maruti Suzuki | Companies | WATCH | 57 > 55 > 54 | as measured |
| Vishal Mega Mart | Companies | WATCH | 67 > 66 > 64 | aligned (store count) |
| Dalmia Bharat | Companies | WATCH | 70 > 51 > 49 | aligned (sales volume) |
| PB Fintech | Financials | FADING | 77 > 78 > 75 | as measured |
| Anand Rathi Wealth | Financials | FADING | 64 > 65 > 55 | as measured |
| UTI AMC | Financials | FADING | 44 > 76 > 55 | aligned (International segment) |
| Devyani International | Companies | FADING | 67 > 83 > 73 | aligned (store count) |
| Kaynes Technology | Companies | FADING | 57 > 57 > 53 | as measured |
| RHI Magnesita India | Companies | FADING | 26 > 56 > 47 | aligned (sales volume) |
| Triveni Turbine | Companies | FADING | 63 > 52 > 44 | as measured |

Large swings worth a look before publishing: Zen Technologies (26 → 84), RHI Magnesita (26 → 56), UTI AMC (44 → 76 → 55).

## Latest FCS that change
- **UTI AMC 64 → 55** and **Dalmia Bharat 50 → 49.** Both formed a lifecycle only after aligning the quarters, so the latest score
  shown is the aligned one (fewer measures). This is how the 74 aligned lifecycles already live work.
- Builder fix (30 Nov): companies whose lifecycle did *not* form keep their full latest-quarter score (without the fix CREDITACC,
  MAXHEALTH, DMART and JYOTICNC would also have moved) and no company drops out of the batch.

## Issue found: three lenders scored as ordinary companies
| Company | What it is | How it is scored now | Live today? |
|---|---|---|---|
| Aavas Financiers (AAVAS) | Housing finance | Revenue, profit, EBITDA margin, AUM, net worth; now ESTABLISHED | Yes, FCS 82 (no lifecycle) |
| Can Fin Homes (CANFINHOME) | Housing finance | Revenue, profit, EBITDA margin, branch count, net worth | Yes, FCS 65 |
| CreditAccess Grameen (CREDITACC) | Microfinance NBFC | Revenue, profit, EBITDA margin, disbursements, AUM, branches | Yes, FCS 85 |

They are not in `data/fcs-financials-universe-20261127.json`, so they went through the non-financial route. The approved lender method
(net interest income, cost-to-income, loan book, GNPA/NNPA, capital ratio) should apply. Minor: CAMS (registrar, fee-based) is shown under
Companies; its measures are the standard ones, which is right for fee-based, only the tab differs.

## Why most of the 477 set has no lifecycle yet
10 of 100 formed. Of the 90 pending: 35 miss a factor in one earlier quarter, 26 report Execution differently each quarter, 11 still
differ after aligning, 4 hit a zero starting figure (Ather Energy, CEAT, Endurance, Whirlpool). Of the financials, the 29 added on
28 Nov have no Jun/Mar quarter data yet.

## Checks
`tsc --noEmit` clean, `vite build` OK, verify:fundamental-review / sector-lens / fcs-preflight pass. Local app (port 3105) loads the
30 Nov file; library and lifecycle labels render.

## Deploy (owner), when approved
`gcloud.cmd run deploy alphasynth-equity --source . --project=my-nse-research-app --region=us-central1 --no-traffic --tag=fcsbatch1130 --revision-suffix=fcsbatch1130`
Rollback: `--to-revisions=alphasynth-equity-fcsbatch1128=100 --update-tags=expectation-pilot=alphasynth-equity-fcsbatch1128`.
