# FCS for insurers and holding companies — draft method (30 Nov 2026, for owner approval)

Owner, 30 Nov 2026: arrive at measures for holding companies and insurance companies so these segments can be added to the count.
Follows the approved lender method (docs/FCS_FINANCIALS_METHOD_DRAFT_20261127.md): same engine, different measures.

## What stays the same
Four factors, same weights (27.8 / 27.8 / 27.8 / 16.7), same formula, same all-four-factors gate, same lifecycle rules (V2.1),
year-ago comparison for flows and latest-vs-prior for ratios, computed figures labelled "computed", Financials lane only (never ranked
against non-financials), NSE collection under the 26/27 Nov terms (polite, stop on blocks, max 2 streams).

## The 25 companies (none has XBRL on disk yet)
| Group | Companies | Large / Mid / Small / Micro |
|---|---|---|
| A. Investment holding companies (5) | BAJAJHLDNG, TATAINVEST, AIIL, TSFINV, MAHSCOOTER | 1 / 2 / 0 / 2 |
| B. Financial conglomerates (8) | BAJAJFINSV, ABCAPITAL, CHOLAHLDNG, JIOFIN, MOTILALOFS, JMFINANCIL, EDELWEISS, RELIGARE | 2 / 2 / 2 / 2 |
| C. Life insurers (6) | LICI, SBILIFE, HDFCLIFE, ICICIPRULI, CANHLIFE, MFSL (Max Financial = Max Life) | 2 / 3 / 1 / 0 |
| D. General, health and re-insurers (6) | ICICIGI, NIACL, GICRE, STARHEALTH, NIVABUPA, GODIGIT | 0 / 3 / 3 / 0 |
| **Total** | **25** | **5 / 10 / 6 / 4** |

## Measures

### A. Investment holding companies — look-through on consolidated accounts
| Factor | Measure | Source |
|---|---|---|
| Earnings | Profit after tax (consolidated, includes share of associates); total income | NSE results XBRL |
| Economics | PAT margin (existing measure) | XBRL, computed |
| Execution | **Share of profit of associates and JVs** (NEW) — the growth of the businesses the holdco owns (e.g. Bajaj Auto / Bajaj Finserv for Bajaj Holdings) | XBRL (Ind AS line item) |
| Balance sheet | Net worth (book value); total debt | XBRL |

Deliberately **not** used: market value of holdings / discount to NAV. That is a price measure; it would repeat the momentum signal
inside a fundamental score. It can be shown beside the score as information later if wanted.

### B. Financial conglomerates — consolidated, existing measures only
| Factor | Measure | Source |
|---|---|---|
| Earnings | Total income (revenue); PAT attributable to owners | XBRL |
| Economics | PAT margin (EBITDA margin has no meaning where interest is a cost of goods) | XBRL, computed |
| Execution | Segment revenue from the XBRL segment table (lending, insurance, AMC, broking...); AUM / loan book where printed | XBRL; presentation |
| Balance sheet | Net worth; debt-to-equity | XBRL |

No new measures needed: this group can start as soon as approved.

### C. Life insurers
| Factor | Measure | Direction | Source |
|---|---|---|---|
| Earnings | **Gross premium** (NEW); PAT | higher better | Results (IRDAI format) |
| Economics | **VNB margin** (value of new business ÷ APE) (NEW) | higher better | Presentation |
| Execution | **APE** (annualised premium equivalent, new business) (NEW) | higher better | Presentation |
| Balance sheet | **Solvency ratio** (NEW; regulatory floor 150%); net worth | higher better | Results (analytical ratios) |

Revenue as printed is not used: a life insurer's income swings with investment gains. Some insurers (LIC) give VNB margin only
half-yearly; then that quarter uses the half-year figure against the half-year a year earlier, labelled as such.

### D. General, health and re-insurers
| Factor | Measure | Direction | Source |
|---|---|---|---|
| Earnings | **Gross written / direct premium (GWP/GDPI)** (NEW, same measure as C); PAT | higher better | Results |
| Economics | **Combined ratio** (claims + expenses ÷ premium) (NEW) | lower better | Results (analytical ratios) / presentation |
| Execution | Segment premium (motor, health, fire...) via existing segment revenue; market share where printed (existing) | higher better | Results segment table / presentation |
| Balance sheet | Solvency ratio (NEW, same as C); net worth | higher better | Results |

