import { DeepDiveButton, DEEP_DIVE_ON } from "../deep-dive-access";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BarChart3, BookOpen, CheckCircle2, Clock3, Compass, RefreshCw, Search, ShieldAlert, TrendingUp, X } from "lucide-react";
import radarData from "../data/bmsMomentumRadar.json";
import expandedRadarData from "../data/bmsMomentumRadarExpanded.json";
import type { FundamentalChangeRecord } from "../data/fundamentalChangeLibrary";
import { financialKindLabel } from "../data/fcsFinancialsLane";
import { useFcsLibrary, type FcsLibraryStatus } from "../use-fcs-library";
import { priceBreakNote, radarStateLabel, type PriceBreak } from "../radar-states";
import { useReviewJobs } from "../use-fundamental-review-activity";
import { setReviewJobs, reviewActivityLabel } from "../fundamental-review-activity";
import type { FcsEvidencePreflightRecord } from "../fcs-evidence-preflight";
import DiscoverTabs from "./DiscoverTabs";
import PlainLanguageTooltip from "./PlainLanguageTooltip";
import { currentList } from "./watchlistStats";

const watchBySymbol = new Map(currentList.companies.map((c) => [c.symbol, c]));
import FeaturedFcs from "./FeaturedFcs";
import { lifecycleDisplay } from "../lifecycle-copy";
import {
  defaultFundamentalReviewMessage,
  isFundamentalReviewInProgress,
  normalizeFundamentalReviewJob,
  type FundamentalReviewJob,
} from "../fundamental-review-contract";

type RadarState = "DORMANT" | "STARTING" | "CONFIRMED" | "EXTENDED" | "DETERIORATING" | "INSUFFICIENT_HISTORY";
type Segment = "LARGE_CAP" | "MID_CAP" | "SMALL_CAP" | "MICRO_CAP" | "EXTENDED_NSE" | "UNCLASSIFIED";
type DirectionView = "positive" | "negative" | "neutral";
type RadarDataset = typeof expandedRadarData;
type Company = RadarDataset["companies"][number];

const allStates: Array<"ALL" | RadarState> = ["ALL", "STARTING", "CONFIRMED", "EXTENDED", "DORMANT", "DETERIORATING", "INSUFFICIENT_HISTORY"];
const activeSignalStates: Array<"ALL" | RadarState> = ["ALL", "STARTING", "CONFIRMED", "EXTENDED"];
const segments: Array<"ALL" | Segment> = ["ALL", "LARGE_CAP", "MID_CAP", "SMALL_CAP", "MICRO_CAP", "EXTENDED_NSE", "UNCLASSIFIED"];
const stateStyle: Record<RadarState, string> = {
  DORMANT: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
  STARTING: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  CONFIRMED: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  EXTENDED: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  DETERIORATING: "border-rose-400/30 bg-rose-400/10 text-rose-300",
  INSUFFICIENT_HISTORY: "border-violet-400/30 bg-violet-400/10 text-violet-300",
};
const stateLabel = radarStateLabel as Record<RadarState, string>;
const stateMeaning: Record<RadarState, string> = {
  DORMANT: "Evidence is mixed, so no directional setup is identified.",
  STARTING: "Preliminary positive conditions are present.",
  CONFIRMED: "Several independent trend conditions agree.",
  EXTENDED: "The trend remains positive, but price is unusually far above its recent average.",
  DETERIORATING: "Trend or relative strength has weakened.",
  INSUFFICIENT_HISTORY: "Fewer than 252 sessions are available, so no cross-sectional rank is published.",
};
const pct = (value: number | null) => value === null ? "Unavailable" : `${value >= 0 ? "+" : ""}${(value * 100).toFixed(1)}%`;
const money = (value: number | null) => value === null ? "Unavailable" : `₹${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value)}`;
const ratio = (value: number | null) => value === null ? "Unavailable" : `${value.toFixed(2)}×`;
const segmentLabel = (segment: string) => segment.replace(/\b(LARGE|MID|SMALL|MICRO)_CAP\b/g, (item) => `${item[0]}${item.slice(1, -4).toLowerCase()} cap`).replace("UNCLASSIFIED", "Unclassified").replaceAll("EXTENDED_NSE", "Broader NSE").replaceAll("Extended NSE", "Broader NSE").replaceAll("_", " ");

type DownsidePhase = "EARLY_DOWNTREND" | "ESTABLISHED_DOWNTREND" | "STRETCHED_DOWNTREND";
const downsidePhaseLabel: Record<DownsidePhase, string> = {
  EARLY_DOWNTREND: "Early Downtrend",
  ESTABLISHED_DOWNTREND: "Established Downtrend",
  STRETCHED_DOWNTREND: "Stretched Downtrend",
};
const downsideAssessment = (company: Company) => {
  if (company.radar_state !== "DETERIORATING") return null;
  const fullAgreement = company.adjusted_close < company.sma_50
    && company.sma_50 < company.sma_200
    && company.momentum_6_1 < 0
    && company.relative_strength < 0;
  const dailyVolatility = company.annualized_volatility_63 / Math.sqrt(252);
  const stretchThreshold = Math.max(0.12, 2.5 * dailyVolatility * Math.sqrt(20));
  const phase: DownsidePhase = fullAgreement && company.distance_from_sma50 <= -stretchThreshold
    ? "STRETCHED_DOWNTREND"
    : fullAgreement
      ? "ESTABLISHED_DOWNTREND"
      : "EARLY_DOWNTREND";
  const downsidePressureScore = company.experimental_rank_score === null ? null : Number((100 - company.experimental_rank_score).toFixed(2));
  const potentiallyOversold = phase === "STRETCHED_DOWNTREND";
  const recoveryConfirmed = company.adjusted_close > company.sma_50
    && company.momentum_20d > 0
    && company.momentum_5d > 0
    && company.relative_strength > 0;
  return { phase, downsidePressureScore, potentiallyOversold, recoveryConfirmed };
};
const directionalStateLabel = (company: Company) => {
  const downside = downsideAssessment(company);
  return downside ? downsidePhaseLabel[downside.phase] : stateLabel[company.radar_state as RadarState];
};
const triggerSummary = (trigger: Company["current_momentum_trigger"]) => {
  if (!trigger) return { label: "Unavailable", style: "text-zinc-500" };
  if (trigger.breakout_status === "CONFIRMED" && trigger.momentum_20d > 0 && trigger.momentum_5d > 0) return { label: "Confirmed", style: "text-emerald-300" };
  if (trigger.momentum_20d > 0 && trigger.momentum_5d > 0 && trigger.traded_value_acceleration_5_vs_prior_20 >= 1.1) return { label: "Accelerating", style: "text-cyan-300" };
  if (trigger.momentum_20d > 0 && trigger.momentum_5d >= 0) return { label: "Developing", style: "text-sky-300" };
  if (trigger.momentum_20d > 0 && trigger.momentum_5d < 0) return { label: "Cooling", style: "text-amber-200" };
  if (trigger.momentum_20d < 0 && trigger.momentum_5d < 0) return { label: "Reversing", style: "text-rose-300" };
  return { label: "Mixed", style: "text-zinc-300" };
};
const breakoutLabel = (status: Company["current_momentum_trigger"] extends infer T ? T extends { breakout_status: infer S } ? S : never : never) => ({
  CONFIRMED: "Confirmed",
  PRICE_ONLY: "Price only",
  NEAR_BREAKOUT: "Near breakout",
  NOT_CONFIRMED: "Not confirmed",
}[status] ?? "Unavailable");
/** "*" marks an AlphaSynth industry label (company outside the official NSE index lists). */
const sectorLabel = (company: Company) => company.market_cap_segment.industry
  ? `${company.market_cap_segment.industry}${(company.market_cap_segment as { industry_source?: string | null }).industry_source === "ALPHASYNTH_ASSIGNED" ? " *" : ""}` : null;
/** Present only in snapshots built after 16 Dec 2026. */
const priceBreakOf = (company: Company) => (company as { price_break?: PriceBreak | null }).price_break ?? null;
const momentumPriorityStatus = (company: Company) => {
  if (company.selection_gate.eligible) {
    return {
      label: "Prioritised by Momentum Radar",
      reason: "The current trend, liquidity, history and data-quality rules make this a higher research priority. This is not a BCS conclusion.",
      style: "text-emerald-300",
    };
  }

  const reasons = company.selection_gate.exclusion_reasons ?? [];
  if (reasons.includes("extension") || company.radar_state === "EXTENDED") {
    return {
      label: "Not prioritised by Momentum Radar",
      reason: "The uptrend is already stretched, so the radar does not prioritise fresh evidence work.",
      style: "text-amber-200",
    };
  }
  if (reasons.includes("liquidity")) {
    return {
      label: "Not prioritised by Momentum Radar",
      reason: "Recent traded value is below the current liquidity requirement.",
      style: "text-zinc-300",
    };
  }
  if (reasons.includes("history")) {
    return {
      label: "Not prioritised by Momentum Radar",
      reason: "There is not yet enough comparable price history.",
      style: "text-zinc-300",
    };
  }
  if (reasons.includes("data_quality")) {
    return {
      label: "Not prioritised by Momentum Radar",
      reason: priceBreakOf(company) ? "A large one-day price break has not been explained, so the trend readings may be wrong." : "The latest market data requires validation or refresh.",
      style: "text-zinc-300",
    };
  }
  return {
    label: "Not prioritised by Momentum Radar",
    reason: "The current momentum setup does not meet the radar's research-priority rules. An optional BCS review may still be requested.",
    style: "text-zinc-300",
  };
};
/** Phone-width screens get one card per company instead of the wide table. */
const phoneQuery = "(max-width: 767px)";
const useIsPhone = () => useSyncExternalStore(
  (notify) => { const media = window.matchMedia(phoneQuery); media.addEventListener("change", notify); return () => media.removeEventListener("change", notify); },
  () => window.matchMedia(phoneQuery).matches,
  () => false,
);
type MomentumDirection = "rising" | "neutral" | "falling" | "unavailable";

const momentumDirection = (state: RadarState): MomentumDirection => {
  if (state === "STARTING" || state === "CONFIRMED" || state === "EXTENDED") return "rising";
  if (state === "DETERIORATING") return "falling";
  if (state === "DORMANT") return "neutral";
  return "unavailable";
};

const directionPresentation: Record<MomentumDirection, { label: string; style: string }> = {
  rising: { label: "Positive price direction", style: "text-emerald-300" },
  neutral: { label: "Neutral price direction", style: "text-zinc-300" },
  falling: { label: "Negative price direction", style: "text-rose-300" },
  unavailable: { label: "Direction unavailable", style: "text-violet-300" },
};

