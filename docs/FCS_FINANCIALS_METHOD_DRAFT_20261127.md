# FCS for financial companies — draft method (27 Nov 2026, for owner approval)

Owner, 27 Nov 2026: "It is now time to start the study of the financial sector as well … add that to the numbers."

## Why financials were left out
The standard FCS measures do not fit lenders. For a bank or NBFC, "revenue" is mostly interest income, EBITDA margin has no meaning,
debt is the raw material rather than a risk, and the real risks (bad loans, capital) do not appear in the standard Balance Sheet factor.

## Proposal: same engine, financial measures
Same four factors, same weights (27.8 / 27.8 / 27.8 / 16.7), same scoring formula, same all-four-factors gate, same lifecycle rules (V2.1).
Only the *measures* inside each factor change. Scores are shown in a separate **Financials** lane, never ranked against non-financials.

| Factor | Banks (14) | NBFCs / housing finance (27) | Where the figures come from |
|---|---|---|---|
| Earnings | Net interest income (computed: interest earned − interest expended); profit after tax | Net interest income (computed: interest income − finance costs); profit after tax | NSE results XBRL |
| Economics | Cost-to-income ratio (computed, lower is better); return on assets (printed) | Cost-to-income (computed, lower is better); credit cost = impairment ÷ interest income (computed, lower is better) | NSE results XBRL |
| Execution | Advances and deposits growth (CASA share if printed) | Assets under management / loan book; disbursements | Company presentation / press release filed on NSE |
| Balance sheet (asset quality & capital) | Gross NPA %, net NPA % (lower is better); capital adequacy / CET1 % (higher is better) | Gross Stage-3 / GNPA %, net NPA % (lower is better); capital adequacy % (higher is better) | Analytical ratios in the results; presentation when not printed |

Fee-based financials (13: MCX, BSE, CDSL, IEX, HDFCAMC, UTIAMC, ABSLAMC, ICICIAMC, ANANDRATHI, NUVAMA, 360ONE, POLICYBZR, ANGELONE)
earn fees, not interest. Proposal: score them with the **standard** method (revenue, profit, operating margin; Execution = AUM,
trading volumes, demat accounts or clients; Balance Sheet = net worth), also in the Financials lane.

Parked (10): holding companies and conglomerates whose consolidated figures mix lending, insurance and investments —
BAJAJHLDNG, BAJAJFINSV, TATAINVEST, CHOLAHLDNG, AIIL, ABCAPITAL, MFSL, JIOFIN, MOTILALOFS, JMFINANCIL. Revisit after the first lane works.

Not a financial: APARINDS (Apar Industries, cables) was wrongly filtered out; it goes back into the standard run.

## Rules carried over
- Computed figures are arithmetic on printed company figures only and are labelled "computed"; no guessing.
- Comparison: same quarter a year earlier for flows (income, profit); latest vs prior reported date for stocks (advances, AUM, NPA %).
- NSE collection under the owner's 26/27 Nov terms (≥ 3 s apart, stop on 401/403/429 or non-JSON, provenance kept).
- Guidance-grade acceptance, directional. Publish analysis, not raw NSE tables.

## Owner decisions (27 Nov 2026)
1. Bank and NBFC measures: **approved as drafted**.
2. Fee-based financials through the standard method: **yes**.
3. Holding companies: **parked for now**.
4. (28 Nov 2026) The gap list found 50 more financials outside the first list. Owner: "Yes, as proposed" -
   20 banks and 5 lenders on the approved lender measures, 10 fee-based on the standard method; 11 insurers parked
   (need insurance measures: premiums, claims, solvency) and 4 more holding companies parked (TSFINV, EDELWEISS, RELIGARE, MAHSCOOTER).
   Lists in data/fcs-financials-universe-20261127.json.