## Registry change this needs
The metric registry only accepts reviewed additions. New measures, 6 in all:
`gross_written_premium` (Earnings), `vnb_margin` and `combined_ratio` (Economics), `ape` and `share_of_associate_profit` (Execution),
`solvency_ratio` (Balance sheet). Each needs a direction and an importance weight in the scorer files (taxonomy, financial_metrics,
importance, direction rules, evidence mapping) plus tests. The scoring formula itself does not change, but the batch method note will say
"BMS V2 scorer with insurance and holding-company measures added 30 Nov 2026".
Optional later: 13th-month persistency (life), claims ratio (general) — left out to keep the first version small.

## Plan once approved
1. Pilot 4: SBILIFE (life), ICICIGI (general), BAJAJHLDNG (holdco), BAJAJFINSV (conglomerate). Fetch XBRL (6 quarters each, about
   25 NSE requests), check that insurer XBRL holds premium and solvency, read 4 presentations. Show you the four scores.
2. Then the other 21 the same way (about 130 XBRL requests + presentation reads, 2 streams), latest quarter first, then lifecycles.
3. Rebuild batch; Financials lane gains up to 25 (coverage 379 → up to 404 of 750).

## Open questions for the owner
1. Approve the four groupings (incl. Max Financial as a life insurer, Chola Financial Holdings as a conglomerate)?
2. Approve the 6 new measures as drafted?
3. Holding companies: look-through on reported profits (as drafted), not market-value NAV?
4. Start with the 4-company pilot, or go straight to all 25?

## Owner decision (30 Nov 2026)
"Approve, do all 25": groupings, the 6 new measures, look-through (not market-value NAV) for holding companies, all as drafted;
no pilot — all 25 companies at once.

## Built 30 Nov 2026 — what was done and later owner decisions
- Registry: 6 measures added (sibling alphasynth-bms-v2 config/metric-impact-policy-v2-option-c.json + metric-taxonomy-v2.json, and
  data/fundamental-review-metric-taxonomy-v2.json); solvency in times on the approved ratio-point bands. Scorer tests 219/219 pass.
- Holdcos / conglomerates: Balance Sheet = net worth only (debt left out, as for lenders: borrowing is a lender's raw material; holdcos
  often have zero debt). Holdco profit margin = PAT / (total income + share of associates) (look-through income).
- Insurer XBRL: life (INTEGRATED_FILING_LI), general (GI) and Ind AS 117 (IF_INS_COM_IND_AS) formats read. Across an Ind AS 117 switch,
  profit, net worth and the combined ratio are not compared with the IRDAI-basis year (presentation used); premium and solvency are.
- Owner, 30 Nov: "use the XBRL for the insurance companies and bring it to a close" -> Execution = net premium by product line (life,
  standing in for APE where APE was not read) or by line of business (general), from the XBRL segment schedule.
- Owner, 30 Nov: "Allow three-factor provisional scores for single-segment microcaps" -> scripts/fcs-lifecycle-score.ts provisionalScore():
  only when the authoritative scorer refuses for missing Execution alone, micro caps only; scorer's own change-strength/factor functions,
  three weights rescaled; labelled "Provisional · 3 of 4" in the app; never forms a lifecycle.
- Result (latest quarter): 15 of 25 scored. Holdcos 3 (BAJAJHLDNG 76, TSFINV 86, TATAINVEST 34); conglomerates 7 (ABCAPITAL 85,
  BAJAJFINSV 83, CHOLAHLDNG 82, EDELWEISS 61, RELIGARE 52, JIOFIN 45, JMFINANCIL 43); insurers 5 (GICRE 80, LICI 75, SBILIFE 68,
  ICICIGI 60, NIACL 42). Pending 10: AIIL, MAHSCOOTER (no associates), MOTILALOFS, MFSL, HDFCLIFE, CANHLIFE (VNB margin not read),
  STARHEALTH, NIVABUPA, GODIGIT (Ind AS switch), ICICIPRULI (no XBRL or presentation on NSE).
