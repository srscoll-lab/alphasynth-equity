import expandedRadarData from "./bmsMomentumRadarExpanded.json";
import momentumExpansionStudies from "./momentumExpansionStudies.json";
import signalTrackerV2Comparison from "./signalTrackerV2Comparison.json";
import finalBuildFcsScores from "./finalBuildFcsScores.json";
import type {FcsPublicationSummary} from '../fcs-publications';
import type {ResearchBatchCompany} from '../fcs-research-batch';
import {FINANCIAL_KIND, type FinancialKind} from './fcsFinancialsLane';

export type FundamentalChangeRecord = {
  symbol: string;
  companyName: string;
  sector: string;
  capSegment: string;
  fcsScore: number;
  fcsPeriod: string;
  fcsAsOf: string;
  /** PROVISIONAL_THREE_FACTOR (owner, 30 Nov 2026): single-segment companies scored on three factors, Execution missing. */
  evidenceReadiness: "FOUR_FACTOR_READY" | "PROVISIONAL_THREE_FACTOR";
  lifecycle: string | null;
  lifecycleReady: boolean;
  lifecycleAsOf?: string | null;
  livePublication?: boolean;
  /** From the owner's 26 Nov 2026 research batch (NSE XBRL); opens the batch report view. */
  researchBatch?: boolean;
  checkpoints: number;
  /** Screener (1 Dec 2026): FCS change against the immediately preceding quarter, only when both checkpoints are on the
   * same like-for-like basis as the published FCS; null otherwise. */
  fcsChange?: number | null;
  previousPeriod?: string | null;
  /** "financials": banks, NBFCs and fee-based financials, shown in their own lane (owner, 27 Nov 2026). */
  lane?: "financials";
  financialKind?: FinancialKind;
  momentumState: string;
  momentumScore: number | null;
  momentumAsOf: string;
  universeRelativeStrength: number | null;
  sectorRelativeStrength: number | null;
  sourceCohort: "controlled_50" | "momentum_expansion" | "final_build" | "on_demand" | "research_batch";
};

/** Lane by symbol, so a financial from any source (older cohorts included) is listed only in the Financials lane. */
export const withLane = (symbol: string): Pick<FundamentalChangeRecord, "lane" | "financialKind"> =>
  FINANCIAL_KIND[symbol] ? { lane: "financials", financialKind: FINANCIAL_KIND[symbol] } : {};

// A report filed under an earlier NSE symbol (for example MAHSCOOTER, now BAJAJNIV) still finds its company.
const radarBySymbol = new Map(expandedRadarData.companies.flatMap((company) => {
  const former = (company as { former_symbol?: string }).former_symbol;
  return former ? [[former, company], [company.symbol, company]] as const : [[company.symbol, company]] as const;
}));

/** The company's present NSE symbol, where a report was filed under an earlier one. */
export const currentSymbol = (symbol: string): string => radarBySymbol.get(symbol)?.symbol ?? symbol;

/** "Q2 FY27" -> "Q1 FY27"; "Q1 FY27" -> "Q4 FY26". */
export function priorQuarterLabel(period:string):string|null{
 const m=/^Q([1-4]) FY(\d{2})$/.exec(period.trim());if(!m)return null;
 const q=Number(m[1]),fy=Number(m[2]);return q===1?`Q4 FY${String(fy-1).padStart(2,'0')}`:`Q${q-1} FY${m[2]}`;
}
/** Change against the immediately preceding quarter, only when the current checkpoint equals the published FCS. */
export function quarterChange(company:Pick<ResearchBatchCompany,'fcsScore'|'fcsPeriod'|'checkpoints'>):{fcsChange:number|null;previousPeriod:string|null}{
 const prior=priorQuarterLabel(company.fcsPeriod);
 // A quarter with no score is stored as fcs: null; null - n would read as 0 - n, so require numbers on both sides.
 const scored=company.checkpoints.filter(c=>Number.isFinite(c.fcs));
 const current=scored.find(c=>c.period===company.fcsPeriod);
 const previous=prior?scored.find(c=>c.period===prior):undefined;
 return current&&previous&&current.fcs===company.fcsScore?{fcsChange:current.fcs-previous.fcs,previousPeriod:prior}:{fcsChange:null,previousPeriod:null};
}

