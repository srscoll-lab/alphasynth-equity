# FCS research batch (26 Nov 2026): app update for owner review

**Status:** prepared and previewed locally only. Nothing committed, deployed or pushed. Deploying to beta needs the owner's go-ahead.

## What the update shows
- The Fundamental Change Library gains a **research batch of 212 companies**: four-factor FCS for the latest quarter (Q2 FY27 for most;
  Q1 FY27 for Apollo Tyres, Bharat Forge, PG Electroplast, Chalet) and **168 three-quarter lifecycles**.
- Library totals in the preview: 242 four-factor records, 178 lifecycle-ready (batch + earlier library).
- A notice on the library page says the batch is personal research from NSE XBRL filings, not investment advice.
- Clicking a batch company opens a new report view: FCS, lifecycle and the three quarters' FCS, then each factor's earlier/latest figures,
  change and a link to its source file (NSE XBRL, or company website document where XBRL lacked a factor), the method note and the disclaimer.
- Featured research examples can now draw on batch companies with a lifecycle.

## Rules
- Live server publications always win over the batch. A batch figure replaces an older static library record (newer evidence date).
- Scoring and lifecycle rules unchanged (BMS V2 scorer, V2.1 lifecycle). Presentation-only normalising (quarter names, unit/basis spellings,
  rupee scale to crore) and labelled computations (EBITDA margin; half-year minus first quarter) as recorded in CLAUDE_HANDOFF.md.

## Checks done
- Spot check of 10 companies across all labels against independent reports: revenue matched in all 10; profit matched or differed only by
  definition (total vs attributable, ≤1.5%). Hindustan Zinc (top FCS 88) also confirmed: revenue ₹15,093 cr, profit ₹6,412 cr.
- 360 ONE (wealth manager) removed as a financial. `npx tsc --noEmit` clean; `vite build` succeeds; library and report pages render.

## Known limits
- Profit includes one-off items (e.g. Titan). Margins, net worth and segment figures were not checked line by line against news.
- Single-segment companies need Execution from website documents; ~191 widened companies and 12 of the original 28 lack it.
- The batch file is public in the app (`/data/fcs-research-batch-20261126.json`): anyone with the beta address can download it. It holds
  NSE-derived figures with source links; the owner has accepted the NSE terms risk for personal research (memory note, 26 Nov).

## Files
- `scripts/build-fcs-research-batch.ts` → `public/data/fcs-research-batch-20261126.json` (rebuild after any rerun).
- `src/fcs-research-batch.ts` (load + merge), `src/components/ResearchBatchReport.tsx` (report view),
  `src/data/fundamentalChangeLibrary.ts` (`researchBatchLibraryRecord`), `src/components/FundamentalChangeLibrary.tsx` and
  `src/components/FeaturedFcs.tsx` (merge and notice).
- Local preview: `.claude/launch.json` in Documents/Trading-Strategy runs Vite on port 5174 (frontend only; live publications API absent there).

## Homepage refresh (26 Nov, owner-approved one-off Yahoo download)
- `src/data/bmsMomentumRadarExpanded.json` rebuilt with the app's own steps to market data through 2026-11-26 (verification passed);
  old copy kept in output/momentum-daily-20261126/. This is the bundled fallback: the live beta reads the cloud copy first, which the
  daily job `alphasynth-momentum-radar-daily` (weekdays 19:30 IST) refreshed today at 19:31 IST, so the beta radar is already current.
- Sector Lens and Featured research use the same file; Featured now shows batch companies (Welspun Living, Tech Mahindra, Nykaa, PVR INOX).
- Frozen validation datasets (bmsMomentumRadar.json 477, momentumExpansionStudies, signal tracker) deliberately not regenerated.

## Tests before deploy
15 verify suites pass (guidance grade, site profiles, XBRL reader, factor context/extraction, normalisation, discovery, ranking,
Tapetide provider, Vertex retry, sector lens, lifecycle pending, quarterly history, Phase A runner) + radar verification.
Known old mismatch: scripts/verify-fcs-ui-closure.ts expects a sentence the committed coverage-search component no longer has
(failing before today's changes; data checks in it pass).
Deploy also carries the 18-19 Nov server FCS-reading changes; most are inert unless FCS_GUIDANCE_GRADE=true (not set on beta).

## Deploy steps (owner's word needed; owner runs from PowerShell)
data/nse-xbrl-manual/ is now in .gcloudignore/.dockerignore/.gitignore (131 MB not uploaded).
1. Commit on `claude/fcs-mixed-source` (Claude, on the owner's word).
2. New revision with NO traffic, on its own tag, for review:
   `gcloud.cmd run deploy alphasynth-equity --source . --project=my-nse-research-app --region=us-central1 --no-traffic --tag=fcsbatch1126 --revision-suffix=fcsbatch1126`
   Review at https://fcsbatch1126---alphasynth-equity-oqc2y4ogda-uc.a.run.app
3. Then either point a tester tag at it, e.g.
   `gcloud.cmd run services update-traffic alphasynth-equity --project=my-nse-research-app --region=us-central1 --update-tags=expectation-pilot=alphasynth-equity-fcsbatch1126`
   or move all traffic (today 100% on alphasynth-equity-dossier17, tag research-beta):
   `gcloud.cmd run services update-traffic alphasynth-equity --project=my-nse-research-app --region=us-central1 --to-revisions=alphasynth-equity-fcsbatch1126=100`
   Roll back: `--to-revisions=alphasynth-equity-dossier17=100`.

## Security note (seen while reading service settings, nothing changed)
RESEND_API_KEY is a plain environment variable on alphasynth-equity, not a Secret Manager reference: move it to Secret Manager and rotate it.