const fundamentalRelationship = (company: Company, record: FundamentalChangeRecord | undefined, fcsStatus: FcsLibraryStatus) => {
  if (!record || fcsStatus === "loading") {
    if (fcsStatus !== "ready") return {
      label: fcsStatus === "loading" ? "Loading BCS" : "BCS lookup unavailable",
      detail: fcsStatus === "loading" ? "Company scores are being loaded." : "Scores could not be loaded. Reload the page to try again.",
      style: "text-zinc-400",
    };
    return {
      label: "Fundamental relationship not evaluated",
      detail: "No convergence or divergence is inferred until a BCS review and comparable history exist.",
      style: "text-zinc-400",
    };
  }
  // fcsChange compares the latest quarter with the one before it, and exists only when both are on the same basis.
  if (!record.lifecycleReady || record.fcsChange == null) {
    return {
      label: "Relationship awaiting history",
      detail: "BCS is available, but comparable checkpoints are not yet sufficient to establish a fundamental direction.",
      style: "text-cyan-200",
    };
  }

  const fcsDirection = record.fcsChange >= 5 ? "improving" : record.fcsChange <= -5 ? "weakening" : "stable";
  const priceDirection = momentumDirection(company.radar_state as RadarState);

  if (priceDirection === "rising" && fcsDirection === "improving") {
    return { label: "Positive convergence", detail: "Rising market momentum is accompanied by a materially improving BCS.", style: "text-emerald-300" };
  }
  if (priceDirection === "falling" && fcsDirection === "weakening") {
    return { label: "Negative convergence", detail: "Falling market momentum is accompanied by a materially weakening BCS.", style: "text-rose-300" };
  }
  if (priceDirection === "rising" && fcsDirection === "weakening") {
    return { label: "Cautionary divergence", detail: "Market momentum is rising while the latest comparable BCS has weakened materially.", style: "text-amber-200" };
  }
  if (priceDirection === "falling" && fcsDirection === "improving") {
    return { label: "Recovery divergence", detail: "The latest comparable BCS has improved while market momentum is falling.", style: "text-sky-300" };
  }
  if (fcsDirection === "stable") {
    return { label: "No material BCS change", detail: "The latest comparable BCS move is inside the five-point materiality band.", style: "text-zinc-300" };
  }
  return { label: "No directional relationship", detail: "Fundamental direction exists, but price momentum is presently neutral or unavailable.", style: "text-zinc-300" };
};
const lifecycleStyle: Record<string, string> = {
  ESTABLISHED: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  FADING: "border-rose-400/30 bg-rose-400/10 text-rose-300",
  RECOVERING: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  REBOUNDING: "border-indigo-400/30 bg-indigo-400/10 text-indigo-300",
  BUILDING: "border-cyan-400/30 bg-cyan-400/10 text-cyan-300",
  EMERGING: "border-violet-400/30 bg-violet-400/10 text-violet-300",
  WATCH: "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
};

const reviewStatusLabel = (status: FundamentalReviewJob["status"]) => ({
  not_started: "BCS not started",
  queued: "Review queued",
  locating_evidence: "Locating evidence",
  validating_factors: "Validating factors",
  scoring: "Calculating BCS",
  lifecycle_processing: "Lifecycle processing",
  score_ready_lifecycle_pending: "BCS ready · lifecycle pending",
  ready: "BCS & lifecycle ready",
  incomplete: "Review finished — no BCS generated",
  failed: "Review failed — processing stopped",
}[status]);

type MomentumRadarProps = {
  onOpenTrack: () => void;
  onOpenSectorLens: () => void;
  initialCompanySymbol?: string | null;
  initialSectorIndustry?: string | null;
  onBrowseLibrary: (symbol?: string) => void;
  onDeepDive: (company: { symbol: string; company_name: string; bms_status: "ready" | "fcs_ready" | "processing" | "not_requested" }) => void;
};