export function researchBatchLibraryRecord(company:ResearchBatchCompany,informationCutoff:string):FundamentalChangeRecord {
 const radar=radarBySymbol.get(company.symbol);
 // Count only quarters that have a score (unscored quarters are stored as fcs: null).
 const scoredCheckpoints=company.checkpoints.filter(c=>Number.isFinite(c.fcs)).length;
 const ready=!!company.lifecycle&&scoredCheckpoints===3;
 const change=quarterChange(company);
 return {symbol:company.symbol,companyName:company.companyName,sector:radar?.market_cap_segment.industry||'Unclassified',capSegment:radar?.market_cap_segment.label||'Unclassified',
  fcsScore:company.fcsScore,fcsPeriod:company.fcsPeriod,fcsAsOf:informationCutoff,evidenceReadiness:company.provisional?'PROVISIONAL_THREE_FACTOR':'FOUR_FACTOR_READY',
  lifecycle:ready?company.lifecycle:null,lifecycleReady:ready,lifecycleAsOf:ready?company.periodEnd:null,checkpoints:scoredCheckpoints,
  fcsChange:change.fcsChange,previousPeriod:change.previousPeriod,
  momentumState:radar?.radar_state||'UNAVAILABLE',momentumScore:radar?.experimental_rank_score??null,momentumAsOf:radar?.as_of_date||'',
  universeRelativeStrength:radar?.relative_strength_to_universe??null,sectorRelativeStrength:radar?.relative_strength_to_sector??null,
  sourceCohort:'research_batch',researchBatch:true,...withLane(company.symbol),
  // The batch names its own financials; the fixed symbol list stops at the first 750 companies (found 17 Dec 2026).
  ...(company.lane==='financials'?{lane:'financials' as const,financialKind:company.financialKind}:{})};
}

export function onDemandLibraryRecord(publication:FcsPublicationSummary):FundamentalChangeRecord {
 const radar=radarBySymbol.get(publication.symbol);
 return {symbol:publication.symbol,companyName:publication.companyName,sector:radar?.market_cap_segment.industry||'Unclassified',capSegment:radar?.market_cap_segment.label||'Unclassified',
  fcsScore:publication.fcsScore,fcsPeriod:publication.fcsPeriod,fcsAsOf:publication.informationCutoff,evidenceReadiness:'FOUR_FACTOR_READY',
  lifecycle:publication.lifecycleReady?publication.lifecycle:null,lifecycleReady:publication.lifecycleReady,lifecycleAsOf:publication.historyThrough,checkpoints:publication.checkpoints,
  momentumState:radar?.radar_state||'UNAVAILABLE',momentumScore:radar?.experimental_rank_score??null,momentumAsOf:radar?.as_of_date||'',
  universeRelativeStrength:radar?.relative_strength_to_universe??null,sectorRelativeStrength:radar?.relative_strength_to_sector??null,
  sourceCohort:'on_demand',livePublication:true,...withLane(publication.symbol)};
}

const controlledRecords: FundamentalChangeRecord[] = signalTrackerV2Comparison.companies.map((company) => {
  const radar = radarBySymbol.get(company.symbol);
  return {
    symbol: company.symbol,
    companyName: company.name,
    sector: radar?.market_cap_segment.industry || company.sectorBenchmarkLabel,
    capSegment: radar?.market_cap_segment.label || "Unclassified",
    fcsScore: company.display_score_v2,
    fcsPeriod: "Latest comparable reporting period",
    fcsAsOf: signalTrackerV2Comparison.informationCutoff,
    evidenceReadiness: "FOUR_FACTOR_READY",
    lifecycle: company.lifecycle_publishable ? company.lifecycle : null,
    lifecycleReady: company.lifecycle_publishable,
    checkpoints: company.checkpoints,
    momentumState: radar?.radar_state || "UNAVAILABLE",
    momentumScore: radar?.experimental_rank_score ?? null,
    momentumAsOf: radar?.as_of_date || expandedRadarData.generated_at.slice(0, 10),
    universeRelativeStrength: radar?.relative_strength_to_universe ?? null,
    sectorRelativeStrength: radar?.relative_strength_to_sector ?? null,
    sourceCohort: "controlled_50",
    ...withLane(company.symbol),
  };
});

const expansionRecords: FundamentalChangeRecord[] = momentumExpansionStudies.companies
  .filter((company) => company.workflow_status === "BMS_AND_LIFECYCLE_COMPLETE")
  .map((company) => {
    const radar = radarBySymbol.get(company.symbol);
    const latest = company.checkpoints.at(-1)!;
    return {
      symbol: company.symbol,
      companyName: company.company_name,
      sector: radar?.market_cap_segment.industry || "Unclassified",
      capSegment: radar?.market_cap_segment.label || "Unclassified",
      fcsScore: latest.display_score_v2,
      fcsPeriod: latest.checkpoint,
      fcsAsOf: momentumExpansionStudies.generated_at,
      evidenceReadiness: "FOUR_FACTOR_READY",
      lifecycle: company.lifecycle_v2_1,
      lifecycleReady: true,
      checkpoints: company.checkpoints.length,
      momentumState: radar?.radar_state || "UNAVAILABLE",
      momentumScore: radar?.experimental_rank_score ?? null,
      momentumAsOf: radar?.as_of_date || expandedRadarData.generated_at.slice(0, 10),
      universeRelativeStrength: radar?.relative_strength_to_universe ?? null,
      sectorRelativeStrength: radar?.relative_strength_to_sector ?? null,
      sourceCohort: "momentum_expansion",
      ...withLane(company.symbol),
    };
  });

const finalBuildRecords: FundamentalChangeRecord[] = finalBuildFcsScores.records.map((company) => {
  const radar = radarBySymbol.get(company.symbol);
  if (!radar) throw new Error(`Final-build FCS company '${company.symbol}' is missing from the Momentum Radar dataset.`);
  return {
    symbol: company.symbol,
    companyName: radar.company_name,
    sector: radar.market_cap_segment.industry || "Unclassified",
    capSegment: radar.market_cap_segment.label || "Unclassified",
    fcsScore: company.display_score_v2,
    fcsPeriod: company.period,
    fcsAsOf: finalBuildFcsScores.information_cutoff,
    evidenceReadiness: "FOUR_FACTOR_READY",
    lifecycle: null,
    lifecycleReady: false,
    checkpoints: company.checkpoints,
    momentumState: radar.radar_state,
    momentumScore: radar.experimental_rank_score ?? null,
    momentumAsOf: radar.as_of_date,
    universeRelativeStrength: radar.relative_strength_to_universe ?? null,
    sectorRelativeStrength: radar.relative_strength_to_sector ?? null,
    sourceCohort: "final_build",
    ...withLane(company.symbol),
  };
});

// Owner, 28 Nov 2026: banks and NBFCs scored by the earlier standard method are hidden on screen until they have
// lender-measure scores (a research-batch or live record replaces them). Fee-based financials keep their records.
// The exported library stays whole: the evidence preflight still counts these as earlier reports.
export const isEarlierMethodLender = (record: FundamentalChangeRecord) =>
  (record.financialKind === "bank" || record.financialKind === "lender") && !record.researchBatch && !record.livePublication;
export const withoutEarlierMethodLenders = <T extends FundamentalChangeRecord>(records: T[]) => records.filter((record) => !isEarlierMethodLender(record));

export const fundamentalChangeLibrary: FundamentalChangeRecord[] = [
  ...controlledRecords,
  ...expansionRecords,
  ...finalBuildRecords,
];