export default function MomentumRadar({ onOpenTrack, onOpenSectorLens, initialCompanySymbol = null, initialSectorIndustry = null, onBrowseLibrary, onDeepDive }: MomentumRadarProps) {
  const radarMode = new URLSearchParams(window.location.search).get("radar");
  // The expanded NSE radar is the product default. The frozen 477-company radar
  // remains available only through an explicit `radar=legacy` validation URL.
  const expandedMode = radarMode !== "legacy";
  const [runtimeRadarData, setRuntimeRadarData] = useState<RadarDataset | null>(null);
  const [radarRefreshWarning, setRadarRefreshWarning] = useState("");
  useEffect(() => {
    if (!expandedMode) return;
    let active = true;
    fetch("/api/bms/momentum-radar", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        if (!active || !Array.isArray(payload?.companies) || !payload.companies.length) return;
        setRuntimeRadarData(payload as RadarDataset);
        setRadarRefreshWarning(typeof payload.refresh_warning === "string" ? payload.refresh_warning : "");
      })
      .catch(() => {
        if (active) setRadarRefreshWarning("The live daily snapshot is unavailable; showing the last bundled verified snapshot.");
      });
    return () => { active = false; };
  }, [expandedMode]);
  const activeRadarData: RadarDataset = expandedMode ? runtimeRadarData ?? expandedRadarData : radarData as unknown as RadarDataset;
  const scannedCompanies = activeRadarData.companies as Company[];
  const momentumReadyCompanies = expandedMode
    ? scannedCompanies.filter((company) => company.liquidity_gate?.qualified && company.data_status === "full_history")
    : scannedCompanies;
  const companies = expandedMode
    ? momentumReadyCompanies.filter((company) => company.radar_state === "STARTING" || company.radar_state === "CONFIRMED" || company.radar_state === "EXTENDED")
    : scannedCompanies;
  const inactiveMomentumCompanies = expandedMode
    ? momentumReadyCompanies.filter((company) => company.radar_state === "DORMANT" || company.radar_state === "DETERIORATING")
    : [];
  const visibleStates = expandedMode ? activeSignalStates : allStates;
  const [filter, setFilter] = useState<"ALL" | RadarState>("ALL");
  const [segment, setSegment] = useState<"ALL" | Segment>("ALL");
  const requestedIndustry = new URLSearchParams(window.location.search).get("sector");
  const [industry, setIndustry] = useState(initialSectorIndustry ?? requestedIndustry ?? "ALL");
  const [query, setQuery] = useState("");
  const [selectedStatusSymbol, setSelectedStatusSymbol] = useState<string | null>(null);
  const requestedDirection = new URLSearchParams(window.location.search).get("direction");
  const [directionView, setDirectionView] = useState<DirectionView>(requestedDirection === "negative" || requestedDirection === "neutral" ? requestedDirection : "positive");
  const [inactiveFilter, setInactiveFilter] = useState<"ALL" | "DORMANT" | "DETERIORATING">(
    requestedDirection === "negative" ? "DETERIORATING" : requestedDirection === "neutral" ? "DORMANT" : "ALL",
  );
  const [downsidePhaseFilter, setDownsidePhaseFilter] = useState<"ALL" | DownsidePhase | "POTENTIALLY_OVERSOLD">("ALL");
  const [inactiveSegment, setInactiveSegment] = useState<"ALL" | Segment>("ALL");
  const [inactiveQuery, setInactiveQuery] = useState("");
  const reviewJobs = useReviewJobs();
  const { library: fcsLibrary, bySymbol: fcsRecordBySymbol, status: fcsStatus } = useFcsLibrary();
  const isPhone = useIsPhone();
  const [requestCandidate, setRequestCandidate] = useState<Company | null>(null);
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  useEffect(() => {
    if (!initialCompanySymbol) return;
    const company = (activeRadarData.companies as Company[]).find((candidate) => candidate.symbol === initialCompanySymbol);
    if (!company) return;
    const direction = momentumDirection(company.radar_state as RadarState);
    if (direction === "rising") {
      setDirectionView("positive");
      setFilter("ALL");
      setSegment("ALL");
      setQuery(company.symbol);
    } else {
      setDirectionView(direction === "falling" ? "negative" : "neutral");
      setInactiveFilter(direction === "falling" ? "DETERIORATING" : "DORMANT");
      setInactiveSegment("ALL");
      setInactiveQuery(company.symbol);
    }
    window.setTimeout(() => document.getElementById("momentum-company-list")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }, [initialCompanySymbol, activeRadarData]);
  useEffect(() => {
    if (!initialSectorIndustry) return;
    setIndustry(initialSectorIndustry);
    setDirectionView("positive");
    setFilter("ALL");
    setSegment("ALL");
    setQuery("");
    const url = new URL(window.location.href);
    url.searchParams.set("sector", initialSectorIndustry);
    window.history.replaceState({}, "", url);
    window.setTimeout(() => document.getElementById("momentum-company-list")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, [initialSectorIndustry]);
  const [reviewRequestsAvailable, setReviewRequestsAvailable] = useState(false);
  const [reviewRequestMessage, setReviewRequestMessage] = useState("New BCS processing is not yet activated. Existing published reports remain available.");
  const [reviewSupportedSymbols, setReviewSupportedSymbols] = useState<Set<string>>(new Set());
  const [reviewRequestScope, setReviewRequestScope] = useState<"controlled_beta" | "radar_universe">("controlled_beta");
  const [preflightBySymbol, setPreflightBySymbol] = useState<Map<string, FcsEvidencePreflightRecord>>(new Map());
  useEffect(() => {
    let active = true;
    fetch("/api/bms/fundamental-review/capabilities", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        if (!active) return;
        setReviewRequestsAvailable(payload?.available === true);
        setReviewRequestScope(payload?.requestScope === "radar_universe" ? "radar_universe" : "controlled_beta");
        setReviewSupportedSymbols(new Set(Array.isArray(payload?.supportedSymbols) ? payload.supportedSymbols : []));
        if (typeof payload?.scopeMessage === "string" && payload.scopeMessage) setReviewRequestMessage(payload.scopeMessage);
        if (typeof payload?.unavailableReason === "string" && payload.unavailableReason) setReviewRequestMessage(payload.unavailableReason);
      })
      .catch(() => {
        if (!active) return;
        setReviewRequestsAvailable(false);
        setReviewRequestMessage("New BCS processing is temporarily unavailable. Existing published reports remain available.");
      });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    fetch("/api/bms/fundamental-review/preflight", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        if (!active) return;
        const records = Array.isArray(payload?.priorityBatch?.records) ? payload.priorityBatch.records : [];
        setPreflightBySymbol(new Map(records.map((record: FcsEvidencePreflightRecord) => [record.symbol, record])));
      })
      .catch(() => {
        if (active) setPreflightBySymbol(new Map());
      });
    return () => { active = false; };
  }, []);
  const [watchOnly, setWatchOnly] = useState(false);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return companies.filter((company) => (filter === "ALL" || company.radar_state === filter)
      && (!watchOnly || watchBySymbol.has(company.symbol))
      && (segment === "ALL" || company.market_cap_segment.id === segment)
      && (industry === "ALL" || company.market_cap_segment.industry === industry)
      && (!normalized || company.symbol.toLowerCase().includes(normalized) || company.company_name.toLowerCase().includes(normalized)));
  }, [companies, filter, industry, query, segment, watchOnly]);
  const displayed = filtered.slice(0, 100);
  const stateCounts = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const relevant = companies.filter((company) => (segment === "ALL" || company.market_cap_segment.id === segment)
      && (industry === "ALL" || company.market_cap_segment.industry === industry)
      && (!normalized || company.symbol.toLowerCase().includes(normalized) || company.company_name.toLowerCase().includes(normalized)));
    return Object.fromEntries(visibleStates.map((state) => [state, state === "ALL" ? relevant.length : relevant.filter((company) => company.radar_state === state).length])) as Partial<Record<"ALL" | RadarState, number>>;
  }, [companies, industry, query, segment, visibleStates]);
  const segmentCounts = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const relevant = companies.filter((company) => (filter === "ALL" || company.radar_state === filter)
      && (industry === "ALL" || company.market_cap_segment.industry === industry)
      && (!normalized || company.symbol.toLowerCase().includes(normalized) || company.company_name.toLowerCase().includes(normalized)));
    return Object.fromEntries(segments.map((item) => [item, item === "ALL" ? relevant.length : relevant.filter((company) => company.market_cap_segment.id === item).length])) as Record<"ALL" | Segment, number>;
  }, [companies, filter, industry, query]);
  const industryOptions = useMemo(() => Array.from(new Set(momentumReadyCompanies
    .map((company) => company.market_cap_segment.industry)
    .filter((value): value is string => Boolean(value)))).sort((left, right) => left.localeCompare(right)), [momentumReadyCompanies]);
  const selectedStatusCompany = selectedStatusSymbol ? scannedCompanies.find((company) => company.symbol === selectedStatusSymbol) : null;
  const selectedRuntimeJob = selectedStatusSymbol ? reviewJobs[selectedStatusSymbol] : null;
  const trackedReviewJobs = useMemo(() => Object.values(reviewJobs)
    .filter((job) => job.status !== "not_started")
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)), [reviewJobs]);
  const inactiveCounts = {
    all: inactiveMomentumCompanies.length,
    dormant: inactiveMomentumCompanies.filter((company) => company.radar_state === "DORMANT").length,
    deteriorating: inactiveMomentumCompanies.filter((company) => company.radar_state === "DETERIORATING").length,
  };
  const downsideSummary = inactiveMomentumCompanies.reduce((summary, company) => {
    const assessment = downsideAssessment(company);
    if (!assessment) return summary;
    summary[assessment.phase] += 1;
    if (assessment.potentiallyOversold) summary.potentiallyOversold += 1;
    return summary;
  }, { EARLY_DOWNTREND: 0, ESTABLISHED_DOWNTREND: 0, STRETCHED_DOWNTREND: 0, potentiallyOversold: 0 });
  const inactiveSegmentCounts = useMemo(() => {
    const normalized = inactiveQuery.trim().toLowerCase();
    const relevant = inactiveMomentumCompanies.filter((company) => (inactiveFilter === "ALL" || company.radar_state === inactiveFilter)
      && (downsidePhaseFilter === "ALL"
        || (downsidePhaseFilter === "POTENTIALLY_OVERSOLD"
          ? downsideAssessment(company)?.potentiallyOversold === true
          : downsideAssessment(company)?.phase === downsidePhaseFilter))
      && (industry === "ALL" || company.market_cap_segment.industry === industry)
      && (!normalized || company.symbol.toLowerCase().includes(normalized) || company.company_name.toLowerCase().includes(normalized)));
    return Object.fromEntries(segments.map((item) => [item, item === "ALL" ? relevant.length : relevant.filter((company) => company.market_cap_segment.id === item).length])) as Record<"ALL" | Segment, number>;
  }, [downsidePhaseFilter, inactiveFilter, inactiveMomentumCompanies, inactiveQuery, industry]);
  const filteredInactiveCompanies = inactiveMomentumCompanies.filter((company) => {
    const normalized = inactiveQuery.trim().toLowerCase();
    return (inactiveFilter === "ALL" || company.radar_state === inactiveFilter)
      && (inactiveSegment === "ALL" || company.market_cap_segment.id === inactiveSegment)
      && (industry === "ALL" || company.market_cap_segment.industry === industry)
      && (downsidePhaseFilter === "ALL"
        || (downsidePhaseFilter === "POTENTIALLY_OVERSOLD"
          ? downsideAssessment(company)?.potentiallyOversold === true
          : downsideAssessment(company)?.phase === downsidePhaseFilter))
      && (!normalized || company.symbol.toLowerCase().includes(normalized) || company.company_name.toLowerCase().includes(normalized));
  });
  const displayedInactiveCompanies = filteredInactiveCompanies.slice(0, 100);
  const selectDirection = (direction: DirectionView) => {
    setDirectionView(direction);
    setInactiveFilter(direction === "negative" ? "DETERIORATING" : direction === "neutral" ? "DORMANT" : "ALL");
    setDownsidePhaseFilter("ALL");
    setInactiveSegment("ALL");
    const url = new URL(window.location.href);
    url.searchParams.set("direction", direction);
    window.history.replaceState({}, "", url);
    window.setTimeout(() => document.getElementById("direction-radar-view")?.scrollIntoView({ behavior: "auto", block: "start" }), 50);
  };

  const showRequestConfirmation = (company: Company) => {
    setRequestError("");
    setRequestCandidate(company);
  };

  const requestFundamentalReview = async () => {
    if (!requestCandidate || requestSubmitting) return;
    setRequestSubmitting(true);
    setRequestError("");
    try {
      const response = await fetch("/api/bms/fundamental-review/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: requestCandidate.symbol, company_name: requestCandidate.company_name }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || "The review request could not be started.");
      const job = normalizeFundamentalReviewJob(payload?.job || payload, {
        symbol: requestCandidate.symbol,
        companyName: requestCandidate.company_name,
      });
      if (!job.jobId || job.status === "not_started") {
        throw new Error("The review service did not return a valid durable job acknowledgement. No review was started.");
      }
      setReviewJobs((current) => ({ ...current, [job.symbol]: job }));
      setSelectedStatusSymbol(job.symbol);
      setRequestCandidate(null);
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : "The review request could not be started.");
    } finally {
      setRequestSubmitting(false);
    }
  };

  const fetchFundamentalReviewStatus = async (symbol: string, companyName: string, reportError = false) => {
    try {
      const response = await fetch(`/api/bms/fundamental-review/status/${encodeURIComponent(symbol)}`, { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || "The latest review status is unavailable.");
      const job = normalizeFundamentalReviewJob(payload?.job || payload, { symbol, companyName });
      setReviewJobs((current) => ({ ...current, [job.symbol]: job }));
    } catch (error) {
      if (!reportError) return;
      const message = error instanceof Error ? error.message : "The latest review status is unavailable.";
      setReviewJobs((current) => ({
        ...current,
        [symbol]: current[symbol]
          ? { ...current[symbol], message }
          : normalizeFundamentalReviewJob({ status: "not_started", message }, { symbol, companyName }),
      }));
    }
  };


  const refreshFundamentalReviewStatus = async () => {
    if (!selectedStatusCompany || refreshingStatus) return;
    setRefreshingStatus(true);
    try {
      await fetchFundamentalReviewStatus(selectedStatusCompany.symbol, selectedStatusCompany.company_name, true);
    } finally {
      setRefreshingStatus(false);
    }
  };

  const openTrackedReview = (job: FundamentalReviewJob) => {
    if (job.resultAvailable && job.status !== "incomplete" && job.status !== "failed") {
      onBrowseLibrary(job.symbol);
      return;
    }
    setSelectedStatusSymbol(job.symbol);
  };

  const renderFcsRecord = (record: FundamentalChangeRecord) => {
    const provisional = record.evidenceReadiness === "PROVISIONAL_THREE_FACTOR";
    const lifecycle = record.lifecycleReady && record.lifecycle ? lifecycleDisplay(record.lifecycle) : null;
    return <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-lg font-bold text-white">BCS {record.fcsScore}</span>
        {lifecycle && <span className={`rounded-lg border px-2 py-1 text-xs font-black ${lifecycleStyle[record.lifecycle!] ?? lifecycleStyle.WATCH}`}>{lifecycle.label}</span>}
        {provisional && <span className="rounded-lg border border-amber-300/30 bg-amber-300/10 px-2 py-1 text-xs font-black text-amber-200">Provisional · 3 of 4</span>}
      </div>
      <div className="mt-1 text-xs text-zinc-300">{record.fcsPeriod}{record.fcsChange != null && record.previousPeriod ? record.fcsChange === 0 ? ` · unchanged from ${record.previousPeriod}` : ` · ${record.fcsChange > 0 ? "+" : ""}${record.fcsChange} from ${record.previousPeriod}` : ""}</div>
      <div className="mt-1 text-xs leading-relaxed text-zinc-400">{lifecycle ? lifecycle.explanation
        : provisional ? "Execution could not be measured, so the score uses the other three factors."
          : record.checkpoints < 3 ? `Lifecycle needs three comparable quarters; ${record.checkpoints} available.` : "No lifecycle is published for this company yet."}</div>
      {record.lane === "financials" && <div className="mt-1 text-xs leading-relaxed text-zinc-400">{financialKindLabel(record.financialKind)}: scored in the Financials group, not comparable with other companies.</div>}
      {lifecycle
        ? <button type="button" onClick={() => onBrowseLibrary(record.symbol)} className="mt-2 inline-flex items-center gap-1.5 text-xs font-black   text-cyan-200 hover:text-white"><CheckCircle2 className="h-3.5 w-3.5" /> View BCS &amp; lifecycle</button>
        : <button type="button" onClick={() => onBrowseLibrary(record.symbol)} className="mt-2 block text-xs font-black   text-cyan-200 hover:text-white">View BCS review</button>}
    </>;
  };

  const openDeepDive = (company: Company) => {
    const record = fcsRecordBySymbol.get(company.symbol);
    const job = reviewJobs[company.symbol];
    onDeepDive({ symbol: company.symbol, company_name: company.company_name, bms_status: record?.lifecycleReady ? "ready" : record ? "fcs_ready" : job && isFundamentalReviewInProgress(job.status) ? "processing" : "not_requested" });
  };
  const relationshipFor = (company: Company) => fundamentalRelationship(company, fcsRecordBySymbol.get(company.symbol), fcsStatus);

  const renderFcsStatus = (company: Company) => {
    const runtimeJob = reviewJobs[company.symbol];
    const preflight = preflightBySymbol.get(company.symbol);
    if(runtimeJob?.resultAvailable&&(runtimeJob.status==='ready'||runtimeJob.status==='score_ready_lifecycle_pending'))return <>
      <span className="text-xs font-semibold text-cyan-100">{reviewActivityLabel(runtimeJob.status)}</span>
      <button type="button" onClick={()=>onBrowseLibrary(company.symbol)} className="mt-2 block text-xs font-semibold text-cyan-100 underline">Open published BCS report</button>
      <button type="button" onClick={()=>setSelectedStatusSymbol(company.symbol)} className="mt-2 block text-xs text-zinc-200 underline">View completed review status</button>
    </>;
    if (runtimeJob && (isFundamentalReviewInProgress(runtimeJob.status) || runtimeJob.status === "incomplete" || runtimeJob.status === "failed")) return <>
      <span className="text-xs font-semibold text-amber-100">{reviewActivityLabel(runtimeJob.status)}</span>
      <div className="mt-2 text-xs leading-relaxed text-zinc-200">{runtimeJob.message}</div>
      <button type="button" onClick={() => setSelectedStatusSymbol(company.symbol)} className="mt-2 text-xs font-semibold text-cyan-100 underline">{isFundamentalReviewInProgress(runtimeJob.status) ? "View processing status" : "View review outcome — processing ended"}</button>
      {fcsRecordBySymbol.has(company.symbol) && <button type="button" onClick={() => onBrowseLibrary(company.symbol)} className="mt-2 block text-xs text-zinc-200 underline">View previously published BCS</button>}
      {!isFundamentalReviewInProgress(runtimeJob.status) && <DeepDiveButton type="button" onClick={() => onDeepDive({ symbol: company.symbol, company_name: company.company_name, bms_status: "not_requested" })} className="mt-2 block text-xs font-semibold text-gold underline">Open company Deep Dive</DeepDiveButton>}
    </>;
    const record = fcsRecordBySymbol.get(company.symbol);
    // The research batch and live publications cover the latest reported quarter, so their score is shown ahead of any request.
    if (record && (record.researchBatch || record.livePublication)) return renderFcsRecord(record);
    // Owner decision (28 Oct): an earlier built-in report that does not cover the latest quarter stays
    // viewable, but a fresh review can be requested.
    if (preflight?.requestEnabled && preflight.reasonCodes.includes("built_in_report_older_quarter")
        && reviewRequestsAvailable && (reviewRequestScope === "radar_universe" || reviewSupportedSymbols.has(company.symbol))) return <>
      <span className="text-xs font-semibold text-emerald-200">Fresh BCS review available</span>
      <div className="mt-2 text-xs leading-relaxed text-zinc-300">An earlier BCS report exists (information to {fcsRecordBySymbol.get(company.symbol)?.fcsAsOf?.slice(0, 10) || "an earlier date"}), but it does not cover the latest reported quarter. {preflight.reason}</div>
      <button type="button" onClick={() => showRequestConfirmation(company)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300/35 bg-emerald-300/[0.10] px-2.5 py-2 text-xs font-black   text-emerald-100 hover:border-emerald-300/60 hover:text-white"><TrendingUp className="h-3.5 w-3.5" /> Request fresh BCS</button>
      <button type="button" onClick={() => onBrowseLibrary(company.symbol)} className="mt-2 block text-xs font-black   text-cyan-200 hover:text-white">Open earlier BCS report</button>
    </>;
    // Until the research batch answers, an older built-in score would flash and then change.
    if (record && fcsStatus !== "loading") return renderFcsRecord(record);
    if (runtimeJob && isFundamentalReviewInProgress(runtimeJob.status)) return <>
    <span className="inline-flex items-center gap-1.5 text-xs font-black   text-amber-100"><Clock3 className="h-3.5 w-3.5" /> {reviewStatusLabel(runtimeJob.status)}</span>
    <div className="mt-2 text-xs leading-relaxed text-zinc-400">{runtimeJob.message}</div>
    <button type="button" onClick={() => setSelectedStatusSymbol(company.symbol)} className="mt-2 block text-xs font-black   text-zinc-300 hover:text-white">View processing status</button>
  </>;
    if (runtimeJob?.resultAvailable) return <>
      <span className="inline-flex items-center gap-1.5 text-xs font-black   text-emerald-200"><CheckCircle2 className="h-3.5 w-3.5" /> {reviewStatusLabel(runtimeJob.status)}</span>
      <div className="mt-2 text-xs leading-relaxed text-zinc-400">{runtimeJob.message}</div>
      <button type="button" onClick={() => setSelectedStatusSymbol(company.symbol)} className="mt-2 block text-xs font-black   text-cyan-200 hover:text-white">View completed review status</button>
    </>;
    if (runtimeJob && (runtimeJob.status === "incomplete" || runtimeJob.status === "failed")) return <>
      <span className="inline-flex items-center gap-1.5 text-xs font-black   text-rose-200"><ShieldAlert className="h-3.5 w-3.5" /> {reviewStatusLabel(runtimeJob.status)}</span>
      <div className="mt-2 text-xs leading-relaxed text-zinc-400">{runtimeJob.message}</div>
      <button type="button" onClick={() => setSelectedStatusSymbol(company.symbol)} className="mt-2 block text-xs font-black   text-zinc-300 hover:text-white">View review outcome</button>
    </>;
    if (preflight?.status === "report_ready") return <>
      <span className="inline-flex items-center gap-1.5 text-xs font-black   text-emerald-200"><CheckCircle2 className="h-3.5 w-3.5" /> BCS report ready</span>
      <div className="mt-2 text-xs leading-relaxed text-zinc-300">{preflight.reason}</div>
      <button type="button" onClick={() => onBrowseLibrary(company.symbol)} className="mt-2 block text-xs font-black   text-cyan-200 hover:text-white">Open BCS report</button>
    </>;
    if ((preflight?.status === "high_probability" || preflight?.status === "provider_assisted") && preflight.requestEnabled
        && reviewRequestsAvailable && (reviewRequestScope === "radar_universe" || reviewSupportedSymbols.has(company.symbol))) return <>
      <span className="text-xs font-semibold text-emerald-200">{preflight.status === "provider_assisted" ? "BCS review available" : "BCS evidence preflight passed"}</span>
      <div className="mt-2 text-xs leading-relaxed text-zinc-300">{preflight.reason}</div>
      <button type="button" onClick={() => showRequestConfirmation(company)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300/35 bg-emerald-300/[0.10] px-2.5 py-2 text-xs font-black   text-emerald-100 hover:border-emerald-300/60 hover:text-white"><TrendingUp className="h-3.5 w-3.5" /> Request BCS</button>
      <div className="mt-1 text-xs leading-relaxed text-zinc-400">Usually takes 10–15 minutes · Tapetide assists discovery; publication still requires original-source verification of all four factors</div>
    </>;
    if (fcsStatus !== "ready") return <span className="text-xs text-zinc-400">{fcsStatus === "loading" ? "Loading BCS…" : "BCS lookup unavailable. Reload the page to try again."}</span>;
    return <>
      <span className="text-xs font-semibold text-zinc-200">No BCS report yet</span>
      <div className="mt-2 text-xs leading-relaxed text-zinc-400">{preflight?.reason || "Deterministic evidence preflight has not yet established a high-probability four-factor review."}</div>
      <button type="button" disabled className="mt-3 inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.025] px-2.5 py-2 text-xs font-black   text-zinc-500"><Clock3 className="h-3.5 w-3.5" /> BCS evidence check incomplete</button>
      <DeepDiveButton type="button" onClick={() => onDeepDive({ symbol: company.symbol, company_name: company.company_name, bms_status: "not_requested" })} className="mt-2 block text-xs font-black   text-gold hover:text-white">Open company Deep Dive</DeepDiveButton>
      <div className="mt-1 text-xs leading-relaxed text-zinc-500">{reviewRequestMessage}</div>
    </>;
  };

  const renderPhoneCard = (company: Company) => {
    const downside = downsideAssessment(company);
    const trigger = company.current_momentum_trigger;
    const relationship = relationshipFor(company);
    const priority = momentumPriorityStatus(company);
    const watch = watchBySymbol.get(company.symbol);
    const score = company.radar_state === "DETERIORATING" ? downside?.downsidePressureScore : company.radar_state === "DORMANT" ? null : company.experimental_rank_score;
    return <article key={company.symbol} className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-base font-semibold text-white">{company.symbol}{watch && <span className="ml-2 rounded bg-teal-300/15 px-1.5 py-0.5 text-xs font-bold text-teal-200">{watch.focus_rank ? "Focus" : "Watch list"}</span>}</div>
          <div className="mt-0.5 truncate text-xs text-zinc-300">{company.company_name}</div>
          <div className="mt-0.5 truncate text-xs text-zinc-400">{[segmentLabel(company.market_cap_segment.label), sectorLabel(company)].filter(Boolean).join(" · ")}</div>
        </div>
        {score != null && <div className="shrink-0 text-right"><div className="font-mono text-xl font-bold text-white">{score.toFixed(1)}</div><div className="text-xs text-zinc-400">{company.radar_state === "DETERIORATING" ? "Downside" : "Radar score"}</div></div>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`rounded-lg border px-2 py-1 text-xs font-bold ${stateStyle[company.radar_state as RadarState]}`}>{directionalStateLabel(company)}</span>
        {trigger && <span className={`text-xs font-semibold ${triggerSummary(trigger).style}`}>Now: {triggerSummary(trigger).label}</span>}
      </div>
      {priceBreakOf(company) && <div className="mt-3 rounded-lg border border-amber-300/25 bg-amber-300/[0.07] px-3 py-2 text-xs leading-relaxed text-amber-100">{priceBreakNote(priceBreakOf(company)!)}</div>}
      <div className="mt-3 grid grid-cols-4 gap-2">
        {([["12–1 mth", company.momentum_12_1], ["6–1 mth", company.momentum_6_1], ["20 days", company.momentum_20d], ["5 days", company.momentum_5d]] as const).map(([label, value]) =>
          <div key={label}><div className="text-xs text-zinc-400">{label}</div><div className="mt-0.5 font-mono text-xs text-white">{pct(value ?? null)}</div></div>)}
      </div>
      <div className="mt-3 rounded-xl border border-white/10 bg-black/15 p-3">{renderFcsStatus(company)}</div>
      <details className="mt-3 text-xs leading-relaxed text-zinc-300">
        <summary className="cursor-pointer py-1 font-semibold text-cyan-200">More detail</summary>
        <div className={`mt-2 font-semibold ${relationship.style}`}>{relationship.label}</div><p className="text-zinc-400">{relationship.detail}</p>
        {downside?.potentiallyOversold && <p className="mt-2 text-amber-100">Potentially oversold · {downside.recoveryConfirmed ? "recovery trigger confirmed" : "reversal not confirmed"}</p>}
        {momentumDirection(company.radar_state as RadarState) === "rising" && <><div className={`mt-2 font-semibold ${priority.style}`}>{priority.label}</div><p className="text-zinc-400">{priority.reason}</p></>}
        <p className="mt-2">Against {segmentLabel(company.universe_benchmark ?? "size peers")}: <span className="font-mono text-white">{pct(company.relative_strength_to_universe)}</span></p>
        <p>Against {company.sector_benchmark ?? "sector peers"}: <span className="font-mono text-white">{pct(company.relative_strength_to_sector)}</span></p>
        {trigger && <p>Volume {ratio(trigger.traded_value_acceleration_5_vs_prior_20)} · Breakout {breakoutLabel(trigger.breakout_status).toLowerCase()}</p>}
      </details>
      <DeepDiveButton type="button" onClick={() => openDeepDive(company)} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-gold/35 bg-gold/[0.10] px-3 text-xs font-bold text-gold"><BookOpen className="h-4 w-4" /> Open Deep Dive</DeepDiveButton>
    </article>;
  };

  return <main className="min-h-screen bg-app-bg pt-24 pb-16 px-4 md:px-6 text-zinc-100">
    <div className="max-w-7xl mx-auto">
      <DiscoverTabs active="companies" onCompanies={() => undefined} onSectors={onOpenSectorLens} />
      <button type="button" onClick={() => document.getElementById("radar-method")?.scrollIntoView({ behavior: "auto", block: "start" })} className="inline-flex items-center gap-2 text-xs font-bold   text-zinc-400 hover:text-zinc-200 mb-5 md:mb-7 transition-colors">
        <BarChart3 className="w-4 h-4" /> How the Radar works
      </button>
      <section className="rounded-lg border border-cyan-400/20 bg-gradient-to-br from-app-surface via-app-surface to-app-surface overflow-hidden shadow-2xl">
        <header className="px-5 py-6 md:px-8 md:py-8 border-b border-white/10">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-black   text-cyan-300 mb-3"><Compass className="w-4 h-4" /> {activeRadarData.universe.scanned.toLocaleString("en-IN")} NSE companies scanned</div>
              <h1 className="text-3xl md:text-5xl font-display font-semibold tracking-tight text-white">Momentum Radar</h1>
              <p className="mt-3 text-sm md:text-base text-zinc-400 max-w-3xl leading-relaxed">Ranks {momentumReadyCompanies.length.toLocaleString("en-IN")} actively traded companies by price trend after each trading day, and shows the Business Change Score (BCS) beside each one. Price and fundamentals are measured separately; neither changes the other.</p>
              <p className="mt-2 hidden text-xs text-cyan-100 max-w-3xl leading-relaxed sm:block">Company sizes come from the NSE index lists of {activeRadarData.segment_registry.as_of_date}. Companies outside those lists are shown as Broader NSE.</p>
              <p className="mt-2 text-xs font-semibold text-zinc-300">Market data through {activeRadarData.market_data.as_of_date} · snapshot generated {new Date(activeRadarData.generated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
              {radarRefreshWarning && <p className="mt-2 max-w-3xl rounded-lg border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-xs leading-relaxed text-amber-100">{radarRefreshWarning}</p>}
            </div>
            <div className="flex max-w-md flex-col gap-3">
            <button type="button" onClick={() => onBrowseLibrary()} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300/30 bg-emerald-300/[0.10] px-4 py-3 text-xs font-black   text-emerald-100 hover:bg-emerald-300/[0.16]"><BookOpen className="h-4 w-4" /> Browse Score library</button>
            <div className="rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-xs text-amber-100 leading-relaxed">
              <strong className="block mb-1">Experimental—not a return forecast</strong>
              Rankings use provisional market data and have not yet passed a formal forward test. They are not an investment signal.
            </div>
            </div>
          </div>
          <div className="mt-7 hidden gap-3 sm:grid sm:grid-cols-3">
            {[
              ["Universe scanned", `${activeRadarData.universe.scanned}`, expandedMode ? "Official NSE EQ and BE universe" : "Exact monitored BCS universe"],
              ["Analysable liquid universe", `${momentumReadyCompanies.length}`, expandedMode ? "Liquidity-qualified with full price history" : "Complete market history"],
              ["Active directional signals", `${companies.length + inactiveCounts.deteriorating}`, expandedMode ? `${companies.length} positive · ${inactiveCounts.deteriorating} negative` : "Displayed below"],
            ].map(([label, value, note]) => <div key={label} className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-4">
              <div className="text-xs   font-black text-zinc-500">{label}</div><div className="mt-2 text-2xl font-mono font-bold text-white">{value}</div><div className="mt-1 text-xs text-zinc-500">{note}</div>
            </div>)}
          </div>
        </header>

        {expandedMode && <FeaturedFcs companies={scannedCompanies} library={fcsLibrary} radarAsOf={activeRadarData.market_data.as_of_date} onBrowseLibrary={onBrowseLibrary} onDeepDive={onDeepDive} />}

        {trackedReviewJobs.length > 0 && <section aria-label="Your Business Change Review activity" className="border-b border-cyan-300/15 bg-cyan-300/[0.025] px-5 py-5 md:px-8" aria-live="polite">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div><div className="text-xs font-black   text-cyan-200">Your BCS activity</div><p className="mt-1 text-xs leading-relaxed text-zinc-400">Requests are saved in this browser and refresh automatically while work is in progress. You may leave this page and return later.</p></div>
            <div className="text-xs font-semibold   text-zinc-500">Auto-refreshes every 15 seconds</div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {trackedReviewJobs.slice(0, 4).map((job) => {
              const inProgress = isFundamentalReviewInProgress(job.status);
              const terminalStyle = job.resultAvailable ? "border-emerald-300/25 bg-emerald-300/[0.06]" : job.status === "failed" || job.status === "incomplete" ? "border-rose-300/25 bg-rose-300/[0.05]" : "border-amber-300/25 bg-amber-300/[0.05]";
              const opensReport = job.resultAvailable && job.status !== "incomplete" && job.status !== "failed";
              return <button key={job.symbol} type="button" onClick={() => openTrackedReview(job)} aria-label={opensReport ? `Open ${job.symbol} BCS report` : `View ${job.symbol} review status`} className={`rounded-2xl border p-4 text-left transition hover:border-cyan-200/50 ${terminalStyle}`}>
                <div className="flex items-center justify-between gap-3"><span className="font-mono text-xs font-bold text-white">{job.symbol}</span>{inProgress ? <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-200" /> : job.resultAvailable ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-200" /> : <ShieldAlert className="h-3.5 w-3.5 text-rose-200" />}</div>
                <div className="mt-2 text-xs font-black   text-zinc-200">{reviewStatusLabel(job.status)}</div>
                <div className="mt-1 text-xs text-zinc-400">{job.completedFactors} of 4 factors validated</div>
                <div className={`mt-2 text-xs font-black   ${opensReport ? "text-emerald-200" : "text-zinc-500"}`}>{opensReport ? "Open BCS report" : "View review status"}</div>
              </button>;
            })}
          </div>
          {trackedReviewJobs.length > 4 && <div className="mt-3 text-xs text-zinc-500">Showing the four most recently updated requests · {trackedReviewJobs.length} stored in this browser.</div>}
        </section>}

        {expandedMode && <nav id="direction-radar-view" aria-label="Momentum direction" className="scroll-mt-28 md:scroll-mt-24 grid grid-cols-3 gap-2 border-b border-white/10 bg-black/10 px-3 py-4 md:gap-3 md:px-8 md:py-5">
          <button type="button" aria-pressed={directionView === "positive"} onClick={() => selectDirection("positive")} className={`rounded-2xl border px-3 py-3 text-left transition md:px-5 md:py-4 ${directionView === "positive" ? "border-emerald-300/55 bg-emerald-300/[0.12] text-white shadow-lg shadow-emerald-950/20" : "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-emerald-300/30 hover:text-white"}`}><div className="text-xs font-black   ">Positive Direction</div><div className="mt-2 font-mono text-2xl font-bold">{companies.length}</div><div className="mt-1 hidden text-xs md:block">Early, Established and Stretched Uptrends</div></button>
          <button type="button" aria-pressed={directionView === "negative"} onClick={() => selectDirection("negative")} className={`rounded-2xl border px-3 py-3 text-left transition md:px-5 md:py-4 ${directionView === "negative" ? "border-rose-300/55 bg-rose-300/[0.12] text-white shadow-lg shadow-rose-950/20" : "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-rose-300/30 hover:text-white"}`}><div className="text-xs font-black   ">Negative Direction</div><div className="mt-2 font-mono text-2xl font-bold">{inactiveCounts.deteriorating}</div><div className="mt-1 hidden text-xs md:block">Early, Established and Stretched Downtrends</div></button>
          <button type="button" aria-pressed={directionView === "neutral"} onClick={() => selectDirection("neutral")} className={`rounded-2xl border px-3 py-3 text-left transition md:px-5 md:py-4 ${directionView === "neutral" ? "border-slate-300/50 bg-slate-300/[0.12] text-white shadow-lg shadow-slate-950/20" : "border-white/10 bg-white/[0.025] text-zinc-400 hover:border-slate-300/30 hover:text-white"}`}><div className="text-xs font-black   ">No Directional Setup</div><div className="mt-2 font-mono text-2xl font-bold">{inactiveCounts.dormant}</div><div className="mt-1 hidden text-xs md:block">Mixed evidence without a confirmed direction</div></button>
        </nav>}

        {directionView === "positive" && <div className="px-5 py-5 md:px-8 border-b border-white/10">
          <div className="flex flex-col gap-4">
            <div><div className="text-xs font-black   text-emerald-300">Directional momentum review</div><h2 className="mt-2 text-2xl font-semibold text-white">Positive price direction</h2><p className="mt-2 hidden max-w-3xl text-xs leading-relaxed text-zinc-400 md:block">These companies passed the liquidity and price-history checks and currently show an Early, Established or Stretched Uptrend. BCS relationship labels remain independent and appear only where comparable fundamental history exists.</p></div>
            <div className="flex flex-wrap gap-2 pb-1">
              {visibleStates.map((state) => <button key={state} type="button" onClick={() => setFilter(state)} className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-black   ${filter === state ? "border-cyan-300/50 bg-cyan-300/15 text-cyan-100" : "border-white/10 text-zinc-500 hover:text-white"}`}>{state === "ALL" && expandedMode ? "Active signals" : stateLabel[state as RadarState]} {stateCounts[state] ?? 0}</button>)}
            </div>
            <div className="flex flex-col md:flex-row md:flex-wrap gap-3 md:items-center">
              <div className="flex flex-wrap gap-2 pb-1">
                {segments.map((item) => <button key={item} type="button" onClick={() => setSegment(item)} className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-black   ${segment === item ? "border-violet-300/50 bg-violet-300/15 text-violet-100" : "border-white/10 text-zinc-500 hover:text-white"}`}>{item === "ALL" ? "All sizes" : segmentLabel(item)} {segmentCounts[item]}</button>)}
              </div>
              <button type="button" aria-pressed={watchOnly} onClick={() => setWatchOnly((v) => !v)} className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-black   ${watchOnly ? "border-teal-300/50 bg-teal-300/15 text-teal-100" : "border-white/10 text-zinc-500 hover:text-white"}`} title="Show only stocks on the frozen two-stage watch list">On watch list</button>
              <select aria-label="Filter by sector" value={industry} onChange={(event) => { const next = event.target.value; setIndustry(next); const url = new URL(window.location.href); if (next === "ALL") url.searchParams.delete("sector"); else url.searchParams.set("sector", next); window.history.replaceState({}, "", url); }} className="rounded-xl border border-white/10 bg-app-surface px-3 py-2.5 text-xs text-zinc-200 outline-none focus:border-cyan-300/40 md:w-60"><option value="ALL">All sectors</option>{industryOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select>
              <label className="relative block md:ml-auto md:w-72"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search active momentum signals" className="w-full rounded-xl border border-white/10 bg-black/20 py-2.5 pl-10 pr-3 text-sm text-white outline-none focus:border-cyan-300/40" /></label>
            </div>
            {expandedMode && <p className="hidden text-xs leading-relaxed text-zinc-500 md:block">The main radar contains only liquid, full-history companies with an Early, Established or Stretched Uptrend. These labels describe current measured conditions; they are not claims that a phase will generate a particular future return.</p>}
          </div>
        </div>}

        <div id="momentum-company-list" className="scroll-mt-28 md:scroll-mt-24 p-3 md:p-8">
          {directionView === "positive" && <>
          {!!filtered.length && <div className="mb-3 flex flex-col gap-1 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
            <span>{filtered.length.toLocaleString("en-IN")} companies match the active filters.</span>
            <span>{filtered.length > displayed.length ? `Showing the first ${displayed.length}; use state, segment or search to narrow the universe.` : `Showing all ${displayed.length}.`}</span>
          </div>}
          {isPhone ? <div className="divide-y divide-white/10 rounded-2xl border border-white/10">{displayed.map(renderPhoneCard)}</div> : <div className="rounded-2xl border border-white/10 overflow-x-auto">
            <table className={`w-full ${DEEP_DIVE_ON ? "min-w-[1345px]" : "min-w-[1230px]"} table-fixed text-left`}>
              <thead className="bg-app-surface text-xs   text-zinc-300"><tr><th className="sticky left-0 z-20 w-[175px] bg-app-surface px-4 py-3.5">Company / Segment</th><th className="w-[225px] px-4 py-3.5"><PlainLanguageTooltip label="Momentum State / Radar Score" explanation="The state describes the current price direction. The Radar Score ranks the strength and consistency of positive signals; it is not a return forecast." /></th><th className="w-[200px] px-4 py-3.5"><PlainLanguageTooltip label="Medium-term" explanation="Price performance from 12 months to 1 month ago and from 6 months to 1 month ago. The latest month is excluded to reduce short-term noise." /><span className="mt-1 block normal-case tracking-normal text-xs font-medium text-zinc-400">Latest month excluded</span></th><th className="w-[205px] px-4 py-3.5"><PlainLanguageTooltip label="Current trigger" explanation="The most recent 20-day and 5-day price moves, together with volume acceleration and breakout confirmation." /><span className="mt-1 block normal-case tracking-normal text-xs font-medium text-zinc-400">Latest completed session</span></th><th className="w-[180px] px-4 py-3.5"><PlainLanguageTooltip label="Relative strength" explanation="How the company has performed compared with its market-size universe and its sector. Positive means it has done better over the measured period." /></th><th className="w-[245px] px-4 py-3.5"><PlainLanguageTooltip label="BCS / Lifecycle" explanation="BCS measures verified changes in business fundamentals. Lifecycle compares comparable reporting periods to show whether those changes are strengthening, holding or fading." /></th>{DEEP_DIVE_ON && <th className="w-[115px] px-4 py-3.5">Research</th>}</tr></thead>
              <tbody className="divide-y divide-white/[0.07]">{displayed.map((company) => <tr key={company.symbol} className="hover:bg-white/[0.025]">
                <td className="sticky left-0 z-10 bg-app-surface px-4 py-4"><div className="font-semibold text-white">{company.symbol}{watchBySymbol.has(company.symbol) && <span className="ml-2 rounded bg-teal-300/15 px-1.5 py-0.5 text-xs font-black  text-teal-200" title="On the frozen two-stage watch list">{watchBySymbol.get(company.symbol)?.focus_rank ? "Focus" : "Watch list"}</span>}</div><div className="mt-1 truncate text-xs text-zinc-300">{company.company_name}</div><div className="mt-2"><span className="rounded-lg border border-violet-400/25 bg-violet-400/[0.08] px-2 py-1 text-xs font-black text-violet-100">{segmentLabel(company.market_cap_segment.label)}</span></div>{sectorLabel(company) && <div className="mt-1.5 truncate text-xs text-zinc-400">{sectorLabel(company)}</div>}<div className="mt-2 truncate text-xs text-zinc-400" title={company.market_cap_segment.source_index ?? "Outside official size indices"}>{company.market_cap_segment.source_index ?? "Outside official size indices"}</div></td>
                <td className="px-4 py-4"><div className="flex items-center justify-between gap-3"><span className={`rounded-lg border px-2 py-1 text-xs font-black ${stateStyle[company.radar_state as RadarState]}`}>{stateLabel[company.radar_state as RadarState]}</span><span className="font-mono text-xl font-bold text-white">{company.experimental_rank_score ?? "—"}</span></div><div className={`mt-2 text-xs font-black   ${directionPresentation[momentumDirection(company.radar_state as RadarState)].style}`}>{directionPresentation[momentumDirection(company.radar_state as RadarState)].label}</div><div className="mt-2 text-xs leading-relaxed text-zinc-300">{stateMeaning[company.radar_state as RadarState]}</div>{priceBreakOf(company) && <div className="mt-2 rounded-lg border border-amber-300/25 bg-amber-300/[0.07] px-2 py-1.5 text-xs leading-relaxed text-amber-100">{priceBreakNote(priceBreakOf(company)!)}</div>}<div className={`mt-3 text-xs font-black   ${momentumPriorityStatus(company).style}`}>{momentumPriorityStatus(company).label}</div><div className="mt-1 text-xs leading-relaxed text-zinc-400">{momentumPriorityStatus(company).reason}</div><div className="mt-3 border-t border-white/[0.07] pt-3"><div className={`text-xs font-black   ${relationshipFor(company).style}`}>{relationshipFor(company).label}</div><div className="mt-1 text-xs leading-relaxed text-zinc-400">{relationshipFor(company).detail}</div></div></td>
                <td className="px-4 py-4"><div className="space-y-2 text-xs"><div className="flex justify-between gap-3"><span className="text-zinc-300">12 months to 1 month</span><span className="font-mono text-white">{pct(company.momentum_12_1)}</span></div><div className="flex justify-between gap-3"><span className="text-zinc-300">6 months to 1 month</span><span className="font-mono text-white">{pct(company.momentum_6_1)}</span></div><div className="text-xs leading-relaxed text-zinc-400">Both periods exclude the latest month · as of {company.as_of_date}</div></div></td>
                <td className="px-4 py-4">{company.current_momentum_trigger ? <div><div className={`text-xs font-black   ${triggerSummary(company.current_momentum_trigger).style}`}>{triggerSummary(company.current_momentum_trigger).label}</div><div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs"><span className="text-zinc-300">20-day</span><span className="text-right font-mono text-white">{pct(company.current_momentum_trigger.momentum_20d)}</span><span className="text-zinc-300">5-day</span><span className="text-right font-mono text-white">{pct(company.current_momentum_trigger.momentum_5d)}</span><span className="text-zinc-300">Volume</span><span className="text-right font-mono text-white">{ratio(company.current_momentum_trigger.traded_value_acceleration_5_vs_prior_20)}</span><span className="text-zinc-300">Breakout</span><span className="text-right text-white">{breakoutLabel(company.current_momentum_trigger.breakout_status)}</span></div><div className="mt-2 text-xs text-zinc-400">As of {company.current_momentum_trigger.as_of_date}</div></div> : <span className="text-xs text-zinc-400">Insufficient current-session history</span>}</td>
                <td className="px-4 py-4"><div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs"><span className="text-zinc-300">Universe</span><span className="text-right font-mono text-white">{pct(company.relative_strength_to_universe)}</span><span className="col-span-2 truncate text-xs text-zinc-400" title={`${segmentLabel(company.universe_benchmark ?? "Unavailable")} · ${company.universe_peer_count} peers`}>{segmentLabel(company.universe_benchmark ?? "Unavailable")} · {company.universe_peer_count} peers</span><span className="mt-1 text-zinc-300">Sector</span><span className="mt-1 text-right font-mono text-white">{pct(company.relative_strength_to_sector)}</span><span className="col-span-2 truncate text-xs text-zinc-400" title={`${company.sector_benchmark ?? "Unavailable"} · ${company.sector_peer_count} peers`}>{company.sector_benchmark ?? "Unavailable"} · {company.sector_peer_count} peers</span></div></td>
                <td className="px-4 py-4">{renderFcsStatus(company)}</td>
                {DEEP_DIVE_ON && <td className="px-4 py-4"><DeepDiveButton type="button" onClick={() => openDeepDive(company)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-gold/35 bg-gold/[0.10] px-2 py-2 text-center text-xs font-black  leading-relaxed  text-gold hover:border-gold/60 hover:text-white"><BookOpen className="h-3.5 w-3.5 shrink-0" /> Open Deep Dive</DeepDiveButton></td>}
              </tr>)}</tbody>
            </table>
          </div>}
        </>}
          {expandedMode && directionView !== "positive" && <section id="inactive-momentum-section" className="overflow-hidden border-y border-slate-400/20 bg-slate-400/[0.035]">
            <header className="border-b border-white/10 p-5 md:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                 <div><div className={`text-xs font-black   ${directionView === "negative" ? "text-rose-300" : "text-slate-400"}`}>Directional momentum review</div><h2 className="mt-2 text-2xl font-semibold text-white">{directionView === "negative" ? "Negative price direction" : "No directional setup"}</h2><p className="mt-2 max-w-3xl text-xs leading-relaxed text-zinc-400">{directionView === "negative" ? "These companies passed the same liquidity and price-history checks and are classified as Early, Established or Stretched Downtrends. They receive a Downside Pressure Score—not the positive Radar Score." : "These companies passed the liquidity and price-history requirements, but their trend indicators do not presently agree strongly enough to establish either positive or negative direction."}</p>{directionView === "negative" && <p className="mt-2 text-xs text-rose-200">{downsideSummary.EARLY_DOWNTREND} Early · {downsideSummary.ESTABLISHED_DOWNTREND} Established · {downsideSummary.STRETCHED_DOWNTREND} Stretched · {downsideSummary.potentiallyOversold} potentially oversold warnings</p>}</div>
               </div>
              <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center">
                <div className="flex flex-wrap gap-2 pb-1">
                  {segments.map((item) => <button key={item} type="button" onClick={() => setInactiveSegment(item)} className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-black   ${inactiveSegment === item ? "border-violet-300/50 bg-violet-300/15 text-violet-100" : "border-white/10 text-zinc-500 hover:text-white"}`}>{item === "ALL" ? "All sizes" : segmentLabel(item)} {inactiveSegmentCounts[item]}</button>)}
                </div>
                <select aria-label="Filter by sector" value={industry} onChange={(event) => setIndustry(event.target.value)} className="rounded-xl border border-white/10 bg-app-surface px-3 py-2.5 text-xs text-zinc-200 outline-none focus:border-slate-300/40 md:w-60"><option value="ALL">All sectors</option>{industryOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select>
                <label className="relative block w-full md:ml-auto md:w-72"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" /><input value={inactiveQuery} onChange={(event) => setInactiveQuery(event.target.value)} placeholder={directionView === "negative" ? "Search negative direction" : "Search no directional setup"} className="w-full rounded-xl border border-white/10 bg-black/20 py-2.5 pl-10 pr-3 text-sm text-white outline-none focus:border-slate-300/40" /></label>
              </div>
              {inactiveFilter === "DETERIORATING" && <div className="mt-3 flex flex-wrap gap-2 pb-1">
                {([
                  ["ALL", "All downtrends", inactiveCounts.deteriorating],
                  ["EARLY_DOWNTREND", "Early downtrend", downsideSummary.EARLY_DOWNTREND],
                  ["ESTABLISHED_DOWNTREND", "Established downtrend", downsideSummary.ESTABLISHED_DOWNTREND],
                  ["STRETCHED_DOWNTREND", "Stretched downtrend", downsideSummary.STRETCHED_DOWNTREND],
                  ["POTENTIALLY_OVERSOLD", "Potentially oversold", downsideSummary.potentiallyOversold],
                ] as const).map(([phase, label, count]) => <button key={phase} type="button" onClick={() => setDownsidePhaseFilter(phase)} className={`whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-black   ${downsidePhaseFilter === phase ? "border-rose-300/50 bg-rose-300/15 text-rose-100" : "border-white/10 text-zinc-500 hover:text-white"}`}>{label} {count}</button>)}
              </div>}
            </header>
            <div className="p-3 md:p-6">
              <div className="mb-3 flex flex-col gap-1 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between"><span>{filteredInactiveCompanies.length.toLocaleString("en-IN")} companies match this view.</span><span>{filteredInactiveCompanies.length > displayedInactiveCompanies.length ? `Showing the first ${displayedInactiveCompanies.length}; use segment, phase or search to narrow the universe.` : `Showing all ${displayedInactiveCompanies.length}.`}</span></div>
              {isPhone ? <div className="divide-y divide-white/10 rounded-2xl border border-white/10">{displayedInactiveCompanies.map(renderPhoneCard)}</div> : <div className="overflow-x-auto rounded-2xl border border-white/10">
                <table className={`w-full ${DEEP_DIVE_ON ? "min-w-[1345px]" : "min-w-[1230px]"} table-fixed text-left`}>
                  <thead className="bg-app-surface text-xs   text-zinc-300"><tr><th className="w-[175px] px-4 py-3.5">Company / Segment</th><th className="w-[225px] px-4 py-3.5"><PlainLanguageTooltip label={directionView === "negative" ? "Directional State / Downside Pressure" : "Directional State"} explanation={directionView === "negative" ? "Downside Pressure ranks the strength and persistence of negative price signals. A higher score means stronger downward pressure, not a judgement about company quality." : "The indicators do not currently agree strongly enough to establish an upward or downward price direction."} /></th><th className="w-[200px] px-4 py-3.5"><PlainLanguageTooltip label="Medium-term" explanation="Price performance from 12 months to 1 month ago and from 6 months to 1 month ago. The latest month is excluded to reduce short-term noise." /><span className="mt-1 block normal-case tracking-normal text-xs font-medium text-zinc-400">Latest month excluded</span></th><th className="w-[205px] px-4 py-3.5"><PlainLanguageTooltip label="Current trigger" explanation="The most recent 20-day and 5-day price moves, together with volume acceleration and breakout or breakdown confirmation." /><span className="mt-1 block normal-case tracking-normal text-xs font-medium text-zinc-400">Latest completed session</span></th><th className="w-[180px] px-4 py-3.5"><PlainLanguageTooltip label="Relative strength" explanation="How the company has performed compared with its market-size universe and sector over the measured period." /></th><th className="w-[245px] px-4 py-3.5"><PlainLanguageTooltip label="BCS / Lifecycle" explanation="BCS measures verified changes in business fundamentals. Lifecycle needs comparable reporting periods and is shown only when enough history exists." /></th>{DEEP_DIVE_ON && <th className="w-[115px] px-4 py-3.5">Research</th>}</tr></thead>
                  <tbody className="divide-y divide-white/[0.07]">{displayedInactiveCompanies.map((company) => <tr key={company.symbol} className="hover:bg-white/[0.025]">
                    <td className="px-4 py-4"><div className="font-semibold text-white">{company.symbol}</div><div className="mt-1 truncate text-xs text-zinc-300">{company.company_name}</div><div className="mt-2"><span className="rounded-lg border border-violet-400/25 bg-violet-400/[0.08] px-2 py-1 text-xs font-black text-violet-100">{segmentLabel(company.market_cap_segment.label)}</span></div>{sectorLabel(company) && <div className="mt-1.5 truncate text-xs text-zinc-400">{sectorLabel(company)}</div>}<div className="mt-2 truncate text-xs text-zinc-400" title={company.market_cap_segment.source_index ?? "Outside official size indices"}>{company.market_cap_segment.source_index ?? "Outside official size indices"}</div></td>
                    <td className="px-4 py-4"><div className="flex items-center justify-between gap-3"><span className={`rounded-lg border px-2 py-1 text-xs font-black ${stateStyle[company.radar_state as RadarState]}`}>{directionalStateLabel(company)}</span><span className="font-mono text-xl font-bold text-white">{downsideAssessment(company)?.downsidePressureScore ?? "—"}</span></div><div className={`mt-2 text-xs font-black   ${directionPresentation[momentumDirection(company.radar_state as RadarState)].style}`}>{directionPresentation[momentumDirection(company.radar_state as RadarState)].label}</div><div className="mt-2 text-xs leading-relaxed text-zinc-300">{stateMeaning[company.radar_state as RadarState]}</div>{priceBreakOf(company) && <div className="mt-2 rounded-lg border border-amber-300/25 bg-amber-300/[0.07] px-2 py-1.5 text-xs leading-relaxed text-amber-100">{priceBreakNote(priceBreakOf(company)!)}</div>}{downsideAssessment(company)?.potentiallyOversold && <div className="mt-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.06] px-2 py-1.5 text-xs font-semibold text-amber-100">Potentially Oversold · {downsideAssessment(company)?.recoveryConfirmed ? "recovery trigger confirmed" : "reversal not confirmed"}</div>}<div className="mt-3 border-t border-white/[0.07] pt-3"><div className={`text-xs font-black   ${relationshipFor(company).style}`}>{relationshipFor(company).label}</div><div className="mt-1 text-xs leading-relaxed text-zinc-400">{relationshipFor(company).detail}</div></div></td>
                    <td className="px-4 py-4"><div className="space-y-2 text-xs"><div className="flex justify-between gap-3"><span className="text-zinc-300">12 months to 1 month</span><span className="font-mono text-white">{pct(company.momentum_12_1)}</span></div><div className="flex justify-between gap-3"><span className="text-zinc-300">6 months to 1 month</span><span className="font-mono text-white">{pct(company.momentum_6_1)}</span></div><div className="text-xs leading-relaxed text-zinc-400">Both periods exclude the latest month · as of {company.as_of_date}</div></div></td>
                    <td className="px-4 py-4">{company.current_momentum_trigger ? <div><div className={`text-xs font-black   ${triggerSummary(company.current_momentum_trigger).style}`}>{triggerSummary(company.current_momentum_trigger).label}</div><div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs"><span className="text-zinc-300">20-day</span><span className="text-right font-mono text-white">{pct(company.current_momentum_trigger.momentum_20d)}</span><span className="text-zinc-300">5-day</span><span className="text-right font-mono text-white">{pct(company.current_momentum_trigger.momentum_5d)}</span><span className="text-zinc-300">Volume</span><span className="text-right font-mono text-white">{ratio(company.current_momentum_trigger.traded_value_acceleration_5_vs_prior_20)}</span><span className="text-zinc-300">Breakout</span><span className="text-right text-white">{breakoutLabel(company.current_momentum_trigger.breakout_status)}</span></div><div className="mt-2 text-xs text-zinc-400">As of {company.current_momentum_trigger.as_of_date}</div></div> : <span className="text-xs text-zinc-400">Insufficient current-session history</span>}</td>
                    <td className="px-4 py-4"><div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs"><span className="text-zinc-300">Universe</span><span className="text-right font-mono text-white">{pct(company.relative_strength_to_universe)}</span><span className="col-span-2 truncate text-xs text-zinc-400" title={`${segmentLabel(company.universe_benchmark ?? "Unavailable")} · ${company.universe_peer_count} peers`}>{segmentLabel(company.universe_benchmark ?? "Unavailable")} · {company.universe_peer_count} peers</span><span className="mt-1 text-zinc-300">Sector</span><span className="mt-1 text-right font-mono text-white">{pct(company.relative_strength_to_sector)}</span><span className="col-span-2 truncate text-xs text-zinc-400" title={`${company.sector_benchmark ?? "Unavailable"} · ${company.sector_peer_count} peers`}>{company.sector_benchmark ?? "Unavailable"} · {company.sector_peer_count} peers</span></div></td>
                    <td className="px-4 py-4">{renderFcsStatus(company)}</td>
                    {DEEP_DIVE_ON && <td className="px-4 py-4"><DeepDiveButton type="button" onClick={() => openDeepDive(company)} className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-gold/35 bg-gold/[0.10] px-2 py-2 text-center text-xs font-black  leading-relaxed  text-gold hover:border-gold/60 hover:text-white"><BookOpen className="h-3.5 w-3.5 shrink-0" /> Open Deep Dive</DeepDiveButton></td>}
                  </tr>)}</tbody>
                </table>
              </div>}
            </div>
          </section>}
          {directionView === "positive" && !filtered.length && <div className="py-16 text-center">
            <div className="text-sm font-semibold text-zinc-300">No companies match this combination of filters.</div>
            <div className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-zinc-500">The companies have not disappeared from the radar. This state, segment or gate intersection is empty. Return to the full universe to inspect every category.</div>
            <button type="button" onClick={() => { setFilter("ALL"); setSegment("ALL"); setIndustry("ALL"); setQuery(""); }} className="mt-4 rounded-lg border border-cyan-300/30 bg-cyan-300/10 px-4 py-2 text-xs font-black   text-cyan-200 hover:text-white">Show all active signals</button>
          </div>}
          {selectedStatusCompany && <section className="mt-6 rounded-3xl border border-amber-400/20 bg-amber-400/[0.035] p-5 md:p-6">
            <div className="flex items-start justify-between gap-4"><div><div className="text-xs font-black   text-amber-200">Business Change Review status</div><h2 className="mt-2 text-xl font-semibold text-white">{selectedStatusCompany.company_name} <span className="font-mono text-sm text-zinc-500">{selectedStatusCompany.symbol}</span></h2></div><div className="flex items-center gap-2"><button type="button" onClick={refreshFundamentalReviewStatus} disabled={refreshingStatus} className="rounded-xl border border-white/10 p-2 text-zinc-400 hover:text-white disabled:opacity-50" aria-label="Refresh review status"><RefreshCw className={`h-4 w-4 ${refreshingStatus ? "animate-spin" : ""}`} /></button><button type="button" onClick={() => setSelectedStatusSymbol(null)} className="rounded-xl border border-white/10 p-2 text-zinc-500 hover:text-white" aria-label="Close processing status"><X className="h-4 w-4" /></button></div></div>
            <div className="mt-5 grid gap-3 md:grid-cols-3"><div className="rounded-2xl border border-amber-400/20 bg-black/15 p-4"><div className="text-xs font-black   text-zinc-500">Current state</div><div className="mt-2 text-sm font-bold text-amber-200">{selectedRuntimeJob ? reviewStatusLabel(selectedRuntimeJob.status) : "Evidence work queued"}</div></div><div className="rounded-2xl border border-white/10 bg-black/15 p-4"><div className="text-xs font-black   text-zinc-500">Validated factors</div><div className="mt-2 text-sm font-bold text-zinc-300">{selectedRuntimeJob ? `${selectedRuntimeJob.completedFactors} of 4` : "Pending worker update"}</div></div><div className="rounded-2xl border border-white/10 bg-black/15 p-4"><div className="text-xs font-black   text-zinc-500">Lifecycle V2.1</div><div className="mt-2 text-sm font-bold text-zinc-300">{selectedRuntimeJob?.status === "ready" ? "Ready" : "Activates after publishable BCS history"}</div></div></div>
            <p className="mt-4 max-w-4xl text-xs leading-relaxed text-zinc-300">{selectedRuntimeJob?.message || "The company has been prioritised for Earnings, Economics, Execution and Balance Sheet evidence work. No score or lifecycle is estimated while the evidence contract remains incomplete."}</p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">You do not need to keep this page open. Use the refresh control when you return. An incomplete result remains explicitly unavailable rather than being estimated.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {selectedRuntimeJob?.resultAvailable && selectedRuntimeJob.status !== "incomplete" && selectedRuntimeJob.status !== "failed" && <button type="button" onClick={() => onBrowseLibrary(selectedStatusCompany.symbol)} className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/30 bg-emerald-300/[0.10] px-4 py-2.5 text-xs font-black   text-emerald-100 hover:border-emerald-200/60 hover:text-white"><CheckCircle2 className="h-4 w-4" /> Open BCS report</button>}
              <DeepDiveButton type="button" onClick={() => onDeepDive({ symbol: selectedStatusCompany.symbol, company_name: selectedStatusCompany.company_name, bms_status: selectedRuntimeJob?.resultAvailable ? "ready" : "processing" })} className="inline-flex items-center gap-2 rounded-xl border border-gold/25 bg-gold/[0.08] px-4 py-2.5 text-xs font-black   text-gold hover:border-gold/50 hover:text-white"><BookOpen className="h-4 w-4" /> Open independent Deep Dive</DeepDiveButton>
            </div>
          </section>}
          {DEEP_DIVE_ON && <div className="mt-5 rounded-2xl border border-violet-400/20 bg-violet-400/[0.035] p-4 text-xs leading-relaxed text-zinc-400"><strong className="text-violet-200">Research separation rule</strong><p className="mt-1">The company deep dive is independent research and is available before BCS completion. It does not alter the frozen Business Change Score, Lifecycle V2.1 classification or momentum ranking.</p></div>}
          <h2 id="radar-method" className="mt-8 scroll-mt-28 md:scroll-mt-24 text-xl font-semibold text-white">How the Radar works</h2>
          <div className="mt-3 grid md:grid-cols-2 gap-3 text-xs leading-relaxed text-zinc-400">
            <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4 md:col-span-2"><strong className="text-amber-100">Has it been validated?</strong><p className="mt-1">Not yet. The Radar ranking is experimental and has no published forward test. The watch list uses a different method and has its own live track record.</p><button type="button" onClick={onOpenTrack} className="mt-2 text-xs font-semibold text-cyan-200 underline hover:text-white">Open the watch list track record</button></div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"><TrendingUp className="w-4 h-4 text-cyan-300 mb-2" /><strong className="text-white">What the rank means</strong><p className="mt-1">How a company’s price strength compares with all scanned companies that have a full year of prices. It uses the 12-month-to-1-month and 6-month-to-1-month trends, the latest 3-month trend, Nifty 500 relative strength, trend structure, 52-week position and volume confirmation. The two medium-term measurements deliberately exclude the latest month.</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"><ShieldAlert className="w-4 h-4 text-amber-300 mb-2" /><strong className="text-white">What it does not mean</strong><p className="mt-1">It is not a recommendation, expected return, BCS factor, lifecycle input or substitute for company evidence. Short-history companies remain unranked.</p></div>
            <div className="rounded-2xl border border-rose-300/15 bg-rose-300/[0.035] p-4 md:col-span-2"><strong className="text-rose-100">Negative-direction method</strong><p className="mt-1">Downside Pressure is the inverse of the same positive-oriented cross-sectional percentile score. Early, Established and Stretched Downtrends use progressively stricter trend agreement and volatility-adjusted distance rules. Potentially Oversold is only a warning flag; no reversal is suggested unless price regains its 50-session average, 20-day and 5-day returns are positive, and relative strength is positive.</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 md:col-span-2"><strong className="text-white">What “prioritised” means</strong><p className="mt-1">A company is prioritised for research when it has at least 252 sessions, an Early or Established Uptrend, no critical stale-data issue, and passes the deterministic liquidity rule. The current threshold is {money(activeRadarData.summary.liquidity_universe?.threshold_inr ?? activeRadarData.selection_gate_policy.minimum_traded_value_inr)} median daily traded value over 60 sessions, with at least 90% trading frequency over 126 sessions. Stretched Uptrends remain visible on the radar but are not prioritised because the move may already be mature. Segment source date: {activeRadarData.segment_registry.as_of_date}.</p></div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-4 md:col-span-2"><strong className="text-white">Peer-relative strength</strong><p className="mt-1">“Vs universe” compares the company’s blended 6–1 and 3-month momentum with the median of its official large-, mid-, small-, micro-cap or Broader NSE peer group. “Vs sector” is shown only when an industry label exists and at least five peers are available. Companies in the NSE index lists use NSE’s own label. Actively traded companies outside those lists use an AlphaSynth label, taken from their filed segments or main business. Those are marked with *.</p></div>
            <div className="rounded-2xl border border-cyan-300/15 bg-cyan-300/[0.035] p-4 md:col-span-2"><strong className="text-cyan-100">Current trigger—kept separate from the rank</strong><p className="mt-1">The 20-session and 5-session returns use the latest completed session. Volume acceleration compares recent five-session average traded value with the preceding 20 sessions. A breakout is confirmed only when the latest close exceeds the prior 55-session high and volume acceleration is at least 1.25×. These current readings do not change the existing momentum score, radar classification, BCS or lifecycle.</p></div>
            <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.04] p-4 md:col-span-2"><strong className="text-amber-100">Price breaks</strong><p className="mt-1">NSE price bands stop most shares at 20% a day. A one-day change above 25% within the past year is therefore marked as a possible demerger, bonus or split that the price provider has not adjusted. The score is left as calculated, but the company is not prioritised while the break is in view.</p></div>
          </div>
        </div>
      </section>
      {requestCandidate && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#14201a]/75 px-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="fundamental-review-title">
        <div className="w-full max-w-lg rounded-3xl border border-cyan-300/25 bg-app-surface p-6 shadow-2xl md:p-7">
          <div className="flex items-start justify-between gap-4"><div><div className="text-xs font-black   text-cyan-300">Optional evidence workflow</div><h2 id="fundamental-review-title" className="mt-2 text-2xl font-semibold text-white">Start Business Change Review?</h2></div><button type="button" onClick={() => !requestSubmitting && setRequestCandidate(null)} className="rounded-xl border border-white/10 p-2 text-zinc-500 hover:text-white" aria-label="Cancel review request"><X className="h-4 w-4" /></button></div>
          <p className="mt-4 text-sm leading-relaxed text-zinc-300"><strong className="text-white">{requestCandidate.company_name} ({requestCandidate.symbol})</strong> will be checked across Earnings, Economics, Execution and Balance Sheet evidence.</p>
          <div className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-xs leading-relaxed text-amber-100"><strong className="block">Expected time: normally 10–15 minutes</strong><span className="mt-1 block text-zinc-300">Difficult filings or missing comparable periods can take longer. You may leave this page and return later. A score will be shown only if the evidence contract passes.</span></div>
          {DEEP_DIVE_ON && <div className="mt-4 rounded-2xl border border-white/10 bg-black/15 p-4 text-xs leading-relaxed text-zinc-400"><strong className="text-zinc-200">Separate from Deep Dive.</strong> Starting this review creates the four-factor BCS workflow. Opening a Deep Dive provides broader company research and does not start or alter BCS.</div>}
          {requestError && <div className="mt-4 rounded-xl border border-rose-400/25 bg-rose-400/[0.08] p-3 text-xs leading-relaxed text-rose-200">{requestError}<div className="mt-1 text-zinc-400">No processing status has been changed.</div></div>}
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end"><button type="button" disabled={requestSubmitting} onClick={() => setRequestCandidate(null)} className="rounded-xl border border-white/10 px-4 py-3 text-xs font-black   text-zinc-300 hover:text-white disabled:opacity-50">Cancel</button><button type="button" disabled={requestSubmitting} onClick={requestFundamentalReview} className="rounded-xl border border-cyan-300/35 bg-cyan-300/[0.12] px-4 py-3 text-xs font-black   text-cyan-100 hover:bg-cyan-300/[0.18] disabled:opacity-50">{requestSubmitting ? "Submitting…" : "Start BCS Review"}</button></div>
        </div>
      </div>}
    </div>
  </main>;
}
